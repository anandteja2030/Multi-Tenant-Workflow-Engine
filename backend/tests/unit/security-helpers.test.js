import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { redactSensitiveText } from '../../src/config/logger.js';
import { extractBearerToken } from '../../src/middleware/auth.middleware.js';
import { openApiDocument } from '../../src/docs/openapi.js';

describe('security logging and helpers', () => {
  it('redacts API keys, bearer tokens, passwords, and database URLs', () => {
    const rawKey = `wfk_${'a'.repeat(24)}_${'B'.repeat(43)}`;
    const text = [
      `failed with key ${rawKey}`,
      'Authorization: Bearer secret-token-value',
      'password=hunter2',
      'MONGODB_URI=mongodb+srv://user:pass@example.mongodb.net/workflow_engine',
    ].join(' | ');

    const redacted = redactSensitiveText(text);

    assert.equal(redacted.includes(rawKey), false);
    assert.equal(redacted.includes('secret-token-value'), false);
    assert.equal(redacted.includes('hunter2'), false);
    assert.equal(redacted.includes('user:pass'), false);
    assert.equal(redacted.includes('mongodb+srv://'), false);
    assert.match(redacted, /\[REDACTED_API_KEY\]/);
    assert.match(redacted, /\[REDACTED_URI\]/);
    assert.match(redacted, /\[REDACTED\]/);
    assert.equal(redactSensitiveText(null), null);
    assert.equal(redactSensitiveText(123), 123);
  });

  it('extracts only a well-formed single Bearer token', () => {
    assert.equal(extractBearerToken('Bearer wfk_abc_def'), 'wfk_abc_def');
    assert.equal(extractBearerToken('bearer token-value'), 'token-value');
    assert.equal(extractBearerToken('Basic dXNlcjpwYXNz'), null);
    assert.equal(extractBearerToken('Bearer'), null);
    assert.equal(extractBearerToken('Bearer a b'), null);
    assert.equal(extractBearerToken(['Bearer a', 'Bearer b']), null);
    assert.equal(extractBearerToken(undefined), null);
  });

  it('documents only implemented API routes in the OpenAPI document', () => {
    const paths = Object.keys(openApiDocument.paths);

    assert.ok(paths.includes('/workflows'));
    assert.ok(paths.includes('/workflows/{workflowId}/draft'));
    assert.ok(paths.includes('/api-keys'));
    assert.ok(paths.includes('/api-keys/{keyId}/rotate'));
    assert.ok(paths.includes('/api-keys/{keyId}/revoke'));
    assert.ok(paths.includes('/executions'));
    assert.ok(paths.includes('/executions/{executionId}'));
    assert.ok(paths.includes('/executions/{executionId}/nodes'));
    assert.ok(paths.includes('/executions/{executionId}/history'));
    assert.ok(paths.includes('/executions/{executionId}/saga'));
    assert.ok(paths.includes('/executions/{executionId}/trace-ticket'));
    assert.ok(paths.includes('/executions/{executionId}/cancel'));
    assert.ok(paths.includes('/dlq'));
    assert.ok(paths.includes('/dlq/{dlqId}'));
    assert.ok(paths.includes('/dlq/{dlqId}/attempts'));
    assert.ok(paths.includes('/dlq/{dlqId}/replay'));
    assert.ok(paths.includes('/dlq/{dlqId}/resolve'));
    assert.ok(paths.includes('/admin/me'));
    assert.ok(paths.includes('/admin/dashboard/overview'));
    assert.ok(paths.includes('/admin/dashboard/failures'));
    assert.ok(paths.includes('/admin/platform/overview'));
    assert.ok(paths.includes('/admin/platform/tenants'));
    assert.ok(paths.includes('/health'));
    assert.ok(paths.includes('/ready'));
    assert.equal(openApiDocument.components.securitySchemes.bearerAuth.scheme, 'bearer');
    assert.equal(paths.some((path) => /publish|version|change-stream/i.test(path)), false);
  });
});
