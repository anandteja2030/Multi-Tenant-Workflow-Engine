import {
  createExecutionEventModel,
  createNodeExecutionModel,
  createSagaModel,
  createWorkflowExecutionModel,
} from '../modules/execution/execution.model.js';
import { createApiKeyModel } from '../modules/identity/api-key.model.js';
import { createTenantModel } from '../modules/tenants/tenant.model.js';
import { createWorkflowModel } from '../modules/workflows/workflow.model.js';
import {
  createDeadLetterRecordModel,
  createRetryTaskModel,
} from '../modules/reliability/reliability.model.js';

export function createModels(connection) {
  return Object.freeze({
    ApiKey: createApiKeyModel(connection),
    DeadLetterRecord: createDeadLetterRecordModel(connection),
    ExecutionEvent: createExecutionEventModel(connection),
    NodeExecution: createNodeExecutionModel(connection),
    RetryTask: createRetryTaskModel(connection),
    Saga: createSagaModel(connection),
    Tenant: createTenantModel(connection),
    Workflow: createWorkflowModel(connection),
    WorkflowExecution: createWorkflowExecutionModel(connection),
  });
}
