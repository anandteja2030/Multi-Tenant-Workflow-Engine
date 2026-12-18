import { NodeExecutionError } from './execution.errors.js';
import { performHttpRequest, parseHttpRequestConfig } from './http-task.js';
import {
  assertAllowedKeys,
  isPlainObject,
} from './safe-config.js';

const COMPENSATION_HTTP_KEYS = Object.freeze([
  'type',
  'url',
  'method',
  'headers',
  'body',
  'timeoutMs',
  'maxRetries',
  'retryBackoffMs',
]);
const COMPENSATION_NOOP_KEYS = Object.freeze(['type', 'reason']);

/**
 * Registry of explicit, safe compensation handlers. Unknown handler types and
 * extra settings are rejected; tenant configuration is never evaluated as code.
 */
export function createCompensationRegistry(options = {}) {
  const httpDefaults = options.httpDefaults ?? {};
  const fetchImpl = options.fetchImpl ?? globalThis.fetch;
  const sleep = options.sleep;
  const now = options.now;

  const handlers = new Map();

  handlers.set('http_request', {
    validate(raw) {
      if (!isPlainObject(raw)) {
        throw new NodeExecutionError(
          'INVALID_COMPENSATION_CONFIG',
          'HTTP compensation configuration must be an object.',
        );
      }
      assertAllowedKeys(raw, COMPENSATION_HTTP_KEYS, 'Compensation configuration');
      const { type: _type, ...requestRaw } = raw;
      const request = parseHttpRequestConfig(requestRaw, {
        ...httpDefaults,
        maxRetriesCap: 2,
      });
      return Object.freeze({ type: 'http_request', ...request });
    },
    async execute(config, context) {
      const result = await performHttpRequest(
        { ...config, maxRetries: 0 },
        {
          defaultTimeoutMs: httpDefaults.defaultTimeoutMs ?? config.timeoutMs,
          deadlineAt: context.deadlineAt ?? null,
          idempotencyKey: `${context.executionId}:${context.nodeId}:compensate`,
          allowPrivateNetwork: httpDefaults.allowPrivateNetwork,
          fetchImpl,
          sleep,
          now,
        },
      );
      return {
        statusCode: result.statusCode,
        durationMs: result.durationMs,
      };
    },
  });

  handlers.set('noop', {
    validate(raw) {
      if (!isPlainObject(raw)) {
        throw new NodeExecutionError(
          'INVALID_COMPENSATION_CONFIG',
          'No-op compensation configuration must be an object.',
        );
      }
      assertAllowedKeys(raw, COMPENSATION_NOOP_KEYS, 'Compensation configuration');
      if (raw.reason !== undefined && (typeof raw.reason !== 'string' || raw.reason.length > 200)) {
        throw new NodeExecutionError(
          'INVALID_COMPENSATION_CONFIG',
          'Compensation reason must be a string of at most 200 characters.',
        );
      }
      return Object.freeze({ type: 'noop', ...(raw.reason ? { reason: raw.reason } : {}) });
    },
    async execute() {
      return { noop: true };
    },
  });

  return Object.freeze({
    supportedHandlers: Object.freeze([...handlers.keys()]),

    validateConfig(raw) {
      if (raw === undefined || raw === null) {
        return null;
      }
      if (!isPlainObject(raw)) {
        throw new NodeExecutionError(
          'INVALID_COMPENSATION_CONFIG',
          'Compensation configuration must be an object with a type.',
        );
      }
      if (typeof raw.type !== 'string' || !handlers.has(raw.type)) {
        throw new NodeExecutionError(
          'INVALID_COMPENSATION_CONFIG',
          'Compensation handler is not supported. Supported handlers: http_request, noop.',
        );
      }
      return handlers.get(raw.type).validate(raw);
    },

    async execute(config, context) {
      if (!config || typeof config.type !== 'string' || !handlers.has(config.type)) {
        throw new NodeExecutionError(
          'INVALID_COMPENSATION_CONFIG',
          'Compensation handler is not supported.',
        );
      }
      return handlers.get(config.type).execute(config, context);
    },
  });
}
