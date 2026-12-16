import { env } from '../../config/env.js';
import { requireTenantContext } from '../../db/tenant-context.js';
import { NotFoundError, ValidationError } from '../../shared/errors/index.js';
import { resolveGraphLimits } from './graph.constants.js';
import { validateDraftGraph } from './graph-validation.js';
import {
  createWorkflowSchema,
  listWorkflowsQuerySchema,
  parseWithSchema,
  saveDraftSchema,
} from './workflow.schema.js';

const EMPTY_DRAFT = Object.freeze({ nodes: [], edges: [], viewport: null });

export function getConfiguredGraphLimits() {
  return resolveGraphLimits({
    maxNodes: env.WORKFLOW_MAX_NODES,
    maxEdges: env.WORKFLOW_MAX_EDGES,
  });
}

function normalizeDraftOrThrow(draft, limits) {
  const result = validateDraftGraph(draft, limits);

  if (!result.valid) {
    throw new ValidationError('Workflow draft validation failed.', result.issues);
  }

  return result.normalized;
}

/**
 * Workflow draft service. Every method requires a verified tenant context as
 * its first argument. The context is passed to the tenant-scoped repository,
 * which always adds the verified tenantId to its filters.
 */
export function createWorkflowService({ repository, limits = getConfiguredGraphLimits() }) {
  if (!repository) {
    throw new TypeError('A workflow repository is required.');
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
      const workflow = await repository.findById(context, workflowId);

      if (!workflow) {
        throw new NotFoundError('Workflow not found.');
      }

      return workflow;
    },

    async listWorkflowsPage(context, query = {}) {
      const result = await listWorkflowPage(context, query);
      return { workflows: result.items, pagination: result.pagination };
    },

    async listWorkflows(context, query = {}) {
      const result = await listWorkflowPage(context, query);
      return result.items;
    },
  });
}
