export const DASHBOARD_RANGES = Object.freeze([
  { key: '24h', label: 'Last 24 hours', days: 1, bucket: 'hour' },
  { key: '7d', label: 'Last 7 days', days: 7, bucket: 'day' },
  { key: '31d', label: 'Last 31 days', days: 31, bucket: 'day' },
]);

const DAY_MS = 24 * 60 * 60 * 1000;

const ROLE_LABELS = Object.freeze({
  tenant_user: 'Tenant member',
  tenant_admin: 'Tenant administrator',
  platform_admin: 'Platform administrator',
});

function defaultPagination(limit) {
  return { limit, skip: 0, total: 0 };
}

function defaultPage(limit) {
  return {
    status: 'idle',
    error: null,
    items: [],
    pagination: defaultPagination(limit),
    range: null,
  };
}

export function createInitialDashboardState(overrides = {}) {
  return {
    contextStatus: 'idle',
    context: null,
    contextError: null,
    view: null,
    rangeKey: '7d',
    status: 'idle',
    data: null,
    error: null,
    failures: defaultPage(5),
    tenants: defaultPage(10),
    ...overrides,
  };
}

function resetPages(state) {
  return {
    ...state,
    status: 'idle',
    data: null,
    error: null,
    failures: defaultPage(5),
    tenants: defaultPage(10),
  };
}

function allowedView(context, view) {
  if (!context || !view) return false;
  if (view === 'platform') return Boolean(context.canAccess?.platformDashboard);
  if (view === 'tenant') return Boolean(context.canAccess?.tenantDashboard);
  return false;
}

export function allowedDashboardViews(context) {
  const views = [];
  if (context?.canAccess?.platformDashboard) views.push('platform');
  if (context?.canAccess?.tenantDashboard) views.push('tenant');
  return views;
}

function defaultViewFor(context) {
  if (context?.canAccess?.platformDashboard) return 'platform';
  if (context?.canAccess?.tenantDashboard) return 'tenant';
  return 'none';
}

export function dashboardReducer(state, action) {
  switch (action.type) {
    case 'CONTEXT_LOAD_START':
      return {
        ...resetPages(state),
        contextStatus: 'loading',
        contextError: null,
        context: null,
        view: null,
      };

    case 'CONTEXT_LOAD_SUCCESS': {
      const context = action.context;
      const requested = action.view;
      const view =
        allowedView(context, requested) ? requested : defaultViewFor(context);
      return {
        ...resetPages(state),
        contextStatus: 'ready',
        contextError: null,
        context,
        view,
      };
    }

    case 'CONTEXT_LOAD_ERROR':
      return {
        ...resetPages(state),
        contextStatus: 'error',
        contextError: action.error ?? 'Could not load administrator access.',
        context: null,
        view: null,
      };

    case 'CLEAR_CONTEXT':
      return {
        ...createInitialDashboardState({ rangeKey: state.rangeKey }),
      };

    case 'SET_VIEW':
      if (!allowedView(state.context, action.view) || action.view === state.view) {
        return state;
      }
      return {
        ...resetPages(state),
        view: action.view,
      };

    case 'SET_RANGE': {
      const exists = DASHBOARD_RANGES.some((option) => option.key === action.rangeKey);
      if (!exists || action.rangeKey === state.rangeKey) return state;
      return {
        ...resetPages(state),
        rangeKey: action.rangeKey,
      };
    }

    case 'LOAD_START':
      return {
        ...state,
        status: 'loading',
        error: null,
        data: null,
      };

    case 'LOAD_SUCCESS':
      return {
        ...state,
        status: 'ready',
        error: null,
        data: action.data,
      };

    case 'LOAD_ERROR':
      return {
        ...state,
        status: 'error',
        error: action.error ?? 'Could not load dashboard analytics.',
        data: null,
      };

    case 'SET_FAILURES_SKIP':
      return {
        ...state,
        failures: {
          ...state.failures,
          status: 'loading',
          error: null,
          pagination: { ...state.failures.pagination, skip: action.skip },
        },
      };

    case 'FAILURES_LOAD_START':
      return {
        ...state,
        failures: { ...state.failures, status: 'loading', error: null },
      };

    case 'FAILURES_LOAD_SUCCESS':
      return {
        ...state,
        failures: {
          status: 'ready',
          error: null,
          items: Array.isArray(action.payload?.data) ? action.payload.data : [],
          pagination: action.payload?.pagination ?? defaultPagination(5),
          range: action.payload?.range ?? null,
        },
      };

    case 'FAILURES_LOAD_ERROR':
      return {
        ...state,
        failures: {
          ...state.failures,
          status: 'error',
          error: action.error ?? 'Could not load recent failures.',
        },
      };

    case 'SET_TENANTS_SKIP':
      return {
        ...state,
        tenants: {
          ...state.tenants,
          status: 'loading',
          error: null,
          pagination: { ...state.tenants.pagination, skip: action.skip },
        },
      };

    case 'TENANTS_LOAD_START':
      return {
        ...state,
        tenants: { ...state.tenants, status: 'loading', error: null },
      };

    case 'TENANTS_LOAD_SUCCESS':
      return {
        ...state,
        tenants: {
          status: 'ready',
          error: null,
          items: Array.isArray(action.payload?.data) ? action.payload.data : [],
          pagination: action.payload?.pagination ?? defaultPagination(10),
          range: action.payload?.range ?? null,
        },
      };

    case 'TENANTS_LOAD_ERROR':
      return {
        ...state,
        tenants: {
          ...state.tenants,
          status: 'error',
          error: action.error ?? 'Could not load tenant quotas.',
        },
      };

    default:
      return state;
  }
}

export function isDashboardEmpty(data) {
  if (!data || typeof data !== 'object') return true;

  const summary = data.summary ?? {};
  const summaryKeys = [
    'executionsInRange',
    'completedExecutions',
    'failedExecutions',
    'compensatedExecutions',
    'cancelledExecutions',
    'activeExecutions',
    'retryAttempts',
    'retryExhausted',
    'compensationFailures',
    'dlqCreatedInRange',
    'openDlqItems',
  ];

  if (summaryKeys.some((key) => Number(summary[key]) > 0)) {
    return false;
  }

  if (
    (data.timeSeries ?? []).some((bucket) =>
      [
        bucket.totalExecutions,
        bucket.failedExecutions,
        bucket.retryExhausted,
        bucket.compensationFailures,
        bucket.dlqCreated,
        bucket.latencySampleCount,
      ].some((value) => Number(value) > 0),
    )
  ) {
    return false;
  }

  const breakdown = data.failureBreakdown ?? {};
  if (
    (breakdown.categories ?? []).length > 0 ||
    (breakdown.errorCodes ?? []).length > 0 ||
    (breakdown.workflows ?? []).length > 0 ||
    (breakdown.nodes ?? []).length > 0
  ) {
    return false;
  }

  if ((data.recentFailures ?? []).length > 0 || (data.recentDlq ?? []).length > 0) {
    return false;
  }

  return true;
}

/**
 * Derives the visible page state from server-verified context and load state.
 * This only chooses UI states; authorization is enforced by the backend.
 */
export function getDashboardViewState(state) {
  if (state.contextStatus === 'idle') return 'idle';
  if (state.contextStatus === 'loading') return 'loading';
  if (state.contextStatus === 'error') return 'context-error';
  if (
    !state.context?.canAccess?.tenantDashboard &&
    !state.context?.canAccess?.platformDashboard
  ) {
    return 'forbidden';
  }
  if (state.status === 'error') return 'error';
  if (state.status === 'loading' || state.status === 'idle' || !state.data) {
    return 'loading';
  }
  return isDashboardEmpty(state.data) ? 'empty' : 'ready';
}

export function buildRangeQuery(rangeKey = '7d', now = new Date()) {
  const option = DASHBOARD_RANGES.find((item) => item.key === rangeKey) ?? DASHBOARD_RANGES[1];
  const to = now instanceof Date ? now : new Date(now);
  const from = new Date(to.getTime() - option.days * DAY_MS);
  return {
    from: from.toISOString(),
    to: to.toISOString(),
    bucket: option.bucket,
  };
}

export function formatNumber(value) {
  if (value === null || value === undefined || Number.isNaN(Number(value))) {
    return '—';
  }
  return new Intl.NumberFormat('en-US').format(Number(value));
}

export function formatDurationMs(value) {
  if (value === null || value === undefined || !Number.isFinite(Number(value))) {
    return 'No data';
  }
  const ms = Math.max(0, Number(value));
  if (ms < 1000) return `${Math.round(ms)} ms`;
  if (ms < 60_000) return `${(ms / 1000).toFixed(1)} s`;
  const minutes = Math.floor(ms / 60_000);
  const seconds = Math.round((ms % 60_000) / 1000);
  return `${minutes}m ${seconds}s`;
}

export function formatDateTime(value) {
  if (!value) return '—';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '—';
  return `${date.toISOString().slice(0, 19).replace('T', ' ')} UTC`;
}

export function formatBucketLabel(value, bucket) {
  if (!value) return '—';
  const iso = new Date(value).toISOString();
  return bucket === 'hour' ? `${iso.slice(5, 10)} ${iso.slice(11, 16)}` : iso.slice(0, 10);
}

export function quotaPercent(usage, limit) {
  const used = Number(usage) || 0;
  const max = Number(limit);
  if (!Number.isFinite(max) || max <= 0) {
    return used > 0
      ? { percent: 100, widthPercent: 100, over: true }
      : { percent: 0, widthPercent: 0, over: false };
  }
  const percent = Math.round((used / max) * 100);
  return {
    percent,
    widthPercent: Math.min(100, Math.max(0, percent)),
    over: used > max,
  };
}

export function failureIntensity(bucket) {
  if (!bucket) return 0;
  return (
    (Number(bucket.failedExecutions) || 0) +
    (Number(bucket.retryExhausted) || 0) +
    (Number(bucket.compensationFailures) || 0) +
    (Number(bucket.dlqCreated) || 0)
  );
}

export function heatmapLevel(value, maximum) {
  const count = Number(value) || 0;
  const max = Number(maximum) || 0;
  if (count <= 0 || max <= 0) return 0;
  const ratio = count / max;
  if (ratio <= 0.25) return 1;
  if (ratio <= 0.5) return 2;
  if (ratio <= 0.75) return 3;
  return 4;
}

export function roleLabel(role) {
  return ROLE_LABELS[role] ?? 'API key user';
}

export function latencyChartPoints(series, width = 640, height = 190, padding = 32) {
  const safeSeries = Array.isArray(series) ? series : [];
  const values = [];
  for (const bucket of safeSeries) {
    if (Number.isFinite(bucket.averageDurationMs)) values.push(bucket.averageDurationMs);
    if (Number.isFinite(bucket.p95DurationMs)) values.push(bucket.p95DurationMs);
  }
  if (values.length === 0) return { points: [], maxValue: 0 };

  const maxValue = Math.max(1, ...values);
  const innerWidth = width - padding * 2;
  const innerHeight = height - padding * 2;
  const xFor = (index) =>
    safeSeries.length <= 1
      ? padding + innerWidth / 2
      : padding + (index / (safeSeries.length - 1)) * innerWidth;
  const pointFor = (index, value) => ({
    x: Number(xFor(index).toFixed(2)),
    y: Number((height - padding - (value / maxValue) * innerHeight).toFixed(2)),
  });

  const points = [];
  safeSeries.forEach((bucket, index) => {
    if (Number.isFinite(bucket.averageDurationMs)) {
      points.push({ kind: 'average', ...pointFor(index, bucket.averageDurationMs), bucketStart: bucket.bucketStart, value: bucket.averageDurationMs });
    }
    if (Number.isFinite(bucket.p95DurationMs)) {
      points.push({ kind: 'p95', ...pointFor(index, bucket.p95DurationMs), bucketStart: bucket.bucketStart, value: bucket.p95DurationMs });
    }
  });

  return { points, maxValue };
}
