import { BlockList, isIP } from 'node:net';
import { env } from '../../config/env.js';
import { NodeExecutionError } from './execution.errors.js';

const METADATA_HOSTNAMES = new Set([
  '169.254.169.254',
  'metadata.google.internal',
  'metadata.google',
  'metadata',
  'instance-data',
  'instance-data.ec2.internal',
]);

const BLOCKED_IPV4 = new BlockList();
for (const [network, prefix] of [
  ['0.0.0.0', 8],
  ['10.0.0.0', 8],
  ['100.64.0.0', 10],
  ['127.0.0.0', 8],
  ['169.254.0.0', 16],
  ['172.16.0.0', 12],
  ['192.0.0.0', 24],
  ['192.0.2.0', 24],
  ['192.168.0.0', 16],
  ['198.18.0.0', 15],
  ['198.51.100.0', 24],
  ['203.0.113.0', 24],
  ['224.0.0.0', 4],
  ['240.0.0.0', 4],
]) {
  BLOCKED_IPV4.addSubnet(network, prefix, 'ipv4');
}

const BLOCKED_IPV6 = new BlockList();
for (const [network, prefix] of [
  // ::/96 covers IPv4-compatible IPv6 forms; ::ffff:0:0/96 covers mapped forms.
  ['::', 96],
  ['::ffff:0:0', 96],
  ['64:ff9b::', 96],
  ['100::', 64],
  ['2001:db8::', 32],
  ['fc00::', 7],
  ['fe80::', 10],
  ['ff00::', 8],
]) {
  BLOCKED_IPV6.addSubnet(network, prefix, 'ipv6');
}

export function isPrivateNetworkAllowed(options = {}) {
  if (typeof options.allowPrivateNetwork === 'boolean') {
    return options.allowPrivateNetwork;
  }
  if (typeof env.HTTP_TASK_ALLOW_PRIVATE_NETWORK === 'boolean') {
    return env.HTTP_TASK_ALLOW_PRIVATE_NETWORK;
  }
  return env.NODE_ENV !== 'production';
}

export function isMetadataHostname(rawHostname) {
  const hostname = String(rawHostname ?? '')
    .trim()
    .toLowerCase()
    .replace(/^\[|\]$/g, '')
    .replace(/\.$/, '');
  return METADATA_HOSTNAMES.has(hostname);
}

export function isBlockedHostname(rawHostname) {
  const hostname = String(rawHostname ?? '')
    .trim()
    .toLowerCase()
    .replace(/^\[|\]$/g, '')
    .replace(/\.$/, '');
  return (
    isMetadataHostname(hostname) ||
    hostname === 'localhost' ||
    hostname.endsWith('.localhost') ||
    hostname.endsWith('.internal') ||
    hostname === 'localhost.localdomain'
  );
}

function ipv4FromHexGroups(highHex, lowHex) {
  const high = Number.parseInt(highHex, 16);
  const low = Number.parseInt(lowHex, 16);
  if (!Number.isInteger(high) || !Number.isInteger(low)) return null;
  return [high >> 8, high & 0xff, low >> 8, low & 0xff].join('.');
}

/** Normalizes a literal IPv4 or IPv6 address, including IPv4-mapped IPv6. */
export function normalizeIpAddress(rawAddress) {
  if (typeof rawAddress !== 'string') return null;
  let address = rawAddress.trim().toLowerCase();
  if (address.startsWith('[') && address.endsWith(']')) {
    address = address.slice(1, -1);
  }
  const zoneIndex = address.indexOf('%');
  if (zoneIndex !== -1) {
    address = address.slice(0, zoneIndex);
  }
  if (address.startsWith('::ffff:')) {
    const tail = address.slice(7);
    if (isIP(tail) === 4) {
      return { address: tail, family: 4 };
    }
    const hexGroups = /^([0-9a-f]{1,4}):([0-9a-f]{1,4})$/.exec(tail);
    if (hexGroups) {
      const mapped = ipv4FromHexGroups(hexGroups[1], hexGroups[2]);
      if (mapped) return { address: mapped, family: 4 };
    }
  }
  const family = isIP(address);
  if (family === 4 || family === 6) {
    return { address, family };
  }
  return null;
}

export function isBlockedIpAddress(rawAddress) {
  const normalized = normalizeIpAddress(rawAddress);
  if (!normalized) return false;
  if (normalized.family === 4) {
    return BLOCKED_IPV4.check(normalized.address, 'ipv4');
  }
  return BLOCKED_IPV6.check(normalized.address, 'ipv6');
}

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

export function validateHttpUrl(rawUrl, options = {}) {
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

  const hostname = url.hostname.toLowerCase().replace(/^\[|\]$/g, '').replace(/\.$/, '');
  if (isMetadataHostname(hostname)) {
    throw new NodeExecutionError('INVALID_TASK_CONFIG', 'The task URL host is not allowed.');
  }

  if (!isPrivateNetworkAllowed(options)) {
    const literal = normalizeIpAddress(hostname);
    if ((literal && isBlockedIpAddress(literal.address)) || isBlockedHostname(hostname)) {
      throw new NodeExecutionError(
        'INVALID_TASK_CONFIG',
        'The task URL host is not allowed in this environment.',
      );
    }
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
