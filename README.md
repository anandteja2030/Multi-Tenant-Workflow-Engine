# Multi-Tenant Distributed Workflow & Saga Orchestration Engine

Project 1 of the enterprise web development assignment. The target product is a
multi-tenant workflow automation platform with a visual workflow builder and a
fault-tolerant execution layer.

**Current status: Week 1 Task 1 complete.** The repository now has the
tenant-isolated MongoDB foundation. It has one shared database, tenant and
workflow models, scoped repositories, and automated isolation tests. API-key
authentication, rate limiting, the canvas, workflow publishing, and the
execution engine are not implemented yet.

## Final architecture

The approved design is in [docs/architecture.md](docs/architecture.md). The
short version:

- **One database:** one MongoDB Atlas M0 cluster and one database named
  `workflow_engine`. There is no database per tenant.
- **Tenant isolation:** every tenant-owned document has `tenantId`. The tenant
  ID comes only from a verified server-side tenant context. Every scoped query
  includes it in the filter.
- **API keys (Task 2):** random high-entropy keys hashed with Node.js `crypto`.
  Raw keys are shown once and never stored in MongoDB.
- **Rate limits (Task 2):** `express-rate-limit` with an in-memory store for one
  API instance. No Redis and no paid services.
- **Canvas (later Week 1 task):** free MIT React Flow core with visible
  attribution, trigger/task/condition/end nodes, `true`/`false` branches, and
  cycle rejection.
- **Hosting:** one Render Free web service serving the API and the React
  production build. Public demonstration only; no paid domain or upgrade.

### Database model

```text
workflow_engine
├── tenants                  # global control records (no tenantId)
├── workflows                # tenant-owned; tenantId is required and immutable
├── apikeys                  # reserved for Task 2
└── workflowversions         # reserved for a later Week 1 task
```

Workflow indexes:

- `{ tenantId: 1, slug: 1 }`, unique
- `{ tenantId: 1, updatedAt: -1 }`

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
│   │   ├── middleware/                  # reserved for Task 2
│   │   ├── modules/
│   │   │   ├── identity/                # reserved for Task 2 (API keys)
│   │   │   ├── tenants/
│   │   │   │   ├── tenant.model.js
│   │   │   │   └── tenant.repository.js
│   │   │   ├── workflows/
│   │   │   │   ├── workflow.model.js
│   │   │   │   └── workflow.repository.js
│   │   │   └── executions/              # reserved; engine not started
│   │   ├── routes/
│   │   │   └── health.routes.js         # GET /api/v1/health
│   │   ├── shared/
│   │   │   ├── errors/index.js          # typed application errors
│   │   │   └── validation/              # reserved
│   │   ├── app.js                       # Express app
│   │   └── server.js                    # connects database, starts API, shuts down
│   ├── tests/
│   │   ├── integration/tenant-isolation.test.js
│   │   └── unit/database-foundation.test.js
│   ├── .env.example
│   └── package.json
├── frontend/                            # placeholder React client
├── docs/architecture.md                 # approved final architecture
├── package.json                         # npm workspaces and root scripts
└── README.md
```

Frontend feature folders and middleware remain reserved placeholders. The
earlier `db/control` and `db/tenant` placeholders were removed because the
approved design uses one shared database.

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

Task 1 calls the factory only from tests. In Task 2, API-key authentication
must call it after the key is verified. Routes and controllers must never build
a context from a header, query string, or body field.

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
| `ConflictError` | 409 | `CONFLICT` |
| `TenantIsolationError` | 403 | `TENANT_ISOLATION_VIOLATION` |
| `MissingTenantContextError` | 500 | `TENANT_CONTEXT_REQUIRED` |
| `DatabaseConfigurationError` | 500 | `DATABASE_CONFIGURATION_ERROR` |
| `DatabaseConnectionError` | 503 | `DATABASE_CONNECTION_ERROR` |
| `DatabaseNotConnectedError` | 503 | `DATABASE_NOT_CONNECTED` |

No tenant or workflow HTTP routes are exposed yet.

## Dependencies

### Backend runtime

| Package | Purpose | Status |
| --- | --- | --- |
| `express` | HTTP server and routing | Active |
| `mongoose` | MongoDB connection, models, indexes | Active |
| `zod` | Environment and request validation | Active for environment |
| `dotenv` | Load local environment variables | Active |
| `pino` | JSON logs | Active |
| `cors` | Restrict browser origin | Active in base app |
| `helmet` | Safer HTTP headers | Active in base app |
| `express-rate-limit` | Request limits | Installed; Task 2 |

### Backend test dependency

| Package | Purpose |
| --- | --- |
| `mongodb-memory-server` | Starts a temporary local MongoDB process for real integration tests. It is a dev dependency only and is not used in production. |

### Frontend

`react`, `react-dom`, `react-router-dom`, `vite`, and
`@vitejs/plugin-react` run the placeholder app. `@xyflow/react`, `axios`,
`zustand`, and `zod` are installed for later Week 1 tasks. No paid package is
used.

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

Edit `backend/.env` and set `MONGODB_URI`. For Atlas M0, use your own cluster
connection string from the Atlas dashboard. Keep the database name as
`workflow_engine`. Never commit `backend/.env`.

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

### Environment variables

| File | Variable | Use |
| --- | --- | --- |
| `backend/.env` | `NODE_ENV` | `development`, `test`, or `production` |
| `backend/.env` | `PORT` | API port; default `5000` |
| `backend/.env` | `CLIENT_ORIGIN` | Allowed browser origin for CORS |
| `backend/.env` | `MONGODB_URI` | MongoDB connection string; required by `connectDatabase()` |
| `backend/.env` | `MONGODB_DB_NAME` | Database name; default `workflow_engine` |
| `backend/.env` | `API_KEY_PEPPER` | Reserved for Task 2; not read yet |
| `frontend/.env.local` | `VITE_API_BASE_URL` | Planned API base URL; not read by the placeholder page |

Only `VITE_` variables reach the browser. Never put secrets in frontend
environment files.

## Scope boundary

Implemented in Task 1: one database connection, Tenant and Workflow models,
tenantId compound indexes, verified tenant context, reusable tenant-scoped CRUD
helpers, error mapping, and automated tests for isolation and missing context.

Not implemented yet:

- Task 2: API-key generation and verification, tenant middleware, request rate
  limits, public tenant or workflow routes.
- Later Week 1 tasks: graph validation, draft revision saves, publishing,
  immutable `workflowversions`, React Flow canvas integration.
- Week 2 and later: saga execution, workers, retries, queues.
- Redis, paid services, or a database per tenant.

Stop after Task 1. Task 2 waits for review and approval.
