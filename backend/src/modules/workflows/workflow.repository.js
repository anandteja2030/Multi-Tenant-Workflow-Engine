import { requireTenantContext } from '../../db/tenant-context.js';
import { createTenantScopedRepository } from '../../db/tenant-scoped-repository.js';
import {
  assertPlainObject,
  assertTenantIdMatches,
  assertValidObjectId,
  runDatabaseOperation,
} from '../../db/repository-utils.js';
import { ConflictError, ValidationError } from '../../shared/errors/index.js';

const CREATE_FIELDS = ['name', 'slug', 'draft'];
// Draft content must be changed through the revision-aware saveDraft() method.
// Generic updates may change only workflow metadata.
const UPDATE_FIELDS = ['name', 'slug'];
const DEFAULT_LIST_LIMIT = 50;
const MAX_LIST_LIMIT = 100;
const SORT_FIELDS = Object.freeze({
  name: { name: 1 },
  '-name': { name: -1 },
  createdAt: { createdAt: 1 },
  '-createdAt': { createdAt: -1 },
  updatedAt: { updatedAt: 1 },
  '-updatedAt': { updatedAt: -1 },
});

function escapeRegex(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

export function createWorkflowRepository(models) {
  const baseRepository = createTenantScopedRepository({
    model: models.Workflow,
    resourceName: 'Workflow',
    createFields: CREATE_FIELDS,
    updateFields: UPDATE_FIELDS,
    sortableFields: ['name', 'createdAt', 'updatedAt'],
  });

  return Object.freeze({
    ...baseRepository,

    /**
     * Tenant-scoped workflow list with safe pagination, sorting, and text
     * filtering. Every filter and count includes the verified tenantId.
     */
    async listPage(context, options = {}) {
      const tenantId = requireTenantContext(context);
      const data = assertPlainObject(options, 'Workflow list options');
      const limit = data.limit ?? DEFAULT_LIST_LIMIT;
      const skip = data.skip ?? 0;
      const sort = SORT_FIELDS[data.sort ?? '-updatedAt'];

      if (!Number.isInteger(limit) || limit < 1 || limit > MAX_LIST_LIMIT) {
        throw new ValidationError(`limit must be an integer between 1 and ${MAX_LIST_LIMIT}.`);
      }
      if (!Number.isInteger(skip) || skip < 0) {
        throw new ValidationError('skip must be a non-negative integer.');
      }
      if (!sort) {
        throw new ValidationError('sort must use a supported workflow field.');
      }

      const filter = { tenantId };

      if (data.q !== undefined) {
        if (typeof data.q !== 'string' || data.q.trim().length === 0 || data.q.length > 80) {
          throw new ValidationError('q must be a non-empty string of at most 80 characters.');
        }
        const pattern = escapeRegex(data.q.trim());
        filter.$or = [
          { name: { $regex: pattern, $options: 'i' } },
          { slug: { $regex: pattern, $options: 'i' } },
        ];
      }

      return runDatabaseOperation(async () => {
        const [items, total] = await Promise.all([
          models.Workflow.find(filter).sort(sort).skip(skip).limit(limit).lean().exec(),
          models.Workflow.countDocuments(filter).exec(),
        ]);
        return { items, pagination: { limit, skip, total } };
      }, 'Workflow');
    },

    /**
     * Saves a validated draft only when the caller holds the current revision.
     * The filter always includes the verified tenantId. A stale revision
     * returns ConflictError instead of overwriting newer work.
     */
    async saveDraft(context, id, input) {
      const tenantId = requireTenantContext(context);
      const normalizedId = assertValidObjectId(id, 'Workflow');
      const data = assertPlainObject(input, 'Draft save data');
      assertTenantIdMatches(data, tenantId);

      const { draft, expectedRevision } = data;

      if (draft === null || typeof draft !== 'object' || Array.isArray(draft)) {
        throw new ValidationError('Draft data must be an object.');
      }

      assertTenantIdMatches(draft, tenantId);

      if (!Number.isInteger(expectedRevision) || expectedRevision < 0) {
        throw new ValidationError('draftRevision must be a non-negative integer.');
      }

      return runDatabaseOperation(async () => {
        const updated = await models.Workflow.findOneAndUpdate(
          { _id: normalizedId, tenantId, draftRevision: expectedRevision },
          {
            $set: { draft },
            $inc: { draftRevision: 1 },
          },
          { returnDocument: 'after', runValidators: true },
        )
          .lean()
          .exec();

        if (updated) {
          return updated;
        }

        const existing = await models.Workflow.findOne({ _id: normalizedId, tenantId })
          .select('_id')
          .lean()
          .exec();

        if (!existing) {
          return null;
        }

        throw new ConflictError(
          'The workflow draft was changed by another save. Reload the workflow and try again.',
        );
      }, 'Workflow');
    },

    /**
     * Reserves the next immutable published version number for a workflow.
     * latestVersion is updated separately after the version snapshot is saved.
     */
    async reserveNextVersion(context, id) {
      const tenantId = requireTenantContext(context);
      const normalizedId = assertValidObjectId(id, 'Workflow');

      return runDatabaseOperation(
        () =>
          models.Workflow.findOneAndUpdate(
            { _id: normalizedId, tenantId },
            { $inc: { nextVersion: 1 } },
            { returnDocument: 'after' },
          )
            .lean()
            .exec(),
        'Workflow',
      );
    },

    async setLatestVersion(context, id, version) {
      const tenantId = requireTenantContext(context);
      const normalizedId = assertValidObjectId(id, 'Workflow');

      if (!Number.isInteger(version) || version < 1) {
        throw new ValidationError('Workflow version must be a positive integer.');
      }

      return runDatabaseOperation(
        () =>
          models.Workflow.findOneAndUpdate(
            { _id: normalizedId, tenantId },
            { $max: { latestVersion: version } },
            { returnDocument: 'after' },
          )
            .lean()
            .exec(),
        'Workflow',
      );
    },

    /**
     * Updates publish-managed workflow fields. Only these internal fields are
     * accepted; workflow metadata and draft content cannot be changed here.
     */
    async updatePublishSettings(context, id, settings) {
      const tenantId = requireTenantContext(context);
      const normalizedId = assertValidObjectId(id, 'Workflow');
      const data = assertPlainObject(settings, 'Workflow publish settings');
      assertTenantIdMatches(data, tenantId);

      const allowedFields = [
        'webhookTokenHash',
        'webhookTokenCreatedAt',
        'scheduleIntervalMs',
        'nextRunAt',
      ];
      const updates = {};

      for (const field of allowedFields) {
        if (Object.prototype.hasOwnProperty.call(data, field)) {
          updates[field] = data[field];
        }
      }

      if (Object.keys(updates).length === 0) {
        throw new ValidationError('No publish settings were provided.');
      }

      const updated = await runDatabaseOperation(
        () =>
          models.Workflow.findOneAndUpdate(
            { _id: normalizedId, tenantId },
            { $set: updates },
            { returnDocument: 'after', runValidators: true },
          )
            .lean()
            .exec(),
        'Workflow',
      );

      if (updated && typeof updates.webhookTokenHash === 'string') {
        await runDatabaseOperation(
          () =>
            models.WorkflowWebhook.findOneAndUpdate(
              { tenantId, workflowId: normalizedId },
              { $set: { tokenHash: updates.webhookTokenHash } },
              { upsert: true, returnDocument: 'after' },
            )
              .lean()
              .exec(),
          'WorkflowWebhook',
        );
      }

      return updated;
    },

    async deleteWebhooksForWorkflow(context, id) {
      const tenantId = requireTenantContext(context);
      const normalizedId = assertValidObjectId(id, 'Workflow');

      return runDatabaseOperation(async () => {
        const result = await models.WorkflowWebhook.deleteMany({
          tenantId,
          workflowId: normalizedId,
        }).exec();
        return result.deletedCount ?? 0;
      }, 'WorkflowWebhook');
    },

    /**
     * System lookup used only by webhook dispatch, after the caller hashes a
     * random URL token. The lookup table is dedicated to token hashes; the
     * returned workflow still must match both tenantId and the stored hash.
     */
    async findByWebhookTokenHashForDispatch(tokenHash) {
      if (typeof tokenHash !== 'string' || !/^[a-f0-9]{64}$/.test(tokenHash)) {
        return null;
      }

      const token = await runDatabaseOperation(
        () => models.WorkflowWebhook.findOne({ tokenHash }).lean().exec(),
        'WorkflowWebhook',
      );

      if (!token) {
        return null;
      }

      return runDatabaseOperation(
        () =>
          models.Workflow.findOne({
            _id: token.workflowId,
            tenantId: token.tenantId,
            webhookTokenHash: tokenHash,
          })
            .select('_id tenantId latestVersion')
            .lean()
            .exec(),
        'Workflow',
      );
    },
  });
}
