import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { NodeExecutionError } from '../../src/modules/execution/execution.errors.js';
import {
  classifyFailure,
  computeRetryDelay,
  parseRetryAfterHeader,
  parseRetryPolicy,
} from '../../src/modules/execution/retry.policy.js';

function policy(overrides = {}) {
  return parseRetryPolicy({
    maxAttempts: 5,
    initialDelayMs: 100,
    maxDelayMs: 1_500,
    backoffMultiplier: 2,
    jitterRatio: 0,
    maxTotalRetryDurationMs: 60_000,
    ...overrides,
  });
}

function httpError(statusCode, code = 'HTTP_TASK_FAILED') {
  const error = new NodeExecutionError(code, `HTTP task failed with status ${statusCode}.`);
  error.statusCode = statusCode;
  return error;
}

describe('Week 3 retry policy and failure classification', () => {
  it('validates policy settings and enforces safe upper bounds', () => {
    const legacy = parseRetryPolicy(undefined, {
      legacyMaxRetries: 2,
      legacyRetryBackoffMs: 5,
      defaultMaxRetries: 0,
      defaultRetryBackoffMs: 50,
    });
    assert.equal(legacy.maxAttempts, 3);
    assert.equal(legacy.initialDelayMs, 5);
    assert.ok(legacy.maxDelayMs >= legacy.initialDelayMs);
    assert.equal(legacy.jitterRatio, 0.2);
    assert.deepEqual(legacy.retryableStatusCodes, [408, 425, 429, 500, 502, 503, 504]);

    const invalid = [
      [{ maxAttempts: 0 }, 'maxAttempts'],
      [{ maxAttempts: 11 }, 'maxAttempts'],
      [{ initialDelayMs: 5_001 }, 'initialDelayMs'],
      [{ initialDelayMs: 500, maxDelayMs: 100 }, 'maxDelayMs'],
      [{ maxDelayMs: 30_001 }, 'maxDelayMs'],
      [{ backoffMultiplier: 0 }, 'backoffMultiplier'],
      [{ backoffMultiplier: 4.1 }, 'backoffMultiplier'],
      [{ jitterRatio: 1.1 }, 'jitterRatio'],
      [{ maxTotalRetryDurationMs: 60_001 }, 'maxTotalRetryDurationMs'],
      [{ retryableStatusCodes: [200] }, 'retryableStatusCodes'],
      [{ retryableStatusCodes: [503, 503, 503, 503, 503, 503, 503, 503, 503, 503, 503, 503, 503, 503, 503, 503, 503, 503, 503, 503, 503] }, 'retryableStatusCodes'],
      [{ retryableNetworkErrorCategories: ['MADE_UP'] }, 'retryableNetworkErrorCategories'],
      [{ nonRetryableCategories: ['NOT_A_CATEGORY'] }, 'nonRetryableCategories'],
      [{ arbitraryDelayMs: 1_000_000 }, 'unsupported setting'],
      ['not-an-object', 'retryPolicy must be an object'],
    ];
    for (const [raw, message] of invalid) {
      assert.throws(
        () => parseRetryPolicy(raw),
        (error) =>
          error instanceof NodeExecutionError &&
          error.code === 'INVALID_TASK_CONFIG' &&
          error.message.includes(message),
        JSON.stringify(raw),
      );
    }
  });

  it('computes exponential backoff with maximum-delay bounds', () => {
    const parsed = policy();
    assert.equal(
      computeRetryDelay(parsed, { failedAttempt: 1, random: 0, nowMs: 0, firstFailedAtMs: 0 }),
      100,
    );
    assert.equal(
      computeRetryDelay(parsed, { failedAttempt: 2, random: 0, nowMs: 0, firstFailedAtMs: 0 }),
      200,
    );
    assert.equal(
      computeRetryDelay(parsed, { failedAttempt: 3, random: 0, nowMs: 0, firstFailedAtMs: 0 }),
      400,
    );
    assert.equal(
      computeRetryDelay(parsed, { failedAttempt: 4, random: 0, nowMs: 0, firstFailedAtMs: 0 }),
      800,
    );
    assert.equal(
      computeRetryDelay(parsed, { failedAttempt: 5, random: 0, nowMs: 0, firstFailedAtMs: 0 }),
      1_500,
    );
  });

  it('applies optional jitter within bounds and clamps the maximum delay', () => {
    const jittered = policy({ jitterRatio: 0.5, maxDelayMs: 200 });
    assert.equal(
      computeRetryDelay(jittered, { failedAttempt: 1, random: 0, nowMs: 0, firstFailedAtMs: 0 }),
      50,
    );
    assert.equal(
      computeRetryDelay(jittered, { failedAttempt: 1, random: 1, nowMs: 0, firstFailedAtMs: 0 }),
      100,
    );
    assert.equal(
      computeRetryDelay(jittered, { failedAttempt: 2, random: 1, nowMs: 0, firstFailedAtMs: 0 }),
      200,
    );
    assert.equal(
      computeRetryDelay(jittered, { failedAttempt: 4, random: 1, nowMs: 0, firstFailedAtMs: 0 }),
      200,
    );
  });

  it('respects Retry-After and clamps it to maxDelay and total duration', () => {
    const parsed = policy({ maxDelayMs: 1_500 });
    assert.equal(
      computeRetryDelay(parsed, {
        failedAttempt: 1,
        random: 0,
        retryAfterMs: 1_000,
        nowMs: 0,
        firstFailedAtMs: 0,
      }),
      1_000,
    );
    assert.equal(
      computeRetryDelay(parsed, {
        failedAttempt: 1,
        random: 0,
        retryAfterMs: 120_000,
        nowMs: 0,
        firstFailedAtMs: 0,
      }),
      1_500,
    );
    assert.equal(
      computeRetryDelay(parsed, {
        failedAttempt: 1,
        random: 0,
        retryAfterMs: 100,
        nowMs: 0,
        firstFailedAtMs: 0,
      }),
      100,
    );
    assert.equal(
      computeRetryDelay(parsed, {
        failedAttempt: 1,
        random: 0,
        retryAfterMs: 50,
        nowMs: 0,
        firstFailedAtMs: 0,
      }),
      100,
    );
    assert.equal(
      computeRetryDelay(policy({ maxTotalRetryDurationMs: 1_000 }), {
        failedAttempt: 1,
        random: 0,
        retryAfterMs: 1_000,
        nowMs: 900,
        firstFailedAtMs: 0,
      }),
      null,
    );
    assert.equal(parseRetryAfterHeader('7', 0), 7_000);
    assert.equal(parseRetryAfterHeader('not-a-date', 0), null);
    const dateNow = Date.parse('2026-12-17T10:00:00.000Z');
    assert.equal(parseRetryAfterHeader('Thu, 17 Dec 2026 10:00:05 GMT', dateNow), 5_000);
    assert.equal(parseRetryAfterHeader('Thu, 17 Dec 2026 09:59:55 GMT', dateNow), 0);
  });

  it('retries only explicitly retryable failures and classifies permanent failures', () => {
    const parsed = policy();

    const rateLimited = classifyFailure(httpError(429), parsed);
    assert.equal(rateLimited.category, 'RATE_LIMITED');
    assert.equal(rateLimited.retryable, true);

    const serverError = classifyFailure(httpError(503), parsed);
    assert.equal(serverError.category, 'RETRYABLE_HTTP_STATUS');
    assert.equal(serverError.retryable, true);

    const timeoutStatus = classifyFailure(httpError(408), parsed);
    assert.equal(timeoutStatus.category, 'CONNECTION_TIMEOUT');
    assert.equal(timeoutStatus.retryable, true);

    const badRequest = classifyFailure(httpError(400), parsed);
    assert.equal(badRequest.category, 'PERMANENT_CLIENT_ERROR');
    assert.equal(badRequest.retryable, false);

    const auth = classifyFailure(httpError(401), parsed);
    assert.equal(auth.category, 'AUTH_FAILURE');
    assert.equal(auth.retryable, false);

    const notListedServerError = classifyFailure(
      httpError(501),
      policy({ retryableStatusCodes: [503] }),
    );
    assert.equal(notListedServerError.category, 'UNKNOWN');
    assert.equal(notListedServerError.retryable, false);

    const timeout = new NodeExecutionError('HTTP_TASK_TIMEOUT', 'HTTP task timed out.');
    timeout.networkCategory = 'CONNECTION_TIMEOUT';
    const timeoutClass = classifyFailure(timeout, parsed);
    assert.equal(timeoutClass.category, 'CONNECTION_TIMEOUT');
    assert.equal(timeoutClass.retryable, true);

    const reset = new NodeExecutionError(
      'HTTP_TASK_NETWORK_ERROR',
      'HTTP task failed because the network request could not be completed.',
    );
    reset.networkCategory = 'CONNECTION_RESET';
    const networkClass = classifyFailure(reset, parsed);
    assert.equal(networkClass.category, 'TRANSIENT_NETWORK');
    assert.equal(networkClass.retryable, true);

    const dnsDisabled = classifyFailure(
      reset,
      policy({ retryableNetworkErrorCategories: ['CONNECTION_TIMEOUT'] }),
    );
    assert.equal(dnsDisabled.category, 'TRANSIENT_NETWORK');
    assert.equal(dnsDisabled.retryable, false);

    const rateLimitDisabled = classifyFailure(
      httpError(429),
      policy({ nonRetryableCategories: ['RATE_LIMITED'] }),
    );
    assert.equal(rateLimitDisabled.category, 'RATE_LIMITED');
    assert.equal(rateLimitDisabled.retryable, false);

    const invalidConfig = classifyFailure(
      new NodeExecutionError('INVALID_TASK_CONFIG', 'Invalid task configuration.'),
      parsed,
    );
    assert.equal(invalidConfig.category, 'INVALID_TASK_CONFIG');
    assert.equal(invalidConfig.retryable, false);

    const sandbox = new NodeExecutionError('SANDBOX_TIMEOUT', 'The sandbox timed out.');
    sandbox.name = 'SandboxError';
    const sandboxClass = classifyFailure(sandbox, parsed);
    assert.equal(sandboxClass.category, 'SANDBOX_FAILURE');
    assert.equal(sandboxClass.retryable, false);

    const compensation = classifyFailure(
      new NodeExecutionError('COMPENSATION_ERROR', 'Compensation failed.'),
      parsed,
      { compensation: true },
    );
    assert.equal(compensation.category, 'COMPENSATION_FAILURE');
    assert.equal(compensation.retryable, false);

    const unknown = classifyFailure(new Error('secret raw upstream text'), parsed);
    assert.equal(unknown.category, 'UNKNOWN');
    assert.equal(unknown.retryable, false);
    assert.equal(unknown.error.message, 'The node failed during execution.');
  });
});
