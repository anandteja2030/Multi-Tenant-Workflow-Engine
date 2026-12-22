import { useEffect, useReducer, useState } from 'react';
import { Link } from 'react-router-dom';
import { adminApi } from '../../services/adminApi.js';
import { getApiErrorMessage, hasApiKey, setApiKey } from '../../services/apiClient.js';
import {
  DASHBOARD_RANGES,
  allowedDashboardViews,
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
  latencyChartPoints,
  quotaPercent,
  roleLabel,
} from './dashboardState.js';
import '../../styles/admin-dashboard.css';

function QuotaUsageRow({ label, usage, limit }) {
  const ratio = quotaPercent(usage, limit);
  return (
    <li className={`quota-row${ratio.over ? ' is-over' : ''}`}>
      <div className="quota-row__head">
        <span>{label}</span>
        <span>
          {formatNumber(usage)} / {formatNumber(limit)}{' '}
          <strong>{ratio.percent}%</strong>
        </span>
      </div>
      <div
        className="quota-bar"
        role="progressbar"
        aria-label={`${label} usage`}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={ratio.widthPercent}
      >
        <span style={{ width: `${ratio.widthPercent}%` }} />
      </div>
    </li>
  );
}

function QuotaCell({ usage, limit }) {
  const ratio = quotaPercent(usage, limit);
  return (
    <span className={ratio.over ? 'quota-cell is-over' : 'quota-cell'}>
      {formatNumber(usage)} / {formatNumber(limit)}
    </span>
  );
}

function QuotaSection({ state, data }) {
  if (data.scope === 'tenant') {
    const configured = data.quota?.configured ?? {};
    const usage = data.quota?.usage ?? {};
    return (
      <section className="admin-section" aria-labelledby="quota-heading">
        <div className="admin-section__head">
          <div>
            <p className="section-kicker">Configured limits</p>
            <h2 id="quota-heading">Tenant quota and usage</h2>
          </div>
          <p className="admin-note">
            Quotas are shown for monitoring and are not enforced in Week 4 Task 1. Daily counters use
            UTC.
          </p>
        </div>
        <div className="quota-card">
          <p className="quota-card__tenant">
            <strong>{data.tenant?.name ?? 'Current tenant'}</strong>{' '}
            <span>{data.tenant?.slug}</span>
          </p>
          <ul className="quota-list">
            <QuotaUsageRow label="Workflows (total)" usage={usage.workflowsTotal} limit={configured.maxWorkflows} />
            <QuotaUsageRow label="Executions today" usage={usage.executionsToday} limit={configured.maxExecutionsPerDay} />
            <QuotaUsageRow label="Active executions now" usage={usage.activeExecutions} limit={configured.maxActiveExecutions} />
            <QuotaUsageRow label="Retry attempts today" usage={usage.retryAttemptsToday} limit={configured.maxRetriesPerDay} />
            <QuotaUsageRow label="Open DLQ items" usage={usage.openDlqItems} limit={configured.maxDlqItems} />
          </ul>
        </div>
      </section>
    );
  }

  const page = state.tenants;
  const pagination = page.pagination ?? { limit: 10, skip: 0, total: 0 };
  const pageStart = pagination.skip + (page.items.length > 0 ? 1 : 0);
  const pageEnd = pagination.skip + page.items.length;

  return (
    <section className="admin-section" aria-labelledby="quota-heading">
      <div className="admin-section__head">
        <div>
          <p className="section-kicker">Platform tenant view</p>
          <h2 id="quota-heading">Tenant quota and usage</h2>
        </div>
        <p className="admin-note">All tenants are paged. Quotas are displayed, not enforced.</p>
      </div>

      {page.status === 'error' ? (
        <div className="admin-alert" role="alert">
          Could not load tenant quotas: {page.error}
          <button type="button" className="button button--secondary button--small" onClick={() => state.retryTenants?.()}>
            Retry
          </button>
        </div>
      ) : null}

      {page.status === 'loading' && page.items.length === 0 ? (
        <p className="admin-loading-inline" role="status">Loading tenant quotas…</p>
      ) : page.items.length === 0 && page.status !== 'error' ? (
        <p className="admin-empty">No tenants exist yet.</p>
      ) : (
        <>
          <div className="admin-table-wrap">
            <table className="admin-table">
              <caption className="visually-hidden">Tenant quota and current usage in UTC</caption>
              <thead>
                <tr>
                  <th scope="col">Tenant</th>
                  <th scope="col">Status</th>
                  <th scope="col">Workflows</th>
                  <th scope="col">Executions today</th>
                  <th scope="col">Active now</th>
                  <th scope="col">Retry attempts today</th>
                  <th scope="col">Open DLQ items</th>
                </tr>
              </thead>
              <tbody>
                {page.items.map((row) => (
                  <tr key={row.tenantId}>
                    <th scope="row">
                      <span className="tenant-name">{row.name}</span>
                      <span className="tenant-slug">{row.slug}</span>
                    </th>
                    <td>{row.status}</td>
                    <td><QuotaCell usage={row.usage.workflowsTotal} limit={row.quota.maxWorkflows} /></td>
                    <td><QuotaCell usage={row.usage.executionsToday} limit={row.quota.maxExecutionsPerDay} /></td>
                    <td><QuotaCell usage={row.usage.activeExecutions} limit={row.quota.maxActiveExecutions} /></td>
                    <td><QuotaCell usage={row.usage.retryAttemptsToday} limit={row.quota.maxRetriesPerDay} /></td>
                    <td><QuotaCell usage={row.usage.openDlqItems} limit={row.quota.maxDlqItems} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="admin-pagination" aria-label="Tenant quota pagination">
            <span>
              {page.items.length > 0 ? `${pageStart}–${pageEnd} of ${formatNumber(pagination.total)}` : `0 of ${formatNumber(pagination.total)}`}
            </span>
            <div className="admin-pagination__buttons">
              <button
                type="button"
                className="button button--secondary button--small"
                disabled={pagination.skip === 0 || page.status === 'loading'}
                onClick={() => state.onTenantsPage?.(Math.max(0, pagination.skip - pagination.limit))}
              >
                Previous
              </button>
              <button
                type="button"
                className="button button--secondary button--small"
                disabled={
                  pagination.skip + pagination.limit >= pagination.total ||
                  page.status === 'loading'
                }
                onClick={() => state.onTenantsPage?.(pagination.skip + pagination.limit)}
              >
                Next
              </button>
            </div>
          </div>
        </>
      )}
    </section>
  );
}

function FailureHeatmap({ data }) {
  const series = data.timeSeries ?? [];
  const bucket = data.range?.bucket ?? 'day';
  const maxIntensity = Math.max(1, ...series.map(failureIntensity));
  const hasFailures = series.some((item) => failureIntensity(item) > 0);

  return (
    <section className="admin-section" aria-labelledby="heatmap-heading">
      <div className="admin-section__head">
        <div>
          <p className="section-kicker">Failure visualization</p>
          <h2 id="heatmap-heading">Failure heatmap</h2>
        </div>
        <p className="admin-note">
          UTC {bucket} buckets. Cell value = failed executions + retry exhaustion + compensation
          failures + new DLQ items.
        </p>
      </div>

      {!hasFailures ? (
        <p className="admin-empty">No failures were recorded in this date range.</p>
      ) : (
        <>
          <ul className="heatmap-grid" aria-label="Failure heatmap by UTC time bucket">
            {series.map((item) => {
              const value = failureIntensity(item);
              const level = heatmapLevel(value, maxIntensity);
              const label = formatBucketLabel(item.bucketStart, bucket);
              const description = `${formatDateTime(item.bucketStart)}: ${item.failedExecutions ?? 0} failed executions, ${item.retryExhausted ?? 0} retry exhaustion, ${item.compensationFailures ?? 0} compensation failures, ${item.dlqCreated ?? 0} new DLQ items`;
              return (
                <li className="heatmap-item" key={item.bucketStart}>
                  <span
                    className={`heat-cell heat-cell--${level}`}
                    role="img"
                    aria-label={description}
                    title={description}
                  >
                    {value}
                  </span>
                  <span className="heat-label">{label}</span>
                </li>
              );
            })}
          </ul>
          <div className="heatmap-legend" aria-label="Heatmap intensity legend">
            <span><i className="heat-swatch heat-cell--0" aria-hidden="true" /> None</span>
            <span><i className="heat-swatch heat-cell--1" aria-hidden="true" /> Low</span>
            <span><i className="heat-swatch heat-cell--2" aria-hidden="true" /> Medium</span>
            <span><i className="heat-swatch heat-cell--3" aria-hidden="true" /> High</span>
            <span><i className="heat-swatch heat-cell--4" aria-hidden="true" /> Highest</span>
          </div>
        </>
      )}

      <div className="breakdown-grid">
        <article className="breakdown-card">
          <h3>DLQ failure categories</h3>
          {(data.failureBreakdown?.categories ?? []).length === 0 ? (
            <p className="admin-empty">No dead-letter categories in this range.</p>
          ) : (
            <ul className="bar-list">
              {data.failureBreakdown.categories.map((item) => {
                const max = Math.max(
                  1,
                  ...data.failureBreakdown.categories.map((entry) => entry.count),
                );
                return (
                  <li key={item.category}>
                    <div className="bar-list__head">
                      <span>{item.category}</span>
                      <strong>{formatNumber(item.count)}</strong>
                    </div>
                    <div className="bar-track" aria-hidden="true">
                      <span style={{ width: `${Math.round((item.count / max) * 100)}%` }} />
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </article>

        <article className="breakdown-card">
          <h3>Execution error codes</h3>
          {(data.failureBreakdown?.errorCodes ?? []).length === 0 ? (
            <p className="admin-empty">No execution errors in this range.</p>
          ) : (
            <ul className="compact-list">
              {data.failureBreakdown.errorCodes.map((item) => (
                <li key={item.code}>
                  <span>{item.code}</span>
                  <strong>{formatNumber(item.count)}</strong>
                </li>
              ))}
            </ul>
          )}
        </article>
      </div>

      <div className="breakdown-grid">
        <article className="breakdown-card">
          <h3>Workflow failures</h3>
          {(data.failureBreakdown?.workflows ?? []).length === 0 ? (
            <p className="admin-empty">No failed workflows in this range.</p>
          ) : (
            <div className="admin-table-wrap">
              <table className="admin-table admin-table--compact">
                <thead>
                  <tr><th scope="col">Workflow</th><th scope="col">Failed executions</th></tr>
                </thead>
                <tbody>
                  {data.failureBreakdown.workflows.map((item) => (
                    <tr key={item.workflowId}>
                      <td>
                        <span className="tenant-name">{item.workflowName}</span>
                        <span className="tenant-slug">{item.workflowId}</span>
                      </td>
                      <td>{formatNumber(item.failedExecutions)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </article>

        <article className="breakdown-card">
          <h3>Node failures</h3>
          {(data.failureBreakdown?.nodes ?? []).length === 0 ? (
            <p className="admin-empty">No failed nodes in this range.</p>
          ) : (
            <div className="admin-table-wrap">
              <table className="admin-table admin-table--compact">
                <thead>
                  <tr><th scope="col">Node</th><th scope="col">Action</th><th scope="col">Failures</th></tr>
                </thead>
                <tbody>
                  {data.failureBreakdown.nodes.map((item) => (
                    <tr key={`${item.nodeId}:${item.action}`}>
                      <td>{item.nodeId}</td>
                      <td>{item.action}</td>
                      <td>{formatNumber(item.failureCount)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </article>
      </div>
    </section>
  );
}

function LatencySection({ data }) {
  const latency = data.latency ?? {};
  const execution = latency.execution ?? {};
  const node = latency.node ?? {};
  const retryWait = latency.retryWait ?? {};
  const scheduled = latency.scheduledRetryDelay ?? {};
  const series = data.timeSeries ?? [];
  const { points, maxValue } = latencyChartPoints(series);
  const averagePoints = points.filter((point) => point.kind === 'average');
  const p95Points = points.filter((point) => point.kind === 'p95');
  const lineFor = (items) => items.map((item) => `${item.x},${item.y}`).join(' ');

  return (
    <section className="admin-section" aria-labelledby="latency-heading">
      <div className="admin-section__head">
        <div>
          <p className="section-kicker">Execution-processing latency</p>
          <h2 id="latency-heading">Latency and scheduling waits</h2>
        </div>
        <p className="admin-note">
          {latency.workerUtilization?.reason ??
            'No separate worker pool exists. Metrics show execution-processing latency.'}
        </p>
      </div>

      <div className="latency-grid">
        <article className="latency-card">
          <h3>Execution duration</h3>
          <p className="latency-card__hint">completedAt − startedAt, executions created in range</p>
          <dl className="metric-list">
            <div><dt>Average</dt><dd>{formatDurationMs(execution.averageMs)}</dd></div>
            <div><dt>Median</dt><dd>{formatDurationMs(execution.medianMs)}</dd></div>
            <div><dt>p95</dt><dd>{formatDurationMs(execution.p95Ms)}</dd></div>
            <div><dt>Samples</dt><dd>{formatNumber(execution.sampleCount ?? 0)}</dd></div>
          </dl>
        </article>

        <article className="latency-card">
          <h3>Node execution duration</h3>
          <p className="latency-card__hint">NodeExecution.completedAt − startedAt</p>
          <dl className="metric-list">
            <div><dt>Average</dt><dd>{formatDurationMs(node.averageMs)}</dd></div>
            <div><dt>Median</dt><dd>{formatDurationMs(node.medianMs)}</dd></div>
            <div><dt>p95</dt><dd>{formatDurationMs(node.p95Ms)}</dd></div>
            <div><dt>Samples</dt><dd>{formatNumber(node.sampleCount ?? 0)}</dd></div>
          </dl>
        </article>

        <article className="latency-card">
          <h3>Retry delay</h3>
          <p className="latency-card__hint">Actual wait between persisted retry attempts</p>
          <dl className="metric-list">
            <div><dt>Average</dt><dd>{formatDurationMs(retryWait.averageMs)}</dd></div>
            <div><dt>Median</dt><dd>{formatDurationMs(retryWait.medianMs)}</dd></div>
            <div><dt>p95</dt><dd>{formatDurationMs(retryWait.p95Ms)}</dd></div>
            <div><dt>Samples</dt><dd>{formatNumber(retryWait.sampleCount ?? 0)}</dd></div>
          </dl>
        </article>

        <article className="latency-card">
          <h3>Scheduler waiting</h3>
          <p className="latency-card__hint">RetryTask nextAttemptAt − lastAttemptAt</p>
          <dl className="metric-list">
            <div><dt>Average delay</dt><dd>{formatDurationMs(scheduled.averageMs)}</dd></div>
            <div><dt>p95 delay</dt><dd>{formatDurationMs(scheduled.p95Ms)}</dd></div>
            <div><dt>Pending retries</dt><dd>{formatNumber(latency.pendingRetries ?? 0)}</dd></div>
            <div><dt>Samples</dt><dd>{formatNumber(scheduled.sampleCount ?? 0)}</dd></div>
          </dl>
        </article>
      </div>

      {averagePoints.length === 0 ? (
        <p className="admin-empty">No finished execution durations exist in this date range.</p>
      ) : (
        <div className="latency-chart">
          <svg viewBox="0 0 640 190" role="img" aria-label="Execution latency over time. Average and p95 duration in milliseconds.">
            <line x1="32" y1="158" x2="608" y2="158" className="chart-axis" />
            <line x1="32" y1="32" x2="608" y2="32" className="chart-grid-line" />
            <text x="4" y="36" className="chart-label">{formatDurationMs(maxValue)}</text>
            <text x="4" y="160" className="chart-label">0</text>
            {averagePoints.length > 1 ? (
              <polyline points={lineFor(averagePoints)} className="chart-line chart-line--average" />
            ) : null}
            {p95Points.length > 1 ? (
              <polyline points={lineFor(p95Points)} className="chart-line chart-line--p95" />
            ) : null}
            {averagePoints.map((point) => (
              <circle key={`avg-${point.bucketStart}`} cx={point.x} cy={point.y} r="4" className="chart-dot chart-dot--average">
                <title>Average {formatDurationMs(point.value)} at {formatDateTime(point.bucketStart)}</title>
              </circle>
            ))}
            {p95Points.map((point) => (
              <circle key={`p95-${point.bucketStart}`} cx={point.x} cy={point.y} r="4" className="chart-dot chart-dot--p95">
                <title>p95 {formatDurationMs(point.value)} at {formatDateTime(point.bucketStart)}</title>
              </circle>
            ))}
          </svg>
          <div className="chart-legend">
            <span><i className="chart-swatch chart-swatch--average" aria-hidden="true" /> Average duration</span>
            <span><i className="chart-swatch chart-swatch--p95" aria-hidden="true" /> p95 duration</span>
          </div>
        </div>
      )}

      <details className="metric-sources">
        <summary>Metric definitions and measurement sources</summary>
        <ul>
          <li>Execution latency: {data.metricSources?.executionLatency}</li>
          <li>Node latency: {data.metricSources?.nodeLatency}</li>
          <li>Retry delay: {data.metricSources?.retryWait}</li>
          <li>Scheduler waiting: {data.metricSources?.scheduledRetryDelay}</li>
          <li>Worker utilization: {data.metricSources?.workerUtilization}</li>
          <li>Time zone: {data.metricSources?.timeZone}</li>
        </ul>
      </details>
    </section>
  );
}

function RecentFailures({ state, data }) {
  const isTenant = data.scope === 'tenant';
  const page = state.failures;
  const items = isTenant ? page.items : data.recentFailures ?? [];
  const loading = isTenant && page.status === 'loading' && items.length === 0;
  const pagination = page.pagination ?? { limit: 5, skip: 0, total: 0 };

  return (
    <section className="admin-section" aria-labelledby="recent-failures-heading">
      <div className="admin-section__head">
        <div>
          <p className="section-kicker">Recent failures</p>
          <h2 id="recent-failures-heading">Failed executions</h2>
        </div>
        <p className="admin-note">
          {isTenant
            ? `${formatNumber(pagination.total)} failed or compensated executions in range. Error details are sanitized.`
            : `Latest ${formatNumber(data.recentFailuresTotal ?? items.length)} across all tenants.`}
        </p>
      </div>

      {isTenant && page.status === 'error' ? (
        <div className="admin-alert" role="alert">
          Could not load recent failures: {page.error}
          <button
            type="button"
            className="button button--secondary button--small"
            onClick={() => state.retryFailures?.()}
          >
            Retry
          </button>
        </div>
      ) : loading ? (
        <p className="admin-loading-inline" role="status">Loading recent failures…</p>
      ) : items.length === 0 ? (
        <p className="admin-empty">No failed executions exist in this date range.</p>
      ) : (
        <div className="admin-table-wrap">
          <table className="admin-table">
            <caption className="visually-hidden">Recent failed executions with sanitized error summaries</caption>
            <thead>
              <tr>
                <th scope="col">Created (UTC)</th>
                {data.scope === 'platform' ? <th scope="col">Tenant</th> : null}
                <th scope="col">Execution</th>
                <th scope="col">Status</th>
                <th scope="col">Error code</th>
                <th scope="col">Safe error message</th>
              </tr>
            </thead>
            <tbody>
              {items.map((item) => (
                <tr key={item.executionId}>
                  <td>{formatDateTime(item.createdAt)}</td>
                  {data.scope === 'platform' ? <td>{item.tenantSlug ?? '—'}</td> : null}
                  <td><code>{item.executionId}</code></td>
                  <td>{item.status}</td>
                  <td><code>{item.error?.code ?? 'UNKNOWN'}</code></td>
                  <td>{item.error?.message ?? 'No error summary.'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {isTenant ? (
        <div className="admin-pagination" aria-label="Recent failure pagination">
          <span>
            {items.length > 0
              ? `${pagination.skip + 1}–${pagination.skip + items.length} of ${formatNumber(pagination.total)}`
              : `0 of ${formatNumber(pagination.total)}`}
          </span>
          <div className="admin-pagination__buttons">
            <button
              type="button"
              className="button button--secondary button--small"
              disabled={pagination.skip === 0 || page.status === 'loading'}
              onClick={() => state.onFailuresPage?.(Math.max(0, pagination.skip - pagination.limit))}
            >
              Previous
            </button>
            <button
              type="button"
              className="button button--secondary button--small"
              disabled={
                pagination.skip + pagination.limit >= pagination.total ||
                page.status === 'loading'
              }
              onClick={() => state.onFailuresPage?.(pagination.skip + pagination.limit)}
            >
              Next
            </button>
          </div>
        </div>
      ) : null}
    </section>
  );
}

function RecentDlq({ data }) {
  const items = data.recentDlq ?? [];
  return (
    <section className="admin-section" aria-labelledby="dlq-heading">
      <div className="admin-section__head">
        <div>
          <p className="section-kicker">Dead-letter summary</p>
          <h2 id="dlq-heading">Recent DLQ items</h2>
        </div>
        <p className="admin-note">
          Open DLQ items now: {formatNumber(data.summary?.openDlqItems ?? 0)}. Created in range:{' '}
          {formatNumber(data.summary?.dlqCreatedInRange ?? 0)}.
        </p>
      </div>

      {items.length === 0 ? (
        <p className="admin-empty">No dead-letter items were created in this date range.</p>
      ) : (
        <div className="admin-table-wrap">
          <table className="admin-table">
            <caption className="visually-hidden">Recent dead-letter records</caption>
            <thead>
              <tr>
                <th scope="col">Created (UTC)</th>
                {data.scope === 'platform' ? <th scope="col">Tenant</th> : null}
                <th scope="col">Node</th>
                <th scope="col">Category</th>
                <th scope="col">Status</th>
                <th scope="col">Attempts</th>
                <th scope="col">Safe error summary</th>
              </tr>
            </thead>
            <tbody>
              {items.map((item) => (
                <tr key={item.dlqId}>
                  <td>{formatDateTime(item.createdAt)}</td>
                  {data.scope === 'platform' ? <td>{item.tenantSlug ?? '—'}</td> : null}
                  <td>{item.nodeId}</td>
                  <td><code>{item.failureCategory}</code></td>
                  <td>{item.status}</td>
                  <td>{formatNumber(item.attemptCount)}</td>
                  <td>
                    <code>{item.error?.code ?? 'UNKNOWN'}</code>{' '}
                    {item.error?.message ?? 'No safe summary.'}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}

function SummaryCards({ data }) {
  const summary = data.summary ?? {};
  const cards = [];
  if (data.scope === 'platform') {
    cards.push({ label: 'Tenants', value: summary.tenantsTotal });
  } else {
    cards.push({ label: 'Workflows', value: summary.workflowsTotal });
  }
  cards.push(
    { label: 'Executions in range', value: summary.executionsInRange },
    { label: 'Active now', value: summary.activeExecutions },
    { label: 'Completed in range', value: summary.completedExecutions },
    { label: 'Failed in range', value: summary.failedExecutions },
    { label: 'Retry attempts', value: summary.retryAttempts },
    { label: 'Retry exhausted', value: summary.retryExhausted },
    { label: 'Open DLQ items', value: summary.openDlqItems },
    { label: 'Compensation failures', value: summary.compensationFailures },
  );

  return (
    <section className="admin-section" aria-labelledby="summary-heading">
      <div className="admin-section__head">
        <div>
          <p className="section-kicker">Current and selected range</p>
          <h2 id="summary-heading">Execution summary</h2>
        </div>
        <p className="admin-note">
          Source: {data.metricSources?.summary ?? 'MongoDB analytics aggregations.'}
        </p>
      </div>
      <div className="summary-grid">
        {cards.map((card) => (
          <article className="summary-card" key={card.label}>
            <p className="summary-card__label">{card.label}</p>
            <p className="summary-card__value">{formatNumber(card.value)}</p>
          </article>
        ))}
      </div>
    </section>
  );
}

export default function AdminDashboardPage() {
  const [state, dispatch] = useReducer(
    dashboardReducer,
    undefined,
    () => createInitialDashboardState(),
  );
  const [connected, setConnected] = useState(() => hasApiKey());
  const [keyValue, setKeyValue] = useState('');
  const [keyOpen, setKeyOpen] = useState(() => !hasApiKey());
  const [keyMessage, setKeyMessage] = useState(null);
  const [contextReloadTick, setContextReloadTick] = useState(0);
  const [refreshTick, setRefreshTick] = useState(0);
  const [failuresReloadTick, setFailuresReloadTick] = useState(0);
  const [tenantsReloadTick, setTenantsReloadTick] = useState(0);

  useEffect(() => {
    if (!connected) return undefined;
    let cancelled = false;
    dispatch({ type: 'CONTEXT_LOAD_START' });
    adminApi
      .getContext()
      .then((context) => {
        if (!cancelled) dispatch({ type: 'CONTEXT_LOAD_SUCCESS', context });
      })
      .catch((error) => {
        if (!cancelled) {
          dispatch({ type: 'CONTEXT_LOAD_ERROR', error: getApiErrorMessage(error) });
        }
      });
    return () => {
      cancelled = true;
    };
  }, [connected, contextReloadTick]);

  useEffect(() => {
    if (state.contextStatus !== 'ready' || !state.view || state.view === 'none') {
      return undefined;
    }
    let cancelled = false;
    const query = buildRangeQuery(state.rangeKey, new Date());
    dispatch({ type: 'LOAD_START' });
    const request =
      state.view === 'platform'
        ? adminApi.getPlatformOverview(query)
        : adminApi.getTenantOverview(query);
    request
      .then((data) => {
        if (!cancelled) dispatch({ type: 'LOAD_SUCCESS', data });
      })
      .catch((error) => {
        if (!cancelled) dispatch({ type: 'LOAD_ERROR', error: getApiErrorMessage(error) });
      });
    return () => {
      cancelled = true;
    };
  }, [state.contextStatus, state.view, state.rangeKey, refreshTick]);

  useEffect(() => {
    if (state.contextStatus !== 'ready' || state.view !== 'tenant') return undefined;
    let cancelled = false;
    const query = buildRangeQuery(state.rangeKey, new Date());
    const skip = state.failures.pagination.skip ?? 0;
    dispatch({ type: 'FAILURES_LOAD_START' });
    adminApi
      .getTenantFailures({ from: query.from, to: query.to, limit: 5, skip })
      .then((payload) => {
        if (!cancelled) dispatch({ type: 'FAILURES_LOAD_SUCCESS', payload });
      })
      .catch((error) => {
        if (!cancelled) {
          dispatch({ type: 'FAILURES_LOAD_ERROR', error: getApiErrorMessage(error) });
        }
      });
    return () => {
      cancelled = true;
    };
  }, [
    state.contextStatus,
    state.view,
    state.rangeKey,
    state.failures.pagination.skip,
    failuresReloadTick,
  ]);

  useEffect(() => {
    if (state.contextStatus !== 'ready' || state.view !== 'platform') return undefined;
    let cancelled = false;
    const query = buildRangeQuery(state.rangeKey, new Date());
    const skip = state.tenants.pagination.skip ?? 0;
    dispatch({ type: 'TENANTS_LOAD_START' });
    adminApi
      .getPlatformTenants({ from: query.from, to: query.to, limit: 10, skip })
      .then((payload) => {
        if (!cancelled) dispatch({ type: 'TENANTS_LOAD_SUCCESS', payload });
      })
      .catch((error) => {
        if (!cancelled) {
          dispatch({ type: 'TENANTS_LOAD_ERROR', error: getApiErrorMessage(error) });
        }
      });
    return () => {
      cancelled = true;
    };
  }, [
    state.contextStatus,
    state.view,
    state.rangeKey,
    state.tenants.pagination.skip,
    tenantsReloadTick,
  ]);

  const handleKeySubmit = (event) => {
    event.preventDefault();
    const key = keyValue.trim();
    if (!key) {
      setKeyMessage('Enter an API key before loading the dashboard.');
      return;
    }
    setApiKey(key);
    setKeyValue('');
    setKeyOpen(false);
    setKeyMessage('API key set in memory for this tab only.');
    setConnected(true);
    setContextReloadTick((value) => value + 1);
  };

  const handleClearKey = () => {
    setApiKey(null);
    setConnected(false);
    setKeyOpen(true);
    setKeyMessage('API key removed from memory.');
    dispatch({ type: 'CLEAR_CONTEXT' });
  };

  const handleRefresh = () => {
    setRefreshTick((value) => value + 1);
    if (state.view === 'tenant') setFailuresReloadTick((value) => value + 1);
    if (state.view === 'platform') setTenantsReloadTick((value) => value + 1);
  };

  const viewState = getDashboardViewState(state);
  const views = allowedDashboardViews(state.context);
  const data = state.data;

  const renderDashboard = () => {
    if (!data) return null;
    const enriched = {
      ...state,
      onFailuresPage: (skip) => {
        dispatch({ type: 'SET_FAILURES_SKIP', skip });
        setFailuresReloadTick((value) => value + 1);
      },
      onTenantsPage: (skip) => {
        dispatch({ type: 'SET_TENANTS_SKIP', skip });
        setTenantsReloadTick((value) => value + 1);
      },
      retryTenants: () => setTenantsReloadTick((value) => value + 1),
      retryFailures: () => setFailuresReloadTick((value) => value + 1),
    };
    return (
      <>
        {viewState === 'empty' ? (
          <p className="admin-empty-banner" role="status">
            No execution, retry, DLQ, or latency activity exists for this range. Summaries show
            zero values and quotas still reflect configured limits.
          </p>
        ) : null}
        <SummaryCards data={data} />
        <QuotaSection state={enriched} data={data} />
        <FailureHeatmap data={data} />
        <LatencySection data={data} />
        <RecentFailures state={enriched} data={data} />
        <RecentDlq data={data} />
      </>
    );
  };

  return (
    <div className="admin-page">
      <header className="admin-header">
        <div className="admin-header__top">
          <Link className="brand" to="/" aria-label="Workflow Engine home">
            <span className="brand-mark" aria-hidden="true">W</span>
            <span>Workflow Engine</span>
          </Link>
          <nav className="admin-nav" aria-label="Application navigation">
            <Link to="/">Home</Link>
            <Link to="/workflows/editor">Workflow editor</Link>
            <Link to="/admin" aria-current="page">Admin dashboard</Link>
          </nav>
        </div>

        <div className="admin-keybar">
          <div className="admin-keybar__row">
            <span className={`admin-key-badge${connected ? ' is-connected' : ''}`} aria-live="polite">
              {connected ? 'API key set (memory only)' : 'No API key'}
            </span>
            <button
              type="button"
              className="button button--secondary button--small"
              onClick={() => setKeyOpen((current) => !current)}
              aria-expanded={keyOpen}
            >
              {keyOpen ? 'Close key panel' : connected ? 'Change key' : 'Set API key'}
            </button>
            {connected ? (
              <button type="button" className="button button--secondary button--small" onClick={handleClearKey}>
                Clear key
              </button>
            ) : null}
          </div>
          {keyOpen ? (
            <form className="admin-keybar__form" onSubmit={handleKeySubmit}>
              <label htmlFor="admin-api-key" className="visually-hidden">Administrator API key</label>
              <input
                id="admin-api-key"
                type="password"
                value={keyValue}
                onChange={(event) => setKeyValue(event.target.value)}
                placeholder="wfk_..."
                autoComplete="off"
                spellCheck="false"
                maxLength={512}
              />
              <button type="submit" className="button button--primary button--small">Use key</button>
            </form>
          ) : null}
          {keyMessage ? <p className="admin-keybar__message" role="status">{keyMessage}</p> : null}
          <p className="admin-keybar__hint">
            Keys stay in this tab&apos;s memory only. Tenant and platform permissions come from the
            verified key role on the server.
          </p>
        </div>
      </header>

      <main className="admin-main">
        <section className="admin-hero" aria-labelledby="admin-title">
          <p className="eyebrow">Week 4 · Administration and analytics</p>
          <h1 id="admin-title">Quotas, failures, and execution latency.</h1>
          <p className="admin-hero__copy">
            Every metric comes from tenant-scoped MongoDB analytics over real workflow, execution,
            retry, Saga, and DLQ records. No metric is fabricated.
          </p>
          {state.context ? (
            <div className="admin-context-meta">
              <span>{roleLabel(state.context.role)}</span>
              <span>{state.context.tenant?.name}</span>
              <span>{state.context.tenant?.slug}</span>
            </div>
          ) : null}
        </section>

        {viewState === 'idle' && !connected ? (
          <section className="admin-panel" aria-labelledby="key-prompt-heading">
            <h2 id="key-prompt-heading">Connect an administrator API key</h2>
            <p>
              Use a tenant administrator key to see one tenant. Use a platform administrator key to
              see platform-wide metrics and tenant quota rows. Ask an operator to provision these
              roles internally; the public API-key API cannot grant them.
            </p>
            <button
              type="button"
              className="button button--primary"
              onClick={() => setKeyOpen(true)}
            >
              Open key panel
            </button>
          </section>
        ) : null}

        {viewState === 'loading' || (viewState === 'idle' && connected) ? (
          <section className="admin-panel" role="status" aria-live="polite">
            <h2>Loading dashboard</h2>
            <p>Loading verified administrator access and MongoDB analytics…</p>
          </section>
        ) : null}

        {viewState === 'context-error' ? (
          <section className="admin-panel admin-panel--error" role="alert">
            <h2>Could not load administrator access</h2>
            <p>{state.contextError}</p>
            <button
              type="button"
              className="button button--secondary"
              onClick={() => setContextReloadTick((value) => value + 1)}
            >
              Try again
            </button>
          </section>
        ) : null}

        {viewState === 'forbidden' ? (
          <section className="admin-panel admin-panel--error" role="alert">
            <h2>Dashboard access is restricted</h2>
            <p>
              This API key is a {roleLabel(state.context?.role)} and has no analytics permission.
              Use an internally provisioned tenant administrator or platform administrator key.
            </p>
          </section>
        ) : null}

        {viewState === 'error' ? (
          <section className="admin-panel admin-panel--error" role="alert">
            <h2>Could not load dashboard analytics</h2>
            <p>{state.error}</p>
            <button type="button" className="button button--secondary" onClick={handleRefresh}>
              Try again
            </button>
          </section>
        ) : null}

        {(viewState === 'ready' || viewState === 'empty') && data ? (
          <>
            <section className="admin-controls" aria-label="Dashboard filters">
              <fieldset className="range-picker">
                <legend>Date range (UTC)</legend>
                {DASHBOARD_RANGES.map((option) => (
                  <button
                    key={option.key}
                    type="button"
                    className={`range-button${state.rangeKey === option.key ? ' is-active' : ''}`}
                    aria-pressed={state.rangeKey === option.key}
                    onClick={() => dispatch({ type: 'SET_RANGE', rangeKey: option.key })}
                  >
                    {option.label}
                  </button>
                ))}
              </fieldset>
              {views.length > 1 ? (
                <div className="view-switch" role="group" aria-label="Dashboard view">
                  {views.includes('platform') ? (
                    <button
                      type="button"
                      className={`range-button${state.view === 'platform' ? ' is-active' : ''}`}
                      aria-pressed={state.view === 'platform'}
                      onClick={() => dispatch({ type: 'SET_VIEW', view: 'platform' })}
                    >
                      Platform
                    </button>
                  ) : null}
                  {views.includes('tenant') ? (
                    <button
                      type="button"
                      className={`range-button${state.view === 'tenant' ? ' is-active' : ''}`}
                      aria-pressed={state.view === 'tenant'}
                      onClick={() => dispatch({ type: 'SET_VIEW', view: 'tenant' })}
                    >
                      This tenant
                    </button>
                  ) : null}
                </div>
              ) : null}
              <div className="admin-controls__meta">
                <span>
                  Range: {formatDateTime(data.range?.from)} → {formatDateTime(data.range?.to)}{' '}
                  ({data.range?.bucket === 'hour' ? 'hourly' : 'daily'} UTC buckets)
                </span>
                <span>Updated: {formatDateTime(data.generatedAt)}</span>
                <button type="button" className="button button--secondary button--small" onClick={handleRefresh}>
                  Refresh
                </button>
              </div>
            </section>

            {renderDashboard()}
          </>
        ) : null}

        <footer className="admin-footer">
          <span>Workflow Engine · Week 4 Task 1 · Administrative analytics</span>
          <span>Aggregations are tenant-scoped unless a verified platform administrator requests platform metrics.</span>
        </footer>
      </main>
    </div>
  );
}
