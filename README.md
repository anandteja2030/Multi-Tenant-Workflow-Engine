# Multi-Tenant Distributed Workflow & Saga Orchestration Engine

Project 1 of the enterprise web development assignment. The target product is a
multi-tenant workflow automation platform with a visual workflow builder and a
fault-tolerant execution layer.

**Current status: Week 1 Task 3 complete.** The repository has the
tenant-isolated MongoDB foundation, the visual DAG workflow canvas, and secure
tenant API middleware. The API now uses cryptographically secure API keys with
hashed storage, verified tenant context routing, scope checks, and in-memory
rate limits. Workflow publishing and the execution engine are not implemented
yet. Week 2 is not started.

## Final architecture

The approved design is in [docs/architecture.md](docs/architecture.md). The
short version:

- **One database:** one MongoDB Atlas M0 cluster and one database named
  `workflow_engine`. There is no database per tenant.
- **Tenant isolation:** every tenant-owned document has `tenantId`. The tenant
  ID comes only from a verified server-side tenant context. Every scoped query
  includes it in the filter.
- **API keys (Week 1 Task 3):** random high-entropy keys hashed with Node.js
  `crypto` HMAC-SHA256. Raw keys are shown once and never stored in MongoDB.
- **Rate limits (Week 1 Task 3):** `express-rate-limit` with an in-memory store
  for one API instance. No Redis and no paid services.
- **Canvas (Week 1 Task 2):** free MIT React Flow core with visible
  attribution, trigger/task/condition/end nodes, `true`/`false` branches, and
  cycle rejection.
- **Hosting:** one Render Free web service serving the API and the React
  production build. Public demonstration only; no paid domain or upgrade.

### Database model

```text
workflow_engine
├── tenants                  # global control records (no tenantId)
├── workflows                # tenant-owned; tenantId is required and immutable
├── apikeys                  # tenant-owned API-key records (hash only)
└── workflowversions         # reserved for a later Week 1 task
```

Workflow indexes:

- `{ tenantId: 1, slug: 1 }`, unique
- `{ tenantId: 1, updatedAt: -1 }`

API key indexes:

- `{ keyId: 1 }`, unique (global lookup before the tenant is known)
- `{ tenantId: 1, createdAt: -1 }` (tenant-scoped key listing)

Tenant index:

- `{ slug: 1 }`, unique

## Repository structure

```text
.
├── backend/
│   ├── src/
│   │   ├── config/
│   │   │   ├── env.js                   # environment validation
│   │   │   └── logger.js
│   │   ├── db/
│   │   │   ├── connection.js            # one Mongoose connection to workflow_engine
│   │   │   ├── models.js                # models bound to that connection
│   │   │   ├── repository-utils.js      # field, ID, and error helpers
│   │   │   ├── tenant-context.js        # verified tenant context boundary
│   │   │   └── tenant-scoped-repository.js
│   │   ├── middleware/
│   │   │   ├── auth.middleware.js        # bearer auth, tenant guard, scopes
│   │   │   └── rate-limit.middleware.js  # IP and tenant in-memory limits
│   │   ├── modules/
│   │   │   ├── identity/
│   │   │   │   ├── api-key.controller.js
│   │   │   │   ├── api-key.crypto.js
│   │   │   │   ├── api-key.model.js
│   │   │   │   ├── api-key.repository.js
│   │   │   │   ├── api-key.routes.js
│   │   │   │   ├── api-key.schema.js
│   │   │   │   ├── api-key.service.js
│   │   │   │   └── identity.constants.js
│   │   │   ├── tenants/
│   │   │   │   ├── tenant.model.js
│   │   │   │   └── tenant.repository.js
│   │   │   ├── workflows/
│   │   │   │   ├── graph.constants.js
│   │   │   │   ├── graph-validation.js
│   │   │   │   ├── workflow.controller.js
│   │   │   │   ├── workflow.model.js
│   │   │   │   ├── workflow.repository.js
│   │   │   │   ├── workflow.routes.js
│   │   │   │   ├── workflow.schema.js
│   │   │   │   └── workflow.service.js
│   │   │   └── executions/              # reserved; engine not started
│   │   ├── routes/
│   │   │   └── health.routes.js         # GET /api/v1/health
│   │   ├── shared/
│   │   │   ├── errors/index.js          # typed application errors
│   │   │   └── validation/              # reserved
│   │   ├── app.js                       # Express app
│   │   └── server.js                    # connects database, starts API, shuts down
│   ├── scripts/
│   │   └── provision-tenant.js          # internal tenant and key setup
│   ├── tests/
│   │   ├── integration/api-key-auth.test.js
│   │   ├── integration/tenant-isolation.test.js
│   │   ├── integration/workflow-draft.test.js
│   │   ├── unit/api-key-crypto.test.js
│   │   ├── unit/database-foundation.test.js
│   │   └── unit/workflow-graph-validation.test.js
│   ├── .env.example
│   └── package.json
├── frontend/
│   ├── src/
│   │   ├── features/workflows/
│   │   │   ├── canvas/                  # editor, palette, config, store, toolbar
│   │   │   ├── edges/                   # custom edge with true/false labels
│   │   │   ├── nodes/                   # trigger, task, condition, end nodes
│   │   │   └── validation/              # pure graph checks
│   │   ├── pages/WorkflowEditorPage.jsx
│   │   ├── services/                    # Axios API client and workflow API
│   │   └── styles/workflow-editor.css
│   └── package.json
├── docs/architecture.md                 # approved final architecture
├── package.json                         # npm workspaces and root scripts
└── README.md
```

## Week 1 Task 1 database foundation

### Connection

`backend/src/db/connection.js` opens one Mongoose connection. It reads
`MONGODB_URI` and `MONGODB_DB_NAME` from the environment. `MONGODB_DB_NAME`
defaults to `workflow_engine`.

- `connectDatabase()` connects, compiles the models on that connection, and
  builds their indexes.
- The connection pool is capped at 10 connections to stay well below the Atlas
  M0 limit.
- `getDatabase()` throws if the database is not connected.
- The API server connects before it starts listening and closes the connection
  during shutdown.
- Connection strings and credentials are never logged.

### Verified tenant context

`createVerifiedTenantContext(tenantId)` is the only way to create a trusted
tenant context. It validates the tenant ID and returns a frozen object. The
context is registered in a private `WeakSet`.

`requireTenantContext(context)` accepts only contexts created by that factory.
Missing values, `null`, plain objects such as `{ tenantId: "..." }`, and
ordinary objects copied from a request are rejected with
`MissingTenantContextError` before any database operation runs.

The API-key authentication middleware in Task 3 calls the factory only after
the key hash is verified and the owning tenant is active. Routes and
controllers never build a context from a header, query string, or body field;
the verified context is the only value the workflow services accept.

### Tenant-scoped repository

`createTenantScopedRepository()` provides reusable methods for tenant-owned
collections:

- `create(context, data)`
- `findById(context, id)`
- `findMany(context, options)`
- `updateById(context, id, updates)`
- `deleteById(context, id)`

Each method requires the verified context as its first argument. The context
tenant ID is always added to the Mongo filter. A missing tenant ID in a filter
is not possible through this API.

Additional rules:

- A new document always gets its `tenantId` from the verified context.
- A supplied `tenantId` that does not match the context throws
  `TenantIsolationError`.
- `tenantId` is not a writable field in create or update allowlists.
- The workflow schema also marks `tenantId` as immutable.
- `findMany` accepts only safe pagination and sort options. It does not accept
  a raw Mongo filter.
- Reads, updates, and deletes for another tenant return `null` and do not
  reveal whether the record exists.
- List page size is capped at 100.

### Tenant and workflow models

The `Tenant` model stores `name`, a unique lowercase `slug`, and `status`
(`active` or `suspended`). Timestamps are automatic. The schema validates name
length, slug format, and status values. Duplicate slugs become
`ConflictError`.

The `Workflow` model stores:

- `tenantId` — required, indexed through compound indexes, immutable
- `name`, `slug` — validated; slug is unique inside one tenant
- `draft` — nodes, edges, and viewport, with empty defaults
- `draftRevision` — starts at 0
- `nextVersion` — starts at 0
- `latestVersion` — `null` until a version is published
- `createdAt`, `updatedAt`

`createWorkflowRepository(models)` allows create fields `name`, `slug`, and an
initial `draft`. Generic updates allow only `name` and `slug`. Revision-aware
draft saves, full graph validation, and publishing are added in a later Week 1
task and are not implemented here.

### Errors

Typed errors live in `backend/src/shared/errors/index.js`. Mongo validation,
cast, and duplicate-key errors are converted to application errors by the
repository helpers.

| Error | Status | Code |
| --- | --- | --- |
| `ValidationError` | 422 | `VALIDATION_ERROR` |
| `UnauthorizedError` | 401 | `UNAUTHENTICATED` |
| `ForbiddenError` | 403 | `FORBIDDEN` |
| `NotFoundError` | 404 | `NOT_FOUND` |
| `ConflictError` | 409 | `CONFLICT` |
| `TenantIsolationError` | 403 | `TENANT_ISOLATION_VIOLATION` |
| `MissingTenantContextError` | 500 | `TENANT_CONTEXT_REQUIRED` |
| `AuthenticationConfigurationError` | 500 | `AUTH_CONFIGURATION_ERROR` |
| `DatabaseConfigurationError` | 500 | `DATABASE_CONFIGURATION_ERROR` |
| `DatabaseConnectionError` | 503 | `DATABASE_CONNECTION_ERROR` |
| `DatabaseNotConnectedError` | 503 | `DATABASE_NOT_CONNECTED` |

## Week 1 Task 2 visual DAG workflow canvas

Open the editor at `/workflows/editor` (the home page has an
"Open workflow editor" link). An existing draft opens at
`/workflows/:workflowId/edit`. The editor has a left node palette, a central
React Flow canvas, a right configuration panel, a validation panel, and
`Validate Workflow` and `Save Draft` buttons.

### Canvas features

- Four custom node types: Trigger, Task, Condition, and End, built on a shared
  node shell.
- Drag and drop from the palette onto the canvas, or click a palette card to
  add a node.
- Connects through node handles. Condition nodes have two output handles:
  `true` (green) and `false` (red). Branch edges and labels use the same
  colors.
- Invalid connections are rejected before they reach the graph: self-loops,
  cycles, duplicated condition branches, wrong handles, incoming edges to a
  trigger, outgoing edges from an end node, and the edge limit.
- The React Flow attribution stays visible. No Pro features or paid packages
  are used.
- Responsive layout: three columns on desktop and stacked panels on small
  screens.

### Validation and limits

The browser and the server run the same draft-save checks:

- Request shape, known node types, typed node data, and required fields:
  Trigger label and event, Task label and action, Condition label and
  expression, End label.
- Unique node IDs and edge IDs, existing edge endpoints, no self-loop, no
  directed cycle of any length (depth-first search with unvisited, visiting,
  and visited states), known branch handles, and no duplicate `true` or
  `false` branch.
- Limits: 100 nodes and 250 edges by default. The server limits are
  configurable with `WORKFLOW_MAX_NODES` and `WORKFLOW_MAX_EDGES`.
- Request bodies are capped at 256 KB. Node labels are capped at 120
  characters and configuration strings at 1,000 characters.

Cycle paths and other issues are shown in the validation panel, and cycle
nodes and edges are highlighted on the canvas.

### Draft saving

The server normalizes the draft to known fields and enforces the graph checks
before any write. A draft save uses the current `draftRevision` in its update
filter and increments it; a stale revision returns HTTP 409 instead of
overwriting newer work.

| Route | Effect |
| --- | --- |
| `GET /api/v1/workflows` | List workflows for the verified tenant |
| `POST /api/v1/workflows` | Create a workflow with an optional initial draft |
| `GET /api/v1/workflows/:workflowId` | Read one workflow draft for the verified tenant |
| `PUT /api/v1/workflows/:workflowId/draft` | Save a validated draft with `draftRevision` |

All workflow routes read the tenant only from the verified tenant context.
`X-Tenant-Id`, body `tenantId`, and query `tenantId` never select a tenant.
The routes require a valid API key and the matching scope; see the next
section.

## Week 1 Task 3 secure tenant API middleware

### API key management

API keys use this format:

```text
wfk_<keyId>_<secret>
```

- The key ID is 12 random bytes as lowercase hex. It is the public lookup ID.
- The secret is 32 random bytes (256 bits) encoded as base64url.
- Node.js `crypto.randomBytes` generates both parts.
- The stored hash is `HMAC-SHA256(API_KEY_PEPPER, secret)`. The pepper stays in
the server environment and is never stored in MongoDB.
- Verification recomputes the HMAC and compares with `crypto.timingSafeEqual`
  on equal-length buffers.
- The raw key is returned once in the create response. The `apikeys` collection
  stores only `tenantId`, `keyId`, a short `prefix`, `secretHash`, `scopes`,
  `expiresAt`, `revokedAt`, `lastUsedAt`, `pepperVersion`, and timestamps. A
  raw key is never stored or logged. `secretHash` is hidden from normal queries.
- A missing, malformed, expired, revoked, or suspended-tenant key returns the
  same generic `401 UNAUTHENTICATED` response: `Authentication failed.`

Scopes:

- `workflows:read` — list and read workflow drafts.
- `workflows:write` — create workflows and save drafts.
- `keys:read` — list and identify API keys for the tenant.
- `keys:write` — create and revoke API keys for the tenant.
- New keys get `workflows:read` and `workflows:write` by default. The internal
  provisioning script grants all scopes unless `--scopes` is given.

Key lifecycle endpoints (all require authentication and stay inside the
verified tenant):

| Route | Scope | Effect |
| --- | --- | --- |
| `GET /api/v1/api-keys` | `keys:read` | List key metadata and status; never shows the raw key or hash |
| `POST /api/v1/api-keys` | `keys:write` | Create a key; returns `apiKey` once in this response only |
| `GET /api/v1/api-keys/:keyId` | `keys:read` | Identify a key and show active, expired, or revoked status |
| `POST /api/v1/api-keys/:keyId/revoke` | `keys:write` | Revoke a key immediately; repeat calls keep the first revocation time |

### Provisioning the first key

Tenant and key issuance are privileged operations, not open public endpoints.
Use the internal script with `API_KEY_PEPPER` and `MONGODB_URI` set:

```bash
cd backend
API_KEY_PEPPER="a-long-random-secret-of-at-least-32-characters" \
MONGODB_URI="mongodb://127.0.0.1:27017" \
node scripts/provision-tenant.js --name "Demo tenant" --slug demo-tenant
```

Or with the workspace script:

```bash
npm run provision --workspace backend -- --name "Demo tenant" --slug demo-tenant
```

Optional flags: `--scopes workflows:read,workflows:write` and
`--expires-at 2027-01-01T00:00:00.000Z`. The script prints the tenant ID and key
metadata, then prints the raw key once to stdout. Save it immediately; it
cannot be recovered later.

### Authentication and example requests

The API accepts the key only in the `Authorization: Bearer` header. It is never
accepted in a URL query string. Use the demo key in memory only on the client;
do not put it in `localStorage`, `sessionStorage`, or frontend env files.

```bash
# List workflows for the authenticated tenant
curl -s http://localhost:5000/api/v1/workflows \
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
# Save a draft with the current draftRevision
curl -s -X PUT http://localhost:5000/api/v1/workflows/<workflowId>/draft \
  -H "Authorization: Bearer $API_KEY" \
  -H "Content-Type: application/json" \
  -d '{"draftRevision": 0, "draft": {"nodes": [], "edges": [], "viewport": null}}'
```

```bash
# Create a read-only key for the same tenant (requires keys:write)
curl -s -X POST http://localhost:5000/api/v1/api-keys \
  -H "Authorization: Bearer $ADMIN_KEY" \
  -H "Content-Type: application/json" \
  -d '{"scopes": ["workflows:read"]}'

# Identify and revoke a key
curl -s http://localhost:5000/api/v1/api-keys/<keyId> \
  -H "Authorization: Bearer $ADMIN_KEY"
curl -s -X POST http://localhost:5000/api/v1/api-keys/<keyId>/revoke \
  -H "Authorization: Bearer $ADMIN_KEY"
```

### Tenant context routing and security

Middleware order on protected routes:

```text
request ID -> helmet, CORS, 256 KB JSON limit -> IP rate limit
-> authenticate API key -> create verified tenant context
-> reject mismatched X-Tenant-Id / body tenantId / query tenantId
-> tenant rate limit -> scope check -> route handler -> error handler
```

- The tenant ID comes only from the verified API key record. The server calls
  `createVerifiedTenantContext(tenantId)` after verification. The resulting
  WeakSet-registered frozen context is attached as `request.tenantContext`;
  `request.auth` holds `{ keyId, tenantId, scopes }`.
- `X-Tenant-Id`, body `tenantId`, and query `tenantId` never select a tenant. A
  value that conflicts with the verified tenant is rejected with HTTP 403
  `TENANT_ISOLATION_VIOLATION`. Strict input schemas reject extra fields such
  as `tenantId`.
- Error responses keep the JSON shape `{ "error": { "code", "message" } }`.
  Server errors never expose stack traces or database details in production.
- Logs include request ID, tenant ID, key ID, method, path, and status, but
  never raw API keys, authorization headers, or request bodies.

| Status | Code | When |
| --- | --- | --- |
| 401 | `UNAUTHENTICATED` | Missing, malformed, invalid, expired, revoked, or suspended-tenant key |
| 403 | `FORBIDDEN` | Key lacks the required scope |
| 403 | `TENANT_ISOLATION_VIOLATION` | Supplied tenant ID conflicts with the verified tenant |
| 404 | `NOT_FOUND` | Workflow or key does not exist for the verified tenant |
| 409 | `CONFLICT` | Stale draft revision or duplicate record |
| 422 | `VALIDATION_ERROR` | Invalid request body, draft graph, or key request |
| 429 | `RATE_LIMITED` | IP or tenant rate limit exceeded; includes `Retry-After` |

### Rate limiting

`express-rate-limit` runs with its in-memory store for one API instance. No
Redis, shared counter store, or paid service is used. Counts reset on restart,
redeploy, or Render Free wake-up.

- **IP limit before authentication** reduces key guessing and basic abuse.
  Responses include the request ID and limit headers.
- **Tenant limit after authentication** is keyed by the verified tenant ID and
  key ID (`tenantId:keyId`), never by unverified request text.
- Exceeding either limit returns HTTP 429 with
  `{ "error": { "code": "RATE_LIMITED", "message": "Too many requests. Try again later." } }`
  and a `Retry-After` header in seconds.
- Set `TRUST_PROXY_HOPS=1` on Render so the IP limiter reads the real client IP
  through Render's single proxy hop. Keep it `0` locally and in tests.

## Dependencies

### Backend runtime

| Package | Purpose | Status |
| --- | --- | --- |
| `express` | HTTP server and routing | Active |
| `mongoose` | MongoDB connection, models, indexes | Active |
| `zod` | Environment and request validation | Active |
| `dotenv` | Load local environment variables | Active |
| `pino` | JSON logs | Active |
| `cors` | Restrict browser origin | Active in base app |
| `helmet` | Safer HTTP headers | Active in base app |
| `express-rate-limit` | In-memory IP and tenant rate limits | Active |

### Backend test dependency

| Package | Purpose |
| --- | --- |
| `mongodb-memory-server` | Starts a temporary local MongoDB process for real integration tests. It is a dev dependency only and is not used in production. |

### Frontend

`react`, `react-dom`, `react-router-dom`, `vite`, and
`@vitejs/plugin-react` run the app. `@xyflow/react`, `axios`, and `zustand`
power the workflow editor. No paid package is used.

## Setup

### Requirements

- Node.js 22.12 or newer
- npm 10 or newer
- MongoDB 8 for running the API locally, or a MongoDB Atlas M0 connection string
- No local MongoDB is needed for the automated tests

### Install

```bash
npm install
cp backend/.env.example backend/.env
cp frontend/.env.example frontend/.env.local
```

Edit `backend/.env` and set `MONGODB_URI` and `API_KEY_PEPPER`. For Atlas M0,
use your own cluster connection string from the Atlas dashboard. Keep the
database name as `workflow_engine`. Generate `API_KEY_PEPPER` with at least 32
random characters, for example:

```bash
node -e "console.log(require('crypto').randomBytes(48).toString('base64url'))"
```

Never commit `backend/.env`. The API server does not start without
`API_KEY_PEPPER`. Then provision a tenant and first API key as shown in the
Task 3 section.

Start both apps:

```bash
npm run dev
```

Open:

- Client: http://localhost:5173
- API health check: http://localhost:5000/api/v1/health

The API now needs a working MongoDB connection before it starts. The health
route is still a shallow liveness check and does not query MongoDB.

### Atlas M0 notes

- Use the free M0 tier only.
- Create a dedicated database user with access to `workflow_engine`. Do not use
  an Atlas organization or project admin as the app user.
- Restrict network access for the deployed API. Do not commit the connection
  string or user password.
- Keep total data and indexes under 512 MB. The free cluster has a hard limit.

### Tests and checks

```bash
npm test
npm run check
```

`npm test` runs Node's built-in test runner. Integration tests start a temporary
local MongoDB process with `mongodb-memory-server`. The first run may download a
MongoDB test binary of about 90 MB into the local cache. This is free and does
not use an Atlas account or any paid service. Tests use the database name
`workflow_engine` on that temporary server and never read `MONGODB_URI`.

`npm run check` syntax-checks the backend files and builds the frontend.

### Available commands

| Command | Effect |
| --- | --- |
| `npm run dev` | Start API and client with live reload |
| `npm run dev:backend` | Start only the API |
| `npm run dev:frontend` | Start only the client |
| `npm test` | Run backend unit and integration tests |
| `npm run check` | Syntax-check backend and build the client |
| `npm run build` | Build the client into `frontend/dist` |
| `npm start` | Start the API without watch mode |
| `npm run provision --workspace backend -- --name "Demo tenant" --slug demo-tenant` | Create or reuse a tenant and issue one API key |

### Environment variables

| File | Variable | Use |
| --- | --- | --- |
| `backend/.env` | `NODE_ENV` | `development`, `test`, or `production` |
| `backend/.env` | `PORT` | API port; default `5000` |
| `backend/.env` | `CLIENT_ORIGIN` | Allowed browser origin for CORS |
| `backend/.env` | `MONGODB_URI` | MongoDB connection string; required by `connectDatabase()` |
| `backend/.env` | `MONGODB_DB_NAME` | Database name; default `workflow_engine` |
| `backend/.env` | `WORKFLOW_MAX_NODES` | Maximum nodes per graph; default `100` |
| `backend/.env` | `WORKFLOW_MAX_EDGES` | Maximum edges per graph; default `250` |
| `backend/.env` | `API_KEY_PEPPER` | Secret pepper for HMAC-SHA256 API key hashing; required by the API server; at least 32 characters |
| `backend/.env` | `API_KEY_PEPPER_VERSION` | Pepper version stored on new keys; default `1` |
| `backend/.env` | `RATE_LIMIT_IP_WINDOW_MS` | IP rate-limit window in milliseconds; default `60000` |
| `backend/.env` | `RATE_LIMIT_IP_MAX` | Max requests per IP per window; default `100` |
| `backend/.env` | `RATE_LIMIT_TENANT_WINDOW_MS` | Tenant/key rate-limit window in milliseconds; default `60000` |
| `backend/.env` | `RATE_LIMIT_TENANT_MAX` | Max requests per verified tenant and key per window; default `60` |
| `backend/.env` | `TRUST_PROXY_HOPS` | Number of trusted proxy hops; `0` locally/tests, `1` on Render |
| `frontend/.env.local` | `VITE_API_BASE_URL` | API base URL used by the editor API client |

Only `VITE_` variables reach the browser. Never put secrets in frontend
environment files.

## Scope boundary

Implemented in Task 1: one database connection, Tenant and Workflow models,
tenantId compound indexes, verified tenant context, reusable tenant-scoped CRUD
helpers, error mapping, and automated tests for isolation and missing context.

Implemented in Task 2: React Flow canvas with four custom node types, drag and
drop node creation, true/false conditional branches, invalid-connection
rejection, cycle detection, node and edge limits, node configuration checks,
draft creation and revision-aware saving through the verified tenant context,
and automated tests.

Implemented in Task 3: secure API-key generation, HMAC-SHA256 hashing, one-time
raw key display, key identification, listing, expiry and revocation, scoped
verified tenant context routing from `Authorization: Bearer` keys, rejection of
`X-Tenant-Id` and client `tenantId` spoofing, IP and tenant in-memory rate
limits with HTTP 429, internal provisioning script, and automated tests.

Not implemented yet:

- Later Week 1 tasks: publishing, immutable `workflowversions`, and deployment
  preparation.
- Week 2 and later: saga execution, workers, retries, queues.
- Redis, paid services, or a database per tenant.

Stop after Task 3. Week 2 waits for explicit approval.
