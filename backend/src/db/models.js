import {
  createExecutionEventModel,
  createNodeExecutionModel,
  createSagaModel,
  createWorkflowExecutionModel,
} from '../modules/execution/execution.model.js';
import { createApiKeyModel } from '../modules/identity/api-key.model.js';
import { createTenantModel } from '../modules/tenants/tenant.model.js';
import { createWorkflowModel } from '../modules/workflows/workflow.model.js';

export function createModels(connection) {
  return Object.freeze({
    ApiKey: createApiKeyModel(connection),
    ExecutionEvent: createExecutionEventModel(connection),
    NodeExecution: createNodeExecutionModel(connection),
    Saga: createSagaModel(connection),
    Tenant: createTenantModel(connection),
    Workflow: createWorkflowModel(connection),
    WorkflowExecution: createWorkflowExecutionModel(connection),
  });
}
