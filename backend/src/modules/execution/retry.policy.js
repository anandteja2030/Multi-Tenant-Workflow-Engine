import { NodeExecutionError } from './execution.errors.js';
import { isPlainObject } from './safe-config.js';

export const RETRY_FAILURE_CATEGORIES = Object.freeze([
  'TRANSIENT_NETWORK',
  'CONNECTION_TIMEOUT',
  'RATE_LIMITED',
  'RETRYABLE_HTTP_STATUS',
  'PERMANENT_CLIENT_ERROR',
  'INVALID_TASK_CONFIG',
  'AUTH_FAILURE',
  'SANDBOX_FAILURE',
  'COMPENSATION_FAILURE',
  'UNKNOWN',
]);

export const RETRYABLE_CATEGORIES = Object.freeze([
  'TRANSIENT_NETWORK',
  'CONNECTION_TIMEOUT',
  'RATE_LIMITED',
  'RETRYABLE_HTTP_STATUS',
]);

export const NETWORK_ERROR_CATEGORIES = Object.freeze([
  'CONNECTION_RESET',
  'CONNECTION_TIMEOUT',
  'DNS_FAILURE',
  'NETWORK_UNREACHABLE',
]);

export const DEFAULT_RETRYABLE_STATUS_CODES = Object.freeze([408, 425, 429, 500, 502, 503, 504]);
export const DEFAULT_NON_RETRYABLE_CATEGORIES = Object.freeze([
  'PERMANENT_CLIENT_ERROR',
  'INVALID_TASK_CONFIG',
  'AUTH_FAILURE',
  'SANDBOX_FAILURE',
  'COMPENSATION_FAILURE',
]);

export const RETRY_POLICY_LIMITS = Object.freeze({
  minAttempts: 1,
  maxAttempts: 10,
  minDelayMs: 0,
  maxInitialDelayMs: 5_000,
  maxDelayMs: 30_000,
  minMultiplier: 1,
  maxMultiplier: 4,
  maxJitterRatio: 1,
  maxTotalRetryDurationMs: 60_000,
  maxRetryableStatusCodes: 20,
});

const ALLOWED_POLICY_KEYS = Object.freeze([
  'maxAttempts',
  'initialDelayMs',
  'maxDelayMs',
  'backoffMultiplier',
  'jitterRatio',
  'maxTotalRetryDurationMs',
  'retryableStatusCodes',
  'retryableNetworkErrorCategories',
  'nonRetryableCategories',
]);

const INVALID_CONFIG_CODES = new Set([
  'INVALID_TASK_CONFIG',
  'INVALID_NODE_CONFIGURATION',
  'INVALID_COMPENSATION_CONFIG',
  'INVALID_CONDITION_EXPRESSION',
  'UNSUPPORTED_NODE_TYPE',
  'UNSUPPORTED_TASK_ACTION',
  'MISSING_DEPENDENCY',
  'INVALID_EXECUTION_PATH',
]);

function configError(message) {
  return new NodeExecutionError('INVALID_TASK_CONFIG', message);
}

function parseInteger(value, { label, min, max, fallback }) {
  if (value === undefined || value === null || value === '') {
    return fallback;
  }

  let numeric = value;
  if (typeof value === 'string') {
    if (!/^\d+$/.test(value.trim())) {
      throw configError(`${label} must be an integer.`);
    }
    numeric = Number(value.trim());
  }

  if (!Number.isInteger(numeric) || numeric < min || numeric > max) {
    throw configError(`${label} must be an integer between ${min} and ${max}.`);
  }
  return numeric;
}

function parseNumber(value, { label, min, max, fallback }) {
  if (value === undefined || value === null || value === '') {
    return fallback;
  }

  const numeric = typeof value === 'string' ? Number(value.trim()) : value;
  if (typeof numeric !== 'number' || !Number.isFinite(numeric) || numeric < min || numeric > max) {
    throw configError(`${label} must be a number between ${min} and ${max}.`);
  }
  return numeric;
}

function parseEnumArray(value, { label, allowed, fallback, maxItems = 20 }) {
  if (value === undefined || value === null) {
    return Object.freeze([...fallback]);
  }
  if (!Array.isArray(value) || value.length > maxItems) {
    throw configError(`${label} must be an array with at most ${maxItems} values.`);
  }

  const result = [];
  for (const item of value) {
    if (typeof item !== 'string' || !allowed.includes(item)) {
      throw configError(`${label} contains an unsupported value.`);
    }
    if (!result.includes(item)) {
      result.push(item);
    }
  }
  return Object.freeze(result);
}

function parseStatusCodes(value) {
  if (value === undefined || value === null) {
    return Object.freeze([...DEFAULT_RETRYABLE_STATUS_CODES]);
  }
  if (!Array.isArray(value) || value.length > RETRY_POLICY_LIMITS.maxRetryableStatusCodes) {
    throw configError(
      `retryableStatusCodes must be an array with at most ${RETRY_POLICY_LIMITS.maxRetryableStatusCodes} values.`,
    );
  }

  const result = [];
  for (const item of value) {
    if (!Number.isInteger(item) || item < 400 || item > 599) {
      throw configError('retryableStatusCodes must contain HTTP status codes between 400 and 599.');
    }
    if (!result.includes(item)) {
      result.push(item);
    }
  }
  return Object.freeze(result.sort((left, right) => left - right));
}

/**
 * Validates a retry policy and returns an immutable snapshot with safe hard
 * bounds. legacyMaxRetries and legacyRetryBackoffMs keep existing task config
 * compatible while using the same policy engine.
 */
export function parseRetryPolicy(
  raw,
  {
    legacyMaxRetries,
    legacyRetryBackoffMs,
    defaultMaxRetries = 0,
    defaultRetryBackoffMs = 50,
    maxRetriesCap = 3,
  } = {},
) {
  const input = raw === undefined || raw === null ? {} : raw;
  if (!isPlainObject(input)) {
    throw configError('retryPolicy must be an object.');
  }
  for (const key of Object.keys(input)) {
    if (!ALLOWED_POLICY_KEYS.includes(key)) {
      throw configError(`retryPolicy contains unsupported setting "${key}".`);
    }
  }

  const fallbackMaxRetries = parseInteger(legacyMaxRetries, {
    label: 'maxRetries',
    min: 0,
    max: Math.min(maxRetriesCap, RETRY_POLICY_LIMITS.maxAttempts - 1),
    fallback: defaultMaxRetries,
  });
  const fallbackInitialDelayMs = parseInteger(legacyRetryBackoffMs, {
    label: 'retryBackoffMs',
    min: RETRY_POLICY_LIMITS.minDelayMs,
    max: RETRY_POLICY_LIMITS.maxInitialDelayMs,
    fallback: defaultRetryBackoffMs,
  });

  const maxAttempts = parseInteger(input.maxAttempts, {
    label: 'retryPolicy.maxAttempts',
    min: RETRY_POLICY_LIMITS.minAttempts,
    max: RETRY_POLICY_LIMITS.maxAttempts,
    fallback: fallbackMaxRetries + 1,
  });
  const initialDelayMs = parseInteger(input.initialDelayMs, {
    label: 'retryPolicy.initialDelayMs',
    min: RETRY_POLICY_LIMITS.minDelayMs,
    max: RETRY_POLICY_LIMITS.maxInitialDelayMs,
    fallback: fallbackInitialDelayMs,
  });
  const fallbackMaxDelayMs = Math.min(
    RETRY_POLICY_LIMITS.maxDelayMs,
    Math.max(initialDelayMs, 5_000),
  );
  const maxDelayMs = parseInteger(input.maxDelayMs, {
    label: 'retryPolicy.maxDelayMs',
    min: RETRY_POLICY_LIMITS.minDelayMs,
    max: RETRY_POLICY_LIMITS.maxDelayMs,
    fallback: fallbackMaxDelayMs,
  });
  if (maxDelayMs < initialDelayMs) {
    throw configError('retryPolicy.maxDelayMs must be greater than or equal to initialDelayMs.');
  }
  const backoffMultiplier = parseNumber(input.backoffMultiplier, {
    label: 'retryPolicy.backoffMultiplier',
    min: RETRY_POLICY_LIMITS.minMultiplier,
    max: RETRY_POLICY_LIMITS.maxMultiplier,
    fallback: 2,
  });
  const jitterRatio = parseNumber(input.jitterRatio, {
    label: 'retryPolicy.jitterRatio',
    min: 0,
    max: RETRY_POLICY_LIMITS.maxJitterRatio,
    fallback: 0.2,
  });
  const maxTotalRetryDurationMs = parseInteger(input.maxTotalRetryDurationMs, {
    label: 'retryPolicy.maxTotalRetryDurationMs',
    min: 0,
    max: RETRY_POLICY_LIMITS.maxTotalRetryDurationMs,
    fallback: 30_000,
  });
  const retryableStatusCodes = parseStatusCodes(input.retryableStatusCodes);
  const retryableNetworkErrorCategories = parseEnumArray(
    input.retryableNetworkErrorCategories,
    {
      label: 'retryPolicy.retryableNetworkErrorCategories',
      allowed: NETWORK_ERROR_CATEGORIES,
      fallback: NETWORK_ERROR_CATEGORIES,
      maxItems: NETWORK_ERROR_CATEGORIES.length,
    },
  );
  const nonRetryableCategories = parseEnumArray(input.nonRetryableCategories, {
    label: 'retryPolicy.nonRetryableCategories',
    allowed: RETRY_FAILURE_CATEGORIES,
    fallback: DEFAULT_NON_RETRYABLE_CATEGORIES,
    maxItems: RETRY_FAILURE_CATEGORIES.length,
  });

  return Object.freeze({
    maxAttempts,
    initialDelayMs,
    maxDelayMs,
    backoffMultiplier,
    jitterRatio,
    maxTotalRetryDurationMs,
    retryableStatusCodes,
    retryableNetworkErrorCategories,
    nonRetryableCategories,
  });
}

function safeError(error) {
  const code =
    error instanceof NodeExecutionError && typeof error.code === 'string'
      ? error.code
      : 'EXECUTION_ERROR';
  const message =
    error instanceof NodeExecutionError && typeof error.message === 'string'
      ? error.message
      : 'The node failed during execution.';
  return {
    code,
    message: message.slice(0, 500),
    ...(Number.isInteger(error?.statusCode) ? { statusCode: error.statusCode } : {}),
  };
}

function clampRetryAfter(value) {
  if (value === null || value === undefined) return null;
  const numeric = Number(value);
  if (!Number.isFinite(numeric) || numeric < 0) return null;
  return Math.min(Math.trunc(numeric), 24 * 60 * 60 * 1000);
}

/**
 * Classifies a node failure using fixed categories. Unknown and permanent
 * failures are never retried. Only explicitly retryable failures can be
 * scheduled for another attempt.
 */
export function classifyFailure(error, policy, context = {}) {
  const sanitized = safeError(error);
  const statusCode = Number.isInteger(error?.statusCode) ? error.statusCode : null;
  const networkCategory =
    typeof error?.networkCategory === 'string' &&
    NETWORK_ERROR_CATEGORIES.includes(error.networkCategory)
      ? error.networkCategory
      : null;
  const retryableStatusCodes = policy?.retryableStatusCodes ?? DEFAULT_RETRYABLE_STATUS_CODES;
  const retryableNetworkCategories =
    policy?.retryableNetworkErrorCategories ?? NETWORK_ERROR_CATEGORIES;
  const nonRetryableCategories =
    policy?.nonRetryableCategories ?? DEFAULT_NON_RETRYABLE_CATEGORIES;

  let category = 'UNKNOWN';

  if (context.compensation) {
    category = 'COMPENSATION_FAILURE';
  } else if (
    error?.name === 'SandboxError' ||
    sanitized.code.startsWith('SANDBOX_')
  ) {
    category = 'SANDBOX_FAILURE';
  } else if (INVALID_CONFIG_CODES.has(sanitized.code)) {
    category = 'INVALID_TASK_CONFIG';
  } else if (statusCode !== null) {
    if (statusCode === 401 || statusCode === 403) {
      category = 'AUTH_FAILURE';
    } else if (retryableStatusCodes.includes(statusCode)) {
      if (statusCode === 429) category = 'RATE_LIMITED';
      else if (statusCode === 408) category = 'CONNECTION_TIMEOUT';
      else category = 'RETRYABLE_HTTP_STATUS';
    } else if (statusCode >= 400 && statusCode < 500) {
      category = 'PERMANENT_CLIENT_ERROR';
    } else {
      category = 'UNKNOWN';
    }
  } else if (sanitized.code === 'HTTP_TASK_TIMEOUT') {
    category = 'CONNECTION_TIMEOUT';
  } else if (sanitized.code === 'HTTP_TASK_NETWORK_ERROR') {
    category = 'TRANSIENT_NETWORK';
  }

  let retryable = RETRYABLE_CATEGORIES.includes(category);
  if (category === 'TRANSIENT_NETWORK') {
    const networkKind = networkCategory ?? 'NETWORK_UNREACHABLE';
    retryable = retryableNetworkCategories.includes(networkKind);
  }
  if (category === 'CONNECTION_TIMEOUT' && statusCode === null) {
    retryable = retryableNetworkCategories.includes('CONNECTION_TIMEOUT');
  }
  if (retryable && nonRetryableCategories.includes(category)) {
    retryable = false;
  }

  return {
    category,
    retryable,
    error: sanitized,
    ...(statusCode === null ? {} : { statusCode }),
    ...(networkCategory === null ? {} : { networkCategory }),
    retryAfterMs: clampRetryAfter(error?.retryAfterMs),
  };
}

/**
 * Computes exponential backoff with optional multiplicative jitter and a
 * Retry-After floor. The result is clamped to maxDelayMs and returns null when
 * the total retry duration budget would be exceeded.
 */
export function computeRetryDelay(
  policy,
  {
    failedAttempt,
    retryAfterMs = null,
    random = Math.random,
    nowMs = Date.now(),
    firstFailedAtMs = nowMs,
  },
) {
  if (!Number.isInteger(failedAttempt) || failedAttempt < 1) {
    throw new TypeError('failedAttempt must be a positive integer.');
  }

  const exponent = Math.min(failedAttempt - 1, 30);
  const exponential = Math.min(
    policy.maxDelayMs,
    policy.initialDelayMs * policy.backoffMultiplier ** exponent,
  );
  const ratio = Math.max(0, Math.min(1, policy.jitterRatio ?? 0));
  const noise = Math.max(0, Math.min(1, Number.isFinite(random) ? random : 0.5));
  const jittered = Math.max(0, Math.floor(exponential * (1 - ratio + ratio * noise)));
  let delayMs = Math.min(policy.maxDelayMs, jittered);

  const safeRetryAfter = clampRetryAfter(retryAfterMs);
  if (safeRetryAfter !== null) {
    delayMs = Math.min(policy.maxDelayMs, Math.max(delayMs, safeRetryAfter));
  }

  const elapsed = Math.max(0, nowMs - firstFailedAtMs);
  const remaining = policy.maxTotalRetryDurationMs - elapsed;
  if (remaining <= 0 || delayMs > remaining) {
    return null;
  }

  return delayMs;
}

export function parseRetryAfterHeader(value, nowMs = Date.now()) {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  if (trimmed === '') return null;

  if (/^\d+$/.test(trimmed)) {
    const seconds = Number(trimmed);
    if (!Number.isFinite(seconds)) return null;
    return Math.min(seconds, 24 * 60 * 60) * 1000;
  }

  const parsed = Date.parse(trimmed);
  if (Number.isNaN(parsed)) return null;
  return Math.max(0, Math.min(parsed - nowMs, 24 * 60 * 60 * 1000));
}
