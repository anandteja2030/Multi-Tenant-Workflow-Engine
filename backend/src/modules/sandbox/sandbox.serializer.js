import { SandboxError } from './sandbox.errors.js';

const DANGEROUS_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

export function isJsonCompatible(value, limits = {}, depth = 0, seen = new WeakSet()) {
  const maxDepth = limits.maxJsonDepth ?? 32;
  const maxKeys = limits.maxJsonKeys ?? 10000;
  const maxArrayLength = limits.maxJsonArrayLength ?? 100000;

  if (depth > maxDepth) {
    return false;
  }

  if (value === null) {
    return true;
  }

  const type = typeof value;
  if (type === 'boolean' || type === 'string') {
    return true;
  }
  if (type === 'number') {
    return Number.isFinite(value);
  }
  if (type !== 'object') {
    return false;
  }
  if (Array.isArray(value)) {
    if (value.length > maxArrayLength) {
      return false;
    }
    if (seen.has(value)) {
      return false;
    }
    seen.add(value);
    const result = value.every((item) => isJsonCompatible(item, limits, depth + 1, seen));
    seen.delete(value);
    return result;
  }
  const objectTag = Object.prototype.toString.call(value);
  if (objectTag !== '[object Object]') {
    return false;
  }

  const keys = Object.keys(value);
  if (keys.length > maxKeys) {
    return false;
  }
  if (keys.some((key) => DANGEROUS_KEYS.has(key))) {
    return false;
  }

  if (seen.has(value)) {
    return false;
  }
  seen.add(value);
  const result = keys.every((key) => isJsonCompatible(value[key], limits, depth + 1, seen));
  seen.delete(value);
  return result;
}

export function serializeJson(value, label, maxBytes, limits = {}) {
  if (!isJsonCompatible(value, limits)) {
    throw new SandboxError('SANDBOX_INVALID_JSON', `${label} must be JSON-compatible.`);
  }

  let text;
  try {
    text = JSON.stringify(value);
  } catch {
    throw new SandboxError('SANDBOX_INVALID_JSON', `${label} must be JSON serializable.`);
  }

  const bytes = Buffer.byteLength(text, 'utf8');
  if (bytes > maxBytes) {
    throw new SandboxError(
      'SANDBOX_PAYLOAD_TOO_LARGE',
      `${label} exceeds the ${maxBytes}-byte limit.`,
    );
  }

  try {
    return JSON.parse(text);
  } catch {
    throw new SandboxError('SANDBOX_INVALID_JSON', `${label} must be JSON serializable.`);
  }
}