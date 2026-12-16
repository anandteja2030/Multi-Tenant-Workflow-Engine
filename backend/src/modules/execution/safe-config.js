import { NodeExecutionError } from './execution.errors.js';

export function isPlainObject(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

export function parseNodeConfig(rawConfig) {
  if (rawConfig === undefined || rawConfig === null) {
    return {};
  }

  if (typeof rawConfig !== 'string') {
    throw new NodeExecutionError('INVALID_TASK_CONFIG', 'Task configuration must be text.');
  }

  const trimmed = rawConfig.trim();
  if (trimmed === '') {
    return {};
  }

  if (trimmed.startsWith('{') || trimmed.startsWith('[')) {
    let parsed;
    try {
      parsed = JSON.parse(trimmed);
    } catch {
      throw new NodeExecutionError(
        'INVALID_TASK_CONFIG',
        'Task configuration must be valid JSON or key=value lines.',
      );
    }

    if (!isPlainObject(parsed)) {
      throw new NodeExecutionError('INVALID_TASK_CONFIG', 'Task configuration must be a JSON object.');
    }

    return parsed;
  }

  const result = {};
  const lines = trimmed.split(/\r?\n/);

  for (const line of lines) {
    const trimmedLine = line.trim();
    if (trimmedLine === '') {
      continue;
    }

    const separator = trimmedLine.indexOf('=');
    if (separator <= 0) {
      throw new NodeExecutionError(
        'INVALID_TASK_CONFIG',
        'Each configuration line must use key=value.',
      );
    }

    const key = trimmedLine.slice(0, separator).trim();
    const rawValue = trimmedLine.slice(separator + 1).trim();

    if (!/^[A-Za-z][A-Za-z0-9_]*$/.test(key)) {
      throw new NodeExecutionError('INVALID_TASK_CONFIG', 'A configuration key is invalid.');
    }
    if (Object.prototype.hasOwnProperty.call(result, key)) {
      throw new NodeExecutionError('INVALID_TASK_CONFIG', `Configuration key "${key}" is repeated.`);
    }

    if (rawValue.startsWith('{') || rawValue.startsWith('[')) {
      try {
        result[key] = JSON.parse(rawValue);
      } catch {
        throw new NodeExecutionError(
          'INVALID_TASK_CONFIG',
          `Configuration key "${key}" contains invalid JSON.`,
        );
      }
    } else {
      result[key] = rawValue;
    }
  }

  return result;
}

export function assertAllowedKeys(config, allowedKeys, label) {
  for (const key of Object.keys(config)) {
    if (!allowedKeys.includes(key)) {
      throw new NodeExecutionError(
        'INVALID_TASK_CONFIG',
        `${label} contains unsupported setting "${key}".`,
      );
    }
  }
}

export function parseIntegerSetting(value, { label, min, max, fallback }) {
  if (value === undefined || value === null || value === '') {
    return fallback;
  }

  let numeric = value;
  if (typeof value === 'string') {
    if (!/^\d+$/.test(value.trim())) {
      throw new NodeExecutionError('INVALID_TASK_CONFIG', `${label} must be an integer.`);
    }
    numeric = Number(value.trim());
  }

  if (!Number.isInteger(numeric) || numeric < min || numeric > max) {
    throw new NodeExecutionError(
      'INVALID_TASK_CONFIG',
      `${label} must be an integer between ${min} and ${max}.`,
    );
  }

  return numeric;
}

export function validateHeaders(headers) {
  if (headers === undefined || headers === null) {
    return {};
  }

  if (!isPlainObject(headers)) {
    throw new NodeExecutionError('INVALID_TASK_CONFIG', 'headers must be a JSON object.');
  }

  const entries = Object.entries(headers);
  if (entries.length > 20) {
    throw new NodeExecutionError('INVALID_TASK_CONFIG', 'headers can contain at most 20 entries.');
  }

  const forbidden = new Set([
    'host',
    'content-length',
    'transfer-encoding',
    'connection',
    'upgrade',
    'proxy-authorization',
    'idempotency-key',
  ]);
  const normalized = {};

  for (const [name, value] of entries) {
    if (
      !/^[!#$%&'*+\-.^_`|~0-9A-Za-z]+$/.test(name) ||
      forbidden.has(name.toLowerCase())
    ) {
      throw new NodeExecutionError('INVALID_TASK_CONFIG', `Header "${name}" is not allowed.`);
    }
    if (typeof value !== 'string' || value.length > 1000 || /[\r\n]/.test(value)) {
      throw new NodeExecutionError(
        'INVALID_TASK_CONFIG',
        `Header "${name}" must be a single-line string of at most 1000 characters.`,
      );
    }
    normalized[name] = value;
  }

  return normalized;
}

export function validateHttpUrl(rawUrl) {
  if (typeof rawUrl !== 'string' || rawUrl.trim().length === 0 || rawUrl.length > 1000) {
    throw new NodeExecutionError('INVALID_TASK_CONFIG', 'A valid HTTP URL is required.');
  }

  let url;
  try {
    url = new URL(rawUrl.trim());
  } catch {
    throw new NodeExecutionError('INVALID_TASK_CONFIG', 'A valid HTTP URL is required.');
  }

  if (!['http:', 'https:'].includes(url.protocol)) {
    throw new NodeExecutionError('INVALID_TASK_CONFIG', 'Only http and https URLs are allowed.');
  }
  if (url.username !== '' || url.password !== '') {
    throw new NodeExecutionError(
      'INVALID_TASK_CONFIG',
      'Credentials are not allowed inside task URLs.',
    );
  }
  if (url.hostname.length === 0) {
    throw new NodeExecutionError('INVALID_TASK_CONFIG', 'A valid HTTP URL is required.');
  }
  if (
    url.hostname.toLowerCase() === '169.254.169.254' ||
    url.hostname.toLowerCase() === 'metadata.google.internal'
  ) {
    throw new NodeExecutionError('INVALID_TASK_CONFIG', 'The task URL host is not allowed.');
  }

  return url.toString();
}

export function validateBody(body) {
  if (body === undefined || body === null) {
    return { body: null, bodyIsJson: false };
  }

  if (typeof body === 'string') {
    if (body.length > 1000) {
      throw new NodeExecutionError('INVALID_TASK_CONFIG', 'Request body is too large.');
    }
    return { body, bodyIsJson: false };
  }

  if (Array.isArray(body) || isPlainObject(body)) {
    let serialized;
    try {
      serialized = JSON.stringify(body);
    } catch {
      throw new NodeExecutionError('INVALID_TASK_CONFIG', 'Request body must be JSON serializable.');
    }
    if (Buffer.byteLength(serialized, 'utf8') > 1000) {
      throw new NodeExecutionError('INVALID_TASK_CONFIG', 'Request body is too large.');
    }
    return { body, bodyIsJson: true };
  }

  throw new NodeExecutionError(
    'INVALID_TASK_CONFIG',
    'Request body must be a string or a JSON object.',
  );
}
