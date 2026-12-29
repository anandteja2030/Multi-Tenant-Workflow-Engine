import { createHash, randomBytes } from 'node:crypto';
import { env } from '../../config/env.js';
import { createVerifiedTenantContext, requireTenantContext } from '../../db/tenant-context.js';
import { NotFoundError, ValidationError } from '../../shared/errors/index.js';
import { resolveGraphLimits } from './graph.constants.js';
import { validateDraftGraph, validateWorkflowStructure } from './graph-validation.js';
import { parseScheduleConfig } from './workflow-schedule.js';
import {
  createWorkflowSchema,
  listWorkflowsQuerySchema,
  listWorkflowVersionsQuerySchema,
  parseWithSchema,
  publishWorkflowSchema,
  saveDraftSchema,
} from './workflow.schema.js';

const EMPTY_DRAFT = Object.freeze({ nodes: [], edges: [], viewport: null });
const WEBHOOK_TOKEN_PATTERN = /^[a-f0-9]{64}$/;
const VERSION_PARAM_PATTERN = /^[1-9]\d{0,8}$/;

export function getConfiguredGraphLimits() {
  return resolveGraphLimits({
    maxNodes: env.WORKFLOW_MAX_NODES,
    maxEdges: env.WORKFLOW_MAX_EDGES,
  });
}

function normalizeDraftOrThrow(draft, limits, message = 'Workflow draft validation failed.') {
  const result = validateDraftGraph(draft, limits);

  if (!result.valid) {
    throw new ValidationError(message, result.issues);
  }

  return result.normalized;
}

function sha256Hex(value) {
  return createHash('sha256').update(value).digest('hex');
}

function generateWebhookToken() {
  const token = randomBytes(32).toString('hex');
  return { token, hash: sha256Hex(token) };
}

/**
 * Workflow service. Every method requires a verified tenant context as its
 * first argument. The context is passed to tenant-scoped repositories, which
 * always add the verified tenantId to their filters.
 */
export function createWorkflowService({
  repository,
  versionRepository = null,
  limits = getConfiguredGraphLimits(),
}) {
  if (!repository) {
    throw new TypeError('A workflow repository is required.');
  }

  function requireVersionRepository() {
    if (!versionRepository) {
      throw new TypeError('A workflow version repository is required.');
    }
    return versionRepository;
  }

  async function requireWorkflow(context, workflowId) {
    const workflow = await repository.findById(context, workflowId);

    if (!workflow) {
      throw new NotFoundError('Workflow not found.');
    }

    return workflow;
  }

  async function listWorkflowPage(context, query = {}) {
    requireTenantContext(context);
    const options = parseWithSchema(
      listWorkflowsQuerySchema,
      query ?? {},
      'Workflow list query is invalid.',
    );
    return repository.listPage(context, options);
  }

  return Object.freeze({
    async createWorkflow(context, input) {
      requireTenantContext(context);
      const data = parseWithSchema(createWorkflowSchema, input, 'Workflow validation failed.');
      const draft = data.draft === undefined ? EMPTY_DRAFT : normalizeDraftOrThrow(data.draft, limits);

      return repository.create(context, {
        name: data.name,
        slug: data.slug,
        draft,
      });
    },

    async saveDraft(context, workflowId, input) {
      requireTenantContext(context);
      const data = parseWithSchema(saveDraftSchema, input, 'Draft save validation failed.');
      const draft = normalizeDraftOrThrow(data.draft, limits);

      const updated = await repository.saveDraft(context, workflowId, {
        draft,
        expectedRevision: data.draftRevision,
      });

      if (!updated) {
        throw new NotFoundError('Workflow not found.');
      }

      return {
        workflow: updated,
        validation: { valid: true, issues: [] },
      };
    },

    async getWorkflow(context, workflowId) {
      requireTenantContext(context);
      return requireWorkflow(context, workflowId);
    },

    async listWorkflowsPage(context, query = {}) {
      const result = await listWorkflowPage(context, query);
      return { workflows: result.items, pagination: result.pagination };
    },

    async listWorkflows(context, query = {}) {
      const result = await listWorkflowPage(context, query);
      return result.items;
    },

    /**
     * Publishes the saved draft as the next immutable version. The graph must
     * pass full draft and publish-structure validation. Schedule triggers must
     * have a valid fixed interval. A webhook trigger gets a random token on its
     * first publish; the raw token is returned only in that response.
     */
    async publishWorkflow(context, workflowId, input = {}, actor = {}) {
      requireTenantContext(context);
      const data = parseWithSchema(publishWorkflowSchema, input ?? {}, 'Publish validation failed.');
      const workflow = await requireWorkflow(context, workflowId);
      const normalized = normalizeDraftOrThrow(workflow.draft, limits);
      const structure = validateWorkflowStructure(normalized.nodes, normalized.edges);

      if (!structure.valid) {
        throw new ValidationError('Workflow is not ready to publish.', structure.issues);
      }

      const trigger = normalized.nodes.find((node) => node.type === 'trigger');
      const triggerType = trigger.data.triggerType;
      let schedule = null;

      if (triggerType === 'schedule') {
        const parsed = parseScheduleConfig(trigger.data.config);

        if (!parsed.valid) {
          throw new ValidationError('Schedule configuration is invalid.', [
            {
              code: 'INVALID_SCHEDULE_CONFIG',
              field: 'config',
              message: parsed.message,
              nodeIds: [trigger.id],
              edgeIds: [],
            },
          ]);
        }

        schedule = parsed;
      }

      const versions = requireVersionRepository();
      const nowDate = new Date();
      const publishSettings = {};
      let rawWebhookToken = null;

      if (triggerType === 'webhook' && !workflow.webhookTokenHash) {
        const generated = generateWebhookToken();
        rawWebhookToken = generated.token;
        publishSettings.webhookTokenHash = generated.hash;
        publishSettings.webhookTokenCreatedAt = nowDate;
      }

      if (triggerType === 'schedule') {
        const sameSchedule = workflow.scheduleIntervalMs === schedule.intervalMs;
        publishSettings.scheduleIntervalMs = schedule.intervalMs;

        if (!sameSchedule || !workflow.nextRunAt) {
          publishSettings.nextRunAt = new Date(nowDate.getTime() + schedule.intervalMs);
        }
      } else if (workflow.scheduleIntervalMs !== null || workflow.nextRunAt !== null) {
        publishSettings.scheduleIntervalMs = null;
        publishSettings.nextRunAt = null;
      }

      if (Object.keys(publishSettings).length > 0) {
        const updatedSettings = await repository.updatePublishSettings(
          context,
          workflowId,
          publishSettings,
        );

        if (!updatedSettings) {
          throw new NotFoundError('Workflow not found.');
        }
      }

      const reserved = await repository.reserveNextVersion(context, workflowId);

      if (!reserved) {
        throw new NotFoundError('Workflow not found.');
      }

      const versionNumber = reserved.nextVersion;
      const snapshot = {
        nodes: normalized.nodes.map((node) => ({
          id: node.id,
          type: node.type,
          data: node.data,
        })),
        edges: normalized.edges.map((edge) => ({
          id: edge.id,
          source: edge.source,
          target: edge.target,
          sourceHandle: edge.sourceHandle,
          targetHandle: edge.targetHandle,
          label: edge.label,
        })),
      };

      const version = await versions.createVersion(context, {
        workflowId,
        version: versionNumber,
        draftRevision: workflow.draftRevision,
        triggerType,
        scheduleConfig: schedule?.normalized ?? null,
        scheduleIntervalMs: schedule?.intervalMs ?? null,
        draft: {
          nodes: normalized.nodes,
          edges: normalized.edges,
          viewport: normalized.viewport ?? workflow.draft?.viewport ?? null,
        },
        snapshotHash: sha256Hex(JSON.stringify(snapshot)),
        note: data.note ?? '',
        publishedByKeyId: actor.keyId ?? null,
      });

      await repository.setLatestVersion(context, workflowId, versionNumber);
      const updated = await requireWorkflow(context, workflowId);

      return { workflow: updated, version, webhookToken: rawWebhookToken };
    },

    async listWorkflowVersions(context, workflowId, query = {}) {
      requireTenantContext(context);
      await requireWorkflow(context, workflowId);
      const options = parseWithSchema(
        listWorkflowVersionsQuerySchema,
        query ?? {},
        'Version list query is invalid.',
      );
      const result = await requireVersionRepository().listVersions(context, workflowId, options);
      return { versions: result.items, pagination: result.pagination };
    },

    async getWorkflowVersion(context, workflowId, rawVersion) {
      requireTenantContext(context);
      const text = typeof rawVersion === 'string' ? rawVersion.trim() : '';

      if (!VERSION_PARAM_PATTERN.test(text)) {
        throw new ValidationError('A valid workflow version number is required.');
      }

      await requireWorkflow(context, workflowId);
      const version = await requireVersionRepository().findByVersion(
        context,
        workflowId,
        Number(text),
      );

      if (!version) {
        throw new NotFoundError('Workflow version not found.');
      }

      return version;
    },

    async rotateWebhookToken(context, workflowId) {
      requireTenantContext(context);
      await requireWorkflow(context, workflowId);
      const generated = generateWebhookToken();
      const updated = await repository.updatePublishSettings(context, workflowId, {
        webhookTokenHash: generated.hash,
        webhookTokenCreatedAt: new Date(),
      });

      if (!updated) {
        throw new NotFoundError('Workflow not found.');
      }

      return { workflow: updated, webhookToken: generated.token };
    },

    async deleteWorkflow(context, workflowId) {
      requireTenantContext(context);
      await requireWorkflow(context, workflowId);
      await requireVersionRepository().deleteForWorkflow(context, workflowId);
      await repository.deleteWebhooksForWorkflow(context, workflowId);
      const deleted = await repository.deleteById(context, workflowId);

      if (!deleted) {
        throw new NotFoundError('Workflow not found.');
      }

      return deleted;
    },

    /**
     * Resolves a public webhook token to its workflow and latest published
     * version. Returns null for unknown tokens, unpublished workflows, or
     * workflows whose latest published trigger is not a webhook.
     */
    async resolveWebhookTarget(rawToken) {
      if (typeof rawToken !== 'string' || !WEBHOOK_TOKEN_PATTERN.test(rawToken)) {
        return null;
      }

      const found = await repository.findByWebhookTokenHashForDispatch(sha256Hex(rawToken));

      if (!found || !Number.isInteger(found.latestVersion) || found.latestVersion < 1) {
        return null;
      }

      const context = createVerifiedTenantContext(found.tenantId);
      const version = await requireVersionRepository().findByVersion(
        context,
        found._id,
        found.latestVersion,
      );

      if (!version || version.triggerType !== 'webhook') {
        return null;
      }

      return {
        tenantId: String(found.tenantId),
        workflowId: String(found._id),
        version: version.version,
      };
    },
  });
}
