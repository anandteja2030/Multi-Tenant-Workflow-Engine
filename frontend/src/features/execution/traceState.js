export const TRACE_PROTOCOL_VERSION = 'v1';

export const NODE_TRACE_LABELS = Object.freeze({
  PENDING: 'Pending',
  RUNNING: 'Running',
  RETRY_SCHEDULED: 'Retry scheduled',
  COMPLETED: 'Completed',
  FAILED: 'Failed',
  SKIPPED: 'Skipped',
  COMPENSATING: 'Compensating',
  UNCERTAIN: 'Uncertain',
});

const TERMINAL_STATUSES = new Set(['COMPLETED', 'FAILED', 'COMPENSATED', 'CANCELLED']);
const MAX_EVENTS = 100;
const MAX_SEEN_EVENT_IDS = 1000;

export function createInitialTraceState() {
  return {
    connectionStatus: 'idle',
    executionId: null,
    executionStatus: null,
    nodeStatuses: {},
    progress: null,
    error: null,
    subscriptionError: null,
    connectionError: null,
    compensation: {
      status: null,
      requiredSteps: 0,
      completedSteps: 0,
      failedSteps: 0,
      pendingSteps: 0,
      stepStates: {},
    },
    events: [],
    seenEventIds: {},
    durableHistory: [],
    retry: {
      nodeId: null,
      attempt: null,
      maxAttempts: null,
      delayMs: null,
      failureCategory: null,
      status: null,
    },
    lastDeadLetter: null,
    lastHeartbeatAt: null,
    lastReconciledAt: null,
  };
}

function safeError(error) {
  if (!error || typeof error !== 'object') return null;
  return {
    ...(typeof error.code === 'string' ? { code: error.code } : {}),
    ...(typeof error.message === 'string' ? { message: error.message } : {}),
  };
}

function safeProgress(progress) {
  if (!progress || typeof progress !== 'object') return null;
  return {
    totalNodes: Number.isFinite(progress.totalNodes) ? progress.totalNodes : 0,
    completedNodes: Number.isFinite(progress.completedNodes) ? progress.completedNodes : 0,
    skippedNodes: Number.isFinite(progress.skippedNodes) ? progress.skippedNodes : 0,
    failedNodes: Number.isFinite(progress.failedNodes) ? progress.failedNodes : 0,
    percent: Number.isFinite(progress.percent) ? progress.percent : 0,
  };
}

function rememberEvent(state, event) {
  const seenEventIds = { ...state.seenEventIds, [event.eventId]: true };
  const keys = Object.keys(seenEventIds);
  if (keys.length > MAX_SEEN_EVENT_IDS) {
    for (const key of keys.slice(0, keys.length - MAX_SEEN_EVENT_IDS)) {
      delete seenEventIds[key];
    }
  }

  const keepInLog = event.type !== 'HEARTBEAT' && event.type !== 'SUBSCRIPTION_ACCEPTED';
  const events = keepInLog
    ? [
        ...state.events,
        {
          eventId: event.eventId,
          type: event.type,
          executionId: event.executionId ?? null,
          nodeId: event.nodeId ?? null,
          status: event.status ?? null,
          timestamp: event.timestamp ?? null,
          error: safeError(event.data?.error),
          skipReason: typeof event.data?.skipReason === 'string' ? event.data.skipReason : null,
          failureCategory:
            typeof event.data?.failureCategory === 'string' ? event.data.failureCategory : null,
          dlqId: typeof event.data?.dlqId === 'string' ? event.data.dlqId : null,
          dlqStatus: typeof event.data?.dlqStatus === 'string' ? event.data.dlqStatus : null,
        },
      ].slice(-MAX_EVENTS)
    : state.events;

  return { seenEventIds, events };
}

function applySnapshotState(state, snapshot) {
  if (!snapshot || typeof snapshot !== 'object') return state;
  const execution = snapshot.execution ?? {};
  const nodeStatuses = { ...state.nodeStatuses };
  for (const node of snapshot.nodes ?? []) {
    if (node && typeof node.nodeId === 'string') {
      nodeStatuses[node.nodeId] = node.status ?? 'PENDING';
    }
  }

  const saga = snapshot.saga;
  const stepStates = { ...state.compensation.stepStates };
  let compensation = { ...state.compensation };

  if (saga) {
    compensation = {
      ...compensation,
      status: saga.status ?? compensation.status,
      requiredSteps: saga.compensationSummary?.requiredSteps ?? 0,
      completedSteps: saga.compensationSummary?.completedSteps ?? 0,
      failedSteps: saga.compensationSummary?.failedSteps ?? 0,
      pendingSteps: saga.compensationSummary?.pendingSteps ?? 0,
    };
    for (const step of saga.steps ?? []) {
      if (!step?.stepId) continue;
      const compensationStatus = step.compensationStatus ?? 'NOT_REQUIRED';
      stepStates[step.stepId] = compensationStatus;
      if (
        saga.status === 'COMPENSATING' &&
        compensationStatus === 'RUNNING' &&
        nodeStatuses[step.stepId] === 'COMPLETED'
      ) {
        nodeStatuses[step.stepId] = 'COMPENSATING';
      }
    }
  }

  return {
    ...state,
    executionStatus: execution.status ?? state.executionStatus,
    progress: safeProgress(execution.progress) ?? state.progress,
    error: safeError(execution.error) ?? (execution.error === null ? null : state.error),
    nodeStatuses,
    compensation: { ...compensation, stepStates },
  };
}

export function applyTraceEvent(state, event) {
  if (
    !event ||
    typeof event !== 'object' ||
    event.protocolVersion !== TRACE_PROTOCOL_VERSION ||
    typeof event.eventId !== 'string' ||
    event.eventId.length === 0
  ) {
    return state;
  }

  if (state.seenEventIds[event.eventId]) {
    return state;
  }

  const recorded = rememberEvent(state, event);
  let next = { ...state, ...recorded, lastHeartbeatAt: state.lastHeartbeatAt };

  if (event.type === 'HEARTBEAT') {
    next.lastHeartbeatAt = event.timestamp ?? new Date().toISOString();
    return next;
  }

  if (event.type === 'SUBSCRIPTION_ACCEPTED') {
    next = applySnapshotState(next, event.data?.snapshot);
    next.executionId = event.executionId ?? next.executionId;
    next.subscriptionError = null;
    return next;
  }

  if (event.type === 'SUBSCRIPTION_REJECTED') {
    next.subscriptionError = safeError(event.data?.error) ?? {
      code: 'SUBSCRIPTION_REJECTED',
      message: 'The subscription was rejected.',
    };
    return next;
  }

  if (event.type === 'CONNECTION_ERROR') {
    next.connectionError = safeError(event.data?.error) ?? {
      code: 'CONNECTION_ERROR',
      message: 'The trace connection reported an error.',
    };
    return next;
  }

  if (event.type === 'SUBSCRIPTION_REMOVED') {
    return next;
  }

  if (event.progress) {
    next.progress = safeProgress(event.progress) ?? next.progress;
  }

  switch (event.type) {
    case 'EXECUTION_STARTED':
      next.executionStatus = event.status ?? 'RUNNING';
      next.error = null;
      break;
    case 'NODE_STARTED':
      if (event.nodeId) next.nodeStatuses = { ...next.nodeStatuses, [event.nodeId]: 'RUNNING' };
      break;
    case 'NODE_COMPLETED':
      if (event.nodeId) {
        next.nodeStatuses = { ...next.nodeStatuses, [event.nodeId]: 'COMPLETED' };
      }
      break;
    case 'NODE_FAILED':
      if (event.nodeId) {
        next.nodeStatuses = {
          ...next.nodeStatuses,
          [event.nodeId]: event.status === 'UNCERTAIN' ? 'UNCERTAIN' : 'FAILED',
        };
      }
      next.error =
        safeError(event.data?.error) ??
        (event.nodeId ? { message: 'The node failed.' } : next.error);
      break;
    case 'NODE_SKIPPED':
      if (event.nodeId) next.nodeStatuses = { ...next.nodeStatuses, [event.nodeId]: 'SKIPPED' };
      break;
    case 'NODE_PROGRESS_UPDATED':
      if (event.nodeId && event.status) {
        next.nodeStatuses = { ...next.nodeStatuses, [event.nodeId]: event.status };
      }
      break;
    case 'RETRY_SCHEDULED':
      if (event.nodeId) {
        next.nodeStatuses = { ...next.nodeStatuses, [event.nodeId]: 'RETRY_SCHEDULED' };
      }
      next.retry = {
        ...next.retry,
        nodeId: event.nodeId ?? next.retry.nodeId,
        attempt: event.data?.attempt ?? next.retry.attempt,
        maxAttempts: event.data?.maxAttempts ?? next.retry.maxAttempts,
        delayMs: event.data?.delayMs ?? next.retry.delayMs,
        failureCategory: event.data?.failureCategory ?? next.retry.failureCategory,
        status: 'PENDING',
      };
      if (event.status === 'RETRY_SCHEDULED') next.executionStatus = 'WAITING';
      break;
    case 'RETRY_STARTED':
      if (event.nodeId) next.nodeStatuses = { ...next.nodeStatuses, [event.nodeId]: 'RUNNING' };
      next.retry = {
        ...next.retry,
        nodeId: event.nodeId ?? next.retry.nodeId,
        attempt: event.data?.attempt ?? next.retry.attempt,
        maxAttempts: event.data?.maxAttempts ?? next.retry.maxAttempts,
        failureCategory: event.data?.failureCategory ?? next.retry.failureCategory,
        status: 'RUNNING',
      };
      if (next.executionStatus === 'WAITING') next.executionStatus = 'RUNNING';
      break;
    case 'RETRY_COMPLETED':
      next.retry = { ...next.retry, status: 'COMPLETED' };
      break;
    case 'RETRY_EXHAUSTED':
      next.retry = { ...next.retry, status: 'EXHAUSTED' };
      break;
    case 'DLQ_ITEM_CREATED':
      next.lastDeadLetter = {
        dlqId: typeof event.data?.dlqId === 'string' ? event.data.dlqId : null,
        nodeId: event.nodeId ?? null,
        status: typeof event.data?.dlqStatus === 'string' ? event.data.dlqStatus : 'OPEN',
        failureCategory:
          typeof event.data?.failureCategory === 'string' ? event.data.failureCategory : null,
        error: safeError(event.data?.error),
        timestamp: event.timestamp ?? null,
      };
      break;
    case 'DLQ_ITEM_REPLAYED':
    case 'DLQ_ITEM_RESOLVED':
      next.lastDeadLetter = {
        ...(next.lastDeadLetter ?? { dlqId: null, nodeId: event.nodeId ?? null }),
        dlqId: typeof event.data?.dlqId === 'string' ? event.data.dlqId : next.lastDeadLetter?.dlqId,
        status: typeof event.data?.dlqStatus === 'string' ? event.data.dlqStatus : 'RESOLVED',
        resolutionType:
          typeof event.data?.resolutionType === 'string'
            ? event.data.resolutionType
            : next.lastDeadLetter?.resolutionType ?? null,
        replayExecutionId:
          typeof event.data?.replayExecutionId === 'string'
            ? event.data.replayExecutionId
            : next.lastDeadLetter?.replayExecutionId ?? null,
        timestamp: event.timestamp ?? next.lastDeadLetter?.timestamp ?? null,
      };
      break;
    case 'SAGA_COMPENSATION_STARTED':
      next.executionStatus = event.status ?? 'COMPENSATING';
      next.compensation = {
        ...next.compensation,
        status: event.data?.compensationStatus ?? 'RUNNING',
        requiredSteps: event.data?.requiredSteps ?? next.compensation.requiredSteps,
      };
      break;
    case 'COMPENSATION_STARTED':
      if (event.nodeId) {
        next.nodeStatuses = { ...next.nodeStatuses, [event.nodeId]: 'COMPENSATING' };
        next.compensation = {
          ...next.compensation,
          status: 'RUNNING',
          stepStates: { ...next.compensation.stepStates, [event.nodeId]: 'RUNNING' },
        };
      }
      break;
    case 'COMPENSATION_COMPLETED': {
      const completedSteps =
        event.data?.completedSteps ?? next.compensation.completedSteps + 1;
      next.nodeStatuses = event.nodeId
        ? { ...next.nodeStatuses, [event.nodeId]: 'COMPLETED' }
        : next.nodeStatuses;
      next.compensation = {
        ...next.compensation,
        status: next.compensation.status === 'FAILED' ? 'FAILED' : 'RUNNING',
        completedSteps,
        stepStates: event.nodeId
          ? { ...next.compensation.stepStates, [event.nodeId]: 'COMPLETED' }
          : next.compensation.stepStates,
      };
      break;
    }
    case 'COMPENSATION_FAILED': {
      const finalFailure =
        event.data?.compensationStatus === 'FAILED' ||
        event.data?.compensationStatus === 'UNCERTAIN';
      next.nodeStatuses = event.nodeId
        ? {
            ...next.nodeStatuses,
            [event.nodeId]: finalFailure ? 'FAILED' : 'COMPENSATING',
          }
        : next.nodeStatuses;
      next.compensation = {
        ...next.compensation,
        failedSteps: finalFailure ? next.compensation.failedSteps + 1 : next.compensation.failedSteps,
        stepStates: event.nodeId
          ? {
              ...next.compensation.stepStates,
              [event.nodeId]: event.data?.compensationStatus ?? 'FAILED',
            }
          : next.compensation.stepStates,
      };
      break;
    }
    case 'EXECUTION_COMPLETED':
      next.executionStatus = event.status ?? 'COMPLETED';
      next.error = safeError(event.data?.error) ?? next.error;
      if (event.data?.compensationStatus) {
        next.compensation = { ...next.compensation, status: event.data.compensationStatus };
      }
      break;
    case 'EXECUTION_FAILED':
      next.executionStatus = event.status ?? 'FAILED';
      next.error = safeError(event.data?.error) ?? next.error;
      if (event.data?.compensationStatus) {
        next.compensation = { ...next.compensation, status: event.data.compensationStatus };
      }
      break;
    case 'EXECUTION_CANCELLED':
      next.executionStatus = event.status ?? 'CANCELLED';
      break;
    default:
      break;
  }

  return next;
}

export function reconcileDurableState(state, durable) {
  const execution = durable.execution ?? {};
  const nodes = durable.nodes ?? [];
  const history = durable.history ?? [];
  const saga = durable.saga ?? null;

  const nodeStatuses = {};
  for (const node of nodes) {
    if (node?.nodeId) nodeStatuses[node.nodeId] = node.status ?? 'PENDING';
  }

  const stepStates = {};
  let compensation = {
    status: null,
    requiredSteps: 0,
    completedSteps: 0,
    failedSteps: 0,
    pendingSteps: 0,
    stepStates,
  };

  if (saga) {
    compensation = {
      status: saga.status ?? null,
      requiredSteps: saga.compensationSummary?.requiredSteps ?? 0,
      completedSteps: saga.compensationSummary?.completedSteps ?? 0,
      failedSteps: saga.compensationSummary?.failedSteps ?? 0,
      pendingSteps: saga.compensationSummary?.pendingSteps ?? 0,
      stepStates,
    };
    for (const step of saga.steps ?? []) {
      if (!step?.stepId) continue;
      stepStates[step.stepId] = step.compensation?.status ?? 'NOT_REQUIRED';
      if (saga.status === 'COMPENSATING' && step.compensation?.status === 'RUNNING') {
        nodeStatuses[step.stepId] = 'COMPENSATING';
      }
    }
  }

  return {
    ...state,
    executionStatus: execution.status ?? state.executionStatus,
    progress: safeProgress(execution.progress) ?? state.progress,
    error: safeError(execution.error),
    nodeStatuses,
    compensation,
    durableHistory: history.slice(-100).map((item) => ({
      eventType: item.eventType ?? 'STATE_TRANSITION',
      fromState: item.fromState ?? null,
      toState: item.toState ?? null,
      nodeId: item.nodeId ?? null,
      reason: item.reason ?? null,
      createdAt: item.createdAt ?? null,
    })),
    lastReconciledAt: new Date().toISOString(),
  };
}

export function isTerminalExecutionStatus(status) {
  return TERMINAL_STATUSES.has(status);
}
