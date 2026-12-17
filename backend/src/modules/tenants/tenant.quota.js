import { ValidationError } from '../../shared/errors/index.js';

export const DEFAULT_TENANT_QUOTA = Object.freeze({
  maxWorkflows: 100,
  maxExecutionsPerDay: 1000,
  maxActiveExecutions: 20,
  maxRetriesPerDay: 5000,
  maxDlqItems: 500,
});

export const TENANT_QUOTA_LIMITS = Object.freeze({
  maxWorkflows: Object.freeze({ min: 1, max: 100_000 }),
  maxExecutionsPerDay: Object.freeze({ min: 1, max: 1_000_000 }),
  maxActiveExecutions: Object.freeze({ min: 1, max: 1_000 }),
  maxRetriesPerDay: Object.freeze({ min: 0, max: 1_000_000 }),
  maxDlqItems: Object.freeze({ min: 0, max: 100_000 }),
});

const QUOTA_FIELDS = Object.freeze(Object.keys(DEFAULT_TENANT_QUOTA));

/**
 * Returns a complete, validated quota object. Missing fields inherit from the
 * base or safe defaults. Unknown fields and out-of-range values are rejected.
 */
export function normalizeTenantQuota(input, base = DEFAULT_TENANT_QUOTA) {
  if (input !== undefined && input !== null && (typeof input !== 'object' || Array.isArray(input))) {
    throw new ValidationError('Tenant quota must be an object.');
  }

  if (input) {
    const unknown = Object.keys(input).filter((key) => !QUOTA_FIELDS.includes(key));
    if (unknown.length > 0) {
      throw new ValidationError('Tenant quota contains unsupported fields.', unknown.map((field) => ({
        field: `quota.${field}`,
        message: 'Unsupported quota field.',
      })));
    }
  }

  const merged = { ...DEFAULT_TENANT_QUOTA };

  if (base && typeof base === 'object') {
    for (const field of QUOTA_FIELDS) {
      if (base[field] !== undefined) merged[field] = base[field];
    }
  }

  if (input) {
    for (const field of QUOTA_FIELDS) {
      if (input[field] !== undefined) merged[field] = input[field];
    }
  }

  for (const field of QUOTA_FIELDS) {
    const value = merged[field];
    const limits = TENANT_QUOTA_LIMITS[field];

    if (
      typeof value !== 'number' ||
      !Number.isInteger(value) ||
      value < limits.min ||
      value > limits.max
    ) {
      throw new ValidationError(
        `quota.${field} must be an integer between ${limits.min} and ${limits.max}.`,
        [{ field: `quota.${field}`, message: `Must be an integer between ${limits.min} and ${limits.max}.` }],
      );
    }
  }

  return Object.freeze({ ...merged });
}
