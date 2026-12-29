# Multi-Tenant Distributed Workflow & Saga Orchestration Engine

Project 1 of the enterprise web development assignment. The product target is a
multi-tenant workflow automation platform with a visual workflow builder and a
fault-tolerant execution layer.

**Current status: Weeks 1–4 implementation complete; final release and
zero-cost deployment preparation complete; live hosting not yet deployed.**
The repository contains the tenant-isolated MongoDB foundation, the visual DAG
workflow editor, secure tenant API middleware, the Node.js state-machine
execution engine, Saga orchestration with compensation, the isolated
transformation sandbox, live WebSocket execution tracing, durable configurable
retries with a tenant-scoped dead-letter queue, a role-based administration
dashboard with tenant quotas, failure heatmaps, and execution-processing
latency analytics, a local k6-based concurrent workflow stress suite with
measured performance reports, and Docker/Compose plus prepared Kubernetes
worker-group deployment artifacts with process-role separation. Production
configuration templates, `render.yaml`, SSRF/private-network egress
protection, production-mode verification, and release documentation are ready.

**Deployment status:** no live deployment was performed because this
deployment environment has no Render or MongoDB Atlas credentials and no
account action was authorized. There is **no live URL**. The approved
zero-cost target is one Render Free web service serving the Express API and
built React client, with one MongoDB Atlas M0 cluster. See
[DEPLOYMENT_GUIDE.md](docs/DEPLOYMENT_GUIDE.md) for exact manual steps. Live
verification steps are documented there and must be run after deployment.

Workflow publishing with immutable `workflowversions`, webhook and schedule
triggers, workflow delete, and an API-key management page are implemented.
Week 2 Task 3 MongoDB Change Streams, a separate execution worker queue for new
runs, and multi-API scaling are not implemented. Docker was not built locally
and Kubernetes/HPA manifests were not applied; both remain unverified.

The approved architecture is in [docs/architecture.md](docs/architecture.md).
The API specification is in [docs/openapi.json](docs/openapi.json) and is served
at `/api/v1/openapi.json` with a Swagger UI page at `/api/v1/docs` outside
production; both are disabled by default in production (`API_DOCS_ENABLED=false`). The live
trace protocol is in [docs/websocket-protocol.md](docs/websocket-protocol.md).
Retry policy, DLQ lifecycle, scheduling, and replay safety are documented in
[docs/retries-and-dlq.md](docs/retries-and-dlq.md). Administrator roles,
quotas, metrics, analytics endpoints, and dashboard behavior are documented in
[docs/admin-dashboard.md](docs/admin-dashboard.md). The Week 4 Task 2 stress
suite and results are documented in [load-tests/README.md](load-tests/README.md)
and [docs/performance-report.md](docs/performance-report.md). Week 4 Task 3
container and worker-group configuration is documented in
[docs/docker-deployment.md](docs/docker-deployment.md),
[docs/worker-architecture.md](docs/worker-architecture.md),
[docs/kubernetes-deployment.md](docs/kubernetes-deployment.md),
[docs/environment-configuration.md](docs/environment-configuration.md),
[docs/scaling.md](docs/scaling.md),
[docs/operations-and-cost.md](docs/operations-and-cost.md),
[docs/DEPLOYMENT_GUIDE.md](docs/DEPLOYMENT_GUIDE.md),
[docs/FAILURE_RECOVERY.md](docs/FAILURE_RECOVERY.md),
[docs/SECURITY_REVIEW.md](docs/SECURITY_REVIEW.md),
[docs/OPERATIONS_RUNBOOK.md](docs/OPERATIONS_RUNBOOK.md), and
[docs/FINAL_PROJECT_REPORT.md](docs/FINAL_PROJECT_REPORT.md) (final audit,
security findings, test results, and known limitations).

## Project overview

Week 1 delivers three working layers:

1. **Tenant-isolated data layer:** one shared MongoDB database
   (`workflow_engine`) with mandatory `tenantId` scoping, compound indexes, a
   WeakSet-backed verified tenant context, and tenant-scoped repositories.
2. **Visual workflow editor:** React Flow canvas with Trigger, Task, Condition,
   and End nodes, true/false branches, undo and redo, keyboard shortcuts,
   auto-layout, JSON import and export, unsaved-change warnings, validation
   feedback, and tenant-scoped revision-aware draft saving.
3. **Secure Express API:** API-key generation and HMAC-SHA256 hashing, one-time
   raw key display, rotation, revocation, expiry, scopes, verified tenant
   context middleware, rejection of `X-Tenant-Id` and client `tenantId`
   spoofing, IP and tenant rate limits, Helmet headers, safe CORS, request IDs,
   redacted logs, and OpenAPI documentation.
4. **Week 2 execution and Saga layer (Tasks 1 and 2):** persisted execution,
   node, history, and Saga records; an explicit execution state machine with
   atomic transitions; DAG execution for Trigger, Task, Condition, and End
   nodes; safe HTTP tasks with bounded retries and timeouts; idempotency and
   duplicate-execution protection; reverse-order compensation with persisted
   attempts; and restart recovery.
5. **Week 3 durable reliability layer (Tasks 3):** configurable per-task HTTP
   retry policies with safe bounds and failure classification, persist-first
   MongoDB retry scheduling with atomic tenant-scoped claims, a tenant-scoped
   dead-letter queue with authorized replay, and WebSocket retry/DLQ events.
6. **Week 4 Task 1 administration and analytics:** explicit `tenant_user`,
   `tenant_admin`, and `platform_admin` roles with backend-enforced
   permissions, tenant quota configuration and live usage, bounded UTC failure
   heatmaps, exact latency summaries, paginated sanitized failures, and a
   responsive React dashboard at `/admin`.
7. **Week 4 Task 2 concurrent workflow stress suite:** an open-source k6 load
   harness with a Node.js companion runner, isolated local MongoDB seeding,
   safe mock external services, 14 bounded profiles, runtime metrics, persisted
   state analysis, WebSocket and restart-recovery scenarios, and committed local
   JSON reports plus a detailed performance report.
8. **Week 4 Task 3 containerization and worker-group deployment preparation:**
   multi-stage production Docker image, local Docker Compose stack, non-root
   runtime, process-role split (`all`, `api`, `worker`), bounded retry worker
   group with atomic MongoDB claims and leases, worker health/readiness, and
   prepared Kubernetes manifests (not deployed or verified).
9. **Publishing, versions, triggers, and API keys:** immutable `workflowversions`
   snapshots with publish validation, webhook trigger URLs with one-time tokens
   and rotation, fixed-interval schedule triggers, workflow delete with version
   cleanup, and an API-key management page at `/keys`.

Implemented and planned work are listed in separate sections below. Week 2 Task
3 (MongoDB Change Streams) is deliberately not implemented.

## Technology stack

| Layer | Tools | Cost |
| --- | --- | --- |
| Client | React 19, Vite 8, React Router, Zustand, Axios | Free, open source |
| Canvas | `@xyflow/react` (React Flow MIT core), custom nodes and edges | Free, attribution kept visible |
| API | Node.js 22 or newer, Express 5, Zod 4, Helmet, CORS, Pino | Free, open source |
| API protection | Node.js `crypto`, `express-rate-limit` in-memory store | Free, no Redis |
| Live tracing | `ws` WebSocket library on the existing Express HTTP server | Free, open source |
| Database | MongoDB Atlas M0, Mongoose | Free tier |
| Containers | Docker multi-stage image and Compose; Kubernetes manifests prepared, not deployed | Free/local; no paid cluster or registry |
| Testing | Node.js built-in test runner, `mongodb-memory-server`, built-in coverage | Free |
| CI | GitHub Actions free runners | Free |
| Hosting target | Render Free single web service, free `onrender.com` HTTPS | Free, sleeps when idle |

No paid service, paid package, Redis, queue, or infrastructure is used.

## System architecture

```mermaid
flowchart LR
    B[React + React Flow client in memory API key] -->|HTTPS + Authorization: Bearer| API[One Express 5 API instance]
    B <-->|WSS live execution trace on same server| API
    API -->|serves API, docs, and built React files| B
    API -->|Mongoose tenant-scoped queries| DB[(MongoDB Atlas M0 workflow_engine)]
    API -->|state machine, DAG runner, safe HTTP tasks, Saga compensation| E[Week 2 execution and Saga layer Tasks 1 and 2]
    E --> DB
```

- One Express instance serves `/api/v1` routes, OpenAPI docs, and the built
  React files from `frontend/dist` when present.
- One MongoDB connection points at one shared database, `workflow_engine`.
- In-memory rate-limit counters live in the single API process.
- The API and database are the only running services.

## MongoDB tenant isolation

### One shared database

The database name is `workflow_engine`. Collections:

```text
workflow_engine
├── tenants             # global control records (no tenantId), including quota limits
├── workflows           # tenant-owned drafts and metadata
├── apikeys             # tenant-owned API-key records (HMAC hash only, plus server-side role)
├── workflowexecutions  # tenant-owned execution state and immutable draft snapshot
├── nodeexecutions      # tenant-owned per-node execution results
├── executionevents     # tenant-owned state transition history
├── sagas               # tenant-owned Saga progress, forward steps, and compensation attempts
├── retrytasks          # tenant-owned durable retry records
├── deadletterrecords   # tenant-owned dead-letter records
├── workflowversions    # tenant-owned immutable snapshots, one per publish
└── workflowwebhooks    # webhook token hash lookup records (hash only, no raw token)
```

`workflowversions` stores one immutable snapshot per publish, and
`workflowwebhooks` maps a hashed webhook token to its workflow. A run can target
a published version (`workflowVersion: "v<n>"`) or the current saved draft
(`workflowVersion: "draft:<draftRevision>"`). No database is created per tenant.

### Required indexes

| Collection | Index | Rule |
| --- | --- | --- |
| `tenants` | `{ slug: 1 }` | Unique |
| `apikeys` | `{ keyId: 1 }` | Unique; global lookup before tenant is known |
| `apikeys` | `{ tenantId: 1, createdAt: -1 }` | Tenant-scoped key listing |
| `workflows` | `{ tenantId: 1, slug: 1 }` | Unique inside one tenant |
| `workflows` | `{ tenantId: 1, updatedAt: -1 }` | Tenant-scoped listing |
| `workflows` | `{ tenantId: 1, nextRunAt: 1 }` | Due schedule lookup per tenant |
| `workflowversions` | `{ tenantId: 1, workflowId: 1, version: 1 }` | Unique immutable version per workflow |
| `workflowversions` | `{ tenantId: 1, workflowId: 1, createdAt: -1 }` | Version listing |
| `workflowwebhooks` | `{ tokenHash: 1 }` | Unique global token lookup before tenant is known (like `apikeys.keyId`) |
| `workflowwebhooks` | `{ tenantId: 1, workflowId: 1 }` | Unique webhook token record per workflow |
| `workflowexecutions` | `{ tenantId: 1, executionId: 1 }` | Unique execution lookup inside one tenant |
| `workflowexecutions` | `{ tenantId: 1, idempotencyKey: 1 }` | Partial unique index when `idempotencyKey` is a string |
| `workflowexecutions` | `{ tenantId: 1, activeLock: 1 }` | Partial unique index when `activeLock` exists; one active execution per workflow |
| `workflowexecutions` | `{ tenantId: 1, workflowId: 1, createdAt: -1 }`, `{ tenantId: 1, status: 1, updatedAt: -1 }`, `{ tenantId: 1, createdAt: -1 }` | Tenant-scoped execution listing and filtering |
| `nodeexecutions` | `{ tenantId: 1, executionId: 1, nodeId: 1 }` | Unique node execution per execution step |
| `nodeexecutions` | `{ tenantId: 1, executionId: 1, order: 1 }`, `{ tenantId: 1, workflowId: 1, createdAt: -1 }` | Tenant-scoped node details |
| `executionevents` | `{ tenantId: 1, executionId: 1, createdAt: 1 }`, `{ tenantId: 1, workflowId: 1, createdAt: -1 }` | Tenant-scoped state history |
| `sagas` | `{ tenantId: 1, sagaId: 1 }`, `{ tenantId: 1, workflowExecutionId: 1 }` | Unique Saga lookups inside one tenant |
| `sagas` | `{ tenantId: 1, status: 1, updatedAt: -1 }` | Tenant-scoped Saga listing and recovery |
| `tenants` | `{ createdAt: 1 }` | Platform tenant pagination |
| `workflows` | `{ tenantId: 1, createdAt: -1 }` | Tenant-scoped workflow analytics |
| `workflowexecutions` | `{ tenantId: 1, status: 1, createdAt: -1 }` | Status/date analytics and platform queries through tenant-ID `$in` |
| `nodeexecutions` | `{ tenantId: 1, createdAt: -1 }` | Node failure and duration analytics |
| `retrytasks` | `{ tenantId: 1, createdAt: -1 }`, `{ tenantId: 1, status: 1, lastAttemptAt: -1 }` | Retry analytics, exhaustion, and scheduler waits |
| `deadletterrecords` | `{ tenantId: 1, createdAt: -1 }` | DLQ growth and recent DLQ analytics |

All tenant-owned collection indexes begin with `tenantId`. Tenant-owned queries
include the verified `tenantId` in every filter, count, update, and delete.

### Verified tenant context

`createVerifiedTenantContext(tenantId)` validates the ID and returns a frozen
context registered in a private `WeakSet`. Only contexts created by that
factory pass `requireTenantContext(context)`. Plain objects such as
`{ tenantId: "..." }` are rejected with `MissingTenantContextError` before any
database call.

The authentication middleware calls the factory only after the Bearer API key
hash is verified and the owning tenant is active. Controllers and services
never build a tenant context from a header, query string, or body.

### Repository and input rules

- `createTenantScopedRepository()` requires the verified context as the first
  argument on every method.
- New documents always take `tenantId` from the verified context. A conflicting
  client `tenantId` returns HTTP 403 `TENANT_ISOLATION_VIOLATION`.
- `tenantId` is immutable in Mongoose and is never a writable field.
- Reads, updates, deletes, and draft saves for another tenant return `null` or
  404 and do not reveal whether the record exists.
- Invalid MongoDB identifiers return HTTP 422 validation errors safely.
- Workflow list queries support safe `limit`, `skip`, `sort`, and `q` text
  filtering. `q` is escaped before regex matching. Unknown query fields return
  HTTP 422.
- `GET /api/v1/workflows` returns `{ data, pagination: { limit, skip, total } }`.
- Connection configuration is validated before startup. Failed connections are
  wrapped in `DatabaseConnectionError`, lost connections can reconnect, and
  `disconnectDatabase()` is safe to call repeatedly. The server handles
  `SIGINT` and `SIGTERM` with a 10-second shutdown guard.

## API-key authentication

### Format and storage

```text
wfk_<keyId>_<secret>
```

- `keyId`: 12 random bytes as 24 lowercase hex characters.
- `secret`: 32 random bytes (256 bits) encoded as base64url.
- Stored hash: `HMAC-SHA256(API_KEY_PEPPER, secret)`.
- The raw key is returned once on creation and never stored or logged.
- `secretHash` is `select: false` in Mongoose and hidden from normal queries.
- Comparison uses `crypto.timingSafeEqual` on equal-length buffers.
- Unknown keys run a dummy hash comparison to reduce timing differences.
- All authentication failures return the same generic response:
  `401 { "error": { "code": "UNAUTHENTICATED", "message": "Authentication failed." } }`.

The key is accepted only in `Authorization: Bearer`. It is never accepted in a
URL query string. Missing, malformed, wrong, expired, revoked, pepper-mismatch,
or suspended-tenant keys fail with the same generic error.

### Scopes

| Scope | Allows |
| --- | --- |
| `workflows:read` | List and read workflow drafts |
| `workflows:write` | Create workflows and save drafts |
| `keys:read` | List and identify keys for the tenant |
| `keys:write` | Create, rotate, and revoke keys for the tenant |
| `executions:read` | Read executions, node details, state history, and Saga state for the tenant |
| `executions:write` | Start executions and cancel PENDING or WAITING executions for the tenant |
| `dlq:read` | List and inspect dead-letter records and attempt history for the tenant |
| `dlq:write` | Replay or manually resolve dead-letter records for the tenant |

New keys without an explicit scope list still get only `workflows:read` and
`workflows:write`. Add `executions:read`, `executions:write`, `dlq:read`, and/or
`dlq:write` when a key needs execution or DLQ access. Scopes and roles are
separate: scopes control normal tenant operations, while roles control admin
analytics.

### Roles and analytics permissions

API-key records now include a server-side `role`. Missing roles on older keys
resolve to `tenant_user`. Permissions are derived from the stored role on every
request; a client-supplied role is never trusted.

| Role | Permissions | Access |
| --- | --- | --- |
| `tenant_user` | None | Ordinary tenant API key; existing scope checks apply; no dashboard access |
| `tenant_admin` | `analytics:tenant:read` | One tenant only: quotas, failures, latency, and paginated failures |
| `platform_admin` | `analytics:tenant:read`, `analytics:platform:read` | Verified tenant view plus platform metrics and all-tenant quota rows |

- Public `POST /api/v1/api-keys` always creates `tenant_user` keys and rejects
  `role` with HTTP 422. Rotation preserves the existing role but cannot change
  it.
- Platform-admin permission is never granted to ordinary tenant API keys.
- Privileged roles are issued only by internal provisioning with
  `createKey(context, input, { role })`, for example:
  `npm run provision --workspace backend -- --name "Demo tenant" --slug demo-tenant --role tenant_admin`
  or `--role platform_admin`.

### Key management endpoints

All require authentication, a verified tenant context, and the tenant rate
limit. Records always stay inside the verified tenant.

| Route | Scope | Effect |
| --- | --- | --- |
| `GET /api/v1/api-keys` | `keys:read` | List key metadata and status with pagination; never returns raw keys or hashes |
| `POST /api/v1/api-keys` | `keys:write` | Create a key; returns raw `apiKey` once in this response |
| `GET /api/v1/api-keys/:keyId` | `keys:read` | Identify a key and show active, expired, or revoked status |
| `POST /api/v1/api-keys/:keyId/rotate` | `keys:write` | Create a replacement key with the same scopes, then immediately revoke the old key |
| `POST /api/v1/api-keys/:keyId/revoke` | `keys:write` | Revoke immediately; repeat calls keep the first `revokedAt` |

Rotation creates the replacement first. If creation fails, the old key stays
active. On success the old key is revoked in the same request. No overlap
period is kept in Week 1; the response includes the new raw key once and the
replaced key metadata.

A raw API key is never returned by list or identify endpoints, never stored in
MongoDB, and never written to logs. Request logs contain request ID, method,
path without query string, status, duration, tenant ID, and key ID only.

### Provisioning the first key

Tenant and key issuance use an internal script, not a public endpoint:

```bash
npm run provision --workspace backend -- --name "Demo tenant" --slug demo-tenant
```

Optional flags:
`--scopes workflows:read,workflows:write,keys:read,keys:write,executions:read,executions:write,dlq:read,dlq:write`,
`--role tenant_user|tenant_admin|platform_admin`, and
`--expires-at 2027-01-01T00:00:00.000Z`. The script prints tenant metadata and
the raw key once to stdout. Save the raw key immediately. Privileged roles are
not available through the public API.

## Rate limiting

`express-rate-limit` uses its in-memory store in the single API process. No
Redis or shared store is used. Counts reset on restart, redeploy, or Render
Free wake-up.

1. **IP limit before authentication** reduces key guessing and basic abuse.
   It runs on `/api/v1` routes after health, readiness, and docs endpoints.
2. **Tenant limit after authentication** is keyed by
   `${verifiedTenantId}:${verifiedKeyId}`, never by unverified request text.

Both return HTTP 429 with:

```json
{
  "error": {
    "code": "RATE_LIMITED",
    "message": "Too many requests. Try again later."
  }
}
```

A `Retry-After` header is set in seconds. Defaults: 100 requests per IP per
minute and 60 requests per tenant/key per minute. Limits and windows are
configurable by environment. Set `TRUST_PROXY_HOPS=1` on Render and keep `0`
locally and in tests.

## Workflow editor

Open `/workflows/editor` for a new draft or `/workflows/:workflowId/edit` to
edit an existing draft. The editor has:

- Node palette on the left, React Flow canvas in the middle, configuration panel
  on the right, and validation panel below the canvas.
- Four custom node types: **Trigger**, **Task**, **Condition**, and **End**,
  built with a shared node shell.
- True and false condition handles and edges in green and red, with visible
  labels. React Flow attribution stays visible; no Pro features are used.
- **In-memory API key control** in the toolbar. The key is kept only in the
  Axios module for the current tab. It is never written to `localStorage` or
  `sessionStorage`.
- **Undo and redo** with up to 50 history steps.
- **Delete selected** nodes and edges, with confirmation before destructive
  actions.
- **Auto layout** that places nodes in left-to-right columns.
- **Export JSON** and **Import JSON** with complete validation. Imports reject
  invalid JSON, wrong formats, unknown fields, invalid node data, duplicate
  edges, cycles, and over-limit graphs. Import is undoable.
- **Keyboard shortcuts:** `Ctrl/Cmd+Z` undo, `Ctrl/Cmd+Shift+Z` or `Ctrl+Y`
  redo, `Ctrl/Cmd+S` save draft, `Ctrl/Cmd+Enter` validate, `Delete` or
  `Backspace` delete selection, `Esc` clear selection. Shortcuts are ignored
  while typing in form fields.
- **Unsaved-change indication** in the toolbar, a warning before closing or
  reloading the page, and a confirmation before leaving the editor through the
  brand link.
- Loading overlay, empty-canvas guidance, field-level errors, validation issue
  links that select the affected node, edge selection details, and clear
  saving, success, error, and conflict messages.
- Responsive stacked layout on smaller screens.

### Graph validation

The same draft-save rules run in the browser and on the server:

- Unique node IDs and edge IDs; existing source and target nodes.
- No self-loops and no directed cycles of any length, found with depth-first
  search using unvisited, visiting, and visited states.
- No duplicate connections and no duplicate condition branches.
- Condition edges must use the `true` or `false` handle; other nodes cannot use
  branch handles; target handles are not accepted.
- Configurable limits: 100 nodes and 250 edges by default
  (`WORKFLOW_MAX_NODES`, `WORKFLOW_MAX_EDGES`). Request bodies are capped at
  256 KB.
- Required typed node settings: Trigger label and event; Task label and action;
  Condition label and expression; End label. Labels are limited to 120
  characters; configuration strings to 1,000 characters.

**Draft checks versus publish readiness:** a valid draft may be incomplete. The
editor also shows non-blocking structure readiness checks that match the
architecture publish checks: exactly one Trigger, at least one End, reachability
from the Trigger, valid incoming/outgoing counts, complete condition branches,
and complete node settings. Publish runs the same checks on the server and
returns field-level details when a check fails.

The server normalizes every draft to known fields before saving and rejects
unknown fields. Cycle paths are highlighted on the canvas.

### Draft management

| Route | Effect |
| --- | --- |
| `GET /api/v1/workflows` | List workflows for the verified tenant with pagination, sorting, and `q` filter |
| `POST /api/v1/workflows` | Create a workflow with an optional validated draft |
| `GET /api/v1/workflows/:workflowId` | Read one workflow draft for the verified tenant |
| `PUT /api/v1/workflows/:workflowId/draft` | Save a validated draft with `draftRevision` |

A draft save uses the current `draftRevision` in its update filter and
increments it. If another save changed the draft first, the server returns HTTP
409 and does not overwrite newer work. The editor keeps local changes and shows
a conflict message with a **Reload latest** action. The client never sends a
tenant ID; the server uses only the verified tenant context.

## Week 3 isolated transformation sandbox

Week 3 Task 1 adds an optional user-defined transformation script to the
existing `transform_data` task. Scripts run in a Node.js Worker Thread, not
in the Express request process. The worker receives only a JSON-compatible
`input` value and must return a JSON-compatible value with `return`.

Example configuration:

```json
{
  "script": "return { total: input.amount + input.tax, label: input.label.toUpperCase() };"
}
```

The sandbox limits are configurable with `SANDBOX_MAX_EXECUTION_TIME_MS`,
`SANDBOX_MAX_SCRIPT_BYTES`, `SANDBOX_MAX_INPUT_BYTES`,
`SANDBOX_MAX_OUTPUT_BYTES`, `SANDBOX_MAX_WORKER_MEMORY_MB`,
`SANDBOX_MAX_CONCURRENT_WORKERS`, `SANDBOX_WORKER_STARTUP_TIMEOUT_MS`, and
`SANDBOX_WORKER_SHUTDOWN_TIMEOUT_MS`. A timeout terminates the worker. The sandbox is thread isolation, not a complete security boundary against hostile
code; it removes process, filesystem, network, and module access from the
script context, but Worker Threads share a process and native limits still
apply.

## Week 3 live WebSocket execution tracing

Week 3 Task 2 adds authenticated, tenant-aware live execution tracing without a
separate service. The `ws` server attaches to the existing Express HTTP server
at `/api/v1/ws/executions`. The full protocol is in
[docs/websocket-protocol.md](docs/websocket-protocol.md).

### Authentication and tenant isolation

- Browser clients first call `POST /api/v1/executions/:executionId/trace-ticket`
  with the normal `Authorization: Bearer <API key>` header and
  `executions:read` scope.
- The server checks execution ownership in the verified tenant and issues a
  short-lived, single-use ticket bound to the tenant, key ID, and scopes.
- The browser sends the ticket in the WebSocket subprotocol
  `wf-ticket.<ticket>` together with `wf-trace.v1`. Raw API keys are never put
  in a WebSocket URL or log line.
- Every `SUBSCRIBE` verifies the tenant, the `executions:read` scope, and
  execution ownership again. Cross-tenant or missing IDs return a safe
  `SUBSCRIPTION_REJECTED` with `EXECUTION_NOT_FOUND`.

### Event protocol and publishing

Events use protocol version `v1` and include `eventId`, `protocolVersion`,
`type`, `timestamp`, `executionId`, and safe optional `nodeId`, `status`,
`progress`, and `data`. Supported events cover connection, subscription,
execution progress, node start/progress/complete/fail/skip, retry scheduled and
started, Saga compensation start/progress/completion/failure, execution
completion/failure/cancellation, heartbeat, and connection errors.

One publisher in `backend/src/modules/tracing/` routes events only to
subscribers of the matching tenant and execution. Events are published after
the matching MongoDB execution, node, history, or Saga writes. No event is
broadcast to unrelated executions or tenants. Payloads never include API keys,
tickets, raw input, HTTP headers, external responses, or node configuration.

## Week 3 durable retries and dead-letter queue

Week 3 Task 3 replaces the inline HTTP retry loop with one policy-driven CPU
and durable retry path integrated with the existing execution state machine,
Saga coordinator, and WebSocket tracing. Full details are in
[docs/retries-and-dlq.md](docs/retries-and-dlq.md).

- HTTP task nodes can set `data.config.retryPolicy` with maximum attempts,
  initial and maximum delay, exponential backoff, optional jitter, maximum total
  retry duration, retryable HTTP status codes, retryable network categories, and
  non-retryable categories. All values are validated and bounded before an
  execution starts. Legacy `maxRetries` and `retryBackoffMs` map into the same
  policy.
- Failures are classified as transient network, connection timeout, rate
  limiting, retryable HTTP status, permanent client error, invalid task
  configuration, authentication/authorization, sandbox, compensation, or
  unknown. Only explicitly retryable categories are retried. HTTP `Retry-After`
  is honored after clamping to policy bounds.
- Retry records are persisted in MongoDB with tenant, execution, node, attempt,
  next attempt time, policy snapshot, category, sanitized error, status, and
  timestamps. A bounded MongoDB-backed scheduler polls due records, claims them
  atomically per tenant, and resumes the failed node. Pending retries survive
  restart; expired claims become uncertain and move to the DLQ instead of
  repeating an external side effect.
- Exhausted or permanent failures create tenant-scoped dead-letter records with
  sanitized error summaries, attempt history, original policy, and resolution
  metadata. `GET /api/v1/dlq`, `GET /api/v1/dlq/:dlqId`,
  `GET /api/v1/dlq/:dlqId/attempts`, `POST /api/v1/dlq/:dlqId/replay`, and
  `POST /api/v1/dlq/:dlqId/resolve` require `dlq:read` or `dlq:write`.
- Replay validates the saved draft and original snapshot, uses the execution
  idempotency key `dlq:<dlqId>`, reuses the original HTTP `Idempotency-Key`
  scope, and runs through normal Saga behavior. Uncertain outcomes require
  `confirmUncertain: true`.
- The React editor includes a simple Dead-letter panel. The WebSocket trace adds
  `RETRY_SCHEDULED`, `RETRY_STARTED`, `RETRY_COMPLETED`, `RETRY_EXHAUSTED`,
  `DLQ_ITEM_CREATED`, `DLQ_ITEM_REPLAYED`, and `DLQ_ITEM_RESOLVED`.

### React live tracing and reconnect

The workflow editor now has an **Execution trace** panel. It can start a run,
list recent executions, subscribe to a selected execution, show progress and
safe errors, show Saga compensation progress, and display connection state.
Live node states appear on the existing React Flow canvas as pending, running,
completed, failed, skipped, or compensating.

When the connection drops, the client shows a reconnecting state, obtains a new
ticket, and subscribes again. After `SUBSCRIPTION_ACCEPTED`, it re-fetches
`execution`, `nodes`, `history`, and `saga` from the durable REST API to fill
gaps. Events are deduplicated by `eventId`. Leaving the editor or stopping
tracing closes the socket and releases subscriptions.

### Safety limits and limitations

WebSocket limits are configurable with `WS_TRACE_TICKET_TTL_MS`,
`WS_TRACE_MAX_CONNECTIONS_PER_TENANT`,
`WS_TRACE_MAX_SUBSCRIPTIONS_PER_CONNECTION`,
`WS_TRACE_MAX_SUBSCRIPTIONS_PER_TENANT`, `WS_TRACE_HEARTBEAT_INTERVAL_MS`,
`WS_TRACE_MESSAGE_RATE_WINDOW_MS`, `WS_TRACE_MESSAGE_RATE_MAX`,
`WS_TRACE_MAX_BUFFERED_BYTES`, and `WS_TRACE_MAX_PAYLOAD_BYTES`. The server
validates client messages, caps payload size, rate-limits client messages,
uses a bounded outbound queue, and terminates dead connections with heartbeats.

Delivery is best effort; MongoDB remains the durable record and no guaranteed
delivery is claimed. Tickets, rate counters, and the publisher are in memory in
the single API process. No Change Streams, queues, Redis, or additional running
services are used. `POST /api/v1/executions` still runs synchronously, so a
subscription must start while an execution is running to see live events; a
completed execution is still shown through the snapshot and durable reconcile.

## Week 4 administrative dashboard (Task 1)

Week 4 Task 1 adds role-based administration and real MongoDB analytics. Full
details are in [docs/admin-dashboard.md](docs/admin-dashboard.md).

- Explicit roles and permissions are enforced on the backend for every admin
  endpoint in middleware, service, and repository layers. Tenant admins see
  only their verified tenant. Platform endpoints require `platform_admin` and
  `analytics:platform:read`. Existing API keys without a role act as
  `tenant_user`.
- Tenants have a validated quota subdocument with defaults: 100 workflows,
  1,000 executions per UTC day, 20 active executions, 5,000 retry attempts per
  day, and 500 open DLQ items. The dashboard shows configured limits and live
  tenant-scoped usage. Quotas are displayed, not enforced, in this task.
- Failure analytics use bounded UTC aggregations: failure heatmap buckets,
  DLQ failure categories, execution error codes, workflow failure counts, node
  failure counts, retry exhaustion, compensation failures, and DLQ growth.
  Recent failures and DLQ rows are paginated or bounded, length-limited, and
  sanitized; raw inputs, outputs, snapshots, and secrets are never returned.
- Latency analytics report average, median, and p95 execution duration and node
  duration, actual retry wait, scheduler waiting (`nextAttemptAt` minus
  `lastAttemptAt`), and pending retries. Summary percentiles use exact bounded
  rank aggregation; time-series p95 uses MongoDB `$percentile` for chart
  buckets. There is no separate worker pool, so worker utilization is not
  invented; the API labels these as execution-processing latency metrics.
- The React dashboard at `/admin` or `/admin/dashboard` provides an in-memory
  API-key control, verified role and tenant context, tenant/platform view
  switch, UTC range filters, summary cards, quota bars or paginated tenant
  quota table, failure heatmap and breakdowns, latency cards and SVG chart,
  paginated recent failures, recent DLQ table, and loading, empty, forbidden,
  and error states.

| Route | Permission | Purpose |
| --- | --- | --- |
| `GET /api/v1/admin/me` | Authenticated key | Verified role, permissions, tenant context, and view flags |
| `GET /api/v1/admin/dashboard/overview` | `analytics:tenant:read` | Tenant quotas, summaries, heatmap, breakdowns, latency, recent failures/DLQ |
| `GET /api/v1/admin/dashboard/failures` | `analytics:tenant:read` | Paginated sanitized failures for the verified tenant |
| `GET /api/v1/admin/platform/overview` | `platform_admin` + `analytics:platform:read` | Platform summaries, heatmap, latency, recent failures/DLQ |
| `GET /api/v1/admin/platform/tenants` | `platform_admin` + `analytics:platform:read` | Paginated tenant quota and usage rows |

Ranges default to the last 7 days, allow at most 31 days, and allow hourly
buckets only up to 7 days. Platform overview reports `workflowsTotal: null` on
purpose to avoid an unbounded platform-wide workflow scan; per-tenant workflow
counts are returned by the paginated tenant rows.

## Week 4 concurrent workflow stress tests (Task 2)

Week 4 Task 2 adds a local k6-based stress suite in `load-tests/` and a detailed
performance report in [docs/performance-report.md](docs/performance-report.md).
Full commands, safety rules, profiles, and environment variables are in
[load-tests/README.md](load-tests/README.md).

- The suite uses k6 v2.4.0 for HTTP load and a Node.js companion harness for
  isolated `mongodb-memory-server` seeding, a local mock external server, API
  process control, runtime metrics, persisted-state analysis, WebSocket
  tracing, and restart recovery. It uses no real credentials and no paid
  services.
- Profiles cover baseline, ramp, 100, 500, and 1,000 concurrent pipelines,
  sustained load, burst, failure-heavy retries/Saga compensation/DLQ, durable
  retry scheduler, sandbox workers and overload, WebSocket subscribers, and
  restart recovery.
- The `p1000` final local run demonstrated **1,000 concurrent executing
  pipelines**: 1,312 submitted, peak 1,000 active / 1,000 executing, 100% HTTP
  success, 100% expected outcomes, all 1,312 `COMPLETED`, and 0 leftover active
  executions. More than 1,000 was not tested. These are local results only; no
  deployed production load test was run.
- Change Streams are not implemented, so Change Stream lag is reported as N/A.
- The suite runs separately from `npm test`:

```bash
K6_BIN=/path/to/k6 node load-tests/run-profile.mjs --profile p1000
K6_BIN=/path/to/k6 node load-tests/run-suite.mjs
```

## Week 4 containerization and worker groups (Task 3)

Week 4 Task 3 adds Docker deployment files and prepares a worker-group
deployment architecture. Full details are in
[docs/docker-deployment.md](docs/docker-deployment.md),
[docs/worker-architecture.md](docs/worker-architecture.md),
[docs/kubernetes-deployment.md](docs/kubernetes-deployment.md),
[docs/environment-configuration.md](docs/environment-configuration.md),
[docs/scaling.md](docs/scaling.md), and
[docs/operations-and-cost.md](docs/operations-and-cost.md).

- The root `Dockerfile` builds the React frontend in a builder stage, installs
  only backend production dependencies, runs as the non-root `node` user, and
  uses `STOPSIGNAL SIGTERM` and a Node-based healthcheck. No `.env` or secrets
  are copied into images.
- `docker-compose.yml` runs local MongoDB, one API role (`PROCESS_ROLE=api`,
  no retry scheduler), and one retry worker role (`PROCESS_ROLE=worker`).
- `PROCESS_ROLE=all` remains the default single-process behavior. The `worker`
  role owns durable retry/DLQ scheduling with `WORKER_CONCURRENCY`, atomic
  tenant-scoped claims, claim-expiry handling, and `/health`/`/ready` on an
  internal port. The API role keeps startup recovery, WebSocket, and synchronous
  execution, and must remain one replica.
- Kubernetes manifests in `deploy/k8s/` prepare Deployments, Service,
  ConfigMap, Secret references, probes, resource limits, non-root read-only
  security contexts, Ingress TLS termination, an optional worker HPA, and
  NetworkPolicy.
- **Validation status:** Docker is not installed in this environment, so the
  image was not built and Compose was not started. No Kubernetes cluster or
  `kubectl`/`kustomize` is available, so manifests were not applied and the
  HPA was not verified. Node.js process roles were tested directly.
- **Not implemented:** separate execution worker group, Change Stream listener
  (Change Streams not implemented), cross-process live WebSocket trace delivery
  in split mode, multi-API replicas, Redis, paid queues, and paid
  infrastructure. No final production deployment was performed.

## Week 2 execution engine and Saga orchestration

Week 2 Tasks 1 and 2 are implemented in `backend/src/modules/execution/`. Every
operation uses the verified tenant context and tenant-leading indexes. No
Change Streams, workers, queues, or Redis are used.

### Execution state machine

States:

| State | Meaning |
| --- | --- |
| `PENDING` | Execution record exists but has not started |
| `RUNNING` | DAG nodes are executing |
| `WAITING` | Reserved state for a safe paused execution |
| `COMPLETED` | All reachable nodes completed successfully |
| `FAILED` | The workflow or compensation failed without full compensation |
| `COMPENSATING` | The workflow failed and completed compensatable steps are rolling back |
| `COMPENSATED` | The workflow failed, and all required compensations succeeded |
| `CANCELLED` | Execution was cancelled while cancellation was safe |

Allowed transitions are enforced in code (`execution-state-machine.js`):

- `PENDING` -> `RUNNING`, `FAILED`, `CANCELLED`
- `RUNNING` -> `WAITING`, `COMPLETED`, `FAILED`, `COMPENSATING`, `CANCELLED`
- `WAITING` -> `RUNNING`, `FAILED`, `CANCELLED`
- `COMPENSATING` -> `COMPENSATED`, `FAILED`, `CANCELLED`
- Terminal states `COMPLETED`, `FAILED`, `COMPENSATED`, `CANCELLED` have no outgoing transitions.

Invalid transitions return HTTP 409 `INVALID_STATE_TRANSITION`. State changes
use an atomic MongoDB filter on the verified `tenantId`, `executionId`, and the
previously observed status. Concurrent transitions cannot both succeed. Each
successful transition records an `executionevents` row with timestamp, from/to
state, node ID, reason, and safe metadata.

### DAG execution lifecycle

1. `POST /api/v1/executions` validates the request and checks that the tenant is
   active. Tenant identity comes only from the API key.
2. The service loads the workflow inside the verified tenant, validates the
   saved draft graph, runs publish-readiness structure checks (one trigger, at
   least one end, reachable nodes, complete true/false condition branches), and
   validates task and compensation configuration before creating an execution.
   Invalid graphs or configurations return HTTP 422 and create no execution.
3. The service stores an immutable snapshot of the normalized graph in
   `workflowexecutions.workflowSnapshot` with `workflowVersion`
   `draft:<draftRevision>` and a SHA-256 hash. Later draft edits do not change
   this execution.
4. Node execution records are created as `PENDING`, and a Saga record is
   created as `RUNNING`. A unique partial index on `(tenantId, activeLock)`
   prevents a second active execution for the same workflow.
5. The runner starts at the single Trigger node and follows dependency edges:
   - Trigger marks the start and follows its one outgoing edge.
   - Task executes its action, follows its one outgoing edge, and records a
     Saga step before and after the action.
   - Condition evaluates the safe expression language and takes exactly one
     `true` or `false` branch.
   - End completes the path.
   - Nodes on the branch that was not taken or not reached after a failure are
     marked `SKIPPED` with a reason (`branch_not_taken`, `upstream_failed`, or
     `execution_interrupted`).
   - A node cannot run twice in one execution. Missing nodes, invalid edges, or
     multiple active incoming paths fail safely with `MISSING_DEPENDENCY` or
     `INVALID_EXECUTION_PATH`.
6. On success, the execution becomes `COMPLETED` and the Saga becomes
   `COMPLETED`. Progress counts completed, skipped, and failed nodes.

Condition expressions use a deliberately tiny parser: `path operator literal`,
for example `order.total > 100` or `input.status == "paid"`. Supported operators
are `==`, `!=`, `>`, `>=`, `<`, `<=`. Literals are quoted strings, numbers,
`true`, `false`, or `null`. Paths read only own properties of the execution
`input`. Missing paths evaluate to false. JavaScript is never evaluated, so
function calls, globals, and arbitrary code are rejected.

### Task handlers and safe HTTP configuration

Task handlers are registered in `node-executor.registry.js`; new node types can
be added without changing the state machine or persistence layer. No tenant
code is executed.

| Action | Week 2 behavior |
| --- | --- |
| `http_request` | Real HTTP call with validated `http`/`https` URL, method allowlist, safe headers, JSON/text body, timeout, configurable bounded durable retry policy, and `Idempotency-Key`. Response bodies are never stored or logged. |
| `transform_data` | Safe metadata-only transform with an optional `note` of at most 500 characters, or an optional `script` that runs in an isolated Worker Thread sandbox. |
| `delay` | Bounded wait from `0` to `5000` ms. |
| `send_email` | Safe simulation placeholder because no paid email provider is approved. It records `{ simulated: true, recipientCount }` and does **not** send email. |

`http_request` configuration is a JSON object in the existing task `config`
text field (maximum 1000 characters), for example:

```json
{
  "url": "https://example.com/webhook",
  "method": "POST",
  "headers": { "X-Event": "order" },
  "body": { "orderId": 10 },
  "timeoutMs": 2000,
  "maxRetries": 2,
  "retryBackoffMs": 100,
  "idempotencyKey": "order-10",
  "compensation": {
    "type": "http_request",
    "url": "https://example.com/webhook/rollback",
    "method": "POST"
  }
}
```

Validation rules:

- URLs must use `http` or `https`, cannot contain embedded credentials, and
  block cloud metadata hosts. Redirects are not followed.
- Methods are `GET`, `POST`, `PUT`, `PATCH`, or `DELETE`. `GET` cannot have a
  body. Headers cannot override `Host`, `Content-Length`, `Transfer-Encoding`,
  `Connection`, `Proxy-Authorization`, or `Idempotency-Key`.
- `timeoutMs`: 100 to 30000 ms; default `HTTP_TASK_TIMEOUT_MS`.
- `maxRetries`: 0 to 3 for forward HTTP tasks; default `HTTP_TASK_MAX_RETRIES`.
  Retries apply to network errors, timeouts, HTTP 429, and HTTP 5xx responses.
  Other 4xx responses fail immediately. Backoff is
  `min(retryBackoffMs * 2^(attempt-1), 5000)` ms.
- The request sends `Idempotency-Key` on every attempt: the configured key or
  `<executionId>:<nodeId>`. Response bodies and headers are never persisted.
- Errors are sanitized: HTTP failures store only the status code, timeouts use
  `HTTP_TASK_TIMEOUT`, network failures use `HTTP_TASK_NETWORK_ERROR`, and URLs,
  headers, and bodies are excluded from API responses and logs.

### Execution API endpoints

All routes require a Bearer API key, verified tenant context, and the matching
scope. Cross-tenant execution or Saga IDs return 404.

| Route | Scope | Effect |
| --- | --- | --- |
| `POST /api/v1/executions` | `executions:write` | Validate the workflow, create an execution snapshot, and run it. Returns 201 for a new execution or 200 with `Idempotency-Replayed: true` for an idempotent replay. |
| `GET /api/v1/executions` | `executions:read` | Paginated tenant list with `limit`, `skip`, `sort`, `workflowId`, and `status` filters. |
| `GET /api/v1/executions/:executionId` | `executions:read` | Execution status, current node, progress, retry summary, error, input/output metadata, and version reference. |
| `GET /api/v1/executions/:executionId/nodes` | `executions:read` | Node-level statuses, outputs, errors, retry counts, and skip reasons. |
| `GET /api/v1/executions/:executionId/history` | `executions:read` | Ordered state transition history. |
| `GET /api/v1/executions/:executionId/saga` | `executions:read` | Saga status, failure reason, forward steps, compensation steps, attempt history, and compensation summary. |
| `POST /api/v1/executions/:executionId/cancel` | `executions:write` | Cancel safely from `PENDING` or `WAITING`. Other states return 409 `INVALID_STATE_TRANSITION`. |
| `POST /api/v1/executions/:executionId/trace-ticket` | `executions:read` | Issue a short-lived, single-use WebSocket trace ticket for the execution. |

Execution responses omit the stored workflow snapshot and internal active lock.
The API returns metadata, progress, outputs, and sanitized errors only. The
workflow snapshot stores the existing bounded workflow definition (including
task config) for execution and compensation recovery; do not place secrets in
workflow node config text.

### Saga orchestration and compensation

A Saga is persisted for every execution in `sagas` with a unique `sagaId`,
`tenantId`, workflow execution ID, lifecycle status, failure reason, forward
step records, compensation handler name, per-step compensation status, attempt
history, and summary counts.

Saga lifecycle states: `RUNNING`, `COMPLETED`, `FAILED`, `COMPENSATING`,
`COMPENSATED`, `PARTIALLY_COMPENSATED`, and `CANCELLED`. Allowed transitions:
`RUNNING` -> `COMPLETED`, `FAILED`, `COMPENSATING`, `CANCELLED`;
`COMPENSATING` -> `COMPENSATED`, `PARTIALLY_COMPENSATED`, `FAILED`, `CANCELLED`.

Forward execution for each Task node:

1. The Saga step is persisted as `RUNNING` before the action starts.
2. The action runs with an idempotency key where supported.
3. Success persists `COMPLETED`, output metadata, retry count, and the
   compensation association. Failure persists `FAILED` and a sanitized error.

Compensation handlers are an explicit registry (`compensation.registry.js`):

- `http_request`: validated HTTP rollback call with its own timeout and bounded
  retries (0 to 2); sends `<executionId>:<nodeId>:compensate` as
  `Idempotency-Key`.
- `noop`: explicit no-op compensation for tasks without an external rollback.

Compensatable task configuration is validated before execution starts. Unknown
handler types, invalid URLs, or unsupported settings reject the start with HTTP
422, before any side effect runs.

Compensation behavior after a downstream failure:

1. The failed forward step is marked `FAILED`. Unexecuted nodes become
   `SKIPPED` with `upstream_failed`.
2. Completed compensatable steps are collected. Execution moves
   `RUNNING` -> `COMPENSATING`; the Saga moves `RUNNING` -> `COMPENSATING` with
   the original failure reason.
3. Compensation runs in **reverse completion order**. Each step persists
   `RUNNING`, every attempt (`SUCCEEDED` or `FAILED` with error and duration),
   and its final `COMPLETED` or `FAILED` status.
4. A failed compensation does not stop later compensations. If every required
   compensation succeeds, execution and Saga become `COMPENSATED`. If any
   compensation fails after its retry limit, execution becomes `FAILED` and
   Saga becomes `PARTIALLY_COMPENSATED`; original failure stays in
   `execution.error` and `saga.failureReason`, while compensation failures are
   stored separately per step and in `output.compensation.failedSteps`.

A Saga is **not** a distributed database transaction. Compensation is a
best-effort business rollback. External systems may have side effects that
cannot be reversed, or a process may stop between an external call and the
status write. Operators must inspect `PARTIALLY_COMPENSATED`, failed attempts,
and interrupted records.

### Idempotency, retries, and delivery guarantees

- `POST /api/v1/executions` accepts an optional same-tenant `idempotencyKey`
  (8 to 128 characters). Repeating the same workflow and input returns the
  original execution with HTTP 200 and `Idempotency-Replayed: true`. Reusing
  the key for different input or workflow returns HTTP 409 `CONFLICT`.
- A partial unique index on `(tenantId, activeLock)` allows only one active
  execution per workflow. A concurrent duplicate returns HTTP 409
  `ACTIVE_EXECUTION_EXISTS`. Terminal states release the lock.
- HTTP forward retries are bounded by the Week 3 retry policy (maximum 10
  attempts, bounded delays, and a total retry budget) and an overall execution
  timeout (`EXECUTION_TIMEOUT_MS`). Legacy `maxRetries` (0 to 3) still maps to
  the same policy. Compensation retries are bounded to 0 to 2 per step. There
  are no infinite retry loops.
- **Delivery guarantee:** external side effects are **at most once attempted per
  flow, not exactly once**. Idempotency keys and `Idempotency-Key` headers
  reduce duplicate external effects, but a crash after a successful side effect
  and before the result write can still leave a `RUNNING` step. Recovery marks
  interrupted work for inspection. No exactly-once claim is made.

### Restart recovery

On startup, after MongoDB connects, the server runs recovery for each tenant
using a verified tenant context. Startup recovery is privileged maintenance, not
a public cross-tenant repository method. Each tenant is handled in a separate
try block so one tenant failure does not stop other tenants.

Recovery claims:

- Recovery claims one active execution with an atomic tenant-scoped update that
  matches `tenantId`, `executionId`, `status`, and a free or expired claim.
  Claim metadata is stored on the execution in `recovery` (`claimId`,
  `claimedAt`, `claimExpiresAt`, `attempts`, `completedAt`, `lastError`).
- Concurrent recovery attempts skip an execution that is already claimed. Only
  one attempt processes one execution at a time.
- Repeated recovery calls are idempotent. Terminal executions are not listed as
  active, so later calls do no work.
- If a process stops while holding a claim, a later start can take over after
  `RECOVERY_CLAIM_TTL_MS` (default 120000 ms). The attempt count is incremented.
- Recovery errors are sanitized. Logs contain safe tenant, execution, and error
  code fields only. Persisted `recovery.lastError` stores `{ code, message }`
  with no URLs, headers, payloads, or secrets. A failed recovery releases its
  claim so a later attempt can retry.

Recovery behavior:

- Active `PENDING`, `RUNNING`, or `WAITING` executions are marked `FAILED` with
  error code `EXECUTION_INTERRUPTED`. Recovery never re-runs forward tasks.
  Unfinished local-only nodes become `SKIPPED` with `execution_interrupted`.
  A running `http_request` forward step becomes `UNCERTAIN` with error code
  `EXTERNAL_OUTCOME_UNKNOWN`, and its node becomes `UNCERTAIN`. A `RUNNING` Saga
  becomes `FAILED`. The active lock is released so the workflow can run again.
- An interrupted execution in `COMPENSATING` resumes compensation from persisted
  Saga progress and snapshot configuration. Only `PENDING` steps (never
  attempted) and `FAILED` steps (recorded failed outcome) are retried. They keep
  the same `<executionId>:<nodeId>:compensate` `Idempotency-Key`.
- A persisted `RUNNING` compensation step from an interrupted process may have
  already changed the external system. Recovery records an `UNCERTAIN` attempt
  with error code `EXTERNAL_OUTCOME_UNKNOWN`, sets the step compensation status
  to `UNCERTAIN`, and never repeats it automatically. Later safe steps still
  run in reverse completion order.
- If all required compensations are confirmed complete, the execution becomes
  `COMPENSATED`. If any step failed or is `UNCERTAIN`, the execution becomes
  `FAILED` and the Saga becomes `PARTIALLY_COMPENSATED` with `uncertainSteps`
  reported when present.
- If the Saga already reached `COMPENSATED` or `PARTIALLY_COMPENSATED` but the
  execution is still `COMPENSATING`, recovery finalizes the execution from the
  persisted Saga state without calling compensation again.
- If the execution is `RUNNING` but the Saga is already `COMPENSATING`
  (a stop between the two writes), recovery moves the execution to
  `COMPENSATING` and then resumes safe compensation steps.
- Persisted execution, node, history, and Saga records remain available for
  inspection after restart.

#### Crash-window analysis

| Crash window | Persisted evidence | Recovery result |
| --- | --- | --- |
| Before a forward task starts | Execution `RUNNING`; step absent or `RUNNING`; node `RUNNING` | Execution becomes `FAILED` (`EXECUTION_INTERRUPTED`). No external call is repeated. |
| During an external HTTP forward request | Forward step persisted `RUNNING` | Step and node become `UNCERTAIN` (`EXTERNAL_OUTCOME_UNKNOWN`). No automatic repeat. Operator must check the external system. |
| After an external forward request succeeds but before its result is saved | Forward step still persisted `RUNNING`; result not stored | Same as above. The external effect may have happened. Recovery does not mark it succeeded or failed, and does not repeat it. |
| Before a compensation starts | Compensation persisted `PENDING` | Recovery retries it with the same `Idempotency-Key`. This is safe only if the external receiver deduplicates that key. |
| During a compensation HTTP request | Compensation persisted `RUNNING` | Compensation attempt becomes `UNCERTAIN` (`EXTERNAL_OUTCOME_UNKNOWN`). Not repeated automatically. Execution ends `FAILED` with `PARTIALLY_COMPENSATED`. |
| After a compensation succeeds but before its result is saved | Compensation still persisted `RUNNING` | Same as above. The rollback may have succeeded, but it is not falsely marked `COMPLETED` and is not repeated. |
| Crash between Saga `COMPENSATING` and execution `COMPENSATING` | Saga `COMPENSATING`; execution `RUNNING` | Recovery moves the execution to `COMPENSATING` and resumes only safe steps. |
| Crash between Saga terminal compensation state and execution terminal state | Saga `COMPENSATED` or `PARTIALLY_COMPENSATED`; execution `COMPENSATING` | Recovery finalizes the execution without new compensation calls. |
| Concurrent recovery attempts | Atomic claim on the execution | One attempt claims and processes the record. Other attempts skip it. |
| Repeated server restarts | Recovery claim metadata and terminal states | Terminal records are skipped. A claim left by a stopped recovery is taken over after its expiry. Uncertain external outcomes are never repeated. |

#### Recovery guarantees and limits

- Recovery is idempotent, tenant-scoped, and prevents two recovery attempts from
  processing the same execution at the same time through the atomic claim.
- Recovery never repeats a forward side effect. It resumes compensation only
  when the persisted state is safe (`PENDING` or a recorded `FAILED` outcome)
  and the `http_request` compensation handler sends an `Idempotency-Key`.
- Uncertain external outcomes are stored explicitly as `UNCERTAIN` with
  `EXTERNAL_OUTCOME_UNKNOWN`. They are never marked successful or failed, and
  they are never retried automatically.
- **Idempotency limitation:** `Idempotency-Key` headers reduce duplicate side
  effects only when the external system honors them. This project does not
  guarantee exactly-once external execution. A crash after an external side
  effect and before its result write can leave an external change that needs
  manual review.
- **Missing compensation limit:** recovery of an interrupted forward `RUNNING`
  execution does not automatically start compensation for earlier completed
  compensatable steps. Those steps stay visible in the Saga for manual review.
  Automatic rollback is started only when the execution was already
  `COMPENSATING` or the Saga was already `COMPENSATING`.
- **Manual intervention cases:** any `FAILED` execution with an `UNCERTAIN`
  forward step or node, any `PARTIALLY_COMPENSATED` Saga, any compensation step
  with `UNCERTAIN` or `FAILED` status, and any failure recorded in
  `recovery.lastError`. Check the external system before retrying or starting a
  new execution with the same business operation.

Execution is synchronous in Tasks 1 and 2: the start request waits for the
workflow to finish. The retry and schedule pollers run inside the API or worker
process; Change Streams are not used. Safe cancellation is available for
`PENDING` or `WAITING` records.

## Express API quality and security

- Middleware order: request ID and request logging, Helmet headers, restricted
  CORS, 256 KB JSON limit, public health/readiness/docs, IP rate limit, API-key
  authentication, verified tenant context, spoof guard, tenant rate limit,
  scope check, Zod validation, route handler, JSON 404, central error handler.
- `X-Tenant-Id`, body `tenantId`, or query `tenantId` never selects a tenant. A
  conflicting value returns HTTP 403 `TENANT_ISOLATION_VIOLATION`.
- Success responses use `{ "data": ... }`, with `pagination` on list routes.
  Errors use `{ "error": { "code", "message", "details"? } }`.
- Malformed JSON returns HTTP 400 `INVALID_REQUEST`. Oversized bodies return
  HTTP 413 `PAYLOAD_TOO_LARGE`. Server errors never expose stack traces or
  database details in production.
- Helmet sets safer HTTP headers, including a Content Security Policy. CORS
  allows only `CLIENT_ORIGIN` with the required methods and headers.
- Pino logs redact authorization headers, API keys, passwords, secrets, and
  database URIs. Request logs never include headers, query strings, raw keys,
  or payloads. Error text is scrubbed as a second guard.
- `GET /api/v1/health` is a shallow liveness check that does not query MongoDB.
- `GET /api/v1/ready` pings MongoDB and returns HTTP 200 only when the shared
  database is connected, otherwise HTTP 503.

### API documentation

Interactive Swagger UI is available at `/api/v1/docs`. The OpenAPI 3.0.3
document is available at `/api/v1/openapi.json` and is committed at
[docs/openapi.json](docs/openapi.json). Regenerate the static file after route
changes:

```bash
npm run openapi
```

The specification documents authentication, tenant security, API-key
management, rotation and revocation, workflow draft creation, retrieval,
validation, draft updates, execution and Saga endpoints, admin analytics
endpoints, errors, and rate limits. It documents only routes that exist and
does not document Change Streams or other unimplemented features.

## Production deployment (zero-cost Render Free + Atlas M0)

**Status: prepared and locally verified, not yet deployed; no live URL.**
The final handout and audit are in
[docs/FINAL_PROJECT_REPORT.md](docs/FINAL_PROJECT_REPORT.md).

**Deploy in 5 steps (free):**

1. Create a free MongoDB Atlas cluster, database user, and network rule, then
   copy the `mongodb+srv://` URI (Section 4 of the deployment guide).
2. Open the Render Blueprint link:
   <https://render.com/deploy?repo=https://github.com/anandteja2030/Multi-Tenant-Workflow-Engine>
3. Sign in to Render, connect GitHub, and enter `MONGODB_URI` and
   `API_KEY_PEPPER` when prompted. Keep the plan **Free**.
4. After the first deploy is live, provision your owner key from a machine that
   can reach Atlas (Section 5 of the guide):

   ```bash
   MONGODB_URI='<Atlas M0 URI>' MONGODB_DB_NAME=workflow_engine \
   API_KEY_PEPPER='<same pepper value>' \
   npm run provision --workspace backend -- \
     --name "Demo tenant" --slug demo-tenant --role platform_admin
   ```

5. Open `https://<service>.onrender.com`, paste the key in the editor toolbar,
   and use the app. `CLIENT_ORIGIN` is not needed: Render sets
   `RENDER_EXTERNAL_URL`, and the backend uses it automatically. Set
   `CLIENT_ORIGIN` only for a custom domain.

Render Free sleeps after 15 idle minutes and wakes in about one minute. Atlas
free clusters have 512 MB storage and pause after 30 days with no connections.

- Architecture: one Render Free web service runs `PROCESS_ROLE=all` and
  serves `/api/v1`, the WebSocket trace endpoint, and the built React
  `frontend/dist` from one HTTPS origin. MongoDB Atlas M0 stores one shared
  `workflow_engine` database. No paid services, Redis, paid workers, or cron
  are used.
- Production configuration: copy keys (not values) from
  [backend/.env.production.example](backend/.env.production.example) into the
  host's environment settings. Secrets (`MONGODB_URI`, `API_KEY_PEPPER`) must
  never be committed. Production defaults include
  `HTTP_TASK_ALLOW_PRIVATE_NETWORK=false`, `API_DOCS_ENABLED=false`,
  `TRUST_PROXY_HOPS=1`, and same-origin `/api/v1` frontend requests.
- Render Blueprint: [render.yaml](render.yaml) defines a free Node web service
  on branch `main` with build `npm ci --include=dev && npm run build`, start
  `npm start`, health path `/api/v1/health`, and prompts for secret values.
- Manual steps: Atlas M0 cluster/user/network setup, Render service creation,
  env values, tenant provisioning, live verification, and rollback are in
  [docs/DEPLOYMENT_GUIDE.md](docs/DEPLOYMENT_GUIDE.md). Free-tier limits and
  failure procedures are in
  [docs/FAILURE_RECOVERY.md](docs/FAILURE_RECOVERY.md) and
  [docs/OPERATIONS_RUNBOOK.md](docs/OPERATIONS_RUNBOOK.md).
- Local production verification passed: production build, health/ready 200,
  static assets, SPA refresh, WebSocket upgrade rejection for bad tickets,
  security headers, CORS, fail-safe missing-config exit code 1, and graceful
  `SIGTERM` exit 0. Live deployment verification is still required after the
  manual account actions.

## Local installation and run

### Requirements

- Node.js 22.12 or newer
- npm 10 or newer
- MongoDB 8 locally, or a MongoDB Atlas M0 connection string for running the API
- No local MongoDB is needed for automated tests

### Install and configure

```bash
npm install
cp backend/.env.example backend/.env
cp frontend/.env.example frontend/.env.local
```

Edit `backend/.env`:

- Set `MONGODB_URI` to a local MongoDB URL or an Atlas M0 connection string.
- Keep `MONGODB_DB_NAME=workflow_engine`.
- Set `API_KEY_PEPPER` to at least 32 random characters. Example generator:

```bash
node -e "console.log(require('crypto').randomBytes(48).toString('base64url'))"
```

- Set `CLIENT_ORIGIN=http://localhost:5173` for local development. For the
  deployed single-service setup, use the public Render URL or the same origin.
- Set `TRUST_PROXY_HOPS=1` on Render and keep `0` locally.

Never commit `backend/.env` or real credentials. The API server does not start
without `API_KEY_PEPPER` and `MONGODB_URI`.

Provision a tenant and first key:

```bash
npm run provision --workspace backend -- --name "Demo tenant" --slug demo-tenant
```

Start both apps:

```bash
npm run dev
```

Open:

- Client: http://localhost:5173
- Admin dashboard: http://localhost:5173/admin
- API health: http://localhost:5000/api/v1/health
- API readiness: http://localhost:5000/api/v1/ready
- Swagger UI: http://localhost:5000/api/v1/docs

Paste the raw API key into the editor toolbar **Set API key** panel. It stays
in memory for that tab only. To test the production single-service shape, run
`npm run build` then `npm start`; Express serves `frontend/dist` and returns the
React app for non-API GET routes while `/api/*` always returns JSON.

### Example requests

```bash
# List workflows for the authenticated tenant
curl -s "http://localhost:5000/api/v1/workflows?limit=20&sort=-updatedAt&q=order" \
  -H "Authorization: Bearer $API_KEY"
```

```bash
# Create a workflow draft
curl -s -X POST http://localhost:5000/api/v1/workflows \
  -H "Authorization: Bearer $API_KEY" \
  -H "Content-Type: application/json" \
  -d '{
    "name": "Order approval",
    "slug": "order-approval",
    "draft": {
      "nodes": [
        {"id": "trigger-1", "type": "trigger", "position": {"x": 40, "y": 80}, "data": {"label": "Start", "triggerType": "manual", "config": ""}},
        {"id": "end-1", "type": "end", "position": {"x": 300, "y": 80}, "data": {"label": "Done", "summary": ""}}
      ],
      "edges": [
        {"id": "e1", "source": "trigger-1", "target": "end-1", "sourceHandle": null, "targetHandle": null, "label": null}
      ],
      "viewport": {"x": 0, "y": 0, "zoom": 1}
    }
  }'
```

```bash
# Save a draft with its current revision
curl -s -X PUT http://localhost:5000/api/v1/workflows/<workflowId>/draft \
  -H "Authorization: Bearer $API_KEY" \
  -H "Content-Type: application/json" \
  -d '{"draftRevision": 0, "draft": {"nodes": [], "edges": [], "viewport": null}}'
```

```bash
# Create a read-only key, rotate it, then revoke the replacement
curl -s -X POST http://localhost:5000/api/v1/api-keys \
  -H "Authorization: Bearer $ADMIN_KEY" \
  -H "Content-Type: application/json" \
  -d '{"scopes": ["workflows:read"]}'

curl -s -X POST http://localhost:5000/api/v1/api-keys/<keyId>/rotate \
  -H "Authorization: Bearer $ADMIN_KEY" \
  -H "Content-Type: application/json" \
  -d '{}'

curl -s -X POST http://localhost:5000/api/v1/api-keys/<newKeyId>/revoke \
  -H "Authorization: Bearer $ADMIN_KEY"

# Start an execution of a saved workflow (key needs executions:write)
curl -s -X POST http://localhost:5000/api/v1/executions \
  -H "Authorization: Bearer $API_KEY" \
  -H "Content-Type: application/json" \
  -d '{"workflowId": "<workflowId>", "idempotencyKey": "order-1234-run-1", "input": {"order": {"total": 150}}}'

# Inspect execution, nodes, state history, and Saga state
curl -s http://localhost:5000/api/v1/executions/<executionId> -H "Authorization: Bearer $API_KEY"
curl -s http://localhost:5000/api/v1/executions/<executionId>/nodes -H "Authorization: Bearer $API_KEY"
curl -s http://localhost:5000/api/v1/executions/<executionId>/history -H "Authorization: Bearer $API_KEY"
curl -s http://localhost:5000/api/v1/executions/<executionId>/saga -H "Authorization: Bearer $API_KEY"

# Cancel an execution only when it is PENDING or WAITING
curl -s -X POST http://localhost:5000/api/v1/executions/<executionId>/cancel \
  -H "Authorization: Bearer $API_KEY"
```

### Error responses

| Status | Code | When |
| --- | --- | --- |
| 400 | `INVALID_REQUEST` | Malformed JSON body |
| 401 | `UNAUTHENTICATED` | Missing, malformed, invalid, expired, revoked, or suspended-tenant key |
| 403 | `FORBIDDEN` | Missing required scope or analytics permission |
| 403 | `TENANT_ISOLATION_VIOLATION` | Supplied tenant ID conflicts with the verified tenant |
| 404 | `NOT_FOUND` | Route, workflow, key, execution, or Saga not found for the verified tenant |
| 409 | `CONFLICT` | Draft revision conflict, duplicate unique value, rotating an inactive key, or an idempotency key reused with different input |
| 409 | `ACTIVE_EXECUTION_EXISTS` | Another active execution already exists for the workflow |
| 409 | `INVALID_STATE_TRANSITION` | Execution or Saga state does not allow the requested transition or cancellation |
| 413 | `PAYLOAD_TOO_LARGE` | Body exceeds 256 KB |
| 422 | `VALIDATION_ERROR` | Invalid body, query, ID, draft graph, or key request |
| 429 | `RATE_LIMITED` | IP or tenant/key limit exceeded; includes `Retry-After` |
| 503 | `DATABASE_NOT_CONNECTED` / readiness | Database not ready |

## Environment variables

| File | Variable | Use |
| --- | --- | --- |
| `backend/.env` | `NODE_ENV` | `development`, `test`, or `production` |
| `backend/.env` | `PORT` | API port; default `5000` |
| `backend/.env` | `CLIENT_ORIGIN` | Allowed CORS browser origin; default `http://localhost:5173` |
| `backend/.env` | `PROCESS_ROLE` | `all` (default single process), `api` (API/WebSocket/recovery, no retry scheduler; keep 1 replica), or `worker` (retry/DLQ scheduler group, health only) |
| `backend/.env` | `WORKER_CONCURRENCY` | Parallel tenants per worker process; default `1` (range 1 to 20) |
| `backend/.env` | `WORKER_HEALTH_PORT` | Internal worker health port; default `5100` (range 1024 to 65535) |
| `backend/.env` | `WORKER_HEALTH_HOST` | Worker health bind address; default `127.0.0.1`; containers use `0.0.0.0` |
| `backend/.env` | `MONGODB_URI` | MongoDB connection string; required by the API, worker, and all-in-one roles |
| `backend/.env` | `MONGODB_DB_NAME` | Database name; default `workflow_engine` |
| `backend/.env` | `MONGODB_MAX_POOL_SIZE` | MongoDB connection pool size per process; default `10` (range 1 to 100) |
| `backend/.env` | `WORKFLOW_MAX_NODES` | Maximum nodes per graph; default `100` |
| `backend/.env` | `WORKFLOW_MAX_EDGES` | Maximum edges per graph; default `250` |
| `backend/.env` | `EXECUTION_TIMEOUT_MS` | Overall execution timeout in milliseconds; default `30000` (range 100 to 300000) |
| `backend/.env` | `HTTP_TASK_TIMEOUT_MS` | Default per-attempt HTTP task timeout; default `5000` (range 100 to 60000) |
| `backend/.env` | `HTTP_TASK_MAX_RETRIES` | Default legacy forward HTTP retries when a node has no policy; default `0` (range 0 to 3) |
| `backend/.env` | `HTTP_TASK_RETRY_BACKOFF_MS` | Default legacy initial HTTP retry backoff; default `50` (range 0 to 5000) |
| `backend/.env` | `RETRY_CLAIM_TTL_MS` | Retry claim lifetime before uncertain takeover; default `60000` (range 1000 to 600000) |
| `backend/.env` | `RETRY_SCHEDULER_POLL_INTERVAL_MS` | MongoDB retry scheduler poll interval; default `1000` (range 100 to 60000) |
| `backend/.env` | `RETRY_SCHEDULER_BATCH_SIZE` | Maximum due retries claimed per tenant per poll; default `20` (range 1 to 100) |
| `backend/.env` | `EXECUTION_AUTO_DRIVE_RETRIES` | Drive scheduled retries inline in the execution request; default `true`; set `false` to let the background scheduler own them |
| `backend/.env` | `LOAD_TEST_METRICS_FILE` | Optional writable JSONL path for load-test runtime metrics; disabled when unset |
| `backend/.env` | `API_KEY_PEPPER` | Secret pepper for HMAC-SHA256 hashing; required by API/all roles and provisioning; at least 32 characters; not needed by worker role |
| `backend/.env` | `API_KEY_PEPPER_VERSION` | Pepper version stored on new keys; default `1` |
| `backend/.env` | `RATE_LIMIT_IP_WINDOW_MS` | IP limit window in milliseconds; default `60000` |
| `backend/.env` | `RATE_LIMIT_IP_MAX` | Max requests per IP per window; default `100` |
| `backend/.env` | `RATE_LIMIT_TENANT_WINDOW_MS` | Tenant/key limit window in milliseconds; default `60000` |
| `backend/.env` | `RATE_LIMIT_TENANT_MAX` | Max requests per verified tenant and key per window; default `60` |
| `backend/.env` | `TRUST_PROXY_HOPS` | Trusted proxy hops; `0` locally/tests, `1` on Render |
| `backend/.env` | `API_DOCS_ENABLED` | Public OpenAPI/Swagger routes; enabled outside production, disabled in production unless set `true` |
| `backend/.env` | `HTTP_TASK_ALLOW_PRIVATE_NETWORK` | Outbound HTTP task private/loopback/metadata egress; default `false` in production, `true` outside production for local mocks; set `true` only for trusted test targets |
| `frontend/.env.local` | `VITE_API_BASE_URL` | Build-time API base URL; if unset, defaults to same-origin `/api/v1`. Local development example: `http://localhost:5000/api/v1` |

Only `VITE_` values reach the browser. Never put secrets in frontend
environment files. `API_KEY_PEPPER` belongs only in the server environment.

## Tests, coverage, and checks

```bash
npm test              # backend integration/unit tests, then frontend editor tests
npm run check         # backend syntax check for every JS file + frontend production build
npm run test:coverage # backend tests with Node's built-in V8 coverage report
```

Final verified results (December 18, 2026, Node.js v24.22.1): **backend 157
tests pass, 0 fail**; backend integration subset **89 tests pass, 0 fail**;
**frontend 17 tests pass, 0 fail**; `npm run check` exit 0; `npm audit` 0
vulnerabilities. Exact durations and the production smoke-test results are in
[docs/FINAL_PROJECT_REPORT.md](docs/FINAL_PROJECT_REPORT.md).

- Backend tests use Node's built-in test runner. Integration tests start a real
  temporary MongoDB process with `mongodb-memory-server`; the first run may
  download a free MongoDB test binary into the local cache.
- Tests use the database name `workflow_engine` on the temporary server and
  never read `MONGODB_URI`.
- Tests cover tenant isolation, cross-tenant denial, invalid IDs, indexes,
  connection failure handling, API-key generation, hashing, storage without raw
  keys, authentication success and failure cases, expiry, revocation, rotation,
  scopes, `X-Tenant-Id` spoofing, raw-key absence from logs, IP and tenant rate
  limits, readiness, docs, security headers, pagination/filtering, the full
  Week 1 provision-to-isolation flow, graph validation, editor undo/redo,
  delete selection, auto-layout, import/export, structure readiness, and draft
  revision conflicts.
- Week 2 tests cover legal and illegal execution/Saga transitions, successful
  multi-node and conditional-branch DAG execution, invalid graphs and
  configuration, missing dependencies, failed HTTP tasks, retries, timeouts,
  idempotency replay/conflicts, active duplicate protection, atomic concurrent
  transitions, safe cancellation, tenant isolation and scopes, successful Saga
  completion, reverse-order compensation, compensation failure and partial
  compensation, sanitized errors/logs, and restart recovery (including resuming
  persisted compensation). Recovery hardening tests cover repeated recovery
  calls, concurrent recovery claims, crashes before and after forward and
  compensation persistence, uncertain external outcomes, recovery tenant
  isolation, repeated restart cycles with stale claim takeover, sanitized
  recovery errors, and safe retry of a failed compensation. Integration tests
  use real temporary MongoDB and a real local HTTP server for external calls and
  compensation.
- Week 3 Task 3 tests cover retry policy validation and bounds, exponential
  backoff and jitter with deterministic clocks, retryable versus permanent
  classification, `Retry-After` parsing and clamping, attempt persistence,
  restart recovery, concurrent scheduler claims, retry exhaustion, DLQ
  creation and tenant isolation, unauthorized replay, safe replay and
  idempotency, Saga compensation after exhaustion, compensation failures,
  uncertain external outcomes, and WebSocket retry/DLQ notifications.
- Week 4 Task 1 tests cover role permission mapping, quota defaults and
  bounds, strict analytics query validation, UTC range limits, public role
  escalation rejection, tenant-admin isolation, platform-admin restrictions,
  unauthorized and cross-tenant access, quota accuracy, failure aggregates and
  heatmap buckets, latency summaries, date filters, empty datasets, pagination
  and row limits, and sensitive-field omission.
- Frontend tests run with Node's test runner against the pure validation,
  transfer, layout, Zustand store, trace-state, and admin-dashboard state
  modules, including loading, empty, error, forbidden, and pagination states.
- The Week 4 Task 2 load harness in `load-tests/` is run with k6 and the Node
  runner, not by `npm test`. Its committed reports are in
  `load-tests/reports/local/`; existing backend and frontend tests cover the
  runtime-metrics and configuration changes.
- Week 4 Task 3 tests cover bounded retry worker concurrency, stopping new
  tenant claims on shutdown while waiting for in-flight work, a real worker
  child process (health/readiness, due retry claim completion, clean SIGTERM
  exit), and a real API role child process (health/readiness, no retry
  scheduler).

## GitHub Actions CI

[.github/workflows/ci.yml](.github/workflows/ci.yml) runs on pushes and pull
requests to `main`. It uses free `ubuntu-latest` runners with Node.js 22 and:

1. Checks out the repository.
2. Installs dependencies from `package-lock.json` with `npm ci`.
3. Runs `npm test`.
4. Runs `npm run check` (backend syntax checks and frontend production build).
5. Validates the production Docker build with `docker build -t workflow-engine:ci .`
   (no push and no deployment).

No secrets are needed. It uses no paid services.

## Available commands

| Command | Effect |
| --- | --- |
| `npm run dev` | Start API and client with live reload |
| `npm run dev:backend` | Start only the API |
| `npm run dev:frontend` | Start only the client |
| `npm test` | Run backend and frontend tests |
| `npm run check` | Backend syntax checks + frontend production build |
| `npm run build` | Build the client into `frontend/dist` |
| `npm start` | Start the API without watch mode |
| `npm run test:coverage` | Run backend tests with built-in coverage output |
| `npm run openapi` | Write `docs/openapi.json` from the served spec |
| `npm run provision --workspace backend -- --name "Demo tenant" --slug demo-tenant` | Create or reuse a tenant and issue one key |

## Troubleshooting

- **Server exits with an environment error:** check `MONGODB_URI`, a 32+
  character `API_KEY_PEPPER`, valid port, and `CLIENT_ORIGIN`.
- **API returns 401 for every request:** confirm the key starts with `wfk_`,
  has not been revoked or expired, and the tenant is active. Paste it into the
  editor toolbar or send it as `Authorization: Bearer`.
- **API returns 403 on workflow routes:** the key needs `workflows:read` for
  reads or `workflows:write` for saves.
- **API returns 403 on execution routes:** the key needs `executions:read` for
  inspection or `executions:write` for starting and cancelling executions.
- **API returns 403 on DLQ routes:** the key needs `dlq:read` to list or inspect
  records, or `dlq:write` to replay or resolve them.
- **API returns 403 on admin routes:** the key needs a server-assigned
  `tenant_admin` role for tenant analytics, or a `platform_admin` role for
  platform endpoints. Public API keys are always `tenant_user`; provision a
  privileged key with the internal provisioning script.
- **DLQ replay returns 409:** the record is not open or is currently replaying,
  or an execution is already active. An uncertain outcome also needs
  `confirmUncertain: true`.
- **Execution start returns 409:** `ACTIVE_EXECUTION_EXISTS` means another
  execution of the workflow is active; `CONFLICT` can mean an idempotency key
  was reused with different input or workflow.
- **Execution start returns 422:** check the saved draft graph, condition
  expression, HTTP task configuration, and compensation configuration.
- **Draft save returns 409:** another save changed the draft. Use **Reload
  latest** after copying any local edits you need.
- **429 responses:** wait for the `Retry-After` seconds. Limits reset when the
  in-memory window ends or the process restarts.
- **Readiness returns 503:** MongoDB is not connected or the Atlas free cluster
  is unreachable/paused. Check `MONGODB_URI` and Atlas network access.
- **First integration test run is slow:** `mongodb-memory-server` is downloading
  its free local MongoDB binary.
- **CI fails downloading MongoDB:** rerun the job; the binary download is
  free but needs network access.

## Current limitations

- Week 2 Tasks 1 and 2, Week 3 Tasks 1 to 3, Week 4 Tasks 1 to 3, workflow
  publishing with immutable `workflowversions`, webhook and schedule triggers,
  workflow delete, the API-key management page, and deployment preparation are
  implemented. Week 2 Task 3 (MongoDB Change Streams), distributed execution
  workers/queues for new runs, and multi-API scaling are not implemented.
  Production deployment was not verified in this workspace; see
  [docs/DEPLOYMENT_GUIDE.md](docs/DEPLOYMENT_GUIDE.md).
- A run can target a published version (`workflowVersion`) or the current saved
  draft (`draft:<draftRevision>`). Webhook tokens are shown once at first
  publish and on rotation; only the hash is stored. Schedules are fixed
  intervals only (`every 30s`, `every 5m`, `every 1h`; 10 seconds to 24 hours)
  and fire at most once per slot. Webhook and schedule runs execute inside the
  API or worker process; there is no external queue.
- Execution is synchronous in one API process. Long tasks are bounded by
  `EXECUTION_TIMEOUT_MS`; there is no background continuation or worker pool.
- Saga compensation is best-effort and is **not** a distributed database
  transaction or an exactly-once guarantee. External side effects may still
  happen once even if a response is lost, and a process stop around an external
  call can leave a step marked interrupted.
- Startup recovery marks interrupted `PENDING`, `RUNNING`, and `WAITING`
  executions failed for review. It resumes interrupted compensation only from
  persisted safe states (`PENDING` or recorded `FAILED`), marks unknown
  compensation outcomes `UNCERTAIN`, and never repeats uncertain external side
  effects automatically. It does not automatically re-run a failed forward
  workflow, start compensation for an interrupted forward execution, or reverse
  external effects that have no configured compensation.
- Safe cancellation is allowed only for `PENDING` or `WAITING` executions; the
  synchronous API cannot cancel a currently running HTTP call.
- The `http_request` handler validates URLs, blocks credentials and cloud
  metadata hosts, and does not follow redirects. With
  `HTTP_TASK_ALLOW_PRIVATE_NETWORK=false` (the production default), it also
  blocks literal loopback/private/link-local/reserved/mapped IPs and checks
  DNS results before each request. DNS rebinding between the pre-request lookup
  and fetch remains a residual risk. Treat workflow authors as trusted tenant
  operators and do not put secrets in node configuration text.
- `send_email` is a safe simulation placeholder only; no paid email provider is
  used. `transform_data` is a metadata-only safe transform, and `delay` is
  bounded to 5000 ms.
- Response bodies and headers from external HTTP calls are never stored in
  execution or Saga records. Configuration text and small input/output metadata
  are stored; snapshot and input sizes are bounded.
- Rate limits are in-memory in one API process. Counts reset on restart, and
  the API must remain one replica; the API does not scale horizontally.
- One active `API_KEY_PEPPER` version is used at a time. `pepperVersion` is
  stored and checked, but multi-pepper rotation/migration is not implemented.
- API-key rotation immediately revokes the replaced key; there is no timed
  overlap window.
- No arbitrary user code runs on the server.
- The retry scheduler is a bounded MongoDB polling loop, not a distributed
  queue. Workers may run as a group because retry claims and expiry are atomic
  and tenant-scoped; each worker polls all active tenants. Scheduling happens
  at or after the due time, normally within one poll interval; there is no
  priority queue, exact-time guarantee, or lease renewal.
- Pending retry durability depends on the shared MongoDB deployment. An expired
  retry claim is recorded as uncertain and is never repeated automatically.
- Dead-letter replay safety for external effects depends on the external
  service honoring `Idempotency-Key`. Operators must confirm uncertain outcomes
  before replay.
- The frontend holds the API key in memory only. Refreshing the page clears it,
  and there is no human login. The admin dashboard uses the same in-memory key;
  roles and permissions are always derived on the server.
- Quotas are displayed and monitored only; they are not enforced in Week 4
  Task 1.
- There is no separate execution worker pool for new workflow executions, so
  execution worker utilization is not reported. Metrics describe
  execution-processing latency and scheduler waits from persisted records.
- Docker is not installed in this environment. The Docker image was not built
  and Compose was not started. CI now includes a non-deploying Docker build
  validation step, but that step has not run yet. No Kubernetes cluster or
  `kubectl`/`kustomize` is available, so `deploy/k8s/` manifests and the worker
  HPA are prepared but not applied or verified; autoscaling is not live. AWS
  ECS was not used because it can create charges.
- In split role mode (`PROCESS_ROLE=api` plus workers), the API must remain one
  replica, startup recovery runs only in the API, and live WebSocket trace
  events emitted by workers are not bridged to API subscribers because the
  trace hub is in-memory per process. Durable state remains in MongoDB.
- No final production deployment was performed; the zero-cost production target
  remains the single-process Render Free service with MongoDB Atlas M0. Ready
  configuration (`render.yaml`, `backend/.env.production.example`), manual
  steps, and local production-mode smoke checks exist; live deployment and
  verification require account access and authorization. API docs are disabled
  in production by default; set `API_DOCS_ENABLED=true` only if wanted.
- Load-test results are local only: an ephemeral standalone MongoDB and k6
  share one 4 vCPU / 8 GiB VM. They are not production results. The suite
  demonstrates 1,000 concurrent executing pipelines; more than 1,000 was not
  tested. Change Streams are not implemented, so Change Stream lag is N/A.
- The retry scheduler is sequential, and sandbox workers reject new work above
  their concurrency limit rather than queueing. Both limits are measured in
  `docs/performance-report.md`.
- Platform overview reports `workflowsTotal: null` to avoid an unbounded
  platform-wide workflow scan. Platform admins can read per-tenant workflow
  counts from the paginated tenant rows.
- Platform analytics endpoints are cross-tenant queries by design and require
  the platform-admin role and permission. Ranges are bounded and indexed, but
  the endpoints are heavier than tenant-scoped queries.
- The Render Free deployment is a demonstration target. It is not always on,
  sleeps after idle time, has one small instance, and offers no uptime
  guarantee.
- Manual `mongodump` exports are the only backup plan on the free tier.

## Week-wise roadmap

| Period | Scope | Status |
| --- | --- | --- |
| Week 1 | Shared MongoDB foundation, tenant isolation, visual DAG editor, API-key authentication, rate limits, hardening sprint, tests, CI, docs | **Complete** |
| Week 1 later tasks | Publishing, immutable `workflowversions`, publish validation endpoint, workflow delete, webhook/schedule triggers, API-key UI, Render deployment preparation | **Complete** |
| Week 2 Task 1 | Node.js state-machine execution engine, execution/node/history models, DAG runner, safe HTTP handler, execution APIs, idempotency, timeouts, restart recovery, tests | **Complete** |
| Week 2 Task 2 | Saga model, forward step persistence, compensation registry, reverse-order compensation, partial compensation reporting, Saga inspection API, tests | **Complete** |
| Week 2 Task 3 (planned) | MongoDB Change Streams | Not started; await review and approval |
| Week 3 Task 1 | Isolated Worker Thread transformation sandbox | **Complete** |
| Week 3 Task 2 | Authenticated live WebSocket execution tracing and React canvas states | **Complete** |
| Week 3 Task 3 | Durable MongoDB retry scheduling, failure classification, tenant-scoped DLQ, authorized replay, retry/DLQ tracing, tests, docs | **Complete** |
| Week 4 Task 1 | Role-based admin dashboard, tenant quotas and usage, failure heatmaps, analytics endpoints and indexes, execution latency, frontend dashboard, tests, docs | **Complete** |
| Week 4 Task 2 | k6-based concurrent workflow stress suite, runtime metrics, 14 profiles, local measurements, bottleneck analysis, performance report, docs | **Complete** |
| Week 4 Task 3 | Docker multi-stage image, Compose stack, process roles, bounded retry worker group with atomic claims/leases, worker health/readiness, prepared Kubernetes manifests, deployment/scaling/cost docs | **Complete** |
| Final phase | Pre-deployment audit, security fixes (SSRF egress, same-origin frontend default, production docs gating), production config/example, `render.yaml`, CI Docker build validation, failure/security/operations docs, final report, test/build verification | **Complete (deployment prepared; live deployment not performed — no credentials/live URL)** |
| Week 4+ (planned) | Separate execution worker queue, Change Streams, multi-API scaling, and later features | Not started |

**Stop point:** Weeks 1–4, workflow publishing and versions, webhook and schedule
triggers, the API-key management page, and the final release preparation are
complete. Week 2 Task 3 (MongoDB Change Streams), distributed execution workers
for new runs, and multi-API scaling are not done. Deploying requires manual
Render/Atlas actions described in
[docs/DEPLOYMENT_GUIDE.md](docs/DEPLOYMENT_GUIDE.md). Preserve the approved
architecture: no Redis, no paid services, no paid infrastructure, and no
database per tenant.
