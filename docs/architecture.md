# Final Architecture

**Status:** Approved and final for Project 1 (December 15, 2026). The Week 1
database foundation, visual workflow canvas, and secure tenant API middleware
are implemented. Week 2 Tasks 1 and 2 (state-machine execution and Saga
compensation), Week 3 Tasks 1 to 3 (transformation sandbox, live WebSocket
tracing, durable retries, and DLQ), Week 4 Task 1 (role-based admin
dashboard and analytics), Week 4 Task 2 (local concurrent workflow stress
benchmarks and measurement instrumentation), and Week 4 Task 3 (Docker
containerization and prepared retry-worker deployment architecture) extend the
same architecture and are implemented. Workflow publishing, immutable versions,
Week 2 Task 3 Change Streams, event-triggered execution, and distributed
execution workers are not implemented. The final phase added production
configuration, `render.yaml`, SSRF egress protection, and release docs; live
deployment is prepared but **not performed** (no credentials/live URL). This document remains the authority
for implementation decisions; see the implementation notes at the end.

**Deployment target:** A public zero-cost demonstration deployment on MongoDB
Atlas M0 and Render Free. It is not a guaranteed always-on production service.
See Section 9 for the free-tier limits.

## 1. Design goals

- Isolate tenant data with server-enforced `tenantId` scoping, not by trusting
  client input or by creating one database per tenant.
- Use one small, free MongoDB database and a small, fixed set of collections.
- Store API keys safely. Never store or log a raw key.
- Make the browser canvas helpful, but make the server the authority for every
  saved or published workflow.
- Keep Project 1 and Week 1 small enough to test fully before execution work
  begins.
- Use only free, open-source tools and free-tier hosting. Do not add a paid
  service, paid subscription, or payment method.

## 2. System shape and modules

### Deployment shape

```mermaid
flowchart TB
    B[React + React Flow browser client] -->|HTTPS + Bearer API key| API[One Express API instance<br/>Render Free web service]
    API -->|serves API and built React files| B
    API -->|Mongoose connection<br/>tenant-scoped queries| DB[(MongoDB Atlas M0<br/>workflow_engine)]
    API -.->|not part of Project 1| E[Future execution layer]
```

The API runs as one Express instance on Render Free. It serves both the
`/api/v1` routes and the built React files. Request data is stored in MongoDB.
The rate-limit counters are kept in the API process memory. This is a single
instance design, not a horizontally scaled service.

The `identity`, `tenants`, and `workflows` modules own their routes, validation,
services, and data access. The `executions` module implements Week 2 Tasks 1
and 2 under the same tenant-isolation rules and approved single-instance,
zero-cost architecture. Change Streams and distributed workers remain outside
this implementation.

Each backend module should follow this shape when it is built:

```text
modules/<name>/
├── <name>.routes.js
├── <name>.controller.js
├── <name>.service.js
├── <name>.repository.js
├── <name>.schema.js
└── <name>.model.js
```

Not every module needs every file. A module with no database work does not need
a model or repository. Database setup belongs in `src/db/` and uses one
connection to `workflow_engine`.

## 3. Multi-tenant database isolation

### One shared database

Project 1 uses one MongoDB Atlas M0 cluster and one shared database named
`workflow_engine`. All collections live in that database.

A database per tenant was considered and rejected. Atlas M0 allows only 100
databases and 500 collections in total, and extra collections and indexes add
overhead. A shared database uses the free tier better and needs less connection
code. The trade-off is that tenant separation depends on strict application
rules, so those rules are mandatory below.

### Collections

| Collection | Purpose | Tenant-owned? | Main fields |
| --- | --- | --- | --- |
| `tenants` | Tenant records, including configured quota limits | No, global control data | `name`, unique `slug`, `status` (`active` or `suspended`), `quota` (`maxWorkflows`, `maxExecutionsPerDay`, `maxActiveExecutions`, `maxRetriesPerDay`, `maxDlqItems`), timestamps |
| `apikeys` | API-key records for authentication and server-derived admin role | Yes | `tenantId`, unique `keyId`, `prefix`, `secretHash`, `role` (`tenant_user`, `tenant_admin`, `platform_admin`), `scopes`, `expiresAt`, `revokedAt`, `lastUsedAt`, `pepperVersion`, `createdAt` |
| `workflows` | Workflow metadata and the editable draft | Yes | `tenantId`, `slug`, `name`, `draft`, `draftRevision`, `nextVersion`, `latestVersion`, `createdAt`, `updatedAt` |
| `workflowversions` | Published, immutable workflow snapshots | Yes | `tenantId`, `workflowId`, `version`, graph snapshot, `createdByKeyId`, `createdAt` |

Week 2 Tasks 1 and 2 add tenant-owned collections `workflowexecutions`,
`nodeexecutions`, `executionevents`, and `sagas`. Week 3 adds tenant-owned
`retrytasks` and `deadletterrecords`. Every tenant-owned collection has
`tenantId` and indexes that start with it. Week 4 Task 1 adds no new collection;
it stores quota limits on tenants, role on API keys, and reads tenant-scoped
analytics from existing collections. Future collections must follow the same
rule.

### Required indexes

| Collection | Index | Rule |
| --- | --- | --- |
| `tenants` | `{ slug: 1 }` | Unique |
| `apikeys` | `{ keyId: 1 }` | Unique; global lookup before the tenant is known |
| `apikeys` | `{ tenantId: 1, createdAt: -1 }` | Tenant-scoped key listing |
| `workflows` | `{ tenantId: 1, slug: 1 }` | Unique within one tenant |
| `workflows` | `{ tenantId: 1, updatedAt: -1 }` | Tenant-scoped listing |
| `workflowversions` | `{ tenantId: 1, workflowId: 1, version: 1 }` | Unique; final guard against duplicate versions |
| `workflowversions` | `{ tenantId: 1, workflowId: 1, createdAt: -1 }` | Tenant-scoped version history |
| `tenants` | `{ createdAt: 1 }` | Platform tenant pagination |
| `workflows` | `{ tenantId: 1, createdAt: -1 }` | Tenant-scoped workflow analytics |
| `workflowexecutions` | `{ tenantId: 1, status: 1, createdAt: -1 }` | Status/date analytics and platform queries through tenant-ID `$in` |
| `nodeexecutions` | `{ tenantId: 1, createdAt: -1 }` | Node failure and duration analytics |
| `retrytasks` | `{ tenantId: 1, createdAt: -1 }`, `{ tenantId: 1, status: 1, lastAttemptAt: -1 }` | Retry analytics, exhaustion, and scheduler waits |
| `deadletterrecords` | `{ tenantId: 1, createdAt: -1 }` | DLQ growth and recent DLQ analytics |

All tenant-content queries use compound indexes that begin with `tenantId`.
The only lookups without `tenantId` are global control lookups: a tenant by ID
during authentication and an API key by `keyId`. Those lookups never return
workflow content.

### Mandatory tenant-isolation rules

1. Every tenant-owned document has an immutable `tenantId`.
2. The tenant ID comes only from a verified API key. The server never takes the
   owner `tenantId` from a URL, body, query string, or `X-Tenant-Id` header.
3. Every read, update, delete, count, and aggregation on a tenant-owned
   collection includes `tenantId` from the request context in its filter.
4. Data access goes through tenant-scoped repository helpers. The tenant
   context is a required argument. There is no "all tenants" repository method
   for normal request handlers.
5. Controllers never import raw models for tenant-owned collections. This keeps
   tenant filtering in one layer.
6. A missing tenant context is an internal error, not a request for all data.
7. Input schemas reject or strip client-supplied `tenantId` fields. A supplied
   `tenantId` that conflicts with the authenticated tenant is rejected.
8. Logs include request ID, tenant ID, key ID, route, and status. They never
   include raw API keys, authorization headers, or full customer payloads.

Tenant deletion, export, or cross-tenant reporting is not part of Week 1. If
one is added later, it must be a privileged operation with its own audit and
tests. It must not weaken the normal request path.

### Tenant provisioning (Week 1, implemented as an internal script)

Implemented by `backend/scripts/provision-tenant.js`. It is not a public
endpoint.

1. An internal admin action validates the tenant name and slug. The unique slug
   index rejects duplicates.
2. Insert the tenant record in `workflow_engine.tenants` with status `active`.
   No database or collection is created for the tenant.
3. Create the first API key with Node.js `crypto`. Store only the key ID, prefix,
   and keyed hash. Return the raw key once.
4. If key creation fails, retry key creation for the same tenant. A tenant with
   no active key cannot authenticate.

Tenant creation and key issuance are privileged operations. They are not open
public endpoints. Week 1 may provide them through an internal script or
protected setup route.

### Tests that must prove isolation

- Tenant A cannot read, update, delete, save, or publish a tenant B workflow by
  knowing its ID.
- List requests return only records with the authenticated `tenantId`.
- A suspended tenant is rejected before any workflow query runs.
- A raw `tenantId` in the body, query string, or `X-Tenant-Id` header cannot
  change the owner of a document.
- A repository call without tenant context fails instead of returning all
  documents.
- An API key from tenant A never resolves to tenant B.
- Raw API keys never appear in the `apikeys` collection.

## 4. API-key authentication, tenant context, and rate limiting

### Key format and storage

```text
wfk_<keyId>_<secret>
```

- `wfk_` is a fixed public prefix for this key type.
- `keyId` is a random public identifier. It is used to find the key record.
- `secret` is at least 32 random bytes encoded as base64url.
- The full key is returned once at creation. It is never stored or logged.

The API stores only this record in `workflow_engine.apikeys`:

```text
keyId          unique lookup ID
prefix         short display prefix, for example wfk_ab12
secretHash     HMAC-SHA256(API_KEY_PEPPER, secret)
tenantId       owning tenant
role           server-derived admin role: tenant_user, tenant_admin, or platform_admin
scopes         allowed actions, for example workflows:read
expiresAt      optional expiry
revokedAt      null until revoked
lastUsedAt     updated in a throttled write, not on every request
pepperVersion  supports planned pepper rotation
createdAt      creation time
```

Key generation, hashing, and comparison use the built-in Node.js `crypto` module:

- Random bytes come from `crypto.randomBytes`.
- The stored hash is `crypto.createHmac('sha256', API_KEY_PEPPER)` over the
  secret. The pepper comes from the environment and is never stored in MongoDB.
- Comparison uses `crypto.timingSafeEqual` on equal-length buffers.
- A missing, malformed, expired, or revoked key gets the same generic failure
  response. The response does not reveal which check failed.

The secret has high entropy, so a slow password hash is not needed. The keyed
hash means a leaked database dump alone cannot confirm guesses. The raw key is
never accepted in a URL query string, because that would expose it in access
logs and browser history.

### Verification flow

```text
Authorization: Bearer wfk_<keyId>_<secret>
  -> parse the key format
  -> find the key record by keyId in workflow_engine.apikeys
  -> recompute the HMAC from the supplied secret and API_KEY_PEPPER
  -> compare hashes with timingSafeEqual
  -> reject revoked or expired keys with a generic error
  -> load the tenant by key.tenantId and require status "active"
  -> attach req.auth = { keyId, tenantId, scopes }
  -> attach req.tenant = { id: tenantId }
```

`X-Tenant-Id`, a body `tenantId`, or a query `tenantId` never selects the
tenant. If one is sent and does not match the verified tenant, the request is
rejected with a conflict error. Services read the tenant ID only from
`req.tenant.id`.

### Key lifecycle

- **Create:** return the raw key once in the response. Store only the key ID,
  prefix, and keyed hash. Audit the creation without the secret.
- **Rotate:** create a second key, keep both for a short overlap, then revoke
  the old key. Never overwrite a record with a new secret.
- **Revoke:** set `revokedAt` immediately. Revoked keys fail on the next check.
- **Scope check:** authorization compares the required scope with the key's
  stored scopes after authentication.
- **List:** show key ID, prefix, scopes, dates, and status only. There is no
  endpoint to recover a raw key.
- **Pepper rotation:** new records store `pepperVersion`. Old keys stay valid
  while the old pepper is available. Rehash on successful use, then retire the
  old pepper after the migration window.

### Rate limiting

The API uses `express-rate-limit` with its in-memory store. There is one API
instance. The approved architecture does not use Redis, a shared counter
store, or any paid rate-limit service.

Two limits are required:

1. **IP limit before authentication:** reduces key guessing and basic abuse.
   The app must trust only Render's proxy hop so it reads the real client IP.
   Do not enable broad proxy trust.
2. **Tenant limit after authentication:** keyed by the verified tenant ID and
   key ID, never by unverified request text. This stops one tenant or key from
   using the whole allowance.

Both return HTTP 429 with the JSON error shape and a `Retry-After` header.
Limits are configurable by environment. In-memory counts reset when the service
restarts, redeploys, or wakes from sleep. The counters are stored per process.
For this reason the rate limiter reduces abuse; it does not guarantee
protection against a large distributed attack.

### Middleware order

```text
request ID
helmet, CORS, strict JSON body size limit
IP rate limit
authenticate API key
load tenant context
tenant rate limit
authorize scope
validate request with Zod
route handler
not found handler
central error handler
```

Errors use one JSON shape:

```json
{
  "error": {
    "code": "FORBIDDEN",
    "message": "You do not have access to this resource.",
    "details": []
  }
}
```

Server errors never expose stack traces or database details in production.

## 5. Visual workflow canvas and DAG rules

### Data shape and graph limits

A workflow draft stores React Flow nodes, edges, and viewport data. The server
normalizes input to known fields before saving. Unknown arbitrary fields are
not stored.

```text
nodes: [{ id, type, position: { x, y }, data: { ...typed fields } }]
edges: [{ id, source, target, sourceHandle, targetHandle, label? }]
```

The server enforces these limits on every graph request:

| Limit | Maximum |
| --- | --- |
| Requests per API call | JSON body up to 256 KB |
| Nodes per graph | 100 |
| Edges per graph | 250 |
| Node label | 120 characters |
| Node configuration string | 1,000 characters |

Limits are checked by Zod before any database write. Oversized requests fail
with HTTP 413 or 422 and never reach the repository. These limits protect the
512 MB database and the small free API instance.

### Node types

| Node | Role | Publish rules |
| --- | --- | --- |
| Trigger | Single entry point | Exactly one trigger; no incoming edges; exactly one outgoing edge |
| Task | Work performed later | At least one incoming edge; exactly one outgoing edge; valid task settings |
| Condition | Branch decision | At least one incoming edge; exactly two outgoing edges, one on `true` and one on `false`; no other branch handles |
| End | Terminal point | At least one incoming edge; no outgoing edges |

Node settings are typed per node type. A task does not inherit condition fields.
Unknown node types and unknown branch handles are rejected. A condition branch
uses the fixed handles `true` and `false`.

### Validation layers

Validation is a set of pure functions over the draft. Each issue has this shape:

```json
{
  "code": "CYCLE_DETECTED",
  "message": "The workflow contains a loop.",
  "nodeIds": ["n1", "n2", "n3"],
  "edgeIds": ["e1", "e2", "e3"]
}
```

The same rules run in the browser and on the server. Browser checks give fast
feedback. Server checks are authoritative because a client can send any request
directly.

**Draft-save checks (reject the request):**

- Request shape, field types, graph size limits, and supported node types.
- Unique node IDs and unique edge IDs.
- Every edge points to an existing source node and an existing target node.
- No self-loop and no directed cycle of any length.
- No edge uses an unknown branch handle.
- A condition node has no duplicate `true` or `false` outgoing edge.

A valid draft may be incomplete. For example, it may not have an end node yet.

**Publish checks (reject publishing, but keep the valid draft):**

- Exactly one trigger node.
- At least one end node.
- Every node is reachable from the trigger.
- Every non-trigger node has at least one incoming edge.
- The trigger and every task have exactly one outgoing edge.
- End nodes have no outgoing edges.
- Each condition has exactly one `true` edge and one `false` edge.
- Required node settings are present for each node type.
- All draft-save checks still pass.

### Cycle detection

Cycle detection uses depth-first search with three node states: unvisited,
visiting, and visited. An edge to a node in the "visiting" state is a back edge
and proves a cycle. The recursion stack gives the exact cycle path to highlight
in the canvas. This covers self-loops and longer loops.

A graph with any cycle is rejected on save. It can never be stored as a draft,
published as a version, or executed later. "Loop" here means an uncontrolled
cycle in the workflow graph. Bounded iteration is not part of Project 1. If it
is ever needed, it requires a new node type with a fixed maximum count and a
new architecture decision. Cycle checks on the main graph must not be disabled.

### Saving, publishing, and versions

- A **draft** is the editable graph stored on the workflow document.
- A workflow can have only structurally valid drafts. Every draft save checks
  the graph first.
- A draft save uses the current `draftRevision` in its update filter and
  increments it. If another edit changed the draft first, the save fails with
  HTTP 409 instead of overwriting the newer work.
- Publishing requires the caller's `draftRevision` to match the current draft.
  The server re-runs all publish checks before changing any version data.
- Publishing reserves the next version number with an atomic update on the
  workflow document: filter by `_id`, `tenantId`, and matching `draftRevision`,
  then increment `nextVersion`. If the draft changed, publishing fails with
  HTTP 409.
- The server inserts the validated graph into `workflowversions` with the
  reserved version number. The unique index on
  `{ tenantId, workflowId, version }` prevents duplicate versions.
- After the insert succeeds, the workflow's `latestVersion` is updated.
- A failed insert may leave a gap in version numbers. Gaps are acceptable;
  reusing a version number is not.
- A **published version** is immutable. There are no update or delete routes
  for `workflowversions`. Repository code may only insert and read versions.
- Old versions are never overwritten. Future runs must store the exact version
  document ID they started with, so later draft edits cannot change a run.
- Version snapshots count toward the 512 MB Atlas limit. The graph limits cap
  each snapshot. If storage is full, publishing fails safely. The service must
  not delete old versions or upgrade the database without explicit approval.

### React Flow rules

- Use `@xyflow/react`, the free MIT-licensed core.
- Keep the small React Flow attribution visible. Do not set
  `proOptions.hideAttribution`.
- Do not use paid React Flow Pro examples, templates, support, or cloud
  services.
- Build custom trigger, task, condition, and end nodes with a shared node shell.
- Show validation issues beside the canvas and highlight the edges or nodes in
  a cycle path.
- Do not place API keys or other secrets in frontend environment variables.

### Frontend structure

- `features/workflows/canvas`: React Flow wrapper, controls, viewport, and
  panels.
- `features/workflows/nodes`: one component per node type with a shared shell.
- `features/workflows/edges`: custom edge styling and labels for `true` and
  `false` branches.
- `features/workflows/validation`: pure graph checks with no React dependency.
- `zustand` store: editor state for nodes, edges, selection, and validation
  results. Server data stays in API service modules.
- `services`: Axios client that adds the relative API base URL and the
  Authorization header for the current request. For the Week 1 demo, a raw API
  key may be held in memory only. Do not save raw keys in `localStorage` or
  `sessionStorage`.

The canvas is implemented under `frontend/src/features/workflows`. The Week 1
hardening sprint added undo and redo, auto-layout, JSON import and export,
structure-readiness checks, and editor tests.

## 6. Error handling and validation

- Zod schemas validate environment variables, route parameters, query strings,
  request bodies, graph limits, and node settings at the boundary.
- Services throw typed application errors with an HTTP status and a stable
  error code.
- One error handler converts those errors to the JSON error shape.
- Validation failures return HTTP 422 with field-level details. Malformed JSON
  returns HTTP 400. Oversized bodies return HTTP 413.
- Unknown routes return HTTP 404. Missing or invalid API keys return HTTP 401.
  Scope failures and tenant conflicts return HTTP 403. A stale draft revision
  or duplicate version returns HTTP 409. Rate limits return HTTP 429.
- Async route handlers use Express 5 error forwarding and must not send a
  second response after an error.
- 5xx errors are logged with request context. Secrets, raw keys, and full
  payloads are not logged.
- `GET /api/v1/health` is a shallow liveness check. `GET /api/v1/ready` pings
  MongoDB and returns HTTP 503 until the database connection is ready.

## 7. Security boundaries

| Risk | Required control |
| --- | --- |
| Cross-tenant data access | Shared database with mandatory `tenantId` filters, tenant-scoped repositories, compound indexes, and isolation integration tests |
| Stolen API key | Show the raw key once, store only a keyed hash, display only the prefix, use scopes, expiry, and immediate revocation |
| Key guessing | High-entropy secret, generic authentication errors, IP rate limit before authentication, tenant limit after authentication |
| Noisy tenant | Tenant/key rate limit, strict request body limit, graph node and edge limits, tenant-filtered list queries |
| Malicious workflow graph | Zod schemas, allowlisted node types, graph size limits, cycle rejection, server-side publish checks, no user code in node settings |
| Leaked secrets | `.env` files excluded from Git, secrets only in server environment, no secrets in frontend env, no raw keys in logs or errors |
| Common HTTP attacks | Helmet headers, restricted CORS origin, JSON body limit, no raw key in URLs |
| Raw key in the browser | Keep demo API keys in memory only. Do not use local or session storage. The Week 4 Task 1 admin dashboard is key-protected and server-authorized; it is not a public unauthenticated admin UI |
| Public MongoDB access | Use a dedicated Atlas database user with the smallest needed role. Restrict Atlas network access to the Render service's outbound IP ranges for its region. Never use the Atlas admin user in the app. Do not allow all IP addresses unless no narrower free option exists, and record that exception |
| Unapproved paid service | No payment method on free accounts, no domain purchase, no paid upgrade, no Redis, and no new external service without approval |

## 8. Scaling path and zero-cost boundary

- **Project 1:** one Express instance on Render Free, one Atlas M0 cluster, one
  shared database, and in-memory rate limits. This is the approved deployment.
- **Horizontal scaling is not part of Project 1.** Running more than one API
  instance would split the rate-limit counters across processes. A shared
  counter store, Redis, or a load balancer is not approved. Any such change
  needs a new architecture decision and may add cost.
- **Storage and throughput are shared on M0.** There is no sharding, and a
  tenant can affect other tenants by using the shared 100 operations per second
  or 512 MB. Graph limits and rate limits reduce this risk but do not remove
  it.
- **The free instance is not always on.** Render sleeps after idle time and can
  restart the service. In-memory counters and any in-process timers are lost on
  restart. Do not store durable state in process memory.
- **Week 2 execution layer (Tasks 1 and 2):** state-machine execution, bounded
  HTTP retries/timeouts, Saga compensation, and startup recovery run in the
  single Express instance and store durable state in MongoDB with `tenantId`.
  Change Streams, distributed workers, queues, and scheduled jobs are not
  implemented. Render Free has no free background workers or cron jobs. Any
  such addition needs separate approval. No paid queue, Redis, or worker is
  approved.
- **Human login is outside Project 1.** Tenant identity comes from verified API
  keys only. Week 4 Task 1 adds server-derived API-key roles for administrative
  analytics, not a human login system or a paid identity provider. A human
  login or public unauthenticated admin interface would need a separate design.

## 9. Free-tier limitations and deployment profile

### Target deployment

| Part | Free choice | Notes |
| --- | --- | --- |
| Database | MongoDB Atlas M0, one cluster | One database: `workflow_engine` |
| API and web client | Render Free web service, one instance | Express serves `/api/v1` and the built React files |
| Public URL | Render `onrender.com` subdomain | Free HTTPS certificate from Render; no custom domain |
| Rate limits | `express-rate-limit` in-memory store | No Redis or other service |
| Canvas | React Flow MIT core | Attribution stays visible; no Pro plan |
| Local development | Node.js, Vite, local MongoDB or a dev database | All tools are free |

Public-demo startup shape (static file serving is implemented in the Week 1
hardening sprint; Render deployment steps remain manual):

- Render builds the frontend and installs workspace dependencies. It starts the
  API with `node backend/src/server.js` and passes `PORT` to the process.
- Express binds on `0.0.0.0` and listens on `process.env.PORT`.
- Express serves the built files from `frontend/dist`. Non-API GET requests
  fall back to `index.html` for client-side routing. `/api/*` requests never
  fall back to the HTML file.
- The React production build uses a relative API base such as `/api/v1`, so
  browser and API share one origin. No production CORS setup is needed.
- Server secrets are set in the Render dashboard: `NODE_ENV`,
  `CLIENT_ORIGIN`, `MONGODB_URI`, `MONGODB_DB_NAME` (`workflow_engine`),
  `API_KEY_PEPPER`, and rate-limit settings. `PORT` is provided by Render.
- Only `VITE_` values reach the browser, and they must never hold secrets.
- Atlas network access is restricted to Render's published outbound IP ranges
  for the chosen region. The app uses a dedicated database user for
  `workflow_engine`, not an Atlas organization or project admin.

### Official free-tier limits

Limits checked against official documentation in December 2026. Recheck them
before deployment, because free tiers can change.

| Service | Limit | Effect on this project |
| --- | --- | --- |
| MongoDB Atlas Free cluster (M0) | 512 MB total for uncompressed data and indexes | Hard storage cap. Large graphs, unlimited versions, and large logs can fill it. |
| MongoDB Atlas Free cluster (M0) | 100 operations per second, 500 connections | Small shared throughput. Avoid extra writes per request. |
| MongoDB Atlas Free cluster (M0) | 100 databases and 500 collections total | Fits the single-database design. A database per tenant would hit this early. |
| MongoDB Atlas Free cluster (M0) | 10 GB in and 10 GB out per rolling seven days | Atlas throttles traffic above this rate. |
| MongoDB Atlas Free cluster (M0) | One free cluster per project; three-node replica set; no sharding | No sharded scale-out. Do not create extra projects to bypass limits. |
| MongoDB Atlas Free cluster (M0) | Automatically pauses after 30 days with zero connections | Export important data before long breaks. |
| MongoDB Atlas Free cluster (M0) | Free-cluster backups are a private preview and cost extra when enabled | Do not enable them. Use manual `mongodump` exports. |
| Render Free web service | 750 instance hours per workspace per month | Enough for one free web service for a full month. |
| Render Free web service | 0.1 CPU and 512 MB RAM | Small single process. Enforce graph and request size limits. |
| Render Free web service | 5 GB outbound data per month; 500 build pipeline minutes | Shared workspace limits. Without a payment method, Render suspends free services instead of billing when data runs out. |
| Render Free web service | Sleeps after 15 idle minutes; wakes in about one minute | First request after idle is slow. In-memory rate-limit counters reset. |
| Render Free web service | One instance; ephemeral filesystem; no persistent disk; no free workers or cron jobs; may restart at any time | No horizontal scaling, no durable local files, no always-on background jobs. |
| Render Free web service | Free plan does not require a credit card; Render says free instances are not for production | Use it as a free public demo. Do not add a payment method. |
| React Flow | MIT core is free; attribution removal and Pro features are tied to a paid plan | Keep the attribution visible and use only free core features. |

Official references:

- [Atlas Free Cluster Limits](https://www.mongodb.com/docs/atlas/reference/free-shared-limitations)
- [Atlas free cluster backups](https://www.mongodb.com/docs/atlas/backup/cloud-backup/free-cluster-backup)
- [Render free service limits](https://render.com/docs/free)
- [React Flow Pro options and attribution](https://reactflow.dev/api-reference/types/pro-options)

### Public free-tier demonstration vs production-grade availability

| Concern | Public free-tier demonstration (this project) | Guaranteed production-grade service (not provided) |
| --- | --- | --- |
| Availability | No uptime guarantee. Service sleeps, wakes slowly, and may restart. | Contractual uptime, monitoring, alerting, and incident support. |
| Capacity | One small API instance and one shared M0 database with hard limits. | Dedicated compute, storage headroom, and a tested scaling plan. |
| Rate limiting | In-memory per process. Counts reset on restart. | Shared counters across instances and stronger edge protection. |
| Background work | No free workers or cron jobs. Long work cannot be guaranteed. | Dedicated workers, queues, retries, and scheduled jobs. |
| Backups | Manual free exports. Data loss between exports is possible. | Automated, tested backups and a recovery plan. |
| Deployment | Single instance; restarts and cold starts are normal. | Redundant deployment, zero-downtime releases, and rollback plan. |
| Cost | Zero. No card, domain purchase, subscription, or paid API. | Requires paid services or infrastructure. |

A public link on Render makes the project easy to demonstrate. It does not make
the free tier equal to an always-on production platform. The project must label
it as a demonstration deployment.

### Operational rules for zero cost

- Use the free `onrender.com` HTTPS address. Do not buy or connect a domain.
- Do not add a payment method to Render or Atlas. Without a payment method,
  overage at Render suspends free services instead of creating a bill. Atlas M0
  is a hard storage cap.
- Do not enable paid free-cluster backups, paid Atlas tiers, Render workers, or
  paid Key Value services.
- Do not add Redis, a paid queue, a paid identity provider, email APIs, AI APIs,
  or other paid integrations.
- Use `mongodump` and `mongorestore` for manual local backups. Keep exports out
  of Git and handle them as sensitive tenant data.
- Use Render logs and the limited Atlas metrics for basic checks. Do not add a
  paid logging or monitoring service.
- If a limit is reached, reduce usage or fail safely. Do not upgrade the plan
  automatically. Any service that could create a cost needs explicit approval.

## 10. Approved final architecture decisions

The earlier five decisions are finalized in items 1 to 5. Items 6 and 7 were
added during the zero-cost and security review. These decisions replace all
earlier proposals in this document.

1. **Database:** Use one MongoDB Atlas M0 cluster and one shared database named
   `workflow_engine`. Use `tenantId` logical isolation for every tenant-owned
   document. Every tenant-specific query must enforce tenant filtering. Use
   compound indexes that start with `tenantId`.
2. **Authentication:** Use cryptographically secure API keys. Use Node.js
   `crypto` for key generation and hashing. Never store raw API keys in MongoDB.
   Resolve tenant identity only from verified API keys.
3. **Rate limiting:** Use `express-rate-limit` with an in-memory store. Keep a
   single API instance. Do not introduce Redis or paid services.
4. **Workflow canvas:** Use the free MIT React Flow core. Keep React Flow
   attribution visible. Implement trigger, task, condition, and end nodes.
   Reject all graph cycles. Implement `true`/`false` conditional branches.
5. **Version management:** Allow structurally valid workflow drafts. Perform
   complete validation before publishing. Published workflow versions must be
   immutable. Use atomic version numbering and appropriate unique indexes.
6. **Zero-cost hosting:** Use MongoDB Atlas M0 and a Render Free web service. One
   Express instance serves the React production build. Use free HTTPS provided
   by Render. No paid domains, subscriptions, APIs, databases, or
   infrastructure.
7. **Security:** Never trust `X-Tenant-Id` alone. Never expose raw API keys.
   Enforce graph size limits and request validation. Test tenant isolation. Do
   not expose MongoDB publicly without appropriate network restrictions.

## 11. Week 1 implementation order

Project 1 uses this order. Do not start a task until the previous task passes
its checks. Do not start Week 2 execution work.

1. Replace the reserved split database folders with one database module for
   `workflow_engine`. Add models, indexes, tenant-scoped repositories, and
   isolation tests.
2. Add API-key creation and verification with Node.js `crypto`, tenant context
   middleware, request validation, and the two in-memory rate limits.
3. Add workflow draft schemas, graph size limits, cycle detection, publish
   validation, atomic version numbering, immutable version records, and tests.
4. Add the React Flow canvas with the four node types, conditional edges,
   validation feedback, cycle highlighting, and visible attribution.
5. Add integration tests across tenant isolation, API keys, rate limits, and
   version publishing. Then prepare the single-service zero-cost Render
   deployment without adding paid services.

Week 1 implementation through the secure tenant API middleware, workflow
canvas, and hardening sprint is complete. Week 2 Tasks 1 and 2 add state-machine
execution and Saga compensation while preserving every decision in this
document. Publishing, immutable `workflowversions`, Week 2 Task 3 Change
Streams, distributed workers, and deployment automation remain unimplemented.

## 12. Week 2 Tasks 1 and 2 implementation note

- Execution, node, state transition, and Saga data live in one shared
  `workflow_engine` database. Tenant-owned documents carry immutable
  `tenantId`, and every tenant-owned index begins with `tenantId`.
- Tenant identity still comes only from a verified API key. New scopes are
  `executions:read` and `executions:write`; existing default key scopes stay
  unchanged.
- Executions use an immutable snapshot of the current validated saved draft,
  because publishing and `workflowversions` are not implemented. They record a
  `draft:<draftRevision>` reference and snapshot hash instead of pretending to
  be a published version.
- The state machine rejects invalid transitions and uses atomic MongoDB updates
  filtered by `tenantId`, `executionId`, and current status. State transitions
  are recorded in `executionevents`.
- HTTP tasks and compensation use explicit validated configuration and
  idempotency keys. Response bodies and headers are never persisted or logged.
- Saga compensation is best-effort business rollback in reverse completion
  order, not a distributed transaction. There is no exactly-once claim.
- Startup recovery claims each active execution with an atomic tenant-scoped
  update and persisted claim metadata. Uncertain external outcomes are stored
  explicitly as `UNCERTAIN` with `EXTERNAL_OUTCOME_UNKNOWN` and are never
  repeated automatically. Recovery resumes compensation only for persisted safe
  states (`PENDING` or recorded `FAILED`) with the existing idempotency keys.
  Safe resume still depends on the external receiver honoring `Idempotency-Key`.
  Recovery errors are sanitized and stored in recovery metadata.
- MongoDB Change Streams (Week 2 Task 3), distributed workers, queues, and paid
  services are not implemented. No Redis is added.

Week 2 Tasks 1 and 2 stop here. Do not start Week 2 Task 3 or later work without
review and approval.

## 13. Week 3 Task 1 implementation note

- User-defined transformation scripts run through `backend/src/modules/sandbox`.
- The sandbox uses Node.js Worker Threads with restricted vm contexts, no
  process, filesystem, network, module, or secret access in the script context,
  bounded input/output, CPU timeout termination, memory limits, and a concurrent
  worker cap.
- `transform_data` remains backward compatible. A missing `script` keeps the
  Week 2 metadata-only behavior. A `script` runs through the sandbox and stores
  `{ transformed: true, result, durationMs }` as node output.
- The sandbox is thread isolation, not a complete hostile-code security
  boundary. It does not add paid infrastructure, queues, or workers beyond the
  single API process.

## 14. Week 3 Task 2 implementation note

- Live execution tracing uses the `ws` WebSocket library attached to the
  existing Express HTTP server at `/api/v1/ws/executions`. No separate service,
  queue, Redis, or paid infrastructure is added.
- Browser WebSocket connections authenticate with a short-lived, single-use
  ticket from `POST /api/v1/executions/:executionId/trace-ticket`. The ticket is
  issued only after the normal Bearer key verification, `executions:read` scope
  check, and tenant-scoped execution ownership check. It is sent in the
  `Sec-WebSocket-Protocol` header as `wf-ticket.<ticket>`, never as a raw API
  key or query-string credential.
- Every `SUBSCRIBE` verifies the scopes and tenant ownership again. Events are
  indexed by verified tenant and execution, so no broadcast crosses tenants or
  unrelated executions.
- One in-process publisher (`backend/src/modules/tracing/`) is called after
  durable execution, node, history, and Saga writes. Event envelopes use
  protocol `v1` and allow-listed safe fields only. MongoDB remains the source
  of truth; delivery is best effort and not guaranteed.
- The React editor includes an Execution trace panel and canvas node states for
  pending, running, completed, failed, skipped, and compensating. The client
  reconnects with a new ticket, re-subscribes, reconciles durable REST history,
  and deduplicates events by `eventId`. Sockets and subscriptions are cleaned
  up when the user stops tracing or leaves the page.
- The server enforces payload size, client message rate, connection and
  subscription limits, heartbeats, dead-connection termination, and a bounded
  outbound queue per connection. Full protocol details are in
  `docs/websocket-protocol.md`.
- Tickets, limits, and the publisher are in process memory for the single API
  instance. Multi-instance fan-out, Change Streams, persistent WebSocket event
  streams, and immediate socket closure on key revocation are not implemented.
  The synchronous `POST /executions` endpoint still runs the full workflow
  before returning; fast executions can finish before a live subscription
  arrives, and the snapshot plus durable REST reconcile show the final state.

## 15. Week 3 Task 3 implementation note

- Retry handling is one policy-driven path in the existing execution engine.
  `backend/src/modules/execution/retry.policy.js` validates per-task policies
  with hard bounds, classifies failures, parses and clamps HTTP `Retry-After`,
  and computes exponential backoff with optional jitter and a total duration
  budget. Legacy `maxRetries` and `retryBackoffMs` map into this policy. The
  previous inline HTTP retry loop was removed from `http-task.js`, which now
  performs one attempt and returns safe attempt metadata.
- Durable retry state lives in `retrytasks` (tenant-leading indexes, atomic
  `findOneAndUpdate` claims, claim expiry, attempt history, policy snapshot,
  sanitized errors). `backend/src/modules/reliability/retry.scheduler.js` is a
  bounded MongoDB polling scheduler, not a distributed queue. It starts with
  the API server, stops on shutdown, processes active tenants separately, and
  uses `RETRY_SCHEDULER_POLL_INTERVAL_MS`, `RETRY_SCHEDULER_BATCH_SIZE`, and
  `RETRY_CLAIM_TTL_MS`.
- A scheduled retry pauses the execution as `WAITING` and keeps the Saga step
  running; no compensation occurs while a valid retry is pending. The engine
  resumes from the failed node after a claim. Startup recovery does not fail a
  retryable `WAITING` execution with an active retry record; the scheduler owns
  it. Cancellation cancels pending retry records. Expired claims become
  `UNCERTAIN` (`EXTERNAL_OUTCOME_UNKNOWN`), move to the DLQ, and follow the
  existing failure and compensation path without repeating the call.
- Exhausted or permanent failures create tenant-scoped `deadletterrecords` with
  safe error summaries, attempt history, original policy, status, and
  resolution metadata. No raw external responses, headers, bodies, URLs, or
  secrets are stored. `backend/src/modules/reliability/dead-letter.*` exposes
  `dlq:read` and `dlq:write` routes under `/api/v1/dlq`. Replay re-validates the
  saved draft and snapshot, uses execution idempotency key `dlq:<dlqId>`, reuses
  the original execution's HTTP `Idempotency-Key` scope, and runs through the
  normal engine and Saga. Uncertain outcomes require explicit confirmation.
- Retry and DLQ transitions publish the existing v1 WebSocket trace events
  after durable writes. The React editor adds a small Dead-letter panel and
  live retry/DLQ state. Full policy, classification, scheduling, replay, and
  limitation details are in `docs/retries-and-dlq.md`.
- Limitations: the scheduler is single-instance polling with no multi-instance
  fan-out, priority queue, exact-time scheduling, or production distributed
  queue guarantees. The synchronous start API can leave a retry to the
  background scheduler after returning `WAITING`. Replay safety for external
  effects depends on the external service honoring `Idempotency-Key`. No Redis
  or Change Streams is added. Week 4 Task 1 is covered in Section 16, Week 4
  Task 2 in Section 17, and Week 4 Task 3 in Section 18; final production
  deployment work is not added.

## 16. Week 4 Task 1 implementation note

- **RBAC:** `backend/src/modules/admin/rbac.js` defines explicit roles
  `tenant_user`, `tenant_admin`, and `platform_admin`, and permissions
  `analytics:tenant:read` and `analytics:platform:read`. API-key records store
  the role; missing roles resolve to `tenant_user`. Permissions are derived on
  the server after key verification. Public `/api/v1/api-keys` creation and
  rotation schemas reject `role`; privileged roles are issued only through the
  internal provisioning script with `--role` or internal
  `createKey(context, input, { role })`. Rotation preserves an existing role.
- **Quotas:** tenants store a validated `quota` subdocument with safe defaults
  `maxWorkflows: 100`, `maxExecutionsPerDay: 1000`, `maxActiveExecutions: 20`,
  `maxRetriesPerDay: 5000`, and `maxDlqItems: 500`. Usage is computed from real
  tenant-scoped counts. Quotas are displayed, not enforced, in Task 1.
- **Analytics endpoints:** `GET /api/v1/admin/me`,
  `GET /api/v1/admin/dashboard/overview`,
  `GET /api/v1/admin/dashboard/failures`,
  `GET /api/v1/admin/platform/overview`, and
  `GET /api/v1/admin/platform/tenants`. Tenant routes require a verified tenant
  context and `analytics:tenant:read`. Platform routes require the
  `platform_admin` role and `analytics:platform:read` in middleware, service,
  and repository. Strict query schemas validate all parameters.
- **Bounds and indexes:** all ranges are UTC, default to 7 days, and are capped
  at 31 days; hourly buckets are capped at 7 days. Platform overview returns
  `workflowsTotal: null` to avoid an unbounded platform workflow scan and relies
  on paginated tenant rows for per-tenant workflow counts. Breakdowns and
  recent lists are bounded or paginated. All analytics indexes on tenant-owned
  collections begin with `tenantId`; platform analytics resolve tenant IDs and
  filter with `tenantId: { $in: ids }` so they use those same indexes without
  adding non-tenant-leading indexes.
- **Latency and failures:** summaries include execution and node average,
  median, and p95 duration, actual retry delay, scheduler waiting, retry
  exhaustion, compensation failures, DLQ growth, heatmap buckets, categories,
  error codes, workflow failures, and node failures. Summary percentiles use
  exact bounded rank aggregation; time-series p95 uses MongoDB `$percentile`.
  No separate worker pool exists, so worker utilization is not invented and
  metrics are labelled execution-processing latency. Failure/DLQ rows are
  sanitized and bounded; no raw input, output, snapshot, header, or secret is
  returned.
- **Frontend:** `/admin` and `/admin/dashboard` render the responsive dashboard
  with in-memory API-key control, tenant-aware view switching, UTC range
  filters, summary cards, quota bars/table, failure heatmap and breakdowns,
  latency cards/SVG chart, paginated recent failures, DLQ table, and loading,
  empty, forbidden, and error states.
- **Limitations:** quotas are not enforced; no worker pool metrics exist;
  platform queries are cross-tenant by design and require platform-admin
  permission; Week 4 Task 2 is covered in Section 17 and Week 4 Task 3 in
  Section 18; final production deployment is not started.

## 17. Week 4 Task 2 implementation note

- **Load harness:** `load-tests/` contains the k6 script
  (`load-tests/k6/workflow-load.js`), a Node.js companion runner
  (`load-tests/run-profile.mjs`, `load-tests/run-suite.mjs`), workflow builders
  and isolated seeding (`load-tests/lib/workflows.mjs`), a safe local mock
  external server (`load-tests/lib/mock-external.mjs`), 14 bounded profiles
  (`load-tests/lib/profiles.mjs`), process/runtime-metrics helpers
  (`load-tests/lib/runtime.mjs`), persisted-state analysis
  (`load-tests/lib/analysis.mjs`), a WebSocket scenario
  (`load-tests/lib/websocket-scenario.mjs`), and a restart-recovery scenario
  (`load-tests/lib/recovery-scenario.mjs`).
- **Isolation and safety:** the runner refuses non-local MongoDB URIs and
  databases not named `workflow_engine_loadtest_*`; each run starts an
  ephemeral `mongodb-memory-server`, seeds only that database, uses temporary
  API keys and load-test rate limits for the spawned API process, runs bounded
  profiles, monitors memory/RSS with a safety stop, and deletes temporary
  manifests, keys, and logs. No real credentials or paid services are used.
- **Measurement:** `backend/src/observability/runtime-metrics.js` is enabled only
  when `LOAD_TEST_METRICS_FILE` is set. It records event-loop delay, CPU and
  memory, MongoDB command latency via command monitoring, connection-pool events,
  sandbox worker/rejection counters, and WebSocket connection/subscription
  gauges. `MONGODB_MAX_POOL_SIZE` (default 10) and
  `EXECUTION_AUTO_DRIVE_RETRIES` (default true) are env-gated configuration
  with defaults that preserve existing behavior.
- **Configuration fix:** `backend/src/modules/execution/node-executor.registry.js`
  now passes the configured `SANDBOX_*` limits into the sandbox manager. Before
  this fix the variables were parsed but ignored and the sandbox always used 2
  workers. Defaults remain unchanged.
- **Measured results:** final local JSON reports are in
  `load-tests/reports/local/` and the full analysis is in
  `docs/performance-report.md`. The `p1000` profile demonstrated 1,000
  concurrent executing pipelines locally with 100% expected outcomes; more
  than 1,000 was not tested. A pool-size experiment (pool 50 on an earlier
  2 vCPU / 4 GiB host) degraded latency and throughput and was not adopted;
  pool 10 remains the default. No Redis, paid queue, paid database, or paid
  infrastructure was added, and no architecture change was made.
- **Limitations:** all results are local, from an ephemeral standalone MongoDB
  sharing a 4 vCPU / 8 GiB VM with k6; no production deployment load test was
  run. Change Streams are not implemented, so Change Stream lag is N/A.
  Measurement instrumentation adds test-only overhead in load runs. The
  synchronous single-process execution model, sequential retry scheduler, and
  sandbox worker limit/rejection   behavior are the measured limits; no
  distributed workers or queues were added.

## 18. Week 4 Task 3 implementation note

- **Process roles:** `PROCESS_ROLE` (default `all`) selects `all` (existing
  single process), `api` (HTTP API, static frontend, WebSocket tracing, and
  synchronous execution; startup recovery; no retry scheduler), or `worker`
  (bounded durable retry/DLQ scheduler with internal `/health` and `/ready` on
  `WORKER_HEALTH_PORT`, no HTTP API, WebSocket, or startup recovery).
  `EXECUTION_AUTO_DRIVE_RETRIES=false` on the API gives retry ownership to the
  worker group in split deployments.
- **Worker group safety:** existing tenant-scoped `RetryTask` atomic claims,
  claim expiry (`RETRY_CLAIM_TTL_MS`), expired-claim `UNCERTAIN`/DLQ handling,
  and graceful stop tests are reused. `WORKER_CONCURRENCY` bounds parallel tenant
  processing per worker; each tenant remains sequential. The API must remain one
  replica because startup recovery assumes it owns live synchronous executions
  and WebSocket tickets/rate limits/trace hub are in-memory per process.
- **Containerization:** the root `Dockerfile` uses a multi-stage build (React
  Vite build, backend production-only `npm ci --omit=dev`, minimal runtime
  `node:24.22.1-bookworm-slim`), runs as the non-root `node` user (uid 1000),
  uses `STOPSIGNAL SIGTERM`, a Node built-in healthcheck script, and copies no
  `.env` or secrets. `docker-compose.yml` defines local `mongo`, `api`
  (`PROCESS_ROLE=api`), and `worker` (`PROCESS_ROLE=worker`) services with
  read-only root filesystems, dropped capabilities, tmpfs `/tmp`, and resource
  limits.
- **Kubernetes preparation:** `deploy/k8s/` contains API Deployment (replicas 1,
  `Recreate`), worker Deployment (configurable replicas), Service, ConfigMap,
  Secret references, probes, resource requests/limits, non-root read-only
  security contexts, Ingress with TLS termination, optional worker HPA, and
  NetworkPolicy. Docker is not installed and no Kubernetes cluster/kubectl is
  available in this task environment, so images were not built, Compose was not
  started, and manifests/HPA were not applied or verified. AWS ECS was not used
  because it can create charges; no paid infrastructure was added.
- **Limitations:** the worker group owns durable retry/DLQ scheduling only, not
  new synchronous executions. In split mode, live WebSocket trace events emitted
  by workers are not bridged to API subscribers because the trace hub is
  in-memory per process; durable state remains in MongoDB. Change Streams are not
  implemented, so there is no Change Stream listener. No separate execution
  worker queue/lease system, multi-API coordination, Redis, or paid queue was
  added. Full details are in `docs/docker-deployment.md`,
  `docs/worker-architecture.md`, `docs/kubernetes-deployment.md`,
  `docs/environment-configuration.md`, `docs/scaling.md`, and
  `docs/operations-and-cost.md`.
