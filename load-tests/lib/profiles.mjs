const MIXED = Object.freeze(['delay_short', 'dag_small', 'condition', 'dag_large']);
const FAILURE_MIX = Object.freeze([
  'transient',
  'transient',
  'transient',
  'transient',
  'compensation',
  'compensation',
  'compensation',
  'dlq',
  'dlq',
  'dlq',
]);

function k6Profile({
  label,
  description,
  tenants,
  perTenant,
  pattern,
  workflowScenario,
  dashboardDuration,
  serverEnv = {},
  pollTimeoutMs = 15000,
  pollIntervalMs = 250,
  inspectDlq = false,
}) {
  return {
    type: 'k6',
    label,
    description,
    pollTimeoutMs,
    pollIntervalMs,
    inspectDlq,
    seed: { tenants, perTenant, pattern, issueAdminKeys: true },
    k6: {
      workflow: workflowScenario,
      dashboard: dashboardDuration
        ? {
            executor: 'constant-vus',
            vus: 1,
            duration: dashboardDuration,
            startTime: '1s',
            gracefulStop: '5s',
          }
        : null,
    },
    serverEnv,
  };
}

export const PROFILES = Object.freeze({
  baseline: k6Profile({
    label: 'Baseline load',
    description: '10 VUs run the smallest delay workflow for 10 seconds.',
    tenants: 2,
    perTenant: 6,
    pattern: ['delay_short'],
    workflowScenario: {
      executor: 'constant-vus',
      vus: 10,
      duration: '10s',
      gracefulStop: '10s',
    },
    dashboardDuration: '10s',
  }),
  ramp: k6Profile({
    label: 'Gradually increasing concurrency',
    description: 'Ramping VUs: 10, 25, 50, then 100 VUs in 5-second stages.',
    tenants: 10,
    perTenant: 11,
    pattern: MIXED,
    workflowScenario: {
      executor: 'ramping-vus',
      startVUs: 0,
      stages: [
        { duration: '5s', target: 10 },
        { duration: '5s', target: 25 },
        { duration: '5s', target: 50 },
        { duration: '5s', target: 100 },
      ],
      gracefulRampDown: '10s',
    },
    dashboardDuration: '20s',
  }),
  p100: k6Profile({
    label: '100 concurrent pipelines',
    description: '100 constant VUs run mixed DAGs, conditions, and delays for 15 seconds.',
    tenants: 10,
    perTenant: 11,
    pattern: MIXED,
    workflowScenario: {
      executor: 'constant-vus',
      vus: 100,
      duration: '15s',
      gracefulStop: '10s',
    },
    dashboardDuration: '15s',
  }),
  p500: k6Profile({
    label: '500 concurrent pipelines',
    description: '500 constant VUs run mixed DAGs, conditions, and delays for 20 seconds.',
    tenants: 25,
    perTenant: 21,
    pattern: MIXED,
    workflowScenario: {
      executor: 'constant-vus',
      vus: 500,
      duration: '20s',
      gracefulStop: '15s',
    },
    dashboardDuration: '20s',
  }),
  p1000: k6Profile({
    label: '1,000 concurrent pipeline target',
    description:
      '1,000 constant VUs submit concurrently for 20 seconds. Each VU owns a unique workflow so the one-active-execution-per-workflow index does not serialize the run.',
    tenants: 50,
    perTenant: 21,
    pattern: MIXED,
    workflowScenario: {
      executor: 'constant-vus',
      vus: 1000,
      duration: '20s',
      gracefulStop: '30s',
    },
    dashboardDuration: '20s',
  }),
  sustained: k6Profile({
    label: 'Sustained load',
    description: '100 constant VUs run for 60 seconds to observe steady-state memory and latency drift.',
    tenants: 10,
    perTenant: 11,
    pattern: MIXED,
    workflowScenario: {
      executor: 'constant-vus',
      vus: 100,
      duration: '60s',
      gracefulStop: '10s',
    },
    dashboardDuration: '60s',
  }),
  burst: k6Profile({
    label: 'Burst load',
    description: 'Rapid ramp from 0 to 500 VUs in 2 seconds, 6 seconds at 500 VUs, then ramp down.',
    tenants: 25,
    perTenant: 21,
    pattern: MIXED,
    workflowScenario: {
      executor: 'ramping-vus',
      startVUs: 0,
      stages: [
        { duration: '2s', target: 500 },
        { duration: '6s', target: 500 },
        { duration: '2s', target: 0 },
      ],
      gracefulRampDown: '30s',
    },
    dashboardDuration: '10s',
  }),
  failure_heavy: k6Profile({
    label: 'Failure-heavy mix',
    description:
      '100 VUs for 20 seconds: 40% transient HTTP retries, 30% Saga compensation, and 30% permanent DLQ failures.',
        tenants: 10,
    perTenant: 11,
    pattern: FAILURE_MIX,
    workflowScenario: {
      executor: 'constant-vus',
      vus: 100,
      duration: '20s',
      gracefulStop: '15s',
    },
    dashboardDuration: '20s',
    inspectDlq: true,
  }),
  scheduler: k6Profile({
    label: 'Durable retry scheduler load',
    description:
      '100 VUs each submit one execution with inline retry driving disabled. POST returns WAITING; k6 polls each execution to completion through the MongoDB retry scheduler.',
    tenants: 10,
    perTenant: 11,
    pattern: ['transient'],
    workflowScenario: {
      executor: 'per-vu-iterations',
      vus: 100,
      iterations: 1,
      maxDuration: '90s',
      gracefulStop: '10s',
    },
    dashboardDuration: '20s',
    serverEnv: { EXECUTION_AUTO_DRIVE_RETRIES: 'false' },
    pollTimeoutMs: 60000,
    pollIntervalMs: 500,
  }),
  sandbox: k6Profile({
    label: 'Sandbox transform, 2 workers',
    description:
      '2 VUs for 10 seconds run Worker Thread transform scripts, aligned to the default sandbox limit of 2 concurrent workers.',
    tenants: 1,
    perTenant: 3,
    pattern: ['sandbox'],
    workflowScenario: {
      executor: 'constant-vus',
      vus: 2,
      duration: '10s',
      gracefulStop: '10s',
    },
    dashboardDuration: null,
    serverEnv: { SANDBOX_MAX_CONCURRENT_WORKERS: '2' },
  }),
  sandbox_w8: k6Profile({
    label: 'Sandbox transform, 8 workers',
    description:
      '8 VUs for 10 seconds run Worker Thread transform scripts, aligned to 8 concurrent sandbox workers.',
    tenants: 2,
    perTenant: 5,
    pattern: ['sandbox'],
    workflowScenario: {
      executor: 'constant-vus',
      vus: 8,
      duration: '10s',
      gracefulStop: '10s',
    },
    dashboardDuration: null,
    serverEnv: { SANDBOX_MAX_CONCURRENT_WORKERS: '8' },
  }),
  sandbox_overload: k6Profile({
    label: 'Sandbox transform overload, 2 workers',
    description:
      '20 VUs for 10 seconds exceed the default limit of 2 sandbox workers to measure SANDBOX_CONCURRENCY_LIMIT rejections and DLQ creation.',
    tenants: 5,
    perTenant: 5,
    pattern: ['sandbox'],
    workflowScenario: {
      executor: 'constant-vus',
      vus: 20,
      duration: '10s',
      gracefulStop: '10s',
    },
    dashboardDuration: null,
    serverEnv: { SANDBOX_MAX_CONCURRENT_WORKERS: '2' },
  }),
  websocket: {
    type: 'websocket',
    label: 'WebSocket trace subscribers',
    description:
      '100 WebSocket subscriptions across 5 tenants (20 per tenant), each subscribed to a 1.5 second execution. Measures connection success and live event delivery latency.',
    seed: { tenants: 5, perTenant: 20, pattern: ['ws_long'], issueAdminKeys: true },
    serverEnv: {
      WS_TRACE_MAX_CONNECTIONS_PER_TENANT: '25',
      WS_TRACE_MAX_SUBSCRIPTIONS_PER_CONNECTION: '1',
      WS_TRACE_MAX_SUBSCRIPTIONS_PER_TENANT: '25',
      WS_TRACE_MESSAGE_RATE_MAX: '100',
    },
  },
  recovery: {
    type: 'recovery',
    label: 'Restart recovery and retry scheduler',
    description:
      'Kill the API during one long delay execution and one waiting retry, restart it, and verify interrupted-execution recovery plus scheduler resume latency.',
    seed: { tenants: 1, perTenant: 2, pattern: ['recovery_long', 'recovery_retry'], issueAdminKeys: false },
    serverEnv: {},
  },
});
