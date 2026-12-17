export const ROLES = Object.freeze({
  TENANT_USER: 'tenant_user',
  TENANT_ADMIN: 'tenant_admin',
  PLATFORM_ADMIN: 'platform_admin',
});

export const ROLE_VALUES = Object.freeze(Object.values(ROLES));

export const PERMISSIONS = Object.freeze({
  ANALYTICS_TENANT_READ: 'analytics:tenant:read',
  ANALYTICS_PLATFORM_READ: 'analytics:platform:read',
});

export const PERMISSION_VALUES = Object.freeze(Object.values(PERMISSIONS));

export const ROLE_PERMISSIONS = Object.freeze({
  [ROLES.TENANT_USER]: Object.freeze([]),
  [ROLES.TENANT_ADMIN]: Object.freeze([PERMISSIONS.ANALYTICS_TENANT_READ]),
  [ROLES.PLATFORM_ADMIN]: Object.freeze([
    PERMISSIONS.ANALYTICS_TENANT_READ,
    PERMISSIONS.ANALYTICS_PLATFORM_READ,
  ]),
});

export const ROLE_DESCRIPTIONS = Object.freeze({
  [ROLES.TENANT_USER]: 'Ordinary tenant API key. Existing scope checks still apply; no admin dashboard permission.',
  [ROLES.TENANT_ADMIN]: 'Tenant administrator. Can read analytics and quotas for the verified tenant only.',
  [ROLES.PLATFORM_ADMIN]: 'Platform administrator. Can read platform-wide analytics and tenant quota summaries.',
});

export function normalizeRole(role) {
  if (role === undefined || role === null || role === '') {
    return ROLES.TENANT_USER;
  }

  if (typeof role !== 'string' || !ROLE_VALUES.includes(role)) {
    throw new TypeError('Unsupported API key role.');
  }

  return role;
}

export function getPermissionsForRole(role) {
  let normalized;

  try {
    normalized = normalizeRole(role);
  } catch {
    return Object.freeze([]);
  }

  return ROLE_PERMISSIONS[normalized];
}

export function hasPermission(auth, permission) {
  return Boolean(
    auth &&
      Array.isArray(auth.permissions) &&
      auth.permissions.includes(permission),
  );
}

export function isPlatformAdmin(auth) {
  return Boolean(
    auth &&
      auth.role === ROLES.PLATFORM_ADMIN &&
      hasPermission(auth, PERMISSIONS.ANALYTICS_PLATFORM_READ),
  );
}
