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
  });
}
