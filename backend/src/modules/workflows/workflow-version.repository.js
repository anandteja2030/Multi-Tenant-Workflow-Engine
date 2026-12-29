import { requireTenantContext } from '../../db/tenant-context.js';
import {
  assertPlainObject,
  assertTenantIdMatches,
  assertValidObjectId,
  runDatabaseOperation,
} from '../../db/repository-utils.js';
import { ValidationError } from '../../shared/errors/index.js';

/**
 * Append-only repository for published workflow versions. Every method needs a
 * verified tenant context and filters by the verified tenantId.
 */
export function createWorkflowVersionRepository(models) {
  const model = models.WorkflowVersion;

  return Object.freeze({
    async createVersion(context, input) {
      const tenantId = requireTenantContext(context);
      const data = assertPlainObject(input, 'Workflow version data');
      assertTenantIdMatches(data, tenantId);
      const workflowId = assertValidObjectId(data.workflowId, 'Workflow');

      return runDatabaseOperation(async () => {
        const document = await model.create({
          tenantId,
          workflowId,
          version: data.version,
          draftRevision: data.draftRevision,
          triggerType: data.triggerType,
          scheduleConfig: data.scheduleConfig ?? null,
          scheduleIntervalMs: data.scheduleIntervalMs ?? null,
          draft: data.draft,
          snapshotHash: data.snapshotHash,
          note: data.note ?? '',
          publishedByKeyId: data.publishedByKeyId ?? null,
        });
        return document.toObject();
      }, 'WorkflowVersion');
    },

    async listVersions(context, workflowId, options = {}) {
      const tenantId = requireTenantContext(context);
      const normalizedWorkflowId = assertValidObjectId(workflowId, 'Workflow');
      const limit = options.limit ?? 20;
      const skip = options.skip ?? 0;

      if (!Number.isInteger(limit) || limit < 1 || limit > 100) {
        throw new ValidationError('limit must be an integer between 1 and 100.');
      }
      if (!Number.isInteger(skip) || skip < 0) {
        throw new ValidationError('skip must be a non-negative integer.');
      }

      return runDatabaseOperation(async () => {
        const filter = { tenantId, workflowId: normalizedWorkflowId };
        const [items, total] = await Promise.all([
          model.find(filter).sort({ version: -1 }).skip(skip).limit(limit).lean().exec(),
          model.countDocuments(filter).exec(),
        ]);
        return { items, pagination: { limit, skip, total } };
      }, 'WorkflowVersion');
    },

    async findByVersion(context, workflowId, version) {
      const tenantId = requireTenantContext(context);
      const normalizedWorkflowId = assertValidObjectId(workflowId, 'Workflow');

      if (!Number.isInteger(version) || version < 1) {
        throw new ValidationError('Workflow version must be a positive integer.');
      }

      return runDatabaseOperation(
        () =>
          model
            .findOne({ tenantId, workflowId: normalizedWorkflowId, version })
            .lean()
            .exec(),
        'WorkflowVersion',
      );
    },

    async deleteForWorkflow(context, workflowId) {
      const tenantId = requireTenantContext(context);
      const normalizedWorkflowId = assertValidObjectId(workflowId, 'Workflow');

      return runDatabaseOperation(async () => {
        const result = await model
          .deleteMany({ tenantId, workflowId: normalizedWorkflowId })
          .exec();
        return result.deletedCount ?? 0;
      }, 'WorkflowVersion');
    },
  });
}
