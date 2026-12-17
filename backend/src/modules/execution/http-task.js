import { NodeExecutionError } from './execution.errors.js';
import {
  assertAllowedKeys,
  isPlainObject,
  parseIntegerSetting,
  validateBody,
  validateHeaders,
  validateHttpUrl,
} from './safe-config.js';

const ALLOWED_METHODS = Object.freeze(['GET', 'POST', 'PUT', 'PATCH', 'DELETE']);
const ALLOWED_HTTP_KEYS = Object.freeze([
  'url',
  'method',
  'headers',
  'body',
  'timeoutMs',
  'maxRetries',
  'retryBackoffMs',
  'idempotencyKey',
  'compensation',
]);
const RETRYABLE_STATUSES = new Set([429]);

function defaultSleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function withRetryCount(error, attempt) {
  error.retryCount = Math.max(0, attempt - 1);
  return error;
}

export function parseHttpRequestConfig(config, options = {}) {
  if (!isPlainObject(config)) {
    throw new NodeExecutionError('INVALID_TASK_CONFIG', 'HTTP task configuration must be an object.');
  }

  assertAllowedKeys(config, ALLOWED_HTTP_KEYS, 'HTTP task configuration');

  const url = validateHttpUrl(config.url);
  const method =
    typeof config.method === 'string' && config.method.trim() !== ''
      ? config.method.trim().toUpperCase()
      : 'POST';

  if (!ALLOWED_METHODS.includes(method)) {
    throw new NodeExecutionError(
      'INVALID_TASK_CONFIG',
      `HTTP method must be one of: ${ALLOWED_METHODS.join(', ')}.`,
    );
  }

  const headers = validateHeaders(config.headers);
  const { body, bodyIsJson } = validateBody(config.body);

  if (body !== null && method === 'GET') {
    throw new NodeExecutionError('INVALID_TASK_CONFIG', 'A GET request cannot include a body.');
  }

  const defaultTimeoutMs = options.defaultTimeoutMs ?? 5000;
  const defaultMaxRetries = options.defaultMaxRetries ?? 0;
  const defaultRetryBackoffMs = options.defaultRetryBackoffMs ?? 50;
  const timeoutMs = parseIntegerSetting(config.timeoutMs, {
    label: 'timeoutMs',
    min: 100,
    max: 30_000,
    fallback: defaultTimeoutMs,
  });
  const maxRetries = parseIntegerSetting(config.maxRetries, {
    label: 'maxRetries',
    min: 0,
    max: Math.min(3, options.maxRetriesCap ?? 3),
    fallback: defaultMaxRetries,
  });
  const retryBackoffMs = parseIntegerSetting(config.retryBackoffMs, {
    label: 'retryBackoffMs',
    min: 0,
    max: 5000,
    fallback: defaultRetryBackoffMs,
  });

  let idempotencyKey = null;
  if (config.idempotencyKey !== undefined && config.idempotencyKey !== null) {
    if (
      typeof config.idempotencyKey !== 'string' ||
      !/^[A-Za-z0-9._:-]{1,128}$/.test(config.idempotencyKey.trim())
    ) {
      throw new NodeExecutionError(
        'INVALID_TASK_CONFIG',
        'idempotencyKey must contain only letters, numbers, dots, underscores, colons, and hyphens.',
      );
    }
    idempotencyKey = config.idempotencyKey.trim();
  }

  return Object.freeze({
    url,
    method,
    headers,
    body,
    bodyIsJson,
    timeoutMs,
    maxRetries,
    retryBackoffMs,
    idempotencyKey,
  });
}

function hasHeader(headers, name) {
  const target = name.toLowerCase();
  return Object.keys(headers).some((key) => key.toLowerCase() === target);
}

/**
 * Performs an HTTP request with bounded retries and a hard timeout per attempt.
 * Response bodies, headers, URLs, and request payloads are never returned in
 * outputs or errors. Idempotency-Key is sent on every attempt.
 */
export async function performHttpRequest(config, options = {}) {
  const fetchImpl = options.fetchImpl ?? globalThis.fetch;
  const sleep = options.sleep ?? defaultSleep;
  const now = options.now ?? (() => Date.now());
  const deadlineAt = options.deadlineAt ?? null;
  const idempotencyKey = options.idempotencyKey ?? config.idempotencyKey ?? null;
  const defaultTimeoutMs = options.defaultTimeoutMs ?? config.timeoutMs;

  if (typeof fetchImpl !== 'function') {
    throw new NodeExecutionError('HTTP_TASK_UNAVAILABLE', 'HTTP requests are not available.');
  }

  const headers = { ...config.headers };
  if (idempotencyKey && !hasHeader(headers, 'idempotency-key')) {
    headers['Idempotency-Key'] = idempotencyKey;
  }
  if (config.body !== null && config.bodyIsJson && !hasHeader(headers, 'content-type')) {
    headers['Content-Type'] = 'application/json';
  }

  const body =
    config.body === null
      ? undefined
      : config.bodyIsJson
        ? JSON.stringify(config.body)
        : config.body;
  const maxRetries = Math.max(0, config.maxRetries ?? 0);
  let lastError = null;

  for (let attempt = 1; attempt <= maxRetries + 1; attempt += 1) {
    if (attempt > 1) {
      try {
        options.onRetry?.({ phase: 'started', attempt, maxRetries });
      } catch {
        // Tracing must never break task execution.
      }
    }
    const startedAt = now();
    if (deadlineAt !== null && startedAt >= deadlineAt) {
      throw new NodeExecutionError('EXECUTION_TIMEOUT', 'Execution timeout reached.');
    }

    let timeoutMs = Math.min(config.timeoutMs ?? defaultTimeoutMs, 30_000);
    if (deadlineAt !== null) {
      timeoutMs = Math.min(timeoutMs, deadlineAt - startedAt);
      if (timeoutMs <= 0) {
        throw new NodeExecutionError('EXECUTION_TIMEOUT', 'Execution timeout reached.');
      }
    }

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    timer.unref?.();

    try {
      const response = await fetchImpl(config.url, {
        method: config.method,
        headers,
        body,
        signal: controller.signal,
        redirect: 'manual',
      });

      const durationMs = Math.max(0, now() - startedAt);
      try {
        await response.body?.cancel?.();
      } catch {
        // The response body is never read. Canceling is best effort.
      }

      if (response.status >= 200 && response.status <= 299) {
        return {
          statusCode: response.status,
          durationMs,
          attempts: attempt,
          retryCount: attempt - 1,
        };
      }

      const retryable = RETRYABLE_STATUSES.has(response.status) || response.status >= 500;
      lastError = new NodeExecutionError(
        'HTTP_TASK_FAILED',
        `HTTP task failed with status ${response.status}.`,
        { retryable },
      );

      if (!retryable || attempt > maxRetries) {
        throw withRetryCount(lastError, attempt);
      }
    } catch (error) {
      if (error instanceof NodeExecutionError && !error.retryable) {
        throw withRetryCount(error, attempt);
      }

      if (error instanceof NodeExecutionError && attempt > maxRetries) {
        throw withRetryCount(error, attempt);
      }

      if (!(error instanceof NodeExecutionError)) {
        if (controller.signal.aborted) {
          lastError = new NodeExecutionError('HTTP_TASK_TIMEOUT', 'HTTP task timed out.', {
            retryable: true,
          });
        } else {
          lastError = new NodeExecutionError(
            'HTTP_TASK_NETWORK_ERROR',
            'HTTP task failed because the network request could not be completed.',
            { retryable: true },
          );
        }

        if (attempt > maxRetries) {
          throw withRetryCount(lastError, attempt);
        }
      }

      if (lastError && typeof lastError.retryable === 'boolean' && !lastError.retryable) {
        throw withRetryCount(lastError, attempt);
      }
    } finally {
      clearTimeout(timer);
    }

    if (attempt <= maxRetries) {
      const backoffMs = Math.min(
        (config.retryBackoffMs ?? 50) * 2 ** (attempt - 1),
        5000,
      );
      if (deadlineAt !== null && now() + backoffMs >= deadlineAt) {
        throw new NodeExecutionError('EXECUTION_TIMEOUT', 'Execution timeout reached.');
      }
      try {
        options.onRetry?.({
          phase: 'scheduled',
          attempt: attempt + 1,
          maxRetries,
          delayMs: backoffMs,
        });
      } catch {
        // Tracing must never break task execution.
      }
      if (backoffMs > 0) {
        await sleep(backoffMs);
      }
    }
  }

  throw (
    lastError ??
    new NodeExecutionError('HTTP_TASK_FAILED', 'HTTP task could not be completed.')
  );
}
