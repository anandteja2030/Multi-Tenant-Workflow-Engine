# Multi-Tenant Workflow Engine

A full-stack workflow automation platform. You build a workflow on a visual
canvas, publish it, and run it manually, from a webhook URL, or on a fixed
schedule. Every run is saved with its node results, state history, retry
records, and Saga compensation steps. A role-based dashboard shows quotas,
failures, and latency from real MongoDB data.

- **Frontend:** React 19 + Vite + React Flow (`frontend/`)
- **Backend:** Node.js 22 + Express 5 + Mongoose (`backend/`)
- **Database:** one shared MongoDB database (local MongoDB or MongoDB Atlas M0)
- **Cost:** zero paid services. No Redis, no paid queue, no paid hosting plan.

---

## Table of contents

1. [What you can do](#1-what-you-can-do)
2. [Quick start (local)](#2-quick-start-local)
3. [Using the app](#3-using-the-app)
4. [How it works](#4-how-it-works)
5. [API reference](#5-api-reference)
6. [Data model and tenant isolation](#6-data-model-and-tenant-isolation)
7. [Security and safety rules](#7-security-and-safety-rules)
8. [Configuration](#8-configuration)
9. [Deployment](#9-deployment)
10. [Tests, checks, and CI](#10-tests-checks-and-ci)
11. [Project structure](#11-project-structure)
12. [Documentation map](#12-documentation-map)
13. [Current limitations](#13-current-limitations)
14. [Troubleshooting](#14-troubleshooting)

---

## 1. What you can do

| Area | What it does |
| --- | --- |
| Visual editor | Drag Trigger, Task, Condition, and End nodes onto a canvas. Connect them, validate, auto-layout, undo/redo, import/export JSON. |
| Drafts | Save a draft with revision checks, so two tabs never overwrite each other by accident. |
| Publish and versions | Publish a draft as an immutable, numbered version (`v1`, `v2`, ...). Start a run from a published version or from the saved draft. |
| Triggers | **Manual** (Start run in the editor or `POST /api/v1/executions`), **Webhook** (public secret URL), and **Schedule** (fixed interval, for example `every 5m`). |
| Execution engine | A state machine runs the graph, evaluates safe conditions, runs task actions, and records every node. |
| Saga compensation | Tasks can define a rollback action. If a later task fails, earlier steps are compensated in reverse order. |
| Retries and DLQ | Failed HTTP tasks can retry with exponential backoff. Items that still fail go to a dead-letter queue. You can replay or resolve them. |
| Live trace | A WebSocket feed shows node states while a run is in progress. Finished runs stay readable from the saved records. |
| Admin dashboard | Role-based analytics: tenant quotas and usage, failure heatmap, failure breakdowns, latency summaries, recent failures, recent DLQ items. |
| API keys | Create, list, rotate, and revoke scoped API keys. Tenant admin and platform admin roles unlock the dashboard. |
| Tenant isolation | One shared database. Every tenant-owned query and index uses the server-verified `tenantId`. |

---

## 2. Quick start (local)

### Requirements

- Node.js 22.12 or newer
- npm 10 or newer
- MongoDB 8 locally **or** a MongoDB Atlas connection string (needed to run the API)
- No local MongoDB is needed for automated tests (tests start their own temporary MongoDB)

### Install

```bash
npm ci
cp backend/.env.example backend/.env
cp frontend/.env.example frontend/.env.local
```

Edit `backend/.env`:

| Setting | Value for local use |
| --- | --- |
| `MONGODB_URI` | `mongodb://127.0.0.1:27017` or your Atlas string |
| `MONGODB_DB_NAME` | `workflow_engine` |
| `CLIENT_ORIGIN` | `http://localhost:5173` |
| `API_KEY_PEPPER` | At least 32 random characters (see below) |
| `TRUST_PROXY_HOPS` | `0` locally (`1` on Render) |

Generate a pepper:

```bash
node -e "console.log(require('crypto').randomBytes(48).toString('base64url'))"
```

Edit `frontend/.env.local`:

```text
VITE_API_BASE_URL=http://localhost:5000/api/v1
```

Never commit `backend/.env`, `frontend/.env.local`, or real credentials. The API
does not start without `MONGODB_URI` and `API_KEY_PEPPER`.

### Create a tenant and the first API key

```bash
npm run provision --workspace backend -- --name "Demo tenant" --slug demo-tenant
```

Options: `--role tenant_user|tenant_admin|platform_admin` and
`--scopes workflows:read,workflows:write,...` (default: all scopes). The raw key
looks like `wfk_<keyId>_<secret>`. It is printed once. Save it now. Privileged
roles can only be issued with this local script, not through the public API.

### Run

```bash
npm run dev
```

| Address | What it is |
| --- | --- |
| http://localhost:5173 | Web app (landing page) |
| http://localhost:5173/workflows/editor | Workflow editor |
| http://localhost:5173/admin | Admin dashboard |
| http://localhost:5173/keys | API keys page |
| http://localhost:5000/api/v1/health | Liveness check |
| http://localhost:5000/api/v1/ready | Readiness check (MongoDB connected) |
| http://localhost:5000/api/v1/docs | Swagger UI (development only by default) |
| http://localhost:5000/api/v1/openapi.json | OpenAPI document |

The app asks for your API key in the page and keeps it in memory for that tab
only. It is never written to `localStorage` or `sessionStorage`.

To run the production shape locally, run `npm run build` then `npm start`.
Express serves `frontend/dist` and returns the React app for non-API GET routes.

---

## 3. Using the app

### Landing page (`/`)

Describes the product and links to the editor, dashboard, and API keys page.

### Workflow editor (`/workflows/editor` and `/workflows/:workflowId/edit`)

- **Left:** node palette and node/edge counts. Drag a node to the canvas or
  click to add it.
- **Center:** the canvas. Trigger → Task/Condition → End. Condition nodes have
  `True` and `False` outputs (green and red edges).
- **Right:** node configuration and live execution trace. Select a node to edit
  its label and settings.
- **Below the canvas:** graph validation results and publish readiness checks.

Editor toolbar actions:

| Action | What it does |
| --- | --- |
| **Save Draft** | Saves the validated draft. A stale `draftRevision` returns 409 and keeps your local work. |
| **Validate Workflow** | Runs the draft checks plus the publish readiness checks. |
| **Publish** | Publishes the saved draft as a new immutable version (`v1`, `v2`, ...). For a webhook trigger, the secret URL is shown once here. |
| **Delete workflow** | Deletes the workflow, its versions, and its webhook records. Executions stay. |
| **Webhook token / Rotate** | Shows when a webhook trigger is published. Rotate makes a new secret URL and disables the old one. |
| **Start run** | Starts a run from the saved draft (or a chosen published version) and shows node states in the execution trace panel. |
| Undo / Redo / Delete selected / Auto layout / Export JSON / Import JSON | Edit helpers. Undo history holds up to 50 steps. |

Keyboard shortcuts: `Ctrl/Cmd+Z` undo, `Ctrl/Cmd+Shift+Z` or `Ctrl+Y` redo,
`Ctrl/Cmd+S` save draft, `Ctrl/Cmd+Enter` validate, `Delete` or `Backspace`
delete selection, `Esc` clear selection.

### Admin dashboard (`/admin` or `/admin/dashboard`)

Needs an API key with role `tenant_admin` (this tenant only) or `platform_admin`
(all tenants). It shows:

- Date range (last 24 hours, 7 days, 31 days) in UTC, and a Platform / This
  tenant view switch for platform admins.
- Execution summary cards and tenant quota usage.
- Failure heatmap, DLQ failure categories, execution error codes, workflow and
  node failure counts.
- Latency and scheduling waits: average, median, p95, samples, and a chart.
- Paginated recent failed executions and recent DLQ items.

Quotas are **shown, not enforced**. Default quota: 100 workflows, 1,000
executions per UTC day, 20 active executions, 5,000 retry attempts per day, 500
open DLQ items.

### API keys page (`/keys`)

Lists keys for your tenant, creates keys with chosen scopes and an optional
expiry, rotates a key (new secret, old key stops working), and revokes a key.
A new secret is shown once at creation or rotation.

---

## 4. How it works

### Architecture

```mermaid
flowchart LR
    B[React client<br/>API key kept in memory] -->|HTTPS Bearer key| API[Express 5 API<br/>one process]
    B <-->|WSS live trace| API
    API -->|serves built React files| B
    API -->|Mongoose, tenant-scoped queries| DB[(MongoDB<br/>workflow_engine)]
    API --> E[Execution engine<br/>state machine, DAG runner,<br/>Saga compensation]
    API --> S[In-process pollers<br/>retry scheduler +<br/>schedule trigger]
    E --> DB
    S --> DB
```

- One Express service serves the API (`/api/v1`), the WebSocket trace endpoint,
  and (when built) the React app.
- One MongoDB database, `workflow_engine`, holds all tenants. No database per
  tenant.
- Rate-limit counters live in process memory.
- Retry and schedule pollers run inside the same process (`PROCESS_ROLE=all`).

### Workflow graph

A workflow draft is a graph with these node types:

| Node | Purpose | Settings (`data`) |
| --- | --- | --- |
| `trigger` | Start point. Exactly one per workflow. | `label`, `triggerType` (`manual`, `webhook`, `schedule`), `config` |
| `task` | Does work. | `label`, `action`, `config` (JSON text, up to 1,000 characters) |
| `condition` | Branches on a safe expression. | `label`, `expression` |
| `end` | Stops a path. At least one per workflow. | `label` |

Draft rules (checked in the browser and again on the server):

- Unique node IDs and edge IDs; edges must point to existing nodes.
- No self-loops, no cycles, no duplicate edges, no duplicate condition branches.
- Condition edges must use the `true` or `false` handle. Other nodes cannot use
  branch handles.
- Limits: 100 nodes and 250 edges by default (`WORKFLOW_MAX_NODES`,
  `WORKFLOW_MAX_EDGES`). Request bodies are limited to 256 KB.
- Labels up to 120 characters, config text up to 1,000 characters.

Publish adds structure checks: exactly one Trigger, at least one End,
reachable nodes, valid incoming/outgoing counts, both True and False branches
present, and valid node/task settings. Publish returns 422 with field-level
issue codes when a check fails (for example `INVALID_TRIGGER_COUNT`,
`END_NODE_REQUIRED`, `UNREACHABLE_NODE`, `INCOMPLETE_CONDITION_BRANCH`,
`INVALID_SCHEDULE_CONFIG`).

#### Condition expressions

Format: `path operator literal`. Examples: `order.total > 100`,
`input.status == "paid"`. Operators: `==`, `!=`, `>`, `>=`, `<`, `<=`.
Literals: quoted strings, numbers, `true`, `false`, `null`. Paths read only own
properties of the run `input`. Missing paths are false. JavaScript is never
evaluated.

#### Task actions

`config` is JSON text. Supported actions:

| Action | Config | Behaviour |
| --- | --- | --- |
| `http_request` | JSON object: `url`, `method`, `headers`, `body`, `timeoutMs`, `maxRetries`, `retryBackoffMs`, `retryPolicy`, `idempotencyKey`, `compensation` | Real HTTP call. Response bodies are never stored or logged. |
| `transform_data` | `{ "note": "text" }` or `{ "script": "..." }` | Metadata-only result, or a script run in an isolated Worker Thread sandbox. |
| `delay` | `{ "delayMs": 2000 }` (0–5000 ms) | Waits, then continues. |
| `send_email` | `{ "to": "team@example.com", "subject": "...", "body": "..." }` | Simulation only. It records that an email would be sent and does **not** send email. |

`http_request` rules:

- `http` or `https` URLs only. No embedded credentials. In production, private,
  loopback, link-local, reserved, and cloud metadata hosts are blocked unless
  `HTTP_TASK_ALLOW_PRIVATE_NETWORK=true`. Redirects are not followed.
- Methods: `GET`, `POST`, `PUT`, `PATCH`, `DELETE`. `GET` cannot have a body.
- Safety headers (`Host`, `Content-Length`, `Idempotency-Key`, and others)
  cannot be overridden.
- `timeoutMs`: 100–30,000 ms.
- Every attempt sends an `Idempotency-Key` header: your `idempotencyKey` value
  or `<executionId>:<nodeId>`.
- Errors are sanitized: status code, `HTTP_TASK_TIMEOUT`, or
  `HTTP_TASK_NETWORK_ERROR` only.

Example `http_request` config:

```json
{
  "url": "https://example.com/webhook",
  "method": "POST",
  "headers": { "X-Event": "order" },
  "body": { "orderId": 10 },
  "timeoutMs": 2000,
  "retryPolicy": { "maxAttempts": 3, "initialDelayMs": 200, "maxDelayMs": 5000 },
  "idempotencyKey": "order-10",
  "compensation": {
    "type": "http_request",
    "url": "https://example.com/webhook/rollback",
    "method": "POST"
  }
}
```

Durable retry policy keys: `maxAttempts` (1–10), `initialDelayMs` (0–5,000),
`maxDelayMs` (up to 30,000), `backoffMultiplier` (1–4), `jitterRatio` (0–1),
`maxTotalRetryDurationMs` (up to 60,000), `retryableStatusCodes`,
`retryableNetworkErrorCategories`, `nonRetryableCategories`. Default retryable
HTTP status codes: 408, 425, 429, 500, 502, 503, 504. Network errors, timeouts,
429, and 5xx are retried; other 4xx responses fail at once. Retry wait grows
exponentially with jitter.

### Triggers

| Trigger | How it starts | Notes |
| --- | --- | --- |
| `manual` | Editor **Start run** button or `POST /api/v1/executions` | Needs `executions:write`. |
| `webhook` | `POST /api/v1/webhooks/<token>` with a JSON object body | No API key. The secret URL token is the credential. Only the latest published webhook version runs. The body becomes the run input. |
| `schedule` | In-process schedule poller | Fixed interval only: `every 30s`, `every 5m`, `every 1h`. Range: 10 seconds to 24 hours. |

**Publishing a webhook workflow** creates a random token on first publish. The
raw token appears once in the publish response (and in the editor). Only a
SHA-256 hash is stored, in the `workflowwebhooks` collection. Publishing again
keeps the same token and does not show it again. Rotating the token replaces it
and makes the old URL return 404. Deleting the workflow removes the token.

**Publishing a schedule workflow** validates the interval and sets `nextRunAt`.
The schedule poller checks every `SCHEDULE_SCHEDULER_POLL_INTERVAL_MS`
(default 5 seconds). It runs the latest published version for each due workflow
and then moves `nextRunAt` to the next slot. A missed slot is not caught up in a
burst. A workflow that is still running is not started a second time. Schedule
and webhook runs execute inside the API/worker process, so they only run while
the service is awake.

### Publish and versions

- Each publish stores one immutable snapshot in `workflowversions`
  (`version` number, graph draft, trigger type, schedule settings, optional
  note up to 200 characters, creation time).
- `workflow.latestVersion` points to the newest version.
- Runs can name a version (`workflowVersion: 2`). The execution is labelled
  `v2` and keeps that snapshot even if the draft changes later.
- Runs without `workflowVersion` use an immutable snapshot of the current saved
  draft and are labelled `draft:<draftRevision>`.
- Execution input is a JSON object of at most 8 KB, at most 6 levels deep, at
  most 100 keys per object, and no keys named `tenantId` or starting with `$`.

### Execution lifecycle

1. `POST /api/v1/executions` (or the webhook/schedule runner) validates the
   request and checks that the tenant is active. Tenant identity comes from the
   API key or the stored webhook token, never from request data.
2. The service picks the graph source (published version, saved draft, or
   stored snapshot) and runs draft and structure checks. Invalid graphs return
   422 and create no execution.
3. It stores an immutable `workflowSnapshot` in the execution record, creates
   `PENDING` node records, and creates a `RUNNING` Saga.
4. A unique partial index on `(tenantId, activeLock)` stops a second active run
   of the same workflow at the same time.
5. The runner follows the graph from the single Trigger:
   - Trigger and Task follow their one outgoing edge.
   - Condition evaluates the expression and takes one branch.
   - End completes the path.
   - Nodes not taken or not reached are marked `SKIPPED` with a reason.
   - A node cannot run twice in one run.
6. On success the execution and Saga become `COMPLETED`.

Execution states: `PENDING`, `RUNNING`, `WAITING`, `COMPLETED`, `FAILED`,
`COMPENSATING`, `COMPENSATED`, `CANCELLED`. Terminal states have no outgoing
transitions. Invalid transitions return 409. State changes are atomic per
tenant and recorded in `executionevents`. You can cancel a run only from
`PENDING` or `WAITING`.

Runs are synchronous in the API process: the request waits for the run to
finish, up to `EXECUTION_TIMEOUT_MS` (default 30 seconds). There is no external
queue or separate execution worker.

### Saga compensation

Every run has a Saga record. A Task can include an optional `compensation`
block. Supported compensation handlers: `http_request` and `noop`. When a later
step fails, compensation steps run in reverse order, one time each, with
attempt history. Saga states: `RUNNING`, `COMPLETED`, `FAILED`, `COMPENSATING`,
`COMPENSATED`, `PARTIALLY_COMPENSATED`, `CANCELLED`.

Compensation is best effort. It is not a distributed transaction and not an
exactly-once guarantee. If an external call has an uncertain outcome, the Saga
marks it `UNCERTAIN` and stops automatic compensation for review. Check the
external system before you replay.

### Retries, dead-letter queue, and replay

- A failed retryable task can create a durable `retrytasks` record. A bounded
  poller claims due retries by tenant, runs them with a lease, and records each
  attempt. When attempts run out, the task becomes `EXHAUSTED`.
- Exhausted or non-retryable failures create a `deadletterrecords` row with
  status `OPEN`, a failure category, and sanitized error details. Categories
  include `TRANSIENT_NETWORK`, `CONNECTION_TIMEOUT`, `RATE_LIMITED`,
  `RETRYABLE_HTTP_STATUS`, `PERMANENT_CLIENT_ERROR`, `INVALID_TASK_CONFIG`,
  `AUTH_FAILURE`, `SANDBOX_FAILURE`, `COMPENSATION_FAILURE`, and `UNKNOWN`.
- You can **replay** an `OPEN` DLQ item, which starts a new execution and marks
  the item `RESOLVED` with a link to the replay run. Replay uses the current
  saved draft when the workflow still exists, or the original stored snapshot
  when the workflow was deleted. Replay of an uncertain outcome needs
  `confirmUncertain: true`. A replay request for an item already replayed
  returns the existing replay run.
- You can also mark an item **resolved** without a replay.

### Live execution trace

`POST /api/v1/executions/:executionId/trace-ticket` returns a short-lived,
single-use ticket. The browser then opens a WebSocket connection to
`/api/v1/ws/executions` with that ticket. API keys never go in the WebSocket
URL. Events cover execution, node, retry, and Saga progress. Because runs are
synchronous, live events appear while the run is still in progress; a finished
run is still visible from the saved records. Limits: connections,
subscriptions, message rate, payload size, and buffered bytes per tenant. See
[docs/websocket-protocol.md](docs/websocket-protocol.md).

### Transformation sandbox

`transform_data` scripts run in a Worker Thread with hard caps: execution time
(default 1,000 ms), script size, input/output bytes, memory, and concurrent
workers. These caps bound normal use. They are not a strong security boundary
against hostile code, so do not run untrusted code.

### Admin analytics

All admin numbers come from tenant-scoped MongoDB counts and aggregations over
real records. Date ranges are UTC, default to 7 days, and allow at most 31
days. Platform overview does not scan all workflows for a global count; use the
paginated tenant quota table for per-tenant workflow counts. Details:
[docs/admin-dashboard.md](docs/admin-dashboard.md).

---

## 5. API reference

Base path: `/api/v1`. All routes except `/health`, `/ready`, `/docs`,
`/openapi.json`, and `/webhooks/:token` need a Bearer API key:

```http
Authorization: Bearer wfk_<keyId>_<secret>
```

Successful responses use `{ "data": ... }`. Lists add
`{ "pagination": { "limit": ..., "skip": ..., "total": ... } }`. Errors use:

```json
{
  "error": {
    "code": "VALIDATION_ERROR",
    "message": "Request validation failed.",
    "details": [{ "field": "name", "message": "Workflow name is required." }]
  }
}
```

Common status codes: 400/422 validation, 401 authentication failed, 403
missing scope or permission, 404 not found (also for other tenants' IDs), 409
conflict or invalid state transition, 429 rate limited, 500 server error.

### Public and health routes

| Route | Effect |
| --- | --- |
| `GET /api/v1/health` | Liveness check |
| `GET /api/v1/ready` | Readiness check (includes MongoDB) |
| `GET /api/v1/docs` | Swagger UI (disabled in production unless `API_DOCS_ENABLED=true`) |
| `GET /api/v1/openapi.json` | OpenAPI 3 document |
| `POST /api/v1/webhooks/:token` | Run the latest published webhook workflow. Body: JSON object (becomes input). Returns 201 with the execution. No API key. Unknown or rotated token returns 404. |

### Workflows and versions

| Route | Scope | Effect |
| --- | --- | --- |
| `GET /workflows` | `workflows:read` | List with `limit`, `skip`, `sort` (`name`, `createdAt`, `updatedAt`, with `-` for descending), and `q` search |
| `POST /workflows` | `workflows:write` | Create with `{ name, slug, draft? }` |
| `GET /workflows/:workflowId` | `workflows:read` | Read one workflow with its draft |
| `PUT /workflows/:workflowId/draft` | `workflows:write` | Save `{ draftRevision, draft }`. Stale revision returns 409. |
| `DELETE /workflows/:workflowId` | `workflows:write` | Delete workflow, versions, and webhook records. Returns `{ data: { id, deleted: true } }`. |
| `POST /workflows/:workflowId/publish` | `workflows:write` | Publish the saved draft. Body `{ note? }`. Returns `{ data: { workflow, version, webhook: { token, created, path } } }` (201). |
| `GET /workflows/:workflowId/versions` | `workflows:read` | List published versions (`limit`, `skip`) |
| `GET /workflows/:workflowId/versions/:version` | `workflows:read` | Read one version snapshot |
| `POST /workflows/:workflowId/webhook-token/rotate` | `workflows:write` | Replace the webhook token. Returns `{ data: { workflow, webhook: { token, ... } } }` (201). |

List endpoints for workflows, executions, DLQ items, API keys, and versions
accept `limit` (1–100) and `skip`. Workflows, executions, and DLQ items support
`sort`. Defaults: `limit=50` for workflows, executions, and DLQ items;
`limit=20` for versions; `skip=0`.

### Executions

| Route | Scope | Effect |
| --- | --- | --- |
| `POST /executions` | `executions:write` | Start a run. Body: `{ workflowId, workflowVersion?, idempotencyKey?, input? }`. Returns 201, or 200 with `Idempotency-Replayed: true` for a repeated idempotency key. |
| `GET /executions` | `executions:read` | List with `limit`, `skip`, `sort`, `workflowId`, `status` |
| `GET /executions/:executionId` | `executions:read` | Status, current node, progress, retry summary, error, version reference |
| `GET /executions/:executionId/nodes` | `executions:read` | Node statuses, outputs, errors, retry counts, skip reasons |
| `GET /executions/:executionId/history` | `executions:read` | Ordered state transitions |
| `GET /executions/:executionId/saga` | `executions:read` | Saga status, forward and compensation steps, attempts |
| `POST /executions/:executionId/trace-ticket` | `executions:read` | Single-use WebSocket ticket |
| `POST /executions/:executionId/cancel` | `executions:write` | Cancel from `PENDING` or `WAITING` only |

`idempotencyKey`: 8–128 characters, letters, numbers, `.`, `_`, `:`, `-`.

### Dead-letter queue

| Route | Scope | Effect |
| --- | --- | --- |
| `GET /dlq` | `dlq:read` | List with `limit`, `skip`, `sort`, `status` (`OPEN`, `REPLAYING`, `RESOLVED`), `failureCategory`, `executionId` |
| `GET /dlq/:dlqId` | `dlq:read` | Read one item |
| `GET /dlq/:dlqId/attempts` | `dlq:read` | Retry attempt history |
| `POST /dlq/:dlqId/replay` | `dlq:write` | Replay an open item into a new execution. Body: `{ confirmUncertain? }`. |
| `POST /dlq/:dlqId/resolve` | `dlq:write` | Close an open item without replay. Body: `{ note? }`. |

### Admin analytics

| Route | Permission | Effect |
| --- | --- | --- |
| `GET /admin/me` | Any valid key | Verified role, permissions, tenant, and view flags |
| `GET /admin/dashboard/overview` | `analytics:tenant:read` | Tenant quota, usage, summaries, heatmap, breakdowns, latency, recent failures and DLQ |
| `GET /admin/dashboard/failures` | `analytics:tenant:read` | Paginated sanitized failures for this tenant |
| `GET /admin/platform/overview` | `analytics:platform:read` | Platform summaries, heatmap, breakdowns, latency, recent rows |
| `GET /admin/platform/tenants` | `analytics:platform:read` | Paginated tenant quota and usage rows |

Query: optional `from`, `to` (ISO dates), `bucket` (`hour` or `day`; hourly
only up to 7 days), and paging for row lists. Defaults: last 7 days, daily
buckets.

### API keys

| Route | Scope | Effect |
| --- | --- | --- |
| `GET /api-keys` | `keys:read` | List keys for this tenant (hashes are never returned) |
| `POST /api-keys` | `keys:write` | Create with `{ scopes?, expiresAt? }`. Returns the key record plus `apiKey` (raw key, shown once). New keys get role `tenant_user`. |
| `GET /api-keys/:keyId` | `keys:read` | Read one key record |
| `POST /api-keys/:keyId/rotate` | `keys:write` | Create a replacement key, revoke the old one, return the new raw key once |
| `POST /api-keys/:keyId/revoke` | `keys:write` | Revoke a key |

Scopes: `workflows:read`, `workflows:write`, `keys:read`, `keys:write`,
`executions:read`, `executions:write`, `dlq:read`, `dlq:write`. Default scopes
for new keys: `workflows:read`, `workflows:write`.

Key format: `wfk_<keyId>_<secret>`. The server stores only an HMAC-SHA256 hash
made with `API_KEY_PEPPER`, plus a key prefix and metadata. The raw secret is
never stored or logged. Expired or revoked keys return 401.

### Roles

| Role | Permissions |
| --- | --- |
| `tenant_user` (default) | No dashboard access. Scope checks still apply. |
| `tenant_admin` | `analytics:tenant:read` (this tenant only) |
| `platform_admin` | `analytics:tenant:read` + `analytics:platform:read` (all tenants) |

Roles are stored on the server and checked on every request. The client never
sends a role. Only the provisioning script can set a privileged role.

### Example requests

Create a workflow:

```bash
curl -X POST http://localhost:5000/api/v1/workflows \
  -H "Authorization: Bearer $API_KEY" \
  -H "Content-Type: application/json" \
  -d '{
    "name": "Order approval",
    "slug": "order-approval",
    "draft": {
      "nodes": [
        { "id": "trigger-1", "type": "trigger", "position": { "x": 40, "y": 80 },
          "data": { "label": "New order", "triggerType": "webhook", "config": "" } },
        { "id": "end-1", "type": "end", "position": { "x": 320, "y": 80 },
          "data": { "label": "Done", "summary": "" } }
      ],
      "edges": [
        { "id": "e1", "source": "trigger-1", "target": "end-1",
          "sourceHandle": null, "targetHandle": null, "label": null }
      ],
      "viewport": { "x": 0, "y": 0, "zoom": 1 }
    }
  }'
```

Publish it. The response shows the webhook token once:

```bash
curl -X POST http://localhost:5000/api/v1/workflows/$WORKFLOW_ID/publish \
  -H "Authorization: Bearer $API_KEY" \
  -H "Content-Type: application/json" \
  -d '{}'
```

Run it from the webhook URL (no API key):

```bash
curl -X POST http://localhost:5000/api/v1/webhooks/$WEBHOOK_TOKEN \
  -H "Content-Type: application/json" \
  -d '{ "orderId": "A-100" }'
```

Start a run from version 1:

```bash
curl -X POST http://localhost:5000/api/v1/executions \
  -H "Authorization: Bearer $API_KEY" \
  -H "Content-Type: application/json" \
  -d '{
    "workflowId": "'"$WORKFLOW_ID"'",
    "workflowVersion": 1,
    "idempotencyKey": "order-A-100",
    "input": { "order": { "total": 150 } }
  }'
```

Create a limited-scope key:

```bash
curl -X POST http://localhost:5000/api/v1/api-keys \
  -H "Authorization: Bearer $API_KEY" \
  -H "Content-Type: application/json" \
  -d '{ "scopes": ["workflows:read", "executions:read"] }'
```

---

## 6. Data model and tenant isolation

One database, `workflow_engine`. Collections:

| Collection | Contents |
| --- | --- |
| `tenants` | Global control records: name, slug, status, quota limits. No `tenantId`. |
| `workflows` | Tenant-owned drafts, slug, metadata, latest version, schedule fields, webhook token hash |
| `workflowversions` | Tenant-owned immutable published snapshots |
| `workflowwebhooks` | Hashed webhook token → workflow lookup (for public webhook calls) |
| `apikeys` | Tenant-owned key records: key ID, prefix, HMAC hash, scopes, role, status, expiry |
| `workflowexecutions` | Tenant-owned run state, immutable graph snapshot, version label, input/output metadata, sanitized error |
| `nodeexecutions` | Tenant-owned per-node results, retry counts, outputs, skip reasons |
| `executionevents` | Tenant-owned state transition history |
| `sagas` | Tenant-owned Saga progress, forward steps, compensation steps and attempts |
| `retrytasks` | Tenant-owned durable retry records |
| `deadletterrecords` | Tenant-owned dead-letter items with sanitized errors |

Tenant isolation rules:

- Every tenant-owned query, count, update, and delete includes the verified
  `tenantId` from the API key (or, for webhooks, from the stored token record).
- All tenant-owned indexes start with `tenantId`. Examples:
  `workflows { tenantId: 1, slug: 1 }` (unique),
  `workflows { tenantId: 1, nextRunAt: 1 }`,
  `workflowversions { tenantId: 1, workflowId: 1, version: 1 }` (unique),
  `workflowexecutions { tenantId: 1, executionId: 1 }` (unique),
  `workflowexecutions { tenantId: 1, activeLock: 1 }` (partial unique),
  `deadletterrecords { tenantId: 1, createdAt: -1 }`.
- Three deliberate global lookups exist before a tenant is known:
  `tenants.slug` (unique), `apikeys.keyId` (unique), and
  `workflowwebhooks.tokenHash` (unique).
- A tenant cannot read, run, publish, or delete another tenant's records.
  Another tenant's ID returns 404, not 403, so IDs do not leak.
- Tenant context comes from a verified context object. Request headers such as
  `X-Tenant-Id` are ignored and rejected by the spoof guard.

The full index list is in [docs/architecture.md](docs/architecture.md).

---

## 7. Security and safety rules

- **API keys:** random secrets, HMAC-SHA256 with a server pepper, shown once,
  compared safely, expiry and revocation supported, scope checks on every
  route. Raw keys are redacted from logs.
- **Webhook tokens:** random secret in the URL, stored as a SHA-256 hash only,
  rotatable, removed with the workflow. Unknown tokens return 404. Webhook URLs
  are redacted from request logs.
- **Rate limits:** IP limit before authentication (default 100 requests per
  minute) and tenant/key limit after authentication (default 60 per minute).
  In-memory counts reset on restart. 429 responses include `Retry-After`.
- **HTTP safety:** Helmet headers, restricted CORS (`CLIENT_ORIGIN`), 256 KB
  JSON body limit, request timeouts, no stack traces in responses.
- **SSRF protection:** outbound HTTP tasks block private, loopback, link-local,
  reserved, and cloud metadata hosts in production, do not follow redirects,
  and never store response bodies.
- **Data minimization:** API responses and analytics omit snapshots, raw keys,
  raw tokens, request bodies, and secrets. Do not put secrets in workflow node
  config text, because the workflow snapshot stores it.
- **Admin access:** role permissions are derived from stored key role on every
  request. Privileged roles cannot be created through the public API.
- **Production docs:** Swagger UI and OpenAPI are off by default when
  `NODE_ENV=production`.

See [docs/SECURITY_REVIEW.md](docs/SECURITY_REVIEW.md) for the full review.

---

## 8. Configuration

### Backend (`backend/.env`)

Required: `MONGODB_URI`, `API_KEY_PEPPER` (at least 32 characters).

| Variable | Default | Purpose |
| --- | --- | --- |
| `NODE_ENV` | `development` | `development`, `test`, or `production` |
| `PORT` | `5000` | HTTP port (Render sets this) |
| `CLIENT_ORIGIN` | `http://localhost:5173` | Allowed browser origin for CORS and WebSocket |
| `PROCESS_ROLE` | `all` | `all` (API + WebSocket + recovery + retry and schedule pollers), `api` (no pollers; keep 1 replica), `worker` (pollers + internal health port only) |
| `WORKER_CONCURRENCY` | `1` | Parallel tenants per worker process (1–20) |
| `WORKER_HEALTH_PORT` / `WORKER_HEALTH_HOST` | `5100` / `127.0.0.1` | Worker health endpoint |
| `MONGODB_URI` | — | MongoDB connection string |
| `MONGODB_DB_NAME` | `workflow_engine` | Database name |
| `MONGODB_MAX_POOL_SIZE` | `10` | Connection pool size per process |
| `API_KEY_PEPPER` | — | Secret pepper for key hashing; never commit it |
| `API_KEY_PEPPER_VERSION` | `1` | Pepper version stored on new keys |
| `RATE_LIMIT_IP_WINDOW_MS` / `RATE_LIMIT_IP_MAX` | `60000` / `100` | IP rate limit |
| `RATE_LIMIT_TENANT_WINDOW_MS` / `RATE_LIMIT_TENANT_MAX` | `60000` / `60` | Tenant/key rate limit |
| `TRUST_PROXY_HOPS` | `0` | `1` on Render, `0` locally and in tests |
| `API_DOCS_ENABLED` | on outside production | `true` or `false` to force docs routes |
| `HTTP_TASK_ALLOW_PRIVATE_NETWORK` | `false` in production, `true` elsewhere | Allow outbound HTTP tasks to private/loopback hosts |
| `WORKFLOW_MAX_NODES` / `WORKFLOW_MAX_EDGES` | `100` / `250` | Graph limits |
| `EXECUTION_TIMEOUT_MS` | `30000` | Run timeout |
| `HTTP_TASK_TIMEOUT_MS` | `5000` | Default HTTP task timeout |
| `HTTP_TASK_MAX_RETRIES` | `0` | Legacy default forward retries when no retry policy is set |
| `HTTP_TASK_RETRY_BACKOFF_MS` | `50` | Legacy default initial retry backoff |
| `EXECUTION_AUTO_DRIVE_RETRIES` | `true` | Drive scheduled retries inline in the start request; `false` lets the background poller own them |
| `RETRY_CLAIM_TTL_MS` | `60000` | Retry claim lease before takeover |
| `RETRY_SCHEDULER_POLL_INTERVAL_MS` | `1000` | Retry poller interval |
| `RETRY_SCHEDULER_BATCH_SIZE` | `20` | Due retries per tenant per poll |
| `SCHEDULE_SCHEDULER_POLL_INTERVAL_MS` | `5000` | Schedule poller interval (100–60000 ms) |
| `RECOVERY_CLAIM_TTL_MS` | `120000` | Startup recovery claim lease |
| `SANDBOX_MAX_EXECUTION_TIME_MS` | `1000` | Transform script time limit |
| `SANDBOX_MAX_SCRIPT_BYTES` / `SANDBOX_MAX_INPUT_BYTES` / `SANDBOX_MAX_OUTPUT_BYTES` | `10000` / `65536` / `65536` | Transform sandbox size limits |
| `SANDBOX_MAX_WORKER_MEMORY_MB` | `64` | Transform sandbox memory limit |
| `SANDBOX_MAX_CONCURRENT_WORKERS` | `2` | Transform sandbox worker limit |
| `SANDBOX_WORKER_STARTUP_TIMEOUT_MS` / `SANDBOX_WORKER_SHUTDOWN_TIMEOUT_MS` | `2000` / `2000` | Worker start/stop wait |
| `WS_TRACE_TICKET_TTL_MS` | `30000` | Trace ticket lifetime |
| `WS_TRACE_MAX_CONNECTIONS_PER_TENANT` | `20` | WebSocket connection limit |
| `WS_TRACE_MAX_SUBSCRIPTIONS_PER_CONNECTION` / `_PER_TENANT` | `20` / `100` | Subscription limits |
| `WS_TRACE_HEARTBEAT_INTERVAL_MS` | `30000` | WebSocket heartbeat |
| `WS_TRACE_MESSAGE_RATE_WINDOW_MS` / `WS_TRACE_MESSAGE_RATE_MAX` | `10000` / `30` | WebSocket message rate limit |
| `WS_TRACE_MAX_BUFFERED_BYTES` / `WS_TRACE_MAX_PAYLOAD_BYTES` | `65536` / `4096` | WebSocket size limits |
| `LOAD_TEST_METRICS_FILE` | unset | Optional JSONL file for load-test metrics |

Defaults and explanatory comments also live in `backend/.env.example` and
[docs/environment-configuration.md](docs/environment-configuration.md).

### Frontend (`frontend/.env.local`)

| Variable | Default | Purpose |
| --- | --- | --- |
| `VITE_API_BASE_URL` | `/api/v1` | API base URL. Set it when the frontend and API are on different origins. |
| `VITE_WS_URL` | derived from API base | Optional explicit WebSocket URL, for example `wss://api.example.com/api/v1/ws/executions` |

Only `VITE_` values reach the browser. Never put secrets in frontend
environment files. Values are fixed at build time, so rebuild after you change
them.

---

## 9. Deployment

The stack works in two shapes. Both use MongoDB Atlas M0 for the database.

### Option A: one Render web service (simplest, matches `render.yaml`)

Render builds the frontend and serves the API, WebSocket trace, and React app
from one origin. No CORS setup is needed.

1. Push the repository to GitHub.
2. Create a MongoDB Atlas M0 cluster, a database user, and allow Render's
   connections (Atlas network access `0.0.0.0/0` works on the free tier because
   Render Free has no static outbound IP). Copy the connection string.
3. In Render, choose **New → Blueprint** and select the repository. Render reads
   [`render.yaml`](render.yaml): build
   `npm ci --include=dev && npm run build`, start `npm start`, health check
   `/api/v1/health`.
4. Set the secret values Render asks for:
   - `MONGODB_URI`: your Atlas connection string
   - `API_KEY_PEPPER`: at least 32 random characters
5. After deploy, open `https://<service>.onrender.com/api/v1/ready` and check
   for a ready response.
6. Create the first key from a machine that can reach Atlas:

   ```bash
   MONGODB_URI="mongodb+srv://..." MONGODB_DB_NAME=workflow_engine \
   API_KEY_PEPPER="<same pepper as Render>" \
   npm run provision --workspace backend -- \
     --name "Demo tenant" --slug demo-tenant --role platform_admin
   ```

`CLIENT_ORIGIN` is optional here: the backend uses Render's
`RENDER_EXTERNAL_URL` when `CLIENT_ORIGIN` is empty. Set it only for a custom
domain. Keep `PROCESS_ROLE=all` on the single service.

### Option B: Netlify frontend + Render backend + Atlas (split origins)

Use this when Netlify serves the web app and Render serves only the API.

**Render (backend):**

- Build command: `npm ci --include=dev && npm run build`
- Start command: `npm start`
- Health check path: `/api/v1/health`
- Environment:
  - `NODE_ENV=production`, `PROCESS_ROLE=all`, `TRUST_PROXY_HOPS=1`
  - `MONGODB_URI` (Atlas), `MONGODB_DB_NAME=workflow_engine`
  - `API_KEY_PEPPER` (32+ random characters)
  - `CLIENT_ORIGIN=https://<your-site>.netlify.app` (the exact Netlify URL,
    including `https://`, no trailing slash)
  - `API_DOCS_ENABLED=false`, `HTTP_TASK_ALLOW_PRIVATE_NETWORK=false`
- Note the service URL, for example `https://<service>.onrender.com`.

**Netlify (frontend):**

- Connect the repository root and leave the base directory empty. The included
  [netlify.toml](netlify.toml) sets the build command (`npm run build`), the
  publish directory (`frontend/dist`), Node.js `22.12.0`, and the single-page
  app redirect (`/* /index.html 200`).
- Environment variables (build-time, then trigger a new deploy):
  - `VITE_API_BASE_URL=https://<service>.onrender.com/api/v1`
  - `VITE_WS_URL=wss://<service>.onrender.com/api/v1/ws/executions`
    (optional; it is derived from the API base when unset)
- If you do not use `netlify.toml`, set the same build values by hand and add
  `frontend/public/_redirects` with the line `/* /index.html 200` so client
  routes such as `/admin` and `/keys` load the app.

Check these after the split deploy:

- The browser console has no CORS errors. If it does, `CLIENT_ORIGIN` on Render
  does not exactly match the Netlify URL.
- Refreshing `/admin` or `/workflows/editor` loads the app (not a Netlify 404).
- `VITE_API_BASE_URL` ends with `/api/v1` and was set before the last Netlify
  build.

**First key:** run the same provisioning command as in Option A, using the
Atlas URI and the same `API_KEY_PEPPER` value as Render.

Webhook URLs point at the API service, for example
`https://<service>.onrender.com/api/v1/webhooks/<token>`. They do not use the
Netlify URL.

### Free-tier notes

- Render Free sleeps after a period without traffic. The first request after
  sleep is slow. Schedule and webhook triggers run only while the service is
  awake. Missed schedule slots are not caught up in a burst.
- Run one instance. Rate limits are in memory, and the retry and schedule
  pollers run in the process.
- Quotas are displayed, not enforced.
- `send_email` is a simulation; no email provider is connected.
- Manual `mongodump` exports are the only backup plan on the free tier.

### Containers and Kubernetes (optional)

The repository includes a multi-stage `Dockerfile`, `docker-compose.yml`,
process roles (`api`, `worker`), and prepared manifests under `deploy/k8s/`.
They were prepared but not run on a Kubernetes cluster. See
[docs/docker-deployment.md](docs/docker-deployment.md),
[docs/worker-architecture.md](docs/worker-architecture.md), and
[docs/kubernetes-deployment.md](docs/kubernetes-deployment.md).

---

## 10. Tests, checks, and CI

```bash
npm test              # backend tests, then frontend tests
npm run check         # backend syntax check for every JS file + frontend production build
npm run test:coverage # backend tests with a coverage report
npm run build         # build the frontend into frontend/dist
```

Last verified results (December 29, 2026): **backend 162 tests pass, 0 fail**;
**frontend 17 tests pass, 0 fail**; `npm run check` exits 0. Backend tests use
Node's built-in runner and start a real temporary MongoDB with
`mongodb-memory-server`, so no local MongoDB is needed. The first run may
download a free MongoDB binary.

What the tests cover:

- **Tenant isolation and security:** cross-tenant denial, invalid IDs, index
  rules, API key generation and hashing, raw-key absence from logs, auth
  failures, expiry, revocation, rotation, scopes, spoofing guard, rate limits,
  security headers, readiness, docs gating.
- **Workflows:** graph validation, draft save and revision conflicts, undo and
  redo, auto layout, import/export, structure readiness, publish validation,
  immutable versions, runs from a chosen version, delete with cleanup, webhook
  tokens and rotation, schedule validation and the schedule runner.
- **Execution:** state transitions, branches, task handlers, safe HTTP retries,
  timeouts, idempotency, active-run lock, cancellation, Saga compensation and
  partial compensation, restart recovery, retries, DLQ and replay.
- **Analytics:** roles and permissions, tenant and platform isolation, quota
  accuracy, failure aggregates and heatmaps, latency summaries, date ranges,
  pagination, sensitive-field omission.
- **Frontend:** validation, transfer, layout, editor store, trace state, and
  admin dashboard state modules (including loading, empty, error, forbidden,
  and pagination states).

The k6 load-test suite in `load-tests/` is separate and not run by `npm test`.
See [load-tests/README.md](load-tests/README.md) and
[docs/performance-report.md](docs/performance-report.md).

### CI

[.github/workflows/ci.yml](.github/workflows/ci.yml) runs on pushes and pull
requests to `main`: `npm ci`, `npm test`, and `npm run check` on Node.js 22
with free `ubuntu-latest` runners. It also fails when `docs/openapi.json` does
not match the backend and checks that the Docker image builds.

### Available commands (repository root)

| Command | Effect |
| --- | --- |
| `npm run dev` | Run backend (`node --watch`) and frontend (Vite) together |
| `npm run dev:backend` / `npm run dev:frontend` | Run one side |
| `npm run build` | Build the frontend |
| `npm start` | Start the API (serves `frontend/dist` when built) |
| `npm test` / `npm run test:coverage` | Run tests / backend coverage |
| `npm run check` | Backend syntax check + frontend build |
| `npm run openapi` | Export `docs/openapi.json` from the backend |
| `npm run provision --workspace backend -- ...` | Create a tenant and issue an API key |

---

## 11. Project structure

```text
.
├── backend/
│   ├── scripts/              # provisioning, syntax check, OpenAPI export
│   ├── src/
│   │   ├── app.js            # Express app wiring, security, routes
│   │   ├── server.js         # HTTP + WebSocket server, pollers, shutdown
│   │   ├── config/           # validated environment settings
│   │   ├── db/               # MongoDB connection, models, tenant context
│   │   ├── middleware/       # auth, scope and permission checks, rate limits, errors
│   │   ├── modules/
│   │   │   ├── admin/        # analytics, roles and permissions
│   │   │   ├── execution/    # state machine, engine, Saga, HTTP task, sandbox, recovery
│   │   │   ├── identity/     # API keys, scopes, hashing
│   │   │   ├── reliability/  # durable retries and dead-letter queue
│   │   │   ├── sandbox/      # Worker Thread transform sandbox
│   │   │   ├── tenants/      # tenant records and quotas
│   │   │   ├── tracing/      # WebSocket tickets and live trace hub
│   │   │   └── workflows/    # drafts, versions, publish, webhooks, schedules
│   │   ├── routes/           # health, readiness, OpenAPI, Swagger
│   │   └── shared/           # errors and validation helpers
│   └── tests/                # unit and integration tests
├── frontend/
│   ├── public/               # favicon and static files
│   ├── src/
│   │   ├── app/              # router (/, /workflows/editor, /admin, /keys)
│   │   ├── features/         # auth, workflows, execution, admin, identity, tenants
│   │   ├── pages/            # HomePage, WorkflowEditorPage
│   │   ├── services/         # API clients (Axios), trace WebSocket, API base URL
│   │   └── styles/           # global, admin, API keys, workflow editor themes
│   └── tests/                # frontend unit tests
├── docs/                     # detailed guides (see below)
├── load-tests/               # k6 stress suite and committed local reports
├── deploy/k8s/               # prepared Kubernetes manifests (not applied)
├── .github/                  # CI workflow and pull request template
├── Dockerfile, docker-compose.yml
├── render.yaml               # Render Blueprint for a single-service deploy
├── netlify.toml              # Netlify build and SPA redirect for a split deploy
├── .nvmrc                    # pinned Node.js version
├── CHANGELOG.md              # release notes
└── package.json              # npm workspaces root (backend, frontend)
```

---

## 12. Documentation map

| Document | Contents |
| --- | --- |
| [docs/architecture.md](docs/architecture.md) | Full design, data model, indexes, state rules |
| [docs/admin-dashboard.md](docs/admin-dashboard.md) | Roles, quotas, analytics definitions, dashboard states |
| [docs/websocket-protocol.md](docs/websocket-protocol.md) | Trace tickets, event format, limits |
| [docs/retries-and-dlq.md](docs/retries-and-dlq.md) | Retry policy, backoff, failure categories, DLQ, replay |
| [docs/FAILURE_RECOVERY.md](docs/FAILURE_RECOVERY.md) | Restart recovery, uncertain outcomes, manual steps |
| [docs/SECURITY_REVIEW.md](docs/SECURITY_REVIEW.md) | Threat model and security checks |
| [docs/environment-configuration.md](docs/environment-configuration.md) | Every setting with ranges |
| [docs/DEPLOYMENT_GUIDE.md](docs/DEPLOYMENT_GUIDE.md) | Step-by-step Render + Atlas deployment and live checks |
| [docs/OPERATIONS_RUNBOOK.md](docs/OPERATIONS_RUNBOOK.md) | Health checks, alerts, routine operations |
| [docs/operations-and-cost.md](docs/operations-and-cost.md) | Free-tier limits and cost notes |
| [docs/docker-deployment.md](docs/docker-deployment.md) | Docker and Compose |
| [docs/worker-architecture.md](docs/worker-architecture.md) | `api` and `worker` process roles |
| [docs/kubernetes-deployment.md](docs/kubernetes-deployment.md) | Prepared manifests, not applied |
| [docs/scaling.md](docs/scaling.md) | Scaling paths and limits |
| [docs/performance-report.md](docs/performance-report.md) | Load-test method and results |
| [docs/openapi.json](docs/openapi.json) | Machine-readable API description |
| [docs/FINAL_PROJECT_REPORT.md](docs/FINAL_PROJECT_REPORT.md) | Project history and verification record |
| [PROJECT_TEXTBOOK.md](PROJECT_TEXTBOOK.md) | Learning guide for the project |

---

## 13. Current limitations

- Runs execute inside the API or worker process. There is no separate
  execution queue or worker pool. Long work is bounded by
  `EXECUTION_TIMEOUT_MS` (default 30 seconds).
- MongoDB Change Streams are not used.
- Webhook and schedule runs are synchronous inside the request or poller.
  Schedule intervals are fixed only (10 seconds to 24 hours). New runs are not
  triggered by database events or external message queues.
- Schedules fire only while the scheduler process is running. On a sleeping
  free Render service, missed slots are skipped.
- Webhook tokens are shown once. If you lose a token, rotate it.
- Only one API instance is supported. Rate limits are in memory, and retry and
  schedule pollers assume a single owner process.
- API key pepper rotation (multiple active pepper versions) is not implemented.
- Quotas are displayed, not enforced.
- `send_email` does not send real email.
- Compensation is best effort, not exactly-once. Review `UNCERTAIN` steps
  manually.
- The transform sandbox limits resource use but is not a hard security boundary
  against hostile code.
- Production deployment on Netlify, Render, and Atlas is an operator step. This
  workspace cannot verify a live hosted deployment.
- Docker and Kubernetes manifests are prepared and locally checked only; no
  cluster run has been verified.

---

## 14. Troubleshooting

| Symptom | Cause and fix |
| --- | --- |
| API exits at start | `MONGODB_URI` or `API_KEY_PEPPER` is missing. Set both in `backend/.env`. |
| 401 on every request | Key is wrong, expired, revoked, or from another environment. Paste the raw key again. |
| 403 on a route | The key lacks the scope, for example `workflows:write`, `dlq:write`, or `keys:read`. |
| 403 on `/admin` | The key role is `tenant_user`. Issue a `tenant_admin` or `platform_admin` key with the provisioning script. |
| 429 responses | Rate limit hit. Wait for `Retry-After` or raise the limit settings. |
| Webhook returns 404 | The workflow is not published, the trigger is not `webhook`, the token was rotated, or the workflow was deleted. |
| Schedule does not fire | Interval must be at least 10 seconds. Check that the workflow is published and the service is awake. |
| CORS error on Netlify | `CLIENT_ORIGIN` on Render must exactly match the Netlify origin. |
| Blank page on a Netlify route refresh | Add the SPA redirect rule (`/* /index.html 200`). |
| Local frontend cannot reach API | Set `VITE_API_BASE_URL=http://localhost:5000/api/v1` in `frontend/.env.local` and restart Vite. |
| `npm test` first run is slow | `mongodb-memory-server` is downloading a free MongoDB test binary once. |
| Docs page returns 404 | Docs are off in production. Set `API_DOCS_ENABLED=true` only where needed. |
| Run fails with timeout | Raise `EXECUTION_TIMEOUT_MS` or shorten the work (for example HTTP `timeoutMs`). |

For more help, see [docs/FAILURE_RECOVERY.md](docs/FAILURE_RECOVERY.md) and
[docs/OPERATIONS_RUNBOOK.md](docs/OPERATIONS_RUNBOOK.md).
