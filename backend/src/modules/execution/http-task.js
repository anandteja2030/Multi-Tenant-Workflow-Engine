import { lookup as dnsLookup } from 'node:dns/promises';
import { NodeExecutionError } from './execution.errors.js';
import { parseRetryAfterHeader, parseRetryPolicy } from './retry.policy.js';
import {
  assertAllowedKeys,
  isBlockedHostname,
  isBlockedIpAddress,
  isPlainObject,
  isPrivateNetworkAllowed,
  normalizeIpAddress,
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
  'retryPolicy',
  'idempotencyKey',
  'compensation',
]);

const CONNECTION_RESET_CODES = new Set([
  'ECONNRESET',
  'EPIPE',
  'ECONNABORTED',
  'UND_ERR_SOCKET',
  'UND_ERR_CLOSED',
]);
const CONNECTION_TIMEOUT_CODES = new Set([
  'ETIMEDOUT',
  'ESOCKETTIMEDOUT',
  'UND_ERR_CONNECT_TIMEOUT',
  'UND_ERR_HEADERS_TIMEOUT',
  'UND_ERR_BODY_TIMEOUT',
]);
const DNS_FAILURE_CODES = new Set(['ENOTFOUND', 'EAI_AGAIN']);

function networkCategoryFromError(error) {
  const code =
    typeof error?.cause?.code === 'string'
      ? error.cause.code
      : typeof error?.code === 'string'
        ? error.code
        : '';
  if (CONNECTION_RESET_CODES.has(code)) return 'CONNECTION_RESET';
  if (CONNECTION_TIMEOUT_CODES.has(code)) return 'CONNECTION_TIMEOUT';
  if (DNS_FAILURE_CODES.has(code)) return 'DNS_FAILURE';
  return 'NETWORK_UNREACHABLE';
}

function httpError(code, message, metadata = {}) {
  const error = new NodeExecutionError(code, message);
  Object.assign(error, metadata);
  return error;
}

export function parseHttpRequestConfig(config, options = {}) {
  if (!isPlainObject(config)) {
    throw new NodeExecutionError('INVALID_TASK_CONFIG', 'HTTP task configuration must be an object.');
  }

  assertAllowedKeys(config, ALLOWED_HTTP_KEYS, 'HTTP task configuration');

  const url = validateHttpUrl(config.url, {
    allowPrivateNetwork: isPrivateNetworkAllowed(options),
  });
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
  const timeoutMs = parseIntegerSetting(config.timeoutMs, {
    label: 'timeoutMs',
    min: 100,
    max: 30_000,
    fallback: defaultTimeoutMs,
  });
  const retryPolicy = parseRetryPolicy(config.retryPolicy, {
    legacyMaxRetries: config.maxRetries,
    legacyRetryBackoffMs: config.retryBackoffMs,
    defaultMaxRetries: options.defaultMaxRetries ?? 0,
    defaultRetryBackoffMs: options.defaultRetryBackoffMs ?? 50,
    maxRetriesCap: options.maxRetriesCap ?? 3,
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
    maxRetries: retryPolicy.maxAttempts - 1,
    retryBackoffMs: retryPolicy.initialDelayMs,
    retryPolicy,
    idempotencyKey,
  });
}

function hasHeader(headers, name) {
  const target = name.toLowerCase();
  return Object.keys(headers).some((key) => key.toLowerCase() === target);
}

/**
 * Blocks loopback, private, link-local, reserved, and cloud metadata
 * destinations when private-network egress is not explicitly allowed. DNS
 * names are resolved before each request; redirects are never followed.
 */
async function assertDestinationAllowed(rawUrl, { allowPrivateNetwork, lookupImpl }) {
  if (allowPrivateNetwork) return;

  const url = new URL(rawUrl);
  const hostname = url.hostname.toLowerCase().replace(/^\[|\]$/g, '').replace(/\.$/, '');

  if (isBlockedHostname(hostname)) {
    throw new NodeExecutionError('INVALID_TASK_CONFIG', 'The task URL host is not allowed.');
  }

  const literal = normalizeIpAddress(hostname);
  if (literal) {
    if (isBlockedIpAddress(literal.address)) {
      throw new NodeExecutionError(
        'HTTP_TASK_BLOCKED',
        'The task URL host is not allowed in this environment.',
      );
    }
    return;
  }

  const records = await lookupImpl(hostname, { all: true, verbatim: true });
  const addresses = Array.isArray(records) ? records : [records];
  for (const record of addresses) {
    const address = typeof record === 'string' ? record : record?.address;
    const normalized = normalizeIpAddress(address);
    if (!normalized || isBlockedIpAddress(normalized.address)) {
      throw new NodeExecutionError(
        'HTTP_TASK_BLOCKED',
        'The task URL host is not allowed in this environment.',
      );
    }
  }
}

/**
 * Performs one HTTP request attempt with a hard timeout. Retry policy,
 * classification, backoff, and durable scheduling are handled by the execution
 * engine so every attempt is persisted before the next attempt starts.
 * Response bodies, headers, URLs, and request payloads are never returned in
 * outputs or errors. Idempotency-Key is sent on every attempt.
 */
export async function performHttpRequest(config, options = {}) {
  const fetchImpl = options.fetchImpl ?? globalThis.fetch;
  const now = options.now ?? (() => Date.now());
  const deadlineAt = options.deadlineAt ?? null;
  const idempotencyKey = options.idempotencyKey ?? config.idempotencyKey ?? null;
  const defaultTimeoutMs = options.defaultTimeoutMs ?? config.timeoutMs;
  const attemptNumber = Number.isInteger(options.attemptNumber) ? options.attemptNumber : 1;
  const allowPrivateNetwork = isPrivateNetworkAllowed(options);
  const lookupImpl = options.lookupImpl ?? dnsLookup;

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
    await assertDestinationAllowed(config.url, { allowPrivateNetwork, lookupImpl });
    if (controller.signal.aborted) {
      throw httpError('HTTP_TASK_TIMEOUT', 'HTTP task timed out.', {
        networkCategory: 'CONNECTION_TIMEOUT',
      });
    }
    const response = await fetchImpl(config.url, {
      method: config.method,
      headers,
      body,
      signal: controller.signal,
      redirect: 'manual',
    });
    const durationMs = Math.max(0, now() - startedAt);
    const retryAfterMs = parseRetryAfterHeader(response.headers?.get?.('retry-after'), now());
    try {
      await response.body?.cancel?.();
    } catch {
      // The response body is never read. Canceling is best effort.
    }

    if (response.status >= 200 && response.status <= 299) {
      return {
        statusCode: response.status,
        durationMs,
        attempts: attemptNumber,
        retryCount: Math.max(0, attemptNumber - 1),
      };
    }

    throw httpError('HTTP_TASK_FAILED', `HTTP task failed with status ${response.status}.`, {
      statusCode: response.status,
      ...(retryAfterMs === null ? {} : { retryAfterMs }),
    });
  } catch (error) {
    if (error instanceof NodeExecutionError) {
      throw error;
    }
    if (controller.signal.aborted) {
      throw httpError('HTTP_TASK_TIMEOUT', 'HTTP task timed out.', {
        networkCategory: 'CONNECTION_TIMEOUT',
      });
    }
    throw httpError(
      'HTTP_TASK_NETWORK_ERROR',
      'HTTP task failed because the network request could not be completed.',
      { networkCategory: networkCategoryFromError(error) },
    );
  } finally {
    clearTimeout(timer);
  }
}
