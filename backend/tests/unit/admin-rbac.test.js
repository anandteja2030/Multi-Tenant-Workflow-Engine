import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  getPermissionsForRole,
  isPlatformAdmin,
  normalizeRole,
  PERMISSIONS,
  ROLE_PERMISSIONS,
  ROLES,
} from '../../src/modules/admin/rbac.js';
import {
  ANALYTICS_DEFAULT_RANGE_DAYS,
  ANALYTICS_MAX_RANGE_DAYS,
  buildUtcBucketStarts,
  parseFailuresQuery,
  parseOverviewQuery,
  resolveAnalyticsRange,
  startOfUtcDay,
} from '../../src/modules/admin/admin.schema.js';
import {
  DEFAULT_TENANT_QUOTA,
  normalizeTenantQuota,
  TENANT_QUOTA_LIMITS,
} from '../../src/modules/tenants/tenant.quota.js';

const DAY_MS = 24 * 60 * 60 * 1000;

describe('Week 4 admin RBAC and analytics validation', () => {
  it('defines separate tenant-admin and platform-admin roles and permissions', () => {
    assert.deepEqual(ROLE_PERMISSIONS[ROLES.TENANT_USER], []);
    assert.deepEqual(ROLE_PERMISSIONS[ROLES.TENANT_ADMIN], [
      PERMISSIONS.ANALYTICS_TENANT_READ,
    ]);
    assert.deepEqual(ROLE_PERMISSIONS[ROLES.PLATFORM_ADMIN], [
      PERMISSIONS.ANALYTICS_TENANT_READ,
      PERMISSIONS.ANALYTICS_PLATFORM_READ,
    ]);
    assert.equal(getPermissionsForRole('tenant_admin').includes(PERMISSIONS.ANALYTICS_PLATFORM_READ), false);
    assert.equal(getPermissionsForRole('platform_admin').includes(PERMISSIONS.ANALYTICS_PLATFORM_READ), true);
    assert.equal(normalizeRole(undefined), ROLES.TENANT_USER);
    assert.throws(() => normalizeRole('platform_admin_extra'), TypeError);
    assert.deepEqual([...getPermissionsForRole('unknown_role')], []);
    assert.equal(isPlatformAdmin({ role: 'tenant_admin', permissions: [PERMISSIONS.ANALYTICS_PLATFORM_READ] }), false);
    assert.equal(isPlatformAdmin({ role: 'platform_admin', permissions: [] }), false);
    assert.equal(
      isPlatformAdmin({
        role: 'platform_admin',
        permissions: [PERMISSIONS.ANALYTICS_PLATFORM_READ],
      }),
      true,
    );
  });

  it('validates tenant quota defaults, partial updates, and safe bounds', () => {
    assert.deepEqual({ ...normalizeTenantQuota() }, { ...DEFAULT_TENANT_QUOTA });
    const custom = normalizeTenantQuota({ maxWorkflows: 5, maxActiveExecutions: 2 });
    assert.equal(custom.maxWorkflows, 5);
    assert.equal(custom.maxActiveExecutions, 2);
    assert.equal(custom.maxExecutionsPerDay, DEFAULT_TENANT_QUOTA.maxExecutionsPerDay);
    assert.equal(Object.isFrozen(custom), true);

    const merged = normalizeTenantQuota({ maxWorkflows: 7 }, { maxRetriesPerDay: 12 });
    assert.equal(merged.maxWorkflows, 7);
    assert.equal(merged.maxRetriesPerDay, 12);

    assert.throws(() => normalizeTenantQuota({ unknown: 1 }), /unsupported fields/i);
    assert.throws(() => normalizeTenantQuota({ maxWorkflows: 0 }), /quota.maxWorkflows/);
    assert.throws(
      () => normalizeTenantQuota({ maxWorkflows: TENANT_QUOTA_LIMITS.maxWorkflows.max + 1 }),
      /quota.maxWorkflows/,
    );
    assert.throws(() => normalizeTenantQuota({ maxRetriesPerDay: 1.5 }), /quota.maxRetriesPerDay/);
    assert.throws(() => normalizeTenantQuota('not-an-object'), /must be an object/i);
  });

  it('parses strict analytics queries and rejects unknown fields', () => {
    const overview = parseOverviewQuery({
      from: '2026-12-01T00:00:00.000Z',
      to: '2026-12-02T00:00:00.000Z',
      bucket: 'hour',
    });
    assert.equal(overview.bucket, 'hour');

    assert.throws(() => parseOverviewQuery({ tenantId: 'abc' }), /Analytics query is invalid/);
    assert.throws(() => parseOverviewQuery({ bucket: 'minute' }), /Analytics query is invalid/);
    assert.throws(() => parseOverviewQuery({ from: '2026-12-01' }), /Analytics query is invalid/);
    assert.throws(() => parseFailuresQuery({ limit: 101 }), /Failure list query is invalid/);
    assert.throws(() => parseFailuresQuery({ skip: -1 }), /Failure list query is invalid/);
  });

  it('resolves default and custom bounded UTC ranges with hourly limits', () => {
    const now = new Date('2026-12-17T12:00:00.000Z');
    const defaults = resolveAnalyticsRange(parseOverviewQuery({}), { now });
    assert.equal(defaults.to.toISOString(), now.toISOString());
    assert.equal(
      defaults.from.toISOString(),
      new Date(now.getTime() - ANALYTICS_DEFAULT_RANGE_DAYS * DAY_MS).toISOString(),
    );
    assert.equal(defaults.bucket, 'day');
    assert.equal(defaults.timeZone, 'UTC');

    const custom = resolveAnalyticsRange(
      parseOverviewQuery({
        from: '2026-12-10T00:00:00Z',
        to: '2026-12-12T00:00:00Z',
        bucket: 'hour',
      }),
      { now },
    );
    assert.equal(custom.from.toISOString(), '2026-12-10T00:00:00.000Z');
    assert.equal(custom.bucket, 'hour');

    assert.throws(
      () => resolveAnalyticsRange(
        parseOverviewQuery({
          from: '2026-12-12T00:00:00Z',
          to: '2026-12-12T00:00:00Z',
        }),
        { now },
      ),
      /from must be earlier than to/,
    );
    assert.throws(
      () => resolveAnalyticsRange(
        parseOverviewQuery({
          from: '2026-11-01T00:00:00Z',
          to: '2026-12-17T00:00:00Z',
        }),
        { now },
      ),
      new RegExp(`cannot exceed ${ANALYTICS_MAX_RANGE_DAYS} days`),
    );
    assert.throws(
      () => resolveAnalyticsRange(
        parseOverviewQuery({
          from: '2026-12-01T00:00:00Z',
          to: '2026-12-10T00:00:00Z',
          bucket: 'hour',
        }),
        { now },
      ),
      /Hourly buckets can cover at most 7 days/,
    );
  });

  it('builds aligned UTC buckets and UTC day starts', () => {
    const starts = buildUtcBucketStarts(
      new Date('2026-12-17T10:15:00.000Z'),
      new Date('2026-12-17T13:05:00.000Z'),
      'hour',
    );
    assert.deepEqual(
      starts.map((date) => date.toISOString()),
      [
        '2026-12-17T10:00:00.000Z',
        '2026-12-17T11:00:00.000Z',
        '2026-12-17T12:00:00.000Z',
        '2026-12-17T13:00:00.000Z',
      ],
    );
    assert.equal(
      startOfUtcDay(new Date('2026-12-17T23:59:59.000Z')).toISOString(),
      '2026-12-17T00:00:00.000Z',
    );
  });
});
