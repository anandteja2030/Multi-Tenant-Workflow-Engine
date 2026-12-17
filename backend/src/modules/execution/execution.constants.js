export const EXECUTION_STATUSES = Object.freeze([
  'PENDING',
  'RUNNING',
  'WAITING',
  'COMPLETED',
  'FAILED',
  'COMPENSATING',
  'COMPENSATED',
  'CANCELLED',
]);

export const TERMINAL_EXECUTION_STATUSES = Object.freeze([
  'COMPLETED',
  'FAILED',
  'COMPENSATED',
  'CANCELLED',
]);

export const ACTIVE_EXECUTION_STATUSES = Object.freeze([
  'PENDING',
  'RUNNING',
  'WAITING',
  'COMPENSATING',
]);

export const EXECUTION_TRANSITIONS = Object.freeze({
  PENDING: Object.freeze(['RUNNING', 'FAILED', 'CANCELLED']),
  RUNNING: Object.freeze([
    'WAITING',
    'COMPLETED',
    'FAILED',
    'COMPENSATING',
    'CANCELLED',
  ]),
  WAITING: Object.freeze(['RUNNING', 'FAILED', 'CANCELLED']),
  COMPLETED: Object.freeze([]),
  FAILED: Object.freeze([]),
  COMPENSATING: Object.freeze(['COMPENSATED', 'FAILED', 'CANCELLED']),
  COMPENSATED: Object.freeze([]),
  CANCELLED: Object.freeze([]),
});

export const CANCELLABLE_EXECUTION_STATUSES = Object.freeze(['PENDING', 'WAITING']);

export const NODE_EXECUTION_STATUSES = Object.freeze([
  'PENDING',
  'RUNNING',
  'RETRY_SCHEDULED',
  'COMPLETED',
  'FAILED',
  'SKIPPED',
  'UNCERTAIN',
]);

export const SAGA_STATUSES = Object.freeze([
  'RUNNING',
  'COMPLETED',
  'FAILED',
  'COMPENSATING',
  'COMPENSATED',
  'PARTIALLY_COMPENSATED',
  'CANCELLED',
]);

export const COMPENSATION_STATUSES = Object.freeze([
  'NOT_REQUIRED',
  'PENDING',
  'RUNNING',
  'COMPLETED',
  'FAILED',
  'UNCERTAIN',
]);

export const SAGA_TRANSITIONS = Object.freeze({
  RUNNING: Object.freeze(['COMPLETED', 'FAILED', 'COMPENSATING', 'CANCELLED']),
  COMPENSATING: Object.freeze(['COMPENSATED', 'PARTIALLY_COMPENSATED', 'FAILED', 'CANCELLED']),
  COMPLETED: Object.freeze([]),
  FAILED: Object.freeze([]),
  COMPENSATED: Object.freeze([]),
  PARTIALLY_COMPENSATED: Object.freeze([]),
  CANCELLED: Object.freeze([]),
});
