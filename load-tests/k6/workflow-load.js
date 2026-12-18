import http from 'k6/http';
import { sleep } from 'k6';
import { Counter, Rate, Trend } from 'k6/metrics';

const manifest = JSON.parse(open(__ENV.MANIFEST));
const BASE_URL = manifest.baseUrl;
const WORKFLOWS = manifest.workflows;
const TENANT_KEYS = manifest.tenantKeys;
const DASHBOARD_KEYS = manifest.dashboardKeys || {};

const scenarios = {
  workflow: {
    exec: 'runWorkflow',
    ...manifest.k6.workflow,
  },
};

if (manifest.k6.dashboard) {
  scenarios.dashboard = {
    exec: 'runDashboard',
    ...manifest.k6.dashboard,
  };
}

export const options = {
  scenarios,
  setupTimeout: '60s',
  teardownTimeout: '60s',
  summaryTrendStats: ['avg', 'min', 'med', 'max', 'p(90)', 'p(95)', 'p(99)'],
};

const executionAttempts = new Counter('execution_attempts');
const executionHttpOk = new Rate('execution_http_ok');
const executionHttpErrors = new Counter('execution_http_errors');
const executionHttpConflicts = new Counter('execution_http_conflicts');
const executionExpected = new Rate('execution_expected');
const executionNetworkErrors = new Counter('execution_network_errors');
const executionRequestDuration = new Trend('execution_request_duration', true);
const executionE2eDuration = new Trend('execution_e2e_duration', true);
const executionCompleted = new Counter('execution_completed_count');
const executionFailed = new Counter('execution_failed_count');
const executionCompensated = new Counter('execution_compensated_count');
const executionOther = new Counter('execution_other_count');

const dashboardTenantDuration = new Trend('dashboard_tenant_duration', true);
const dashboardPlatformDuration = new Trend('dashboard_platform_duration', true);
const dashboardTenantOk = new Rate('dashboard_tenant_ok');
const dashboardPlatformOk = new Rate('dashboard_platform_ok');

const RANGE_TO = new Date().toISOString();
const RANGE_FROM = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000).toISOString();
const DASHBOARD_QUERY = `from=${encodeURIComponent(RANGE_FROM)}&to=${encodeURIComponent(RANGE_TO)}&bucket=day`;

function pollUntilTerminal(executionId, apiKey) {
  const pollDeadline = Date.now() + Number(__ENV.POLL_TIMEOUT_MS || 15000);
  const pollIntervalSeconds = Number(__ENV.POLL_INTERVAL_MS || 250) / 1000;
  let status = null;

  while (Date.now() < pollDeadline) {
    sleep(pollIntervalSeconds);
    let poll;
    try {
      poll = http.get(`${BASE_URL}/executions/${executionId}`, {
        headers: { Authorization: `Bearer ${apiKey}` },
        timeout: '10s',
        tags: { endpoint: 'execution_poll' },
      });
    } catch (_error) {
      continue;
    }
    if (poll.status !== 200) continue;
    try {
      const payload = poll.json();
      status = payload?.data?.status ?? status;
    } catch (_error) {
      continue;
    }
    if (status && !['PENDING', 'RUNNING', 'WAITING', 'COMPENSATING'].includes(status)) {
      return status;
    }
  }

  return status && !['PENDING', 'RUNNING', 'WAITING', 'COMPENSATING'].includes(status)
    ? status
    : 'POLL_TIMEOUT';
}

export function runWorkflow() {
  const workflow = WORKFLOWS[(__VU - 1) % WORKFLOWS.length];
  const apiKey = TENANT_KEYS[workflow.tenantSlug];
  const payload = JSON.stringify({
    workflowId: workflow.workflowId,
    input: {
      amount: __VU % 2 === 0 ? 75 : 25,
      value: __ITER,
      route: __VU % 2 === 0 ? 'true' : 'false',
    },
  });

  executionAttempts.add(1);
  const startedAt = Date.now();
  let response;

  try {
    response = http.post(`${BASE_URL}/executions`, payload, {
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
      },
      timeout: '45s',
      tags: { endpoint: 'execution' },
    });
  } catch (_error) {
    executionNetworkErrors.add(1);
    executionHttpOk.add(false);
    executionExpected.add(false);
    sleep(0.05);
    return;
  }

  executionRequestDuration.add(response.timings.duration);

  let data = null;
  try {
    data = response.json()?.data ?? null;
  } catch (_error) {
    data = null;
  }

  const httpOk = response.status === 200 || response.status === 201;
  executionHttpOk.add(httpOk);
  if (!httpOk) executionHttpErrors.add(1);
  if (response.status === 409) {
    // One active execution per workflow is enforced by a unique partial index.
    // A 409 means the VU reused a workflow that still has an active execution.
    executionHttpConflicts.add(1);
  }

  const executionId = data?.executionId ?? null;
  let status = data?.status ?? null;

  if (httpOk && executionId && ['PENDING', 'RUNNING', 'WAITING', 'COMPENSATING'].includes(status)) {
    status = pollUntilTerminal(executionId, apiKey);
  }

  executionE2eDuration.add(Date.now() - startedAt);
  const expected =
    httpOk && status !== null && workflow.expectedStatuses.includes(status);
  executionExpected.add(expected);

  if (status === 'COMPLETED') executionCompleted.add(1);
  else if (status === 'FAILED') executionFailed.add(1);
  else if (status === 'COMPENSATED') executionCompensated.add(1);
  else executionOther.add(1);
}

function timeDashboard(url, apiKey) {
  try {
    const response = http.get(url, {
      headers: { Authorization: `Bearer ${apiKey}` },
      timeout: '15s',
      tags: { endpoint: 'dashboard' },
    });
    return { ok: response.status === 200, duration: response.timings.duration };
  } catch (_error) {
    return { ok: false, duration: null };
  }
}

export function runDashboard() {
  const tenantResult = timeDashboard(
    `${BASE_URL}/admin/dashboard/overview?${DASHBOARD_QUERY}`,
    DASHBOARD_KEYS.tenant,
  );
  dashboardTenantOk.add(tenantResult.ok);
  if (tenantResult.duration !== null) dashboardTenantDuration.add(tenantResult.duration);

  const platformResult = timeDashboard(
    `${BASE_URL}/admin/platform/overview?${DASHBOARD_QUERY}`,
    DASHBOARD_KEYS.platform,
  );
  dashboardPlatformOk.add(platformResult.ok);
  if (platformResult.duration !== null) {
    dashboardPlatformDuration.add(platformResult.duration);
  }

  sleep(1);
}

export default runWorkflow;
