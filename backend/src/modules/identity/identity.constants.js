export const API_KEY_MODEL_NAME = 'ApiKey';

export const API_KEY_PREFIX = 'wfk_';

export const API_KEY_KEY_ID_BYTES = 12;

export const API_KEY_SECRET_BYTES = 32;

export const MIN_PEPPER_LENGTH = 32;

export const KEY_ID_PATTERN = /^[a-f0-9]{16,64}$/;

export const API_KEY_FORMAT_PATTERN = /^wfk_([a-f0-9]{16,64})_([A-Za-z0-9_-]{32,256})$/;

export const API_KEY_SCOPES = Object.freeze([
  'workflows:read',
  'workflows:write',
  'keys:read',
  'keys:write',
  'executions:read',
  'executions:write',
  'dlq:read',
  'dlq:write',
]);

export const DEFAULT_API_KEY_SCOPES = Object.freeze(['workflows:read', 'workflows:write']);

export const API_KEY_USAGE_THROTTLE_MS = 60_000;

export const AUTH_FAILURE_MESSAGE = 'Authentication failed.';
