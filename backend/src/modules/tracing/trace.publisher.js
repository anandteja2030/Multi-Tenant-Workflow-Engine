import { randomUUID } from 'node:crypto';
import { TRACE_PROTOCOL_VERSION, TRACE_SERVER_EVENT_TYPES } from './trace.constants.js';

const ALLOWED_EVENT_TYPES = new Set(TRACE_SERVER_EVENT_TYPES);
const ALLOWED_DATA_KEYS = new Set([
  'attempt',
  'maxAttempts',
  'maxRetries',
  'delayMs',
  'durationMs',
  'retryCount',
  'failureCategory',
  'retryStatus',
  'dlqId',
  'dlqStatus',
  'resolutionType',
  'replayExecutionId',
  'replayExecutionStatus',
  'requiredSteps',
  'completedSteps',
  'failedSteps',
  'pendingSteps',
  'completedStepIds',
  'failedStepIds',
  'compensationStatus',
  'branch',
  'skipReason',
  'reason',
  'error',
  'snapshot',
  'scope',
  'intervalMs',
]);

function safeString(value, maxLength = 200) {
  if (typeof value !== 'string') return null;
  return value.length > maxLength ? `${value.slice(0, maxLength - 1)}…` : value;
}

export function sanitizeTraceError(error) {
  if (!error || typeof error !== 'object') return null;
  const code = safeString(error.code, 80);
  const message = safeString(error.message, 500);
  if (!code && !message) return null;
  return {
    ...(code ? { code } : {}),
    ...(message ? { message } : {}),
  };
}

export function sanitizeProgress(progress) {
  if (!progress || typeof progress !== 'object') return null;
  const read = (key, fallback = 0) =>
    Number.isFinite(progress[key]) ? Math.max(0, Math.trunc(progress[key])) : fallback;
  return {
    totalNodes: read('totalNodes'),
    completedNodes: read('completedNodes'),
    skippedNodes: read('skippedNodes'),
    failedNodes: read('failedNodes'),
    percent: Math.min(100, read('percent')),
  };
}

function sanitizeValue(value, depth = 0) {
  if (value === null) return null;
  if (typeof value === 'boolean') return value;
  if (typeof value === 'number') return Number.isFinite(value) ? value : null;
  if (typeof value === 'string') return safeString(value, 500);
  if (depth > 4) return null;
  if (Array.isArray(value)) {
    return value
      .slice(0, 100)
      .map((item) => sanitizeValue(item, depth + 1))
      .filter((item) => item !== null);
  }
  if (typeof value === 'object') {
    const result = {};
    for (const key of Object.keys(value)) {
      if (ALLOWED_DATA_KEYS.has(key)) {
        result[key] = sanitizeValue(value[key], depth + 1);
      }
    }
    return result;
  }
  return null;
}

function sanitizeData(data) {
  if (!data || typeof data !== 'object' || Array.isArray(data)) return undefined;
  const result = {};

  for (const key of Object.keys(data)) {
    if (!ALLOWED_DATA_KEYS.has(key) || data[key] === undefined) continue;
    if (key === 'error') {
      result.error = sanitizeTraceError(data.error);
    } else if (key === 'snapshot') {
      result.snapshot = sanitizeSnapshot(data.snapshot);
    } else {
      result[key] = sanitizeValue(data[key]);
    }
  }

  return Object.keys(result).length > 0 ? result : undefined;
}

function sanitizeNodeEvent(node) {
  if (!node || typeof node !== 'object') return null;
  return {
    nodeId: safeString(node.nodeId, 128),
    nodeType: safeString(node.nodeType, 40),
    status: safeString(node.status, 40),
    retryCount: Number.isInteger(node.retryCount) ? node.retryCount : 0,
    skipReason: safeString(node.skipReason, 120),
    error: sanitizeTraceError(node.error),
  };
}

function sanitizeSnapshot(snapshot) {
  if (!snapshot || typeof snapshot !== 'object') return null;
  const execution = snapshot.execution ?? {};
  const saga = snapshot.saga;
  return {
    execution: {
      executionId: safeString(execution.executionId, 128),
      status: safeString(execution.status, 40),
      currentNodeId: safeString(execution.currentNodeId, 128),
      error: sanitizeTraceError(execution.error),
      progress: sanitizeProgress(execution.progress),
      startedAt: execution.startedAt ?? null,
      completedAt: execution.completedAt ?? null,
    },
    nodes: Array.isArray(snapshot.nodes)
      ? snapshot.nodes.slice(0, 500).map(sanitizeNodeEvent).filter(Boolean)
      : [],
    saga: saga
      ? {
          status: safeString(saga.status, 40),
          compensationSummary: {
            requiredSteps: Number.isInteger(saga.compensationSummary?.requiredSteps)
              ? saga.compensationSummary.requiredSteps
              : 0,
            completedSteps: Number.isInteger(saga.compensationSummary?.completedSteps)
              ? saga.compensationSummary.completedSteps
              : 0,
            failedSteps: Number.isInteger(saga.compensationSummary?.failedSteps)
              ? saga.compensationSummary.failedSteps
              : 0,
            pendingSteps: Number.isInteger(saga.compensationSummary?.pendingSteps)
              ? saga.compensationSummary.pendingSteps
              : 0,
          },
          steps: Array.isArray(saga.steps)
            ? saga.steps.slice(0, 500).map((step) => ({
                stepId: safeString(step.stepId, 128),
                status: safeString(step.status, 40),
                compensatable: Boolean(step.compensatable),
                compensationStatus: safeString(step.compensation?.status, 40),
                compensationAttempts: Number.isInteger(step.compensation?.attempts)
                  ? step.compensation.attempts
                  : 0,
              }))
            : [],
        }
      : null,
  };
}

export function buildTraceEnvelope({
  type,
  executionId = null,
  nodeId = null,
  status = null,
  progress = null,
  data,
  now = () => new Date(),
}) {
  if (!ALLOWED_EVENT_TYPES.has(type)) {
    throw new TypeError(`Unsupported trace event type: ${String(type)}.`);
  }

  const timestampValue = now();
  const timestamp =
    timestampValue instanceof Date ? timestampValue : new Date(timestampValue);
  const envelope = {
    protocolVersion: TRACE_PROTOCOL_VERSION,
    eventId: randomUUID(),
    type,
    timestamp: timestamp.toISOString(),
    executionId: executionId ?? null,
  };

  if (nodeId) envelope.nodeId = safeString(nodeId, 128);
  if (status) envelope.status = safeString(status, 40);

  const safeProgress = sanitizeProgress(progress);
  if (safeProgress) envelope.progress = safeProgress;

  const safeData = sanitizeData(data);
  if (safeData) envelope.data = safeData;

  return envelope;
}

/**
 * In-process event hub for live execution tracing. Listeners are indexed by
 * tenant ID and execution ID, so events are never broadcast across tenants or
 * across unrelated executions. Delivery is best effort; MongoDB remains the
 * durable source of truth.
 */
export function createTracePublisher({ logger, now = () => new Date() } = {}) {
  const tenants = new Map();
  let subscriptionCount = 0;

  return Object.freeze({
    subscribe(tenantId, executionId, listener) {
      if (typeof tenantId !== 'string' || tenantId.length === 0) {
        throw new TypeError('A tenant ID is required.');
      }
      if (typeof executionId !== 'string' || executionId.length === 0) {
        throw new TypeError('An execution ID is required.');
      }
      if (typeof listener !== 'function') {
        throw new TypeError('A trace listener is required.');
      }

      let byExecution = tenants.get(tenantId);
      if (!byExecution) {
        byExecution = new Map();
        tenants.set(tenantId, byExecution);
      }
      let listeners = byExecution.get(executionId);
      if (!listeners) {
        listeners = new Set();
        byExecution.set(executionId, listeners);
      }
      listeners.add(listener);
      subscriptionCount += 1;

      let active = true;
      return () => {
        if (!active) return;
        active = false;
        subscriptionCount -= 1;
        const currentExecution = tenants.get(tenantId)?.get(executionId);
        if (!currentExecution) return;
        currentExecution.delete(listener);
        if (currentExecution.size === 0) {
          tenants.get(tenantId)?.delete(executionId);
        }
        if (tenants.get(tenantId)?.size === 0) {
          tenants.delete(tenantId);
        }
      };
    },

    publish({ tenantId, executionId, type, nodeId, status, progress, data }) {
      const listeners = tenants.get(tenantId)?.get(executionId);
      if (!listeners || listeners.size === 0) return 0;

      let envelope;
      try {
        envelope = buildTraceEnvelope({ type, executionId, nodeId, status, progress, data, now });
      } catch (error) {
        logger?.warn?.(
          { errorName: error?.name, eventType: type },
          'Trace event was not published',
        );
        return 0;
      }

      let delivered = 0;
      for (const listener of [...listeners]) {
        try {
          listener(envelope);
          delivered += 1;
        } catch (error) {
          logger?.warn?.(
            { errorName: error?.name, eventType: type },
            'Trace listener failed',
          );
        }
      }
      return delivered;
    },

    subscriberCount() {
      return subscriptionCount;
    },

    clear() {
      tenants.clear();
      subscriptionCount = 0;
    },
  });
}
