import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  buildRangeQuery,
  createInitialDashboardState,
  dashboardReducer,
  failureIntensity,
  formatBucketLabel,
  formatDateTime,
  formatDurationMs,
  formatNumber,
  getDashboardViewState,
  heatmapLevel,
  isDashboardEmpty,
  latencyChartPoints,
  quotaPercent,
  roleLabel,
} from '../src/features/admin/dashboardState.js';

const DAY_MS = 24 * 60 * 60 * 1000;

function emptyAnalytics() {
  return {
    scope: 'tenant',
    summary: {
      workflowsTotal: 1,
      executionsInRange: 0,
      completedExecutions: 0,
      failedExecutions: 0,
      compensatedExecutions: 0,
      cancelledExecutions: 0,
      activeExecutions: 0,
      retryAttempts: 0,
      retryExhausted: 0,
      compensationFailures: 0,
      dlqCreatedInRange: 0,
      openDlqItems: 0,
    },
    timeSeries: [
      {
        bucketStart: '2026-12-17T00:00:00.000Z',
        totalExecutions: 0,
        failedExecutions: 0,
        retryExhausted: 0,
        compensationFailures: 0,
        dlqCreated: 0,
        latencySampleCount: 0,
        averageDurationMs: null,
        p95DurationMs: null,
      },
    ],
    failureBreakdown: { categories: [], errorCodes: [], workflows: [], nodes: [] },
    recentFailures: [],
    recentDlq: [],
  };
}

function activeAnalytics() {
  return {
    ...emptyAnalytics(),
    summary: { ...emptyAnalytics().summary, executionsInRange: 2, failedExecutions: 1 },
    timeSeries: [
      {
        bucketStart: '2026-12-17T00:00:00.000Z',
        totalExecutions: 2,
        failedExecutions: 1,
        retryExhausted: 0,
        compensationFailures: 0,
        dlqCreated: 1,
        latencySampleCount: 2,
        averageDurationMs: 150,
        p95DurationMs: 190,
      },
    ],
  };
}

describe('Week 4 admin dashboard state and formatting', () => {
  it('moves through loading, context error, overview error, and ready states', () => {
    let state = createInitialDashboardState();
    assert.equal(getDashboardViewState(state), 'idle');

    state = dashboardReducer(state, { type: 'CONTEXT_LOAD_START' });
    assert.equal(state.contextStatus, 'loading');
    assert.equal(state.context, null);
    assert.equal(getDashboardViewState(state), 'loading');

    state = dashboardReducer(state, {
      type: 'CONTEXT_LOAD_ERROR',
      error: 'Authentication failed.',
    });
    assert.equal(state.contextStatus, 'error');
    assert.equal(state.contextError, 'Authentication failed.');
    assert.equal(getDashboardViewState(state), 'context-error');

    state = dashboardReducer(state, { type: 'CONTEXT_LOAD_START' });
    state = dashboardReducer(state, {
      type: 'CONTEXT_LOAD_SUCCESS',
      context: {
        role: 'tenant_admin',
        permissions: ['analytics:tenant:read'],
        tenant: { name: 'Tenant A', slug: 'tenant-a' },
        canAccess: { tenantDashboard: true, platformDashboard: false },
      },
    });
    assert.equal(state.contextStatus, 'ready');
    assert.equal(state.view, 'tenant');
    assert.equal(getDashboardViewState(state), 'loading');

    state = dashboardReducer(state, { type: 'LOAD_START' });
    assert.equal(getDashboardViewState(state), 'loading');
    state = dashboardReducer(state, { type: 'LOAD_ERROR', error: 'Network down.' });
    assert.equal(state.status, 'error');
    assert.equal(state.error, 'Network down.');
    assert.equal(getDashboardViewState(state), 'error');

    state = dashboardReducer(state, { type: 'LOAD_START' });
    state = dashboardReducer(state, { type: 'LOAD_SUCCESS', data: activeAnalytics() });
    assert.equal(getDashboardViewState(state), 'ready');
  });

  it('selects platform view for platform admins and denies keys without permission', () => {
    let state = createInitialDashboardState();
    state = dashboardReducer(state, { type: 'CONTEXT_LOAD_START' });
    state = dashboardReducer(state, {
      type: 'CONTEXT_LOAD_SUCCESS',
      context: {
        role: 'platform_admin',
        canAccess: { tenantDashboard: true, platformDashboard: true },
      },
    });
    assert.equal(state.view, 'platform');

    state = dashboardReducer(state, { type: 'SET_VIEW', view: 'tenant' });
    assert.equal(state.view, 'tenant');
    state = dashboardReducer(state, { type: 'LOAD_SUCCESS', data: activeAnalytics() });
    assert.equal(state.data.scope, 'tenant');

    const unchanged = dashboardReducer(state, { type: 'SET_VIEW', view: 'unknown' });
    assert.equal(unchanged, state);

    state = dashboardReducer(state, { type: 'SET_RANGE', rangeKey: '31d' });
    assert.equal(state.rangeKey, '31d');
    assert.equal(state.data, null);
    assert.equal(state.status, 'idle');

    const forbidden = dashboardReducer(createInitialDashboardState(), {
      type: 'CONTEXT_LOAD_SUCCESS',
      context: {
        role: 'tenant_user',
        canAccess: { tenantDashboard: false, platformDashboard: false },
      },
    });
    assert.equal(forbidden.view, 'none');
    assert.equal(getDashboardViewState(forbidden), 'forbidden');
  });

  it('detects empty analytics and updates pagination without losing the overview', () => {
    const empty = emptyAnalytics();
    assert.equal(isDashboardEmpty(empty), true);
    assert.equal(isDashboardEmpty(activeAnalytics()), false);

    let state = createInitialDashboardState();
    state = dashboardReducer(state, { type: 'CONTEXT_LOAD_START' });
    state = dashboardReducer(state, {
      type: 'CONTEXT_LOAD_SUCCESS',
      context: { role: 'tenant_admin', canAccess: { tenantDashboard: true, platformDashboard: false } },
    });
    state = dashboardReducer(state, { type: 'LOAD_START' });
    state = dashboardReducer(state, { type: 'LOAD_SUCCESS', data: empty });
    assert.equal(getDashboardViewState(state), 'empty');

    state = dashboardReducer(state, { type: 'FAILURES_LOAD_START' });
    assert.equal(state.failures.status, 'loading');
    state = dashboardReducer(state, {
      type: 'FAILURES_LOAD_SUCCESS',
      payload: {
        data: [{ executionId: 'exec-1' }],
        pagination: { limit: 5, skip: 0, total: 11 },
        range: { from: '2026-12-10T00:00:00.000Z', to: '2026-12-17T00:00:00.000Z' },
      },
    });
    assert.equal(state.failures.items.length, 1);
    assert.equal(state.failures.pagination.total, 11);

    state = dashboardReducer(state, { type: 'SET_FAILURES_SKIP', skip: 5 });
    assert.equal(state.failures.pagination.skip, 5);
    assert.equal(state.failures.status, 'loading');
    assert.equal(state.data, empty, 'overview data stays visible while the failure page reloads');

    state = dashboardReducer(state, { type: 'FAILURES_LOAD_ERROR', error: 'Page failed.' });
    assert.equal(state.failures.status, 'error');
    assert.equal(state.failures.error, 'Page failed.');

    state = dashboardReducer(state, {
      type: 'TENANTS_LOAD_SUCCESS',
      payload: {
        data: [{ tenantId: 't1', slug: 'tenant-a' }],
        pagination: { limit: 10, skip: 0, total: 1 },
      },
    });
    assert.equal(state.tenants.items[0].slug, 'tenant-a');
    assert.equal(state.tenants.pagination.total, 1);
  });

  it('builds bounded UTC range queries and formats quota, heatmap, and latency values', () => {
    const now = new Date('2026-12-17T12:00:00.000Z');
    const dayRange = buildRangeQuery('24h', now);
    assert.equal(dayRange.bucket, 'hour');
    assert.equal(now.getTime() - new Date(dayRange.from).getTime(), DAY_MS);
    assert.equal(dayRange.to, now.toISOString());

    const weekRange = buildRangeQuery('7d', now);
    assert.equal(weekRange.bucket, 'day');
    assert.equal(now.getTime() - new Date(weekRange.from).getTime(), 7 * DAY_MS);

    const monthRange = buildRangeQuery('31d', now);
    assert.equal(monthRange.bucket, 'day');
    assert.equal(now.getTime() - new Date(monthRange.from).getTime(), 31 * DAY_MS);

    assert.deepEqual(quotaPercent(5, 10), { percent: 50, widthPercent: 50, over: false });
    assert.deepEqual(quotaPercent(11, 10), { percent: 110, widthPercent: 100, over: true });
    assert.deepEqual(quotaPercent(0, 0), { percent: 0, widthPercent: 0, over: false });
    assert.deepEqual(quotaPercent(2, 0), { percent: 100, widthPercent: 100, over: true });

    assert.equal(formatNumber(1200), '1,200');
    assert.equal(formatNumber(null), '—');
    assert.equal(formatDurationMs(null), 'No data');
    assert.equal(formatDurationMs(450), '450 ms');
    assert.equal(formatDurationMs(1500), '1.5 s');
    assert.equal(formatDurationMs(65_000), '1m 5s');
    assert.equal(formatDateTime('2026-12-17T12:34:56.000Z'), '2026-12-17 12:34:56 UTC');
    assert.equal(formatDateTime(null), '—');
    assert.equal(formatBucketLabel('2026-12-17T12:00:00.000Z', 'hour'), '12-17 12:00');
    assert.equal(formatBucketLabel('2026-12-17T00:00:00.000Z', 'day'), '2026-12-17');
    assert.equal(roleLabel('platform_admin'), 'Platform administrator');
    assert.equal(roleLabel('tenant_user'), 'Tenant member');

    assert.equal(
      failureIntensity({
        failedExecutions: 2,
        retryExhausted: 1,
        compensationFailures: 1,
        dlqCreated: 3,
      }),
      7,
    );
    assert.equal(heatmapLevel(0, 10), 0);
    assert.equal(heatmapLevel(2, 10), 1);
    assert.equal(heatmapLevel(5, 10), 2);
    assert.equal(heatmapLevel(7, 10), 3);
    assert.equal(heatmapLevel(10, 10), 4);

    const chart = latencyChartPoints([
      { bucketStart: '2026-12-16T00:00:00.000Z', averageDurationMs: 100, p95DurationMs: 200 },
      { bucketStart: '2026-12-17T00:00:00.000Z', averageDurationMs: 300, p95DurationMs: null },
    ]);
    assert.equal(chart.maxValue, 300);
    assert.equal(chart.points.length, 3);
    assert.equal(chart.points.some((point) => point.kind === 'average'), true);
    assert.equal(chart.points.some((point) => point.kind === 'p95'), true);
    assert.deepEqual(latencyChartPoints([]), { points: [], maxValue: 0 });
  });
});
