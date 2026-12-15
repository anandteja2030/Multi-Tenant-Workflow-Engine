import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  generateApiKeyMaterial,
  hashApiKeySecret,
  parseApiKey,
  verifyAgainstDummyHash,
  verifyApiKeySecret,
} from '../../src/modules/identity/api-key.crypto.js';
import { KEY_ID_PATTERN } from '../../src/modules/identity/identity.constants.js';
import { extractBearerToken } from '../../src/middleware/auth.middleware.js';
import { AuthenticationConfigurationError } from '../../src/shared/errors/index.js';

const TEST_PEPPER = 'unit-test-pepper-with-more-than-32-characters-0001';

describe('API key cryptography', () => {
  it('generates high-entropy keys in the wfk_<keyId>_<secret> format', () => {
    const first = generateApiKeyMaterial({ pepper: TEST_PEPPER, pepperVersion: 2 });
    const second = generateApiKeyMaterial({ pepper: TEST_PEPPER, pepperVersion: 2 });

    assert.match(first.rawKey, /^wfk_[a-f0-9]{24}_[A-Za-z0-9_-]{43}$/);
    assert.match(first.keyId, KEY_ID_PATTERN);
    assert.equal(first.keyId.length, 24);
    assert.equal(first.prefix, `wfk_${first.keyId.slice(0, 4)}`);
    assert.equal(first.prefix.length, 8);
    assert.equal(first.pepperVersion, 2);
    assert.match(first.secretHash, /^[a-f0-9]{64}$/);

    const parsed = parseApiKey(first.rawKey);
    assert.deepEqual(parsed, {
      keyId: first.keyId,
      secret: first.rawKey.slice(`wfk_${first.keyId}_`.length),
    });

    // Every generation must use fresh random bytes.
    assert.notEqual(first.rawKey, second.rawKey);
    assert.notEqual(first.keyId, second.keyId);
    assert.notEqual(first.secretHash, second.secretHash);

    // The stored hash is not the raw key or the secret.
    assert.equal(first.secretHash.includes(first.rawKey), false);
    assert.equal(first.secretHash.includes(parsed.secret), false);
  });

  it('hashes with HMAC-SHA256 and verifies with a constant-time comparison', () => {
    const material = generateApiKeyMaterial({ pepper: TEST_PEPPER });
    const parsed = parseApiKey(material.rawKey);

    assert.equal(hashApiKeySecret(parsed.secret, TEST_PEPPER), material.secretHash);
    assert.equal(verifyApiKeySecret(parsed.secret, material.secretHash, TEST_PEPPER), true);

    // Wrong secret, wrong pepper, and malformed hashes fail safely.
    assert.equal(verifyApiKeySecret(`${parsed.secret}x`, material.secretHash, TEST_PEPPER), false);
    assert.equal(
      verifyApiKeySecret(parsed.secret, material.secretHash, `${TEST_PEPPER}-different`),
      false,
    );
    assert.equal(verifyApiKeySecret(parsed.secret, 'not-a-hex-hash', TEST_PEPPER), false);
    assert.equal(verifyApiKeySecret(parsed.secret, 'ab'.repeat(32), TEST_PEPPER), false);
    assert.equal(verifyApiKeySecret('', material.secretHash, TEST_PEPPER), false);
    assert.equal(verifyAgainstDummyHash(parsed.secret, TEST_PEPPER), false);
  });

  it('rejects weak or missing peppers and invalid pepper versions', () => {
    assert.throws(
      () => generateApiKeyMaterial({ pepper: 'too-short' }),
      (error) => error instanceof AuthenticationConfigurationError && error.status === 500,
    );
    assert.throws(() => generateApiKeyMaterial({}), AuthenticationConfigurationError);
    assert.throws(
      () => generateApiKeyMaterial({ pepper: TEST_PEPPER, pepperVersion: 0 }),
      TypeError,
    );
  });

  it('rejects malformed API keys', () => {
    const keyId = 'a'.repeat(24);
    const secret = 'A'.repeat(43);

    const malformed = [
      null,
      undefined,
      '',
      '   ',
      `not-a-key`,
      `wfk_${keyId}`,
      `wfk_${keyId}_`,
      `wfk_short_${secret}`,
      `wfk_${'z'.repeat(24)}_${secret}`,
      `wfx_${keyId}_${secret}`,
      `wfk_${keyId}_${'A'.repeat(31)}`,
      `wfk_${keyId}_${secret}!extra`,
      `wfk_${keyId}_${secret} ${secret}`,
    ];

    for (const value of malformed) {
      assert.equal(parseApiKey(value), null, `Expected malformed key to fail: ${String(value)}`);
    }

    assert.deepEqual(parseApiKey(`wfk_${keyId}_${secret}`), { keyId, secret });
    // Base64url secrets can contain '-' and '_' after the key ID separator.
    const base64Secret = `${'A'.repeat(40)}-_2`;
    assert.deepEqual(parseApiKey(`wfk_${keyId}_${base64Secret}`), {
      keyId,
      secret: base64Secret,
    });
  });

  it('extracts only well-formed Bearer tokens', () => {
    assert.equal(extractBearerToken('Bearer wfk_abc_def'), 'wfk_abc_def');
    assert.equal(extractBearerToken('bearer wfk_abc_def'), 'wfk_abc_def');
    assert.equal(extractBearerToken('  Bearer\twfk_abc_def  '), 'wfk_abc_def');

    const rejected = [
      undefined,
      null,
      '',
      'Bearer',
      'Bearer ',
      'Basic dXNlcjpwYXNz',
      'wfk_abc_def',
      'Bearer token with spaces',
      'Bearer token, Bearer other',
      `Bearer ${'x'.repeat(700)}`,
      123,
    ];

    for (const value of rejected) {
      assert.equal(extractBearerToken(value), null, `Expected header to fail: ${String(value)}`);
    }
  });
});
