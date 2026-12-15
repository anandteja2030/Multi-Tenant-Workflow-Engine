import { createTenantModel } from '../modules/tenants/tenant.model.js';
import { createWorkflowModel } from '../modules/workflows/workflow.model.js';

export function createModels(connection) {
  return Object.freeze({
    Tenant: createTenantModel(connection),
    Workflow: createWorkflowModel(connection),
  });
}
