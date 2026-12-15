import { createTenantScopedRepository } from '../../db/tenant-scoped-repository.js';

const CREATE_FIELDS = ['name', 'slug', 'draft'];
// Draft content must be changed through the revision-aware draft service that
// is added in Task 3. Generic updates may change only workflow metadata.
const UPDATE_FIELDS = ['name', 'slug'];

export function createWorkflowRepository(models) {
  return createTenantScopedRepository({
    model: models.Workflow,
    resourceName: 'Workflow',
    createFields: CREATE_FIELDS,
    updateFields: UPDATE_FIELDS,
    sortableFields: ['name', 'createdAt', 'updatedAt'],
  });
}
