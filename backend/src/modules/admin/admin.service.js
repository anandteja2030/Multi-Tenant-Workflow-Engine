import { redactSensitiveText } from '../../config/logger.js';
import { requireTenantContext } from '../../db/tenant-context.js';
import { ForbiddenError, NotFoundError } from '../../shared/errors/index.js';
import { normalizeTenantQuota } from '../tenants/tenant.quota.js';
import {
  buildUtcBucketStarts,
  parseFailuresQuery,
  parseOverviewQuery,
  parsePlatformTenantsQuery,
  resolveAnalyticsRange,
  startOfUtcDay,
  ANALYTICS_TIMEZONE,
} from './admin.schema.js';
import {
  isPlatformAdmin,
  PERMISSIONS,
  ROLES,
} from './rbac.js';

const METRIC_SOURCES = Object.freeze({
  summary: 'MongoDB counts and aggregations over tenant-scoped workflows, executions, node executions, retries, sagas, and DLQ records.',
  failureHeatmap: 'UTC buckets from execution, retry exhaustion, compensation failure, and DLQ creation timestamps in the selected range.',
  executionLatency: 'WorkflowExecution.completedAt minus startedAt for executions created in the selected range.',
  nodeLatency: 'NodeExecution.completedAt minus startedAt for finished nodes created in the selected range.',
  retryWait: 'Actual wait between consecutive attempts in persisted RetryTask attemptHistory entries.',
  scheduledRetryDelay: 'Scheduled wait from RetryTask.lastAttemptAt to nextAttemptAt for retry records created in the selected range.',
  quotas: 'Tenant.quota configured limits and current usage. Quotas are displayed, not enforced, in Week 4 Task 1.',
  workerUtilization:
    'Not available. The single-process API has no separate worker pool, so the dashboard reports execution-processing latency instead.',
  timeZone: 'All date filters and buckets use UTC.',
});

function assertPlatformAdmin(auth) {
  if (!isPlatformAdmin(auth)) {
    throw new ForbiddenError();
  }
}

function safeErrorSummary(error) {
  const source = error && typeof error === 'object' ? error : {};
  const code = typeof source.code === 'string' && source.code.trim()
    ? source.code.trim().slice(0, 80)
    : 'UNKNOWN';
  const rawMessage = typeof source.message === 'string' && source.message.trim()
    ? source.message
    : 'The operation failed.';
  const redacted = redactSensitiveText(rawMessage);
  const message = String(redacted ?? 'The operation failed.').slice(0, 500);
  const statusCode =
    Number.isInteger(source.statusCode) && source.statusCode >= 100 && source.statusCode <= 599
      ? source.statusCode
      : null;

  return { code, message, statusCode };
}

function sanitizeRecentFailure(item) {
  return {
    executionId: item.executionId,
    workflowId: item.workflowId,
    status: item.status,
    error: {
      ...safeErrorSummary(item.error),
      nodeId:
        typeof item.error?.nodeId === 'string' && item.error.nodeId.trim()
          ? item.error.nodeId.trim().slice(0, 128)
          : null,
    },
    createdAt: item.createdAt,
    startedAt: item.startedAt ?? null,
    completedAt: item.completedAt ?? null,
    ...(item.tenantSlug !== undefined ? { tenantSlug: item.tenantSlug } : {}),
  };
}

function sanitizeRecentDlq(item) {
  return {
    dlqId: item.dlqId,
    executionId: item.executionId,
    workflowId: item.workflowId,
    nodeId: item.nodeId,
    failureCategory: item.failureCategory,
    status: item.status,
    attemptCount: item.attemptCount,
    error: safeErrorSummary(item.error),
    createdAt: item.createdAt,
    lastAttemptAt: item.lastAttemptAt,
    ...(item.tenantSlug !== undefined ? { tenantSlug: item.tenantSlug } : {}),
  };
}

function isoRange(range) {
  return {
    from: range.from.toISOString(),
    to: range.to.toISOString(),
    bucket: range.bucket,
  };
}

function mergeTimeSeries(raw, bucketStarts) {
  const executions = new Map(
    (raw.executionBuckets ?? []).map((row) => [new Date(row.bucketStart).toISOString(), row]),
  );
  const retries = new Map(
    (raw.retryBuckets ?? []).map((row) => [new Date(row.bucketStart).toISOString(), row]),
  );
  const dlq = new Map(
    (raw.dlqBuckets ?? []).map((row) => [new Date(row.bucketStart).toISOString(), row]),
  );
  const compensation = new Map(
    (raw.compensationBuckets ?? []).map((row) => [new Date(row.bucketStart).toISOString(), row]),
  );
  const latency = new Map(
    (raw.latencyBuckets ?? []).map((row) => [new Date(row.bucketStart).toISOString(), row]),
  );

  return bucketStarts.map((start) => {
    const key = start.toISOString();
    const execution = executions.get(key);
    const retry = retries.get(key);
    const dlqRow = dlq.get(key);
    const compensationRow = compensation.get(key);
    const latencyRow = latency.get(key);

    return {
      bucketStart: key,
      totalExecutions: execution?.totalExecutions ?? 0,
      completedExecutions: execution?.completedExecutions ?? 0,
      failedExecutions: execution?.failedExecutions ?? 0,
      compensatedExecutions: execution?.compensatedExecutions ?? 0,
      retryExhausted: retry?.retryExhausted ?? 0,
      compensationFailures: compensationRow?.compensationFailures ?? 0,
      dlqCreated: dlqRow?.dlqCreated ?? 0,
      latencySampleCount: latencyRow?.sampleCount ?? 0,
      averageDurationMs: latencyRow?.averageMs ?? null,
      medianDurationMs: latencyRow?.medianMs ?? null,
      p95DurationMs: latencyRow?.p95Ms ?? null,
    };
  });
}

function quotaUsageSummary(summary) {
  return {
    workflowsTotal: summary.workflowsTotal ?? 0,
    executionsToday: summary.executionsToday,
    activeExecutions: summary.activeExecutions,
    retryAttemptsToday: summary.retryAttemptsToday,
    openDlqItems: summary.openDlqItems,
  };
}

export function createAdminService({
  analyticsRepository,
  tenantRepository,
  now = () => new Date(),
}) {
  if (!analyticsRepository || !tenantRepository) {
    throw new TypeError('Admin analytics and tenant repositories are required.');
  }

  async function loadTenant(context) {
    const tenantId = requireTenantContext(context);
    const tenant = await tenantRepository.findById(tenantId);
    if (!tenant) {
      throw new NotFoundError('Tenant not found.');
    }
    return tenant;
  }

  return Object.freeze({
    async getContext(context, auth) {
      const tenant = await loadTenant(context);
      const role = auth?.role ?? ROLES.TENANT_USER;
      const permissions = Array.isArray(auth?.permissions) ? [...auth.permissions] : [];

      return {
        role,
        permissions,
        tenant: {
          tenantId: String(tenant._id),
          name: tenant.name,
          slug: tenant.slug,
          status: tenant.status,
          quota: normalizeTenantQuota(tenant.quota),
        },
        canAccess: {
          tenantDashboard: permissions.includes(PERMISSIONS.ANALYTICS_TENANT_READ),
          platformDashboard: isPlatformAdmin(auth),
        },
      };
    },

    async getTenantOverview(context, query = {}) {
      requireTenantContext(context);
      const current = now();
      const parsed = parseOverviewQuery(query);
      const range = resolveAnalyticsRange(parsed, { now: current });
      const dayStart = startOfUtcDay(current);
      const bucketStarts = buildUtcBucketStarts(range.from, range.to, range.bucket);
      const tenant = await loadTenant(context);

      const [
        summary,
        rawTimeSeries,
        latency,
        failureBreakdown,
        recentDlq,
        recentFailures,
      ] = await Promise.all([
        analyticsRepository.getTenantSummary(context, range, dayStart),
        analyticsRepository.getTenantTimeSeries(context, range, range.bucket),
        analyticsRepository.getTenantLatency(context, range),
        analyticsRepository.getTenantFailureBreakdown(context, range),
        analyticsRepository.getTenantRecentDlq(context, range, 5),
        analyticsRepository.getTenantRecentFailures(context, range, { limit: 5, skip: 0 }),
      ]);

      return {
        scope: 'tenant',
        tenant: {
          tenantId: String(tenant._id),
          name: tenant.name,
          slug: tenant.slug,
        },
        timeZone: ANALYTICS_TIMEZONE,
        range: isoRange(range),
        generatedAt: current.toISOString(),
        summary,
        quota: {
          configured: normalizeTenantQuota(tenant.quota),
          usage: quotaUsageSummary(summary),
        },
        timeSeries: mergeTimeSeries(rawTimeSeries, bucketStarts),
        failureBreakdown: {
          categories: failureBreakdown.categories,
          errorCodes: failureBreakdown.errorCodes,
          workflows: failureBreakdown.workflows,
          nodes: failureBreakdown.nodes,
        },
        latency,
        recentFailures: (recentFailures.items ?? []).map(sanitizeRecentFailure),
        recentFailuresTotal: recentFailures.total ?? 0,
        recentDlq: (recentDlq ?? []).map(sanitizeRecentDlq),
        metricSources: METRIC_SOURCES,
      };
    },

    async getTenantFailures(context, query = {}) {
      requireTenantContext(context);
      const parsed = parseFailuresQuery(query);
      const range = resolveAnalyticsRange({ ...parsed, bucket: 'day' }, { now: now() });
      const limit = parsed.limit ?? 20;
      const skip = parsed.skip ?? 0;
      const result = await analyticsRepository.getTenantRecentFailures(context, range, {
        limit,
        skip,
      });

      return {
        items: (result.items ?? []).map(sanitizeRecentFailure),
        pagination: { limit, skip, total: result.total ?? 0 },
        range: { from: range.from.toISOString(), to: range.to.toISOString() },
        timeZone: ANALYTICS_TIMEZONE,
      };
    },

    async getPlatformOverview(context, auth, query = {}) {
      requireTenantContext(context);
      assertPlatformAdmin(auth);
      const current = now();
      const parsed = parseOverviewQuery(query);
      const range = resolveAnalyticsRange(parsed, { now: current });
      const bucketStarts = buildUtcBucketStarts(range.from, range.to, range.bucket);

      const [
        summary,
        rawTimeSeries,
        latency,
        failureBreakdown,
        recentDlq,
        recentFailures,
        tenantPage,
      ] = await Promise.all([
        analyticsRepository.getPlatformSummary(auth, range, startOfUtcDay(current)),
        analyticsRepository.getPlatformTimeSeries(auth, range, range.bucket),
        analyticsRepository.getPlatformLatency(auth, range),
        analyticsRepository.getPlatformFailureBreakdown(auth, range),
        analyticsRepository.getPlatformRecentDlq(auth, range, 5),
        analyticsRepository.getPlatformRecentFailures(auth, range, { limit: 5, skip: 0 }),
        tenantRepository.listPage({ limit: 1, skip: 0 }),
      ]);

      return {
        scope: 'platform',
        timeZone: ANALYTICS_TIMEZONE,
        range: isoRange(range),
        generatedAt: current.toISOString(),
        summary: {
          ...summary,
          tenantsTotal: tenantPage.pagination.total,
        },
        timeSeries: mergeTimeSeries(rawTimeSeries, bucketStarts),
        failureBreakdown: {
          categories: failureBreakdown.categories,
          errorCodes: failureBreakdown.errorCodes,
          workflows: failureBreakdown.workflows,
          nodes: failureBreakdown.nodes,
        },
        latency,
        recentFailures: (recentFailures.items ?? []).map(sanitizeRecentFailure),
        recentFailuresTotal: recentFailures.total ?? 0,
        recentDlq: (recentDlq ?? []).map(sanitizeRecentDlq),
        metricSources: METRIC_SOURCES,
      };
    },

    async getPlatformTenants(context, auth, query = {}) {
      requireTenantContext(context);
      assertPlatformAdmin(auth);
      const current = now();
      const parsed = parsePlatformTenantsQuery(query);
      const range = resolveAnalyticsRange({ ...parsed, bucket: 'day' }, { now: current });
      const limit = parsed.limit ?? 20;
      const skip = parsed.skip ?? 0;
      const page = await tenantRepository.listPage({ limit, skip });
      const ids = page.items.map((tenant) => String(tenant._id));
      const usageMap = await analyticsRepository.getPlatformTenantUsage(
        auth,
        ids,
        range,
        startOfUtcDay(current),
      );

      const rows = page.items.map((tenant) => {
        const id = String(tenant._id);
        const usage = usageMap.get(id);
        return {
          tenantId: id,
          name: tenant.name,
          slug: tenant.slug,
          status: tenant.status,
          createdAt: tenant.createdAt ?? null,
          quota: normalizeTenantQuota(tenant.quota),
          usage: {
            workflowsTotal: usage?.workflowsTotal ?? 0,
            executionsInRange: usage?.executionsInRange ?? 0,
            completedExecutionsInRange: usage?.completedExecutionsInRange ?? 0,
            failedExecutionsInRange: usage?.failedExecutionsInRange ?? 0,
            activeExecutions: usage?.activeExecutions ?? 0,
            executionsToday: usage?.executionsToday ?? 0,
            retryAttemptsToday: usage?.retryAttemptsToday ?? 0,
            retryExhaustedInRange: usage?.retryExhaustedInRange ?? 0,
            openDlqItems: usage?.openDlqItems ?? 0,
            dlqCreatedInRange: usage?.dlqCreatedInRange ?? 0,
          },
        };
      });

      return {
        rows,
        pagination: page.pagination,
        range: { from: range.from.toISOString(), to: range.to.toISOString() },
        timeZone: ANALYTICS_TIMEZONE,
        generatedAt: current.toISOString(),
      };
    },
  });
}
