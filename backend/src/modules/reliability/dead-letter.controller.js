function serializeAttempt(attempt) {
  return {
    attempt: attempt.attempt,
    status: attempt.status,
    failureCategory: attempt.failureCategory ?? null,
    error: attempt.error ?? null,
    retryAfterMs: attempt.retryAfterMs ?? null,
    startedAt: attempt.startedAt,
    completedAt: attempt.completedAt,
    durationMs: attempt.durationMs ?? 0,
  };
}

function serializePolicy(policy) {
  return {
    maxAttempts: policy.maxAttempts,
    initialDelayMs: policy.initialDelayMs,
    maxDelayMs: policy.maxDelayMs,
    backoffMultiplier: policy.backoffMultiplier,
    jitterRatio: policy.jitterRatio,
    maxTotalRetryDurationMs: policy.maxTotalRetryDurationMs,
    retryableStatusCodes: policy.retryableStatusCodes ?? [],
    retryableNetworkErrorCategories: policy.retryableNetworkErrorCategories ?? [],
    nonRetryableCategories: policy.nonRetryableCategories ?? [],
  };
}

function serializeResolution(resolution) {
  if (!resolution) return null;
  return {
    type: resolution.type,
    replayExecutionId: resolution.replayExecutionId ?? null,
    replayStatus: resolution.replayStatus ?? null,
    note: resolution.note ?? null,
    startedAt: resolution.startedAt ?? null,
    resolvedAt: resolution.resolvedAt ?? null,
    resolvedByKeyId: resolution.resolvedByKeyId ?? null,
  };
}

export function serializeDeadLetter(record) {
  return {
    dlqId: record.dlqId,
    executionId: record.executionId,
    workflowId: String(record.workflowId),
    nodeId: record.nodeId,
    failureCategory: record.failureCategory,
    error: record.error,
    attemptHistory: (record.attemptHistory ?? []).map(serializeAttempt),
    retryPolicy: serializePolicy(record.retryPolicy),
    status: record.status,
    lastAttemptAt: record.lastAttemptAt,
    resolution: serializeResolution(record.resolution),
    createdAt: record.createdAt,
    updatedAt: record.updatedAt,
  };
}

function serializeExecutionForReplay(execution) {
  return {
    executionId: execution.executionId,
    workflowId: String(execution.workflowId),
    status: execution.status,
    currentNodeId: execution.currentNodeId ?? null,
    replayOfExecutionId: execution.replayOfExecutionId ?? null,
    progress: execution.progress,
    retry: execution.retry,
    error: execution.error ?? null,
    startedAt: execution.startedAt ?? null,
    completedAt: execution.completedAt ?? null,
  };
}

export function createDeadLetterController({ getService }) {
  if (typeof getService !== 'function') {
    throw new TypeError('A dead-letter service provider is required.');
  }

  return Object.freeze({
    async list(request, response) {
      const result = await getService().listDeadLettersPage(
        request.tenantContext,
        request.query,
      );
      response.status(200).json({
        data: result.items.map(serializeDeadLetter),
        pagination: result.pagination,
      });
    },

    async get(request, response) {
      const record = await getService().getDeadLetter(
        request.tenantContext,
        request.params.dlqId,
      );
      response.status(200).json({ data: serializeDeadLetter(record) });
    },

    async attempts(request, response) {
      const result = await getService().listDeadLetterAttempts(
        request.tenantContext,
        request.params.dlqId,
      );
      response.status(200).json({
        data: {
          dlqId: result.dlqId,
          attempts: result.attempts.map(serializeAttempt),
          retryPolicy: serializePolicy(result.retryPolicy),
        },
      });
    },

    async replay(request, response) {
      const result = await getService().replayDeadLetter(
        request.tenantContext,
        request.params.dlqId,
        request.body ?? {},
        { keyId: request.auth?.keyId ?? null },
      );
      if (!result.created) {
        response.setHeader('Idempotency-Replayed', 'true');
      }
      response.status(result.created ? 201 : 200).json({
        data: {
          deadLetter: serializeDeadLetter(result.deadLetter),
          execution: serializeExecutionForReplay(result.execution),
        },
      });
    },

    async resolve(request, response) {
      const record = await getService().resolveDeadLetter(
        request.tenantContext,
        request.params.dlqId,
        request.body ?? {},
        { keyId: request.auth?.keyId ?? null },
      );
      response.status(200).json({ data: serializeDeadLetter(record) });
    },
  });
}
