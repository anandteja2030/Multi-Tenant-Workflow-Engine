# Administration Dashboard and Analytics (Week 4 Task 1)

Week 4 Task 1 adds a role-based administrative dashboard in React and
tenant-scoped MongoDB analytics endpoints on the existing Express API. It uses
only real persisted workflow, execution, retry, Saga, and dead-letter data. No
metric is fabricated, and no paid service or new running component is added.

This document covers the Week 4 Task 1 implemented scope. Week 4 Tasks 2 and 3
and final deployment preparation are covered by the final report and deployment
guide; live deployment has not been performed.

## Roles and permissions

Roles are stored on API-key records and resolved on the server after the
Bearer key is verified. A client-supplied role or tenant ID is never accepted as
authorization. Permissions are derived from the stored role on every request.

| Role | Permissions | Tenant scope |
| --- | --- | --- |
| `tenant_user` | None (ordinary tenant API key; existing scope checks still apply) | No dashboard access |
| `tenant_admin` | `analytics:tenant:read` | Verified tenant only |
| `platform_admin` | `analytics:tenant:read`, `analytics:platform:read` | Verified tenant dashboard plus platform-wide endpoints |

- Existing API keys with no stored role resolve to `tenant_user`.
- Public API-key creation always creates a `tenant_user` key.
- Public API-key input schemas reject `role` with HTTP 422. Role escalation
  through `/api/v1/api-keys` is not possible.
- Key rotation preserves the existing stored role; it cannot change it.
- Privileged roles are issued only by internal provisioning using
  `createKey(context, input, { role })`.

Example internal provisioning:

```bash
# Tenant administrator for one tenant
npm run provision --workspace backend -- \
  --name "Demo tenant" --slug demo-tenant --role tenant_admin

# Platform administrator
npm run provision --workspace backend -- \
  --name "Platform ops" --slug platform-ops --role platform_admin
```

Dashboard endpoints enforce permissions in three places: route middleware,
the admin service, and the analytics repository. Tenant endpoints require a
verified tenant context and `analytics:tenant:read`. Platform endpoints require
`platform_admin`, `analytics:platform:read`, and the repository platform guard.
A tenant admin key calling a platform endpoint receives HTTP 403 `FORBIDDEN`.

`GET /api/v1/admin/me` returns the verified role, permission list, tenant
summary, and `canAccess` flags used by the React view switch. The browser uses
that response only for rendering. It does not send role or tenant values to
authorize analytics requests.

## Tenant quotas and usage

Tenants now store a `quota` subdocument. Missing quota data is normalized to
safe defaults in the tenant model and repository. Quota values are validated
integers with bounded ranges.

| Field | Default | Allowed range | Meaning |
| --- | --- | --- | --- |
| `maxWorkflows` | `100` | 1 to 100,000 | Maximum workflows for the tenant |
| `maxExecutionsPerDay` | `1000` | 1 to 1,000,000 | Maximum executions created per UTC day |
| `maxActiveExecutions` | `20` | 1 to 1,000 | Maximum active executions |
| `maxRetriesPerDay` | `5000` | 0 to 1,000,000 | Maximum retry attempts per UTC day |
| `maxDlqItems` | `500` | 0 to 100,000 | Maximum open DLQ items |

Current usage comes from live tenant-scoped counts:

| Usage value | Source |
| --- | --- |
| `workflowsTotal` | Count of tenant workflows |
| `executionsToday` | Executions created since the current UTC day start |
| `activeExecutions` | Executions in `PENDING`, `RUNNING`, `WAITING`, or `COMPENSATING` |
| `retryAttemptsToday` | Sum of node-execution `retryCount` for node executions created since the current UTC day start |
| `openDlqItems` | Dead-letter records with status `OPEN` |

The dashboard shows usage against configured limits with percentages and bars.
**Quotas are displayed for monitoring only and are not enforced in Week 4
Task 1.** No quota usage or limit is invented. A missing tenant quota is
normalized to the documented defaults before display.

## Metrics, formulas, and data sources

All analytics use UTC. Ranges are bounded and strict query schemas reject
unknown parameters.

| Metric | Source and formula |
| --- | --- |
| Executions in range | `workflowexecutions` with `createdAt` in `[from, to]` |
| Completed / failed / compensated / cancelled in range | Execution status counts for executions created in range |
| Failed executions | Executions with status `FAILED` created in range (compensated executions are counted separately) |
| Retry attempts | Sum of node-execution `retryCount` for node executions created in range |
| Retry exhaustion | Retry tasks with status `EXHAUSTED` whose `lastAttemptAt` is in range |
| Compensation failures | Compensation attempts with status `FAILED` or `UNCERTAIN` whose `completedAt` is in range |
| DLQ created in range | Dead-letter records with `createdAt` in range |
| Open DLQ items | Current count of `OPEN` dead-letter records |
| Failure heatmap cell | `failedExecutions + retryExhausted + compensationFailures + dlqCreated` for one UTC bucket |
| DLQ failure categories | Counts by `failureCategory` for records created in range |
| Execution error codes | Counts by `error.code` for failed or compensated executions created in range |
| Workflow failure counts | Counts by `workflowId`/workflow name for `FAILED` executions created in range |
| Node failure counts | Counts by `nodeId` and action for node executions created in range with status `FAILED` or `UNCERTAIN` |
| Execution duration | Average, median, and p95 of `completedAt - startedAt` for completed executions created in range |
| Node duration | Average, median, and p95 of `completedAt - startedAt` on node executions created in range |
| Retry delay | Average, median, and p95 of actual wait between persisted retry attempts |
| Scheduler waiting | Average and p95 of `nextAttemptAt - lastAttemptAt` on retry tasks created in range, plus pending retry count |
| Worker utilization | Not reported as a fake number; the API returns a reason explaining that no separate worker pool exists |

Summary latency values (average, median, p95) use bounded MongoDB rank
aggregations for exact interpolated percentiles. Time-series p95 values use
MongoDB `$percentile` for chart buckets and are labelled as series values. If a
metric has no samples, the API returns `null` and the dashboard displays
"No data".

The execution start API is still synchronous in one API process. There is no
separate worker pool. The dashboard therefore calls these
**execution-processing latency** metrics and does not invent worker counts.

### Failure heatmap and sanitization

The heatmap shows one cell per UTC hour or day bucket for the selected range.
Hourly buckets are allowed only for ranges up to 7 days; all ranges are limited
to 31 days. Default range is the last 7 days.

Failure details in recent-failure and DLQ responses are sanitized with the
existing redaction helper, length-bounded, and limited to safe identifiers,
statuses, timestamps, node IDs, error codes, and safe error messages. Raw
inputs, outputs, workflow snapshots, HTTP headers, API keys, and secrets are
never returned by analytics endpoints.

## Analytics API endpoints

All routes are under `/api/v1` and require a verified Bearer API key.

| Route | Permission | Query parameters |
| --- | --- | --- |
| `GET /admin/me` | Any authenticated key | None |
| `GET /admin/dashboard/overview` | `analytics:tenant:read` | `from`, `to`, `bucket` (`hour` or `day`) |
| `GET /admin/dashboard/failures` | `analytics:tenant:read` | `from`, `to`, `limit` (1 to 25), `skip` |
| `GET /admin/platform/overview` | `platform_admin` + `analytics:platform:read` | `from`, `to`, `bucket` (`hour` or `day`) |
| `GET /admin/platform/tenants` | `platform_admin` + `analytics:platform:read` | `from`, `to`, `limit` (1 to 25), `skip` |

Limits and safety rules:

- `from` and `to` must be valid timestamps with `from < to`; the span cannot
  exceed 31 days.
- `bucket=hour` is rejected for ranges longer than 7 days.
- Default range is the last 7 days; default bucket is `day`.
- Recent failures and DLQ lists are bounded to 5 rows per overview.
- Failure category and error-code breakdowns are bounded to 20 rows each.
  Workflow and node breakdowns are bounded to 10 rows each.
- Time series buckets are bounded by the 31-day range limit.
- Platform overview reports `workflowsTotal: null` on purpose to avoid an
  unbounded platform-wide workflow scan. Per-tenant workflow counts are
  available through the paginated platform tenants endpoint.
- Platform recent failure and DLQ rows include a tenant slug for context.
  Tenant responses never include another tenant's identifiers.

### Indexes added for analytics

All tenant analytics queries begin with the verified `tenantId`. Platform
queries are restricted to platform administrators and use bounded date filters
and limits.

- `tenants`: `{ createdAt: 1 }`
- `workflows`: `{ tenantId: 1, createdAt: -1 }`
- `workflowexecutions`: `{ tenantId: 1, status: 1, createdAt: -1 }`
- `nodeexecutions`: `{ tenantId: 1, createdAt: -1 }`
- `retrytasks`: `{ tenantId: 1, createdAt: -1 }`,
  `{ tenantId: 1, status: 1, lastAttemptAt: -1 }`
- `deadletterrecords`: `{ tenantId: 1, createdAt: -1 }`

No index on a tenant-owned collection starts without `tenantId`. Platform
analytics resolve tenant IDs and filter with `tenantId: { $in: ids }` so they
use the same tenant-leading indexes instead of adding cross-tenant indexes or
scanning collections.

## React dashboard

Open `/admin` or `/admin/dashboard`. The dashboard includes:

- In-memory API-key control (no `localStorage` or `sessionStorage`).
- Verified role, tenant name, and tenant slug displayed from `/admin/me`.
- Tenant or platform view switch only when the verified permissions allow it.
- UTC date-range buttons: 24 hours, 7 days, 14 days, and 31 days.
- Summary metric cards, quota-and-usage bars for a tenant admin, and a paginated
  tenant quota table for a platform admin.
- Failure heatmap with intensity legend and DLQ category, error code, workflow,
  and node breakdowns.
- Latency cards for execution duration, node duration, retry delay, and
  scheduler waiting, plus an SVG chart with average and p95 duration lines.
- Paginated recent failures and recent DLQ tables for tenant admins; bounded
  recent tables for platform admins.
- Loading, empty, forbidden, context-error, and analytics-error states with
  retry controls.
- Accessible labels, table captions, progressbar semantics, keyboard-focusable
  controls, and responsive layouts.

When no activity exists in the selected range, the dashboard shows an explicit
empty banner and empty states for each panel instead of fake values.

## Verification and known limits

Tests cover role permission mapping, tenant quota defaults and validation,
strict query parsing, UTC range limits, public role escalation rejection,
tenant isolation, unauthorized and cross-tenant access, quota accuracy,
failure aggregates, heatmap buckets, latency summaries, date filters, empty
datasets, pagination and limits, sensitive-field omission, and frontend
loading/error/empty state transitions.

Limits:

- Quotas are displayed, not enforced.
- No separate worker pool exists, so worker utilization and active worker count
  are not reported.
- Platform-wide `workflowsTotal` is `null`; use the paginated tenant rows.
- Platform endpoints filter by the tenant-ID set and use tenant-leading indexes
  with bounded ranges, but they are cross-tenant queries by design and require
  explicit platform-admin permission.
- Week 4 Task 2, Week 4 Task 3, and deployment work are outside this task.
