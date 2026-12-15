import { MissingTenantContextError, ValidationError } from '../shared/errors/index.js';

const OBJECT_ID_PATTERN = /^[a-f\d]{24}$/i;

// Only objects created by createVerifiedTenantContext() are registered here.
// A plain object such as { tenantId: "..." } is never a trusted context.
const verifiedContexts = new WeakSet();

function normalizeTenantId(tenantId) {
  let value;

  if (tenantId && typeof tenantId === 'object' && typeof tenantId.toHexString === 'function') {
    value = tenantId.toHexString();
  } else if (typeof tenantId === 'string') {
    value = tenantId.trim();
  }

  if (!value || !OBJECT_ID_PATTERN.test(value)) {
    throw new ValidationError('A valid tenant ID is required to create a verified tenant context.');
  }

  return value.toLowerCase();
}

/**
 * Trusted server-side entry point for a verified tenant identity.
 *
 * Task 1 calls this only from tests. In Task 2, API-key authentication must
 * call it after the key is verified. Routes and controllers must never create
 * a context from request headers, query strings, or body fields.
 */
export function createVerifiedTenantContext(tenantId) {
  const context = Object.freeze({ tenantId: normalizeTenantId(tenantId) });
  verifiedContexts.add(context);
  return context;
}

/**
 * Returns the trusted tenant ID or throws before any database operation runs.
 * Tenant-scoped repositories call this as their first step.
 */
export function requireTenantContext(context) {
  if (!context || typeof context !== 'object' || !verifiedContexts.has(context)) {
    throw new MissingTenantContextError();
  }

  return context.tenantId;
}
