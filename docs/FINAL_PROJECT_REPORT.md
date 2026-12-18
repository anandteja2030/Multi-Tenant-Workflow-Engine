# Final Project Report

**Project:** Multi-Tenant Distributed Workflow & Saga Orchestration Engine
**Repository:** <https://github.com/anandteja2030/Multi-Tenant-Workflow-Engine>
**Report date:** December 18, 2026
**Release commit:** `chore(release): finalize production deployment and project documentation`
(the final commit hash is recorded in the push handover message)

This report describes the implementation that exists in the repository. It is
based on inspection of source code, tests, committed load-test reports, and
verification commands run for the final phase. Where a feature is missing or
unverified, this report says so plainly.

## 1. Project overview

The project is a multi-tenant workflow automation platform. It has a React
visual DAG editor, a hardened Express API, a single shared MongoDB database
with application-enforced tenant isolation, a state-machine execution engine
with Saga compensation, an isolated transformation sandbox, live WebSocket
execution tracing, durable retries with a dead-letter queue (DLQ), and a
role-based administration dashboard with analytics.

The approved zero-cost target architecture is one Express instance on Render
Free serving both the API and the built React client, with one MongoDB Atlas
M0 free cluster. **No live deployment was performed in the final phase**
because this environment has no Render or Atlas account credentials and no
authorized account action was performed. The repository is prepared for that
deployment, and exact manual steps are in
[DEPLOYMENT_GUIDE.md](DEPLOYMENT_GUIDE.md). There is **no verified live URL**.

### 1.1 Pre-deployment requirements checklist

Statuses were checked against the actual implementation and tests, not
earlier summary reports.

**Complete and verified**

| Week | Requirement | Evidence |
| --- | --- | --- |
| 1 | MongoDB multi-tenant isolation | Mandatory `tenantId`, tenant-scoped repositories, compound tenant-leading indexes, verified context middleware; tenant isolation integration tests pass |
| 1 | React visual DAG workflow canvas | React Flow editor with Trigger, Task, Condition, End nodes, branches, undo/redo, layout, import/export; frontend editor tests pass |
| 1 | Node validation | Server and client graph validation; invalid node and configuration cases tested |
| 1 | Conditional branching | `true`/`false` condition handles and expression evaluation; execution tests pass |
| 1 | Loop detection | DFS cycle detection rejects self-loops and directed cycles with `CYCLE_DETECTED`; tested |
| 1 | Express tenant-context middleware | Verified tenant WeakSet context and `X-Tenant-Id`/body/query spoofing rejection; tested |
| 1 | Rate limiting | In-memory IP pre-auth and verified tenant/key post-auth limiters with `Retry-After`; tested |
| 1 | Cryptographic API key management | Random keys, keyed HMAC-SHA256 hashing, `timingSafeEqual`, one-time raw key, rotation, revocation, expiry, scopes; tested |
| 2 | Execution state machine | Atomic tenant-scoped state transitions, execution and node records, history; tested |
| 2 | Saga orchestration and compensation | Forward step persistence, reverse-order compensation, partial/uncertain compensation, Saga API; tested |
| 2 | Idempotency and recovery | Idempotency keys and conflicts, startup recovery of interrupted executions, uncertain outcome handling; tested |
| 3 | Isolated transformation runtime | Worker Thread + restricted `vm` sandbox with time, size, memory, concurrency limits; tested (limitations in Section 9) |
| 3 | Bidirectional WebSocket execution tracing | Ticket-authenticated WebSocket trace gateway, client subscribe/unsubscribe/ping, server events, React reconciliation; tested |
| 3 | Durable retry policies | Bounded policy validation, backoff/jitter, `Retry-After`, failure classification, persisted retries, atomic claims; tested |
| 3 | Dead-letter queue | Tenant-scoped DLQ, safe inspection, authorized replay/resolve, uncertainty confirmation; tested |
| 4 | Administrative dashboard | Role-based admin analytics endpoints and React dashboard with quotas, failures, heatmap, latency; tested at state/API level |
| 4 | Tenant quotas and failure analytics | Quota defaults/display, failure aggregates, heatmap buckets, error/category/workflow/node breakdowns; tested (quotas are display-only) |
| 4 | Execution / scheduler latency metrics | Execution-processing, node, retry-delay, and scheduler-waiting latency from persisted records; tested |
| 4 | Docker containerization files | `Dockerfile`, `.dockerignore`, `docker-compose.yml` exist and were statically reviewed; **image not built locally** because Docker is unavailable |

**Implemented but not fully verified**

| Week | Requirement | Status |
| --- | --- | --- |
| 4 | Worker-group deployment configuration | Process roles `all`/`api`/`worker`, bounded retry worker, health endpoints, Docker Compose worker service, and `deploy/k8s/` manifests exist. Retry worker behavior was tested as a real Node child process. Docker Compose and Kubernetes manifests were **not started or applied** (no Docker, cluster, `kubectl`, or `kustomize`). The worker group owns retry/DLQ scheduling only. |
| 4 | Docker containerization build | Added a non-deploying `docker build` validation step to GitHub Actions. It has **not run yet** in GitHub Actions and was **not run locally** because Docker is absent. |
| 4 | Stress-testing suite for 1,000+ concurrent pipelines | The 14-profile k6 suite measured **1,000 concurrent executing pipelines locally** in `p1000`. **More than 1,000 was not tested.** No deployed or production stress test was run. |
| 1–4 | React UI screens | Build and pure state tests pass. The final phase did not open a browser or do a visual review of the editor, trace panel, DLQ panel, or admin dashboard. |
| 2 | Event-triggered workflow execution | The workflow schema/UI accepts `manual`, `webhook`, and `schedule` trigger types, but there is **no webhook or schedule execution route or listener**. Only manual `POST /api/v1/executions` starts a workflow. Treated as **Not implemented**. |

**Partially implemented**

| Week | Requirement | What exists | What is missing |
| --- | --- | --- | --- |
| 4 | Worker-group / autoscaling | Retry/DLQ worker role and prepared Kubernetes API/worker manifests and optional worker HPA | No separate execution worker group, no durable execution queue/leases for new runs, HPA is prepared only and **not applied or verified**; auto-scaling is not live. |
| 2 | Mongo Change Stream-triggered execution | Schema accepts a trigger type and architecture described a possible listener | Change Stream listener and trigger execution are absent. |
| 4 | Docker production image | Multi-stage Dockerfile, healthcheck, non-root, Compose | Image build and container start are unverified. |

**Not implemented**

- MongoDB Change Streams listener (Week 2 Task 3).
- Event-triggered execution from webhook, schedule, or Change Stream events.
- Workflow publishing, immutable `workflowversions`, and a publish validation
  endpoint. Executions run an immutable snapshot of the saved draft and label
  it `draft:<draftRevision>`.
- Distributed execution workers or a queue for new executions (only the
  bounded retry/DLQ worker role exists).
- Human user login, multi-instance API coordination, shared rate-limit store,
  Redis, paid services, or paid infrastructure.
- Quota enforcement (quotas are displayed and monitored only).
- Automatic backups on the free tier (manual `mongodump` only).

**Blocked by infrastructure or external requirements**

- Actual Render Free deployment and MongoDB Atlas M0 creation: require account
  access, approval, and secret values not available in this environment.
- Live deployment verification: depends on the deployment above.
- Docker image build/start locally: Docker is not installed.
- Kubernetes manifest apply, worker HPA, and autoscaling verification: no
  cluster or Kubernetes tooling is available.
- Change Streams runtime testing on Atlas: the feature is not implemented; no
  replica-set-dependent Change Stream tests exist.

## 2. Problem statement

Teams need to automate multi-step business processes with visible branching
and reliable failure handling, while sharing one small free database safely
across tenants. The system must:

- Prevent one tenant from reading or mutating another tenant's data.
- Make workflow graphs safe to validate, store, and execute.
- Execute multi-step workflows with explicit state, compensation for partial
  failure, durable retries, and an operator-visible DLQ without duplicate side
  effects when an external outcome is unknown.
- Provide live progress visibility without exposing API keys or crossing
  tenant boundaries.
- Run within a strict zero-cost constraint: one small free web instance, one
  free shared MongoDB cluster, no Redis, no paid queue or worker, and no paid
  infrastructure.

## 3. System architecture

```text
Browser (React + React Flow + Zustand)
   |  HTTPS, Bearer API key (in memory only)
   |  WebSocket trace with short-lived single-use ticket
   v
Express 5 API (single process on Render Free)
   |- Helmet, CORS, JSON limit, request IDs
   |- IP rate limit -> Bearer authentication -> verified tenant context -> tenant limit
   |- /api/v1/workflows, /api/v1/api-keys, /api/v1/executions, /api/v1/dlq, /api/v1/admin
   |- Execution engine (state machine, DAG runner, Saga, retries, recovery)
   |- Worker Thread sandbox manager
   |- WebSocket trace gateway
   |- Durable retry/DLQ scheduler
   |- Serves built frontend/dist and SPA fallback
   v
MongoDB Atlas M0 (one shared database: workflow_engine, 3-node replica set)
```

Backend modules under `backend/src/modules/` hold routes, controllers, services,
repositories, models, and schemas for `identity`, `tenants`, `workflows`,
`execution`, `sandbox`, `tracing`, `reliability`, and `admin`. `app.js` wires
middleware, routes, static frontend serving, 404s, and the central error
handler. `server.js` connects MongoDB, runs startup recovery for the API role,
attaches the WebSocket gateway, starts the retry scheduler, and handles
graceful shutdown.

## 4. Multi-tenant isolation design

- One shared database, one set of collections, mandatory immutable `tenantId`
  on tenant-owned documents.
- Tenant identity comes only from a verified API key. The server never takes
  the owner tenant from a URL, body, query string, or `X-Tenant-Id` header;
  conflicting client values are rejected.
- Tenant-scoped repositories require a verified context. A missing context is
  an internal error, not an all-tenant query.
- Tenant-owned indexes begin with `tenantId`; unique indexes include
  `tenantId` where uniqueness is tenant-scoped (for example workflow slug and
  version number).
- WebSocket subscriptions and REST resources are tenant- and
  execution-scoped. Cross-tenant access returns 404 or is rejected.
- Platform-admin analytics query across tenants only with an explicit
  `platform_admin` role and permission, using bounded ranges and tenant-ID
  `$in` filters that reuse tenant-leading indexes.

Isolation is covered by dedicated integration tests, including cross-tenant
reads, writes, draft updates, executions, Saga data, DLQ records, admin
access, and WebSocket subscriptions.

## 5. Workflow DAG design

- Nodes: Trigger, Task, Condition, End. Edges include `true`/`false` branch
  handles on conditions.
- Soft graph limits: 100 nodes and 250 edges by default (configurable), 256 KB
  JSON body limit.
- Draft-save checks reject invalid shapes, unknown types, duplicate IDs,
  missing edge endpoints, self-loops, directed cycles (`CYCLE_DETECTED`),
  invalid branch handles, and duplicate condition branch edges.
- Publish-style structural readiness checks exist for the editor: one trigger,
  at least one end, reachability, incoming/outgoing rules, and required
  settings. Publishing and immutable versions are not implemented.
- Draft saves use optimistic concurrency (`draftRevision`); stale writes return
  409.
- The same validation concepts run in the browser for feedback and on the
  server as the authority.

## 6. Execution state machine

- Persisted `workflowexecutions`, `nodeexecutions`, `executionevents`, and
  `sagas` collections are tenant-scoped.
- Execution statuses include `PENDING`, `RUNNING`, `WAITING`, `COMPLETED`,
  `FAILED`, `COMPENSATING`, `COMPENSATED`, and `CANCELLED`. Transitions are
  validated and applied with atomic tenant-scoped updates; invalid transitions
  are rejected.
- The DAG runner executes reachable nodes from the Trigger, evaluates
  Condition expressions, skips unexecuted branches/nodes on failure, and
  records safe node inputs/outputs and errors.
- Execution uses an immutable snapshot of the saved draft at start and records
  a snapshot hash. There is no published-version execution.
- HTTP tasks are validated with allowlisted keys, URL checks, header/body
  bounds, timeouts, and manual redirect handling (`redirect: 'manual'`; no
  redirect following). Response bodies and headers are never persisted.
- Idempotency keys and request hashes prevent duplicate active executions and
  detect key reuse with different input.
- The start API is synchronous in the API process. When a retry is owned by
  the background scheduler, an execution can return `WAITING` and continue
  asynchronously.
- Startup recovery claims interrupted active executions. An interrupted
  forward execution is marked `FAILED` (`EXECUTION_INTERRUPTED`) for review and
  is not run again automatically. Durable waiting retries remain owned by the
  scheduler.

## 7. Saga and compensation design

- Each execution has a Saga record with steps persisted as forward nodes
  complete. Steps record status, whether they are compensatable, and
  compensation attempts/results.
- On failure, completed compensatable steps run in reverse completion order.
  Supported compensation handlers are explicit `http_request` and `noop`;
  unknown handlers and unsafe fields are rejected.
- Compensation attempts and results are persisted. Recovery can resume
  compensation only from safe persisted states (`PENDING` or a recorded
  `FAILED` attempt) using the same idempotency keys.
- Unknown external compensation outcomes are marked `UNCERTAIN` with
  `EXTERNAL_OUTCOME_UNKNOWN` and are not retried automatically.
- Overall Saga status can be `COMPLETED`, `PARTIALLY_COMPENSATED`, or `FAILED`.
- **This is best-effort business compensation, not a distributed transaction
  or an exactly-once guarantee.** An external service that ignores
  `Idempotency-Key` can still apply a side effect twice if a response is lost.

## 8. MongoDB Change Streams

**Not implemented.** There is no Change Stream watcher, resume-token handling,
or event-triggered execution path in the repository. No test or runtime check
exists for Change Streams.

Atlas M0 clusters are three-node replica sets and can support Change Streams
at the database level, but this application does not use them. Change Stream
lag, resume-token recovery, and Change Stream-triggered workflows are
therefore not reported as working. The failure-recovery guide notes what would
be required if this feature is added later.

## 9. Sandbox design and security limitations

- Sandboxed transformations run in a Node.js Worker Thread with a restricted
  `vm` context. The script context has no `process`, filesystem, network,
  module require, or environment-secret access.
- Limits are env-configurable: execution time (default 1000 ms), script bytes
  (10000), input/output bytes (65536), worker memory (64 MB), concurrent
  workers (2), and startup/shutdown timeouts.
- Exceeding limits or concurrency rejects the task; concurrency overload
  creates a `SANDBOX_FAILURE` DLQ record. The manager stops workers on
  timeout/error and raises safe errors.
- **The sandbox is resource and thread isolation, not a complete hostile-code
  security boundary.** Node.js `vm` is not a security sandbox against
  determined code, and Worker Threads share the process. Treat workflow
  authors as trusted tenant operators. An OS/container sandbox would be needed
  for untrusted code.
- `send_email` is a safe simulation placeholder and sends no email.
  `transform_data` without a script is metadata-only; `delay` is bounded to
  5000 ms.

## 10. WebSocket tracing architecture

- Endpoint: `/api/v1/ws/executions` on the same HTTP server.
- Authentication: an authenticated REST call
  `POST /api/v1/executions/:executionId/trace-ticket` checks Bearer key,
  `executions:read` scope, and tenant ownership, then returns a short-lived
  single-use ticket. The browser sends the ticket in
  `Sec-WebSocket-Protocol` as `wf-ticket.<ticket>` with `wf-trace.v1`; API keys
  never appear in the WebSocket URL.
- The gateway checks Origin against `CLIENT_ORIGIN` or the request host. A
  missing `Origin` header is allowed for non-browser clients; such clients
  still need a valid ticket. Every subscribe checks scope and tenant ownership
  again.
- Protocol `v1` supports client `SUBSCRIBE`, `UNSUBSCRIBE`, `PING` and server
  events for connection established, subscription accepted/rejected/removed,
  execution/node/Saga updates, retries, DLQ, and heartbeats.
- Limits include per-tenant connections and subscriptions, per-connection
  subscriptions, message rate, payload size, buffered output, and heartbeat
  dead-connection termination.
- Events are published after durable writes from an in-process publisher.
  Delivery is best effort; MongoDB is the source of truth. The frontend
  reconnects with a new ticket, reconciles REST history, and deduplicates by
  `eventId`.
- Tickets, routing, and the publisher are in process memory. In split
  `api`/`worker` mode, trace events emitted by workers are not bridged to API
  WebSocket subscribers.

## 11. Retry and DLQ design

- Per-task retry policies have hard bounds: attempts, initial/max delay,
  multiplier, jitter, total duration budget, retryable status codes, network
  categories, and non-retryable categories. Legacy `maxRetries` and
  `retryBackoffMs` map into the same policy.
- Failure classification distinguishes transient network, connection timeout,
  rate-limited, retryable HTTP status, permanent client error, invalid config,
  auth failure, sandbox failure, compensation failure, and unknown. Only
  explicitly retryable failures are retried.
- A retryable failure persists a tenant-scoped `retrytasks` record before
  waiting. The execution moves to `WAITING`; the node is `RETRY_SCHEDULED`;
  the Saga step remains running and no compensation occurs while a retry is
  valid.
- The bounded MongoDB polling scheduler claims due records with atomic
  tenant-scoped `findOneAndUpdate`; only one worker can hold a claim. Expired
  claims become `UNCERTAIN` (`EXTERNAL_OUTCOME_UNKNOWN`) and move to the DLQ
  without repeating the external call automatically.
- Exhausted retries or permanent failures create tenant-scoped
  `deadletterrecords` with safe error summaries, attempt history, policy
  snapshot, and status (`OPEN`, `REPLAYING`, `RESOLVED`).
- DLQ routes: list, inspect, attempts, replay, resolve, with `dlq:read` /
  `dlq:write` scopes. Replay re-validates the workflow, requires a terminal
  failed original execution, uses idempotency key `dlq:<dlqId>`, reuses the
  original HTTP `Idempotency-Key` scope, and runs through the normal engine
  and Saga. Uncertain outcomes require `confirmUncertain: true`.
- Replay safety for external side effects depends on the external service
  honoring `Idempotency-Key`. Operators must never blindly replay uncertain
  outcomes.

## 12. Administrative dashboard

- Roles are stored on API-key records and resolved on the server:
  `tenant_user` (no dashboard permission), `tenant_admin`
  (`analytics:tenant:read`), and `platform_admin` (adds
  `analytics:platform:read`). Public key creation and rotation reject roles;
  privileged roles come only from the internal provisioning script.
- Endpoints: `/api/v1/admin/me`, `/dashboard/overview`,
  `/dashboard/failures`, `/platform/overview`, `/platform/tenants`.
  Tenant endpoints are tenant-scoped; platform endpoints require the platform
  role in middleware, service, and repository.
- Tenant quotas: `maxWorkflows`, `maxExecutionsPerDay`,
  `maxActiveExecutions`, `maxRetriesPerDay`, `maxDlqItems` with validated
  defaults. Usage is live tenant-scoped counts. **Quotas are displayed, not
  enforced.**
- Analytics use UTC ranges with a 31-day cap (7 days for hourly buckets),
  bounded breakdowns, exact bounded rank percentiles for summaries, and
  MongoDB `$percentile` for time series. Failure heatmaps combine failed
  executions, retry exhaustion, compensation failures, and DLQ creation.
- Latency metrics cover execution-processing duration, node duration, retry
  delay, and scheduler waiting. There is no separate execution worker pool, so
  **worker utilization is not reported**; no fake worker count is produced.
- React `/admin` dashboard shows in-memory key entry, role/tenant context,
  range filters, summary cards, quota bars/table, failure heatmap and
  breakdowns, latency cards/SVG chart, paginated failures/DLQ, and loading,
  empty, forbidden, and error states.
- Platform overview reports `workflowsTotal: null` on purpose to avoid an
  unbounded platform-wide workflow scan.

## 13. Stress-testing methodology and actual results

The Week 4 Task 2 suite in `load-tests/` runs k6 profiles and a Node companion
against an ephemeral isolated MongoDB and a local mock external HTTP server.
The runner refuses non-local MongoDB URIs and non-load-test database names,
uses temporary API keys and raised load-test-only rate limits in the spawned
process, and deletes temporary artifacts. Fourteen profiles cover baseline,
ramp, 100/500/1000 VUs, sustained, burst, failure-heavy, durable scheduler,
three sandbox profiles, WebSocket tracing, and restart recovery.

**Environment:** shared cloud sandbox VM, 4 vCPU / 8 GiB RAM, Linux gVisor,
Node.js v24.22.1, MongoDB 8.3.16 ephemeral standalone (no replica set) via
`mongodb-memory-server`, k6 v2.4.0, API in `NODE_ENV=production`, one API
process, MongoDB pool 10, with runtime-metrics instrumentation enabled. These
are **local results only**, not production or Atlas results.

**Actual measured result for the highest profile (`p1000`):**

| Metric | Result |
| --- | --- |
| Load shape | 1,000 constant VUs + 1 dashboard VU, 20 s, 50 tenants × 21 seeded workflows |
| Submitted `POST /api/v1/executions` attempts | 1,312 |
| Peak concurrent active / executing | 1,000 / 1,000 |
| HTTP success / expected outcome | 100% / 100% |
| Persisted outcomes | 1,312 `COMPLETED`; 0 leftover active; 0 DLQ |
| Throughput | 32.91 executions/s |
| HTTP p50 / p95 / p99 | 19,795.54 / 27,537.3 / 29,081.7 ms |
| End-to-end p50 / p95 | 20,528 / 28,538 ms |
| Execution p50 / p95 | 14,982 / 22,088.1 ms |
| API CPU avg / peak (% of 1 core) | 93.98 / 146.61 |
| API RSS max | 626 MB |
| Event loop delay p95 / max | 39.81 / 149.29 ms |
| MongoDB command p50 / p95 / p99 | 4.7 / 10.3 / 15.6 ms |
| Pool max checked out / checkout failures | 10 / 0 |

Key conclusions from the committed 14-profile report:

- The synchronous single-process execution model is the main throughput limit
  (roughly 19–39 executions/s across mixed profiles).
- MongoDB at pool 10 was not the primary bottleneck; checkout failures were 0.
- The durable retry scheduler is sequential per tenant; 100 due retries showed
  scheduler lag p95 3.80 s.
- Sandbox workers reject above the concurrency cap (200 rejections at 20 VUs
  with 2 workers, creating `SANDBOX_FAILURE` DLQ records).
- WebSocket broadcast delivered 818 events to 100 subscribers across 5
  tenants with p95 1 ms delivery lag in that local test.
- Restart recovery marked the interrupted forward execution `FAILED`
  (`EXECUTION_INTERRUPTED`) and completed the durable `WAITING` retry after
  restart.

**Target status:** 1,000 concurrent executing pipelines was measured locally.
**More than 1,000 (for example 2,000) was not tested.** No live or Atlas load
test was run. Change Stream lag is N/A because Change Streams are not
implemented. Full tables and reproduction commands are in
[performance-report.md](performance-report.md) and
[../load-tests/README.md](../load-tests/README.md).

## 14. Docker and worker deployment design

- `Dockerfile` is a multi-stage build: React Vite build, backend production
  dependencies only, minimal `node:24.22.1-bookworm-slim` runtime, non-root
  `node` user, `STOPSIGNAL SIGTERM`, built-in Node healthcheck, no `.env` or
  secrets copied.
- `.dockerignore` excludes `.env` files, secrets, tests, docs, load tests, and
  local artifacts. Compose sets read-only root filesystems, dropped
  capabilities, `no-new-privileges`, `/tmp` tmpfs, and resource limits.
- `docker-compose.yml` defines local `mongo`, `api` (`PROCESS_ROLE=api`), and
  `worker` (`PROCESS_ROLE=worker`) services. The API serves the built frontend
  and WebSocket trace; the worker owns durable retry/DLQ scheduling and exposes
  only internal `/health` and `/ready` on port 5100.
- `deploy/k8s/` contains prepared API Deployment (one replica, `Recreate`),
  worker Deployment, Service, ConfigMap, Secret references, probes, non-root
  read-only security contexts, Ingress TLS termination, an optional worker
  HPA, and NetworkPolicy. Secret example values are placeholders only.
- `PROCESS_ROLE=all` is the Render Free single-instance mode: API, WebSocket,
  recovery, and retry scheduler in one process. Split `api` + `worker` mode
  requires `EXECUTION_AUTO_DRIVE_RETRIES=false` on the API and one API
  replica. Workers do not bridge live WebSocket events to API subscribers.
- **Verification status:** Docker was not installed, so the image was not built
  and Compose was not started. No Kubernetes cluster or tooling was available,
  so manifests and the worker HPA were not applied or verified. Auto-scaling
  is **not operational**. The CI workflow now includes a non-deploying
  `docker build` validation step on GitHub's Docker-enabled runner; that step
  was added in the final phase and has not run in GitHub Actions yet.

## 15. Production deployment architecture

Target zero-cost architecture (approved, prepared, **not deployed**):

| Part | Choice | Notes |
| --- | --- | --- |
| Web/API service | Render Free web service, one instance | Express serves `/api/v1`, WebSocket trace, and built React `dist` from one HTTPS origin |
| Database | MongoDB Atlas M0 free cluster | One shared database `workflow_engine`, 3-node replica set; app does not use Change Streams |
| Background work | In-process retry/DLQ scheduler (`PROCESS_ROLE=all`) | Render Free has no free background workers or cron |
| TLS | Render-managed HTTPS on `onrender.com` | No custom domain purchase |
| CI | GitHub Actions free runners | Tests, syntax checks, frontend build, non-deploying Docker build |

Production build/run verified locally in this final phase:

- `npm run build` builds the React client into `frontend/dist`.
- The built client defaults to the same-origin `/api/v1` base path when
  `VITE_API_BASE_URL` is unset (changed in the final phase from a hard-coded
  `http://localhost:5000/api/v1` default). `traceSocket.js` derives the
  WebSocket URL from the same base.
- A production-mode smoke test with `NODE_ENV=production`, one Express
  instance, and an ephemeral MongoDB passed: `/api/v1/health` 200, `/api/v1/ready`
  200, frontend `/` 200 with CSP and CORS origin, hashed JS asset 200, SPA
  refresh `/workflows/demo-refresh` 200 with `index.html`, unknown API route
  404 JSON `NOT_FOUND`, production docs 404 (disabled by default), unauthenticated
  API 401, invalid-ticket WebSocket upgrade 401, `SIGTERM` exit code 0, and no
  MongoDB URI in logs. Missing `API_KEY_PEPPER` and missing `MONGODB_URI` both
  exited with code 1 without printing connection strings.
- The production config template is `backend/.env.production.example`
  (placeholders only), and `render.yaml` is a Render Blueprint for the single
  free web service with `sync: false` secret prompts.
- No live URL exists yet. Manual Atlas and Render steps are in
  [DEPLOYMENT_GUIDE.md](DEPLOYMENT_GUIDE.md).

Free-tier limits (verified against current provider documentation in
December 2026; recheck before relying on them):

- **Atlas M0:** free forever; 512 MB storage; shared CPU/RAM; about 100
  operations/s; 500 connections; 10 GB in/out per rolling 7 days; one free
  cluster per project; 3-node replica set; pauses after 30 days with no
  connections; IP access list required; free-cluster backups are limited/private
  preview and must not be relied on; manual `mongodump` is the free backup path.
- **Render Free:** 0.1 CPU / 512 MB RAM; spins down after 15 minutes without
  inbound traffic (HTTP or WebSocket messages); roughly one minute cold start;
  ephemeral local filesystem; 750 instance hours per workspace per month;
  5 GB outbound data and 500 build pipeline minutes per month; one instance;
  inbound WebSocket connections supported; no free background workers or cron;
  free instances are not intended for production and have no uptime guarantee.
- Because the service sleeps, in-memory rate-limit counters and WebSocket
  connections reset on sleep/restart. Pending retries survive in MongoDB and
  resume when the scheduler runs again. The cold start makes the first request
  slow.

## 16. Security audit findings

Full details and residual risk acceptance are in
[SECURITY_REVIEW.md](SECURITY_REVIEW.md). Summary:

**Confirmed and fixed before release**

1. **High — unrestricted private-network and metadata egress via HTTP tasks.**
   `validateHttpUrl` blocked only two metadata host names, and
   `performHttpRequest` did no destination IP/DNS check; workflow authors could
   target loopback, RFC1918, link-local, reserved addresses, or DNS names that
   resolve to them. Fixed by adding `HTTP_TASK_ALLOW_PRIVATE_NETWORK`
   (default `false` in production, `true` outside production for local
   tests), literal IP and hostname blocking, pre-request DNS resolution checks
   for all resolved addresses, IPv4/IPv6 private/reserved ranges including
   IPv4-mapped IPv6, and always-on cloud metadata host blocking. Redirects
   remain manual and are never followed. Tests/load harnesses that use local
   mock external servers explicitly enable private egress only in their own
   spawned test process. Focused unit tests were added (6 new tests).
2. **High — production frontend pointed at `localhost` by default.** The
   built client would send API and WebSocket requests to
   `http://localhost:5000/api/v1` unless a build-time override was set. Fixed
   the defaults in `apiClient.js` and `traceSocket.js` to relative `/api/v1`;
   local development keeps using `frontend/.env.local`. Verified the built
   bundle contains no `localhost:5000` reference.
3. **Medium — API documentation exposed in production.** OpenAPI JSON and
   Swagger UI (which loads external jsDelivr assets) were public
   unconditionally. Added `API_DOCS_ENABLED`; docs are enabled outside
   production and disabled by default in production (returning 404). Verified
   in the production smoke test. They can be enabled explicitly if wanted.
4. **CI quality:** added a non-deploying Docker build validation step. No
   production credentials are used in CI.

**Verified controls**

- Tenant isolation: verified API-key context, tenant-leading indexes,
  tenant-scoped repositories, cross-tenant denial tests.
- Authorization: scope checks on every protected route; admin roles derived on
  the server; public key routes cannot set roles.
- API keys: random high-entropy keys, HMAC-SHA256 with server pepper,
  timing-safe comparison, only hashes stored, raw key returned once, rotation
  and expiry, key only in memory in the browser.
- Secrets: no real credentials in tracked files or Git history (only
  placeholder strings); `.env` and `.env.*` are gitignored with only example
  templates tracked; no secrets in logs (redaction helper and tests); no
  MongoDB URI printed in smoke-test logs.
- Request validation: Zod schemas, body limit 256 KB, graph limits, safe node
  configuration allowlists, strict admin query bounds.
- Rate limits: IP pre-auth and tenant/key post-auth limits, both optional
  in-memory defaults; WebSocket connection/subscription/message/payload limits.
- CORS and headers: single allowed origin from `CLIENT_ORIGIN`, Helmet with
  CSP, `X-Powered-By` disabled, request IDs.
- WebSocket auth: single-use ticket with TTL, protocol header delivery, origin
  check, tenant ownership check on each subscribe, API key never in URL.
- Retry/replay: persisted idempotency, atomic claims, expired claims become
  uncertain without automatic repeat, DLQ replay requires terminal failed
  original and explicit confirmation for uncertain outcomes.
- Errors: typed JSON errors; 5xx messages hidden in production; stack traces
  and database errors not returned.
- Dependencies: `npm audit` returned 0 vulnerabilities (info/low/moderate/high/
  critical all 0).

**Remaining risks (documented, not eliminated)**

- Node `vm` in Worker Threads is not a hard security boundary for hostile
  code; treat workflow authors as trusted tenant operators.
- DNS rebinding TOCTOU remains possible between the pre-request DNS check and
  the fetch resolver; no custom pinned-IP transport was added to avoid new
  dependencies. Redirects are not followed.
- In-memory rate limits, tickets, and trace routing require one API replica;
  they reset on restart/sleep and do not stop a large distributed attack.
- No human login; anyone with a tenant API key is that tenant's operator. The
  admin dashboard is protected only by server-authoritative key roles.
- Best-effort Saga compensation and replay can duplicate external side effects
  when an external service ignores `Idempotency-Key`.
- WebSocket origin check accepts missing `Origin` (non-browser clients) when a
  valid ticket is present.
- If Atlas network access must allow `0.0.0.0/0` because Render Free has no
  dedicated static outbound IP, the database is reachable from the internet
  (still protected by the dedicated strong DB user and TLS); allowlist Render's
  published ranges if available and document any exception.
- Quotas are display-only; no enforcement prevents one tenant using shared M0
  storage/operations.
- No security penetration test or bug-bounty review was performed; passing
  tests does not prove the application is fully secure.

## 17. Failure-recovery procedures

Complete operator procedures are in
[FAILURE_RECOVERY.md](FAILURE_RECOVERY.md). Summary of actual behavior:

- **Startup failure:** invalid or missing required env exits with code 1 and a
  safe log message (no connection string). Fix configuration, redeploy/restart.
- **MongoDB unavailable:** API readiness returns 503; startup fails safely if
  initial connection cannot be made; Mongoose/production driver reconnects when
  MongoDB returns. Check Atlas status, IP access list, user credentials, and
  limits. Never paste the URI into logs.
- **Change Stream disconnection / invalid resume token:** **not implemented**;
  there is no resume token or listener to recover. If added later, require
  durable resume storage and safe restart handling; do not claim current
  support.
- **Interrupted execution:** on API start, recovery claims active executions.
  A forward execution interrupted mid-run becomes `FAILED` with
  `EXECUTION_INTERRUPTED` and is not re-run automatically; inspect and decide
  whether to start a new execution or compensate. Safe compensation resume is
  attempted only from persisted safe states.
- **Uncertain external outcome:** marked `UNCERTAIN` /
  `EXTERNAL_OUTCOME_UNKNOWN`, moved to DLQ; never repeated automatically.
  Operator must check the external system before any replay and confirm with
  `confirmUncertain: true`. Replay can duplicate side effects if the external
  service is not idempotent.
- **Failed compensation:** persisted attempts/errors; Saga ends
  `PARTIALLY_COMPENSATED` or `FAILED`. Inspect the Saga and DLQ, fix the
  external problem, then replay/retry through the normal safe path after
  checking duplicates. Recovery resumes safe persisted compensation states only.
- **Retry exhaustion:** retry task becomes `EXHAUSTED`, failed node/Saga step
  recorded, DLQ record created, normal failure/compensation path runs.
- **DLQ inspection and replay:** list/inspect via API or editor panel; replay
  requires terminal failed original execution, re-validates graph/config,
  creates a new execution with idempotency key `dlq:<dlqId>` and original
  external idempotency scope; uncertain records need explicit confirmation.
  Resolve with a note if no replay is wanted. Never blindly replay.
- **Sandbox timeout:** worker is terminated and task fails with a bounded
  sandbox error; check script limits and input size; adjust limits only with
  resource awareness.
- **WebSocket disconnect:** clients reconnect with a fresh ticket and
  reconcile durable REST state; live events are best effort and not durable.
  In split `api`/`worker` mode, worker-emitted events are not bridged.
- **Worker termination:** workers stop claiming new work on SIGTERM, wait for
  in-flight work, close health/WS/HTTP listeners, and disconnect MongoDB. A
  killed retry attempt whose claim expires becomes `UNCERTAIN`/DLQ and is not
  repeated automatically.
- **Deployment rollback:** use Render deploy history to roll back to a previous
  commit/deploy; keep the exact env values; do not force-push or rewrite git
  history. The free plan has brief downtime on restart/redeploy.
- **Environment-variable mistakes:** fix in host settings and restart; rotate
  `API_KEY_PEPPER` only with a planned key migration (multi-pepper rotation is
  not implemented, so changing it invalidates all existing API keys).
- **Database recovery:** free-tier backup is manual `mongodump`/`mongorestore`;
  do not run destructive commands or enable paid backups without approval.
  Restore into a new/empty database first where possible and verify indexes are
  recreated by `model.init()`.

## 18. Test coverage and exact test results

Commands run in the final phase (December 18, 2026) on Node.js v24.22.1,
npm 11.19.1:

| Check | Command | Exact result |
| --- | --- | --- |
| Backend unit + integration tests | `npm run test --workspace backend` | **157 tests, 157 pass, 0 fail, 0 skipped**; 25 suites; duration 38,637.77 ms (final rerun after last code edit); exit 0 |
| Backend integration tests only | `node --test --test-concurrency=1 backend/tests/integration/*.test.js` | **89 tests, 89 pass, 0 fail, 0 skipped**; 12 suites; duration 32,397.99 ms; exit 0 |
| Frontend tests | `npm run test --workspace frontend` | **17 tests, 17 pass, 0 fail, 0 skipped**; 3 suites; duration 481.18 ms; exit 0 |
| Backend syntax + frontend production build | `npm run check` | exit 0; Vite production build succeeded (built in ~505 ms); one existing chunk-size/directive warning only |
| Production-mode smoke test | Ephemeral MongoDB + `node backend/src/server.js` with `NODE_ENV=production` | Health/ready 200; frontend `/` 200; JS asset 200; SPA refresh 200; API 404 JSON; docs 404; unauth API 401; bad-ticket WS upgrade 401; SIGTERM exit 0; no URI in logs; missing pepper and missing URI each exit 1 |
| Dependency audit | `npm audit --json` | 0 vulnerabilities (info 0, low 0, moderate 0, high 0, critical 0); exit 0 |
| Built bundle `localhost` check | grep on `frontend/dist` | no `localhost:5000` reference |
| Docker build | `docker build` | **Not run**: `docker` is not installed in this environment |
| Kubernetes/Compose run | — | **Not run**: no Docker, cluster, `kubectl`, or `kustomize` |

Backend integration tests use a real temporary MongoDB process via
`mongodb-memory-server` (standalone, no auth/TLS, no replica set) and real
local HTTP servers for mock external calls and WebSocket connections. They
never read `MONGODB_URI` and use an isolated `workflow_engine` database on the
temporary server. Six new SSRF unit tests were added in the final phase; no
existing test was removed or weakened. Two production-spawned test/harness
setups were updated to set `HTTP_TASK_ALLOW_PRIVATE_NETWORK=true` for their
own local mock servers only.

**Tests requiring a real MongoDB replica set or Atlas:** none currently.
Change Streams are not implemented, so there is no replica-set-only test
suite. The temporary test MongoDB is standalone. Real Atlas connectivity,
replica-set failover, IP access, and latency were **not tested**. To test
those later, run a staging service against a staging Atlas cluster or a
local replica set with `MONGODB_URI` pointing at it, without destructive
production operations.

**Coverage:** the repository has `npm run test:coverage` (Node V8 coverage),
but a coverage percentage was not measured in the final phase; do not assume a
coverage threshold is enforced.

## 19. Performance results

See Section 13 for the `p1000` headline and [performance-report.md](performance-report.md)
for all 14 profiles. Performance is **local only** on a shared 4 vCPU / 8 GiB
VM with ephemeral standalone MongoDB co-located with k6 and the API.

Selected measured results from the committed final JSON reports:

| Profile | Submitted | Throughput | HTTP p50 / p95 / p99 (ms) | Peak active / executing |
| --- | ---: | ---: | --- | --- |
| `baseline` (10 VUs) | 228 | 19.40/s | 420.47 / 643.36 / 716.65 | 10 / 10 |
| `ramp` (10→100 VUs) | 638 | 28.95/s | 1,057.17 / 2,658.21 / 3,293.91 | 86 / 78 |
| `p100` (100 VUs) | 592 | 34.44/s | 2,520.81 / 4,137.9 / 4,542.33 | 100 / 99 |
| `p500` (500 VUs) | 605 | 21.37/s | 22,144.28 / 25,140.93 / 25,533.88 | 493 / 491 |
| `p1000` (1,000 VUs) | 1,312 | 32.91/s | 19,795.54 / 27,537.3 / 29,081.7 | 1,000 / 1,000 |
| `sustained` (100 VUs, 60 s) | 1,735 | 28.25/s | 3,395.8 / 5,341.57 / 6,414.18 | 99 / 99 |
| `burst` (0→500 VUs) | 519 | 22.23/s | 18,437.19 / 20,143.13 / 20,413.67 | 492 / 487 |

Other measured points:

- `failure_heavy`: 829 submitted, 344 completed / 291 failed / 194
  compensated, 485 DLQ records, 100% expected outcomes.
- `scheduler`: 100 completed, retry wait p95 3,901.35 ms, scheduler lag p95
  3,801.35 ms.
- Sandbox at 2 workers: 208 completed at 20.45/s; at 8 workers: 276 at 26.98/s;
  overload with 20 VUs and 2 workers: 200 sandbox concurrency rejections and
  200 DLQ records.
- WebSocket: 100 connections across 5 tenants, 818 events, delivery lag p95
  1 ms, all subscriptions cleaned up at end.
- Restart recovery: interrupted forward execution `FAILED`
  (`EXECUTION_INTERRUPTED`), waiting retry `COMPLETED` 1,567 ms after restart,
  API ready 525 ms after restart.

Limitations: shared VM variance was observed across repeated runs (for
example baseline throughput about 19–54/s in different runs); the committed
numbers are single final-run samples, not guarantees. There is no deployed
production load test and no result above 1,000 concurrent pipelines.

## 20. Known limitations and future improvements

**Known limitations**

- No live production deployment yet; Render Free and Atlas M0 setup is manual.
- No MongoDB Change Streams or event-triggered (webhook/schedule/Change
  Stream) execution.
- Executions are synchronous in one API process; no separate execution worker
  queue/lease system or durable execution handoff. Long executions are bounded
  by `EXECUTION_TIMEOUT_MS`.
- Only the retry/DLQ scheduler is separable as a worker group. The API must
  remain one replica because recovery ownership, rate limits, WebSocket
  tickets, and trace routing are in-process.
- Worker-emitted live trace events are not bridged to API subscribers in
  split mode; durable state is in MongoDB.
- No workflow publishing or immutable `workflowversions`; executions snapshot
  the saved draft.
- Quotas are shown, not enforced.
- Saga compensation is best-effort, not exactly once. External side-effect
  replay safety depends on `Idempotency-Key` support at the external service.
- Sandbox uses Node `vm` in a Worker Thread; it is not a hard hostile-code
  security boundary. Scripts over the concurrency cap are rejected, not
  queued.
- Retry scheduler is sequential per tenant and polling-based; no priority
  queue, exact-time guarantee, or lease renewal.
- DNS rebinding TOCTOU remains between the SSRF DNS check and fetch. Node
  `fetch` redirects are disabled.
- In-memory rate limits and WebSocket state reset on restart/sleep and require
  a single API instance. No Redis.
- No human login; the browser keeps API keys in memory only and clears them
  on refresh.
- Free-tier limits: Atlas M0 512 MB storage, about 100 ops/s, 500 connections,
  10 GB/7 days traffic; Render Free 0.1 CPU / 512 MB, sleep after 15 idle
  minutes, roughly one-minute cold start, ephemeral disk, monthly hour/data
  limits, no free workers/cron, no uptime guarantee. Manual `mongodump` only.
- Docker image, Compose stack, Kubernetes manifests, and worker HPA were not
  built/applied/verified in this environment. Auto-scaling is not live.
- React UI was build- and state-tested but not visually reviewed in a browser
  during this phase.
- Local stress results only; more than 1,000 concurrent pipelines was not
  tested.

**Future improvements**

- Add a durable execution queue with leases and a separate execution worker
  group before scaling execution concurrency or running multiple API replicas.
- Implement MongoDB Change Streams with persisted resume tokens, monitoring,
  and tests on an Atlas M0 or local replica set; add event-triggered webhook and
  schedule ingestion with authentication, replay safety, and rate limits.
- Implement workflow publishing and immutable `workflowversions`, and execute
  published versions instead of draft snapshots.
- Add shared rate-limit and WebSocket fan-out infrastructure only if an
  approved free or funded architecture exists; currently prohibited by the
  zero-cost constraint.
- Enforce tenant quotas and add fair-use/backpressure limits for shared M0.
- Move sandbox execution to OS-level/container isolation for untrusted code;
  add a queue for sandbox work.
- Pin resolved destination IPs for outbound HTTP or use an egress proxy to
  close the DNS-rebinding gap.
- Automated backups/restore drills on a plan that includes them (requires paid
  resources or approved alternative), plus alerting and uptime monitoring
  (requires approval if paid).
- Add live browser end-to-end UI tests and a real deployed staging smoke suite
  without destructive production data.
