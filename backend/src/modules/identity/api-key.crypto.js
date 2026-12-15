import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import { AuthenticationConfigurationError } from '../../shared/errors/index.js';
import {
  API_KEY_FORMAT_PATTERN,
  API_KEY_KEY_ID_BYTES,
  API_KEY_PREFIX,
  API_KEY_SECRET_BYTES,
  MIN_PEPPER_LENGTH,
} from './identity.constants.js';

const HEX_HASH_PATTERN = /^[a-f0-9]{64}$/;

function assertPepper(pepper) {
  if (typeof pepper !== 'string' || pepper.length < MIN_PEPPER_LENGTH) {
    throw new AuthenticationConfigurationError(
      `API_KEY_PEPPER must be a string of at least ${MIN_PEPPER_LENGTH} characters.`,
    );
  }
}

/**
 * Keyed hash of the secret part of an API key. The pepper stays in the server
 * environment and is never stored in MongoDB.
 */
export function hashApiKeySecret(secret, pepper) {
  if (typeof secret !== 'string' || secret.length === 0) {
    throw new TypeError('An API key secret is required.');
  }

  if (typeof pepper !== 'string' || pepper.length === 0) {
    throw new TypeError('A non-empty pepper is required.');
  }

  return createHmac('sha256', pepper).update(secret, 'utf8').digest('hex');
}

/**
 * Compares a supplied secret with a stored hash in constant time on
 * equal-length buffers. Malformed stored hashes fail safely.
 */
export function verifyApiKeySecret(secret, storedHash, pepper) {
  if (
    typeof secret !== 'string' ||
    typeof storedHash !== 'string' ||
    typeof pepper !== 'string' ||
    secret.length === 0 ||
    pepper.length === 0 ||
    !HEX_HASH_PATTERN.test(storedHash)
  ) {
    return false;
  }

  const candidateHash = hashApiKeySecret(secret, pepper);
  const candidateBuffer = Buffer.from(candidateHash, 'hex');
  const storedBuffer = Buffer.from(storedHash, 'hex');

  if (candidateBuffer.length !== storedBuffer.length) {
    return false;
  }

  return timingSafeEqual(candidateBuffer, storedBuffer);
}

/**
 * Runs a hash comparison even when no key record exists. This makes the
 * unknown-key path do similar work to the known-key path.
 */
export function verifyAgainstDummyHash(secret, pepper) {
  if (typeof secret !== 'string' || typeof pepper !== 'string' || pepper.length === 0) {
    return false;
  }

  const candidateHash = hashApiKeySecret(secret, pepper);
  const candidateBuffer = Buffer.from(candidateHash, 'hex');
  const dummyBuffer = Buffer.alloc(candidateBuffer.length);

  return timingSafeEqual(candidateBuffer, dummyBuffer) && false;
}

/**
 * Parses the public API key format `wfk_<keyId>_<secret>`. Returns null for
 * malformed input. The key ID is hex only and the secret is base64url, so the
 * first two separators are unambiguous.
 */
export function parseApiKey(rawKey) {
  if (typeof rawKey !== 'string') {
    return null;
  }

  const trimmed = rawKey.trim();

  if (trimmed.length === 0 || trimmed.length > 512) {
    return null;
  }

  const match = API_KEY_FORMAT_PATTERN.exec(trimmed);

  if (!match) {
    return null;
  }

  return { keyId: match[1], secret: match[2] };
}

/**
 * Generates a cryptographically secure API key. The returned `rawKey` is for
 * the one-time creation response only and must never be stored or logged.
 */
export function generateApiKeyMaterial({ pepper, pepperVersion = 1 } = {}) {
  assertPepper(pepper);

  if (!Number.isInteger(pepperVersion) || pepperVersion < 1) {
    throw new TypeError('pepperVersion must be a positive integer.');
  }

  const keyId = randomBytes(API_KEY_KEY_ID_BYTES).toString('hex');
  const secret = randomBytes(API_KEY_SECRET_BYTES).toString('base64url');
  const rawKey = `${API_KEY_PREFIX}${keyId}_${secret}`;
  const prefix = `${API_KEY_PREFIX}${keyId.slice(0, 4)}`;
  const secretHash = hashApiKeySecret(secret, pepper);

  return {
    rawKey,
    keyId,
    prefix,
    secretHash,
    pepperVersion,
  };
}
