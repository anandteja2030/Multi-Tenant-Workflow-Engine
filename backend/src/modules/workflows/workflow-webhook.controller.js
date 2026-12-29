import { createVerifiedTenantContext } from '../../db/tenant-context.js';
import { NotFoundError, ValidationError } from '../../shared/errors/index.js';
import { serializeExecution } from '../execution/execution.controller.js';

/**
 * Public webhook entry point. The random token in the URL is the credential.
 * The tenant context is built from the stored workflow that owns the token
 * hash, never from request data. Only the latest published webhook-triggered
 * version runs.
 */
export function createWorkflowWebhookController({
  getWorkflowService,
  getExecutionService,
}) {
  if (typeof getWorkflowService !== 'function' || typeof getExecutionService !== 'function') {
    throw new TypeError('Workflow webhook controller dependencies are required.');
  }

  return Object.freeze({
    async dispatch(request, response) {
      const target = await getWorkflowService().resolveWebhookTarget(request.params.token);

      if (!target) {
        throw new NotFoundError('Webhook not found.');
      }

      const body = request.body ?? {};

      if (body === null || typeof body !== 'object' || Array.isArray(body)) {
        throw new ValidationError('Webhook body must be a JSON object.');
      }

      const context = createVerifiedTenantContext(target.tenantId);
      const result = await getExecutionService().startExecution(context, {
        workflowId: target.workflowId,
        workflowVersion: target.version,
        input: body,
      });

      response.status(201).json({ data: serializeExecution(result.execution) });
    },
  });
}
