import pino from 'pino';
import { env } from './env.js';

const REDACTION_PATHS = [
  'req.headers.authorization',
  'req.headers.cookie',
  'headers.authorization',
  'authorization',
  'apiKey',
  'rawKey',
  'secret',
  'secretHash',
  'password',
  'MONGODB_URI',
  'uri',
  '*.authorization',
  '*.apiKey',
  '*.rawKey',
  '*.secret',
  '*.secretHash',
  '*.password',
  '*.MONGODB_URI',
  '*.uri',
];

export const logger = pino({
  level: env.NODE_ENV === 'test' ? 'silent' : 'info',
  redact: {
    paths: REDACTION_PATHS,
    censor: '[REDACTED]',
  },
});

const MONGO_URI_PATTERN = /mongodb(?:\+srv)?:\/\/[^\s"'`]+/gi;
const API_KEY_PATTERN = /\bwfk_[a-f0-9]{16,64}_[A-Za-z0-9_-]{16,256}\b/g;
const BEARER_PATTERN = /\bBearer[ \t]+[^\s"']+/gi;
const SECRET_ASSIGNMENT_PATTERN =
  /\b(api[_-]?key|pepper|password|secret|token|authorization)\s*[:=]\s*[^\s,;"']+/gi;

/**
 * Removes credentials, raw API keys, bearer tokens, and connection strings from
 * free-form log text. Structured log redaction is configured above; this is a
 * second guard for database and transport error messages.
 */
export function redactSensitiveText(value) {
  if (typeof value !== 'string') {
    return value;
  }

  return value
    .replace(MONGO_URI_PATTERN, '[REDACTED_URI]')
    .replace(API_KEY_PATTERN, '[REDACTED_API_KEY]')
    .replace(BEARER_PATTERN, 'Bearer [REDACTED]')
    .replace(SECRET_ASSIGNMENT_PATTERN, '$1=[REDACTED]');
}
