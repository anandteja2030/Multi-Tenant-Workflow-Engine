function serializeCompensationAttempt(attempt) {
  return {
    attempt: attempt.attempt,
    status: attempt.status,
    startedAt: attempt.startedAt,
    completedAt: attempt.completedAt,
    durationMs: attempt.durationMs,
    error: attempt.error ?? null,
  };
}

function serializeCompensation(compensation = {}) {
  return {
    handler: compensation.handler ?? null,
    status: compensation.status ?? 'NOT_REQUIRED',
    attempts: compensation.attempts ?? 0,
    attemptHistory: (compensation.attemptHistory ?? []).map(serializeCompensationAttempt),
    lastError: compensation.lastError ?? null,
    startedAt: compensation.startedAt ?? null,
    compensatedAt: compensation.compensatedAt ?? null,
  };
}

export function serializeExecution(execution) {
  return {
    executionId: execution.executionId,
    workflowId: String(execution.workflowId),
    workflowRevision: execution.workflowRevision,
    workflowVersion: execution.workflowVersion,
    workflowSnapshotHash: execution.workflowSnapshotHash,
    status: execution.status,
    currentNodeId: execution.currentNodeId ?? null,
    idempotencyKey: execution.idempotencyKey ?? null,
    input: execution.input ?? null,
    output: execution.output ?? null,
    error: execution.error ?? null,
    progress: execution.progress,
    retry: execution.retry,
    startedAt: execution.startedAt ?? null,
    completedAt: execution.completedAt ?? null,
    createdAt: execution.createdAt,
    updatedAt: execution.updatedAt,
  };
}

export function serializeNodeExecution(node) {
  return {
    executionId: node.executionId,
    workflowId: String(node.workflowId),
    nodeId: node.nodeId,
    nodeType: node.nodeType,
    action: node.action ?? null,
    label: node.label ?? '',
    status: node.status,
    output: node.output ?? null,
    error: node.error ?? null,
    retryCount: node.retryCount ?? 0,
    skipReason: node.skipReason ?? null,
    startedAt: node.startedAt ?? null,
    completedAt: node.completedAt ?? null,
  };
}

export function serializeExecutionEvent(event) {
  return {
    eventType: event.eventType,
    fromState: event.fromState ?? null,
    toState: event.toState,
    nodeId: event.nodeId ?? null,
    reason: event.reason ?? null,
    metadata: event.metadata ?? {},
    createdAt: event.createdAt,
  };
}

export function serializeSaga(saga) {
  return {
    sagaId: saga.sagaId,
    executionId: saga.workflowExecutionId,
    workflowId: String(saga.workflowId),
    status: saga.status,
    failureReason: saga.failureReason ?? null,
    compensationSummary: saga.compensationSummary ?? {
      requiredSteps: 0,
      completedSteps: 0,
      failedSteps: 0,
      pendingSteps: 0,
    },
    steps: (saga.steps ?? []).map((step) => ({
      stepId: step.stepId,
      action: step.action,
      label: step.label ?? '',
      status: step.status,
      compensatable: Boolean(step.compensatable),
      forwardResult: step.forwardResult ?? null,
      retryCount: step.retryCount ?? 0,
      error: step.error ?? null,
      compensation: serializeCompensation(step.compensation),
      startedAt: step.startedAt ?? null,
      completedAt: step.completedAt ?? null,
    })),
    startedAt: saga.startedAt,
    completedAt: saga.completedAt ?? null,
    createdAt: saga.createdAt,
    updatedAt: saga.updatedAt,
  };
}

import { TRACE_PROTOCOL_VERSION } from '../tracing/trace.constants.js';

export function createExecutionController({ getService, getTicketService }) {
  if (typeof getService !== 'function') {
    throw new TypeError('An execution service provider is required.');
  }

  return Object.freeze({
    async start(request, response) {
      const result = await getService().startExecution(request.tenantContext, request.body ?? {});
      if (!result.created) {
        response.setHeader('Idempotency-Replayed', 'true');
      }
      response.status(result.created ? 201 : 200).json({
        data: serializeExecution(result.execution),
      });
    },

    async list(request, response) {
      const result = await getService().listExecutionsPage(request.tenantContext, request.query);
      response.status(200).json({
        data: result.items.map(serializeExecution),
        pagination: result.pagination,
      });
    },

    async get(request, response) {
      const execution = await getService().getExecution(
        request.tenantContext,
        request.params.executionId,
      );
      response.status(200).json({ data: serializeExecution(execution) });
    },

    async nodes(request, response) {
      const nodes = await getService().listExecutionNodes(
        request.tenantContext,
        request.params.executionId,
      );
      response.status(200).json({ data: nodes.map(serializeNodeExecution) });
    },

    async history(request, response) {
      const events = await getService().listExecutionHistory(
        request.tenantContext,
        request.params.executionId,
      );
      response.status(200).json({ data: events.map(serializeExecutionEvent) });
    },

    async cancel(request, response) {
      const execution = await getService().cancelExecution(
        request.tenantContext,
        request.params.executionId,
      );
      response.status(200).json({ data: serializeExecution(execution) });
    },

    async saga(request, response) {
      const saga = await getService().getSagaForExecution(
        request.tenantContext,
        request.params.executionId,
      );
      response.status(200).json({ data: serializeSaga(saga) });
    },

    async traceTicket(request, response) {
      if (typeof getTicketService !== 'function') {
        throw new TypeError('A trace ticket service is required.');
      }
      await getService().getExecution(request.tenantContext, request.params.executionId);
      const ticket = getTicketService().issue({
        tenantId: request.auth.tenantId,
        keyId: request.auth.keyId,
        scopes: request.auth.scopes,
      });
      response.status(201).json({
        data: {
          ticket: ticket.ticket,
          expiresAt: ticket.expiresAt,
          expiresInMs: ticket.expiresInMs,
          protocolVersion: TRACE_PROTOCOL_VERSION,
        },
      });
    },
  });
}
