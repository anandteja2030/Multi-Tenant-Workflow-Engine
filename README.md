# Multi-Tenant Distributed Workflow & Saga Orchestration Engine

Project 1 of the enterprise web development assignment. The target product is a
multi-tenant workflow automation platform with a visual workflow builder and a
fault-tolerant execution layer.

**Current status: project structure only.** The repository has a runnable base
shell: one API health route and one placeholder page. It does not yet connect to
MongoDB. It has no tenant isolation code, API-key middleware, rate limiter,
workflow canvas, workflow execution, or saga engine.

## Proposed architecture

The full design is in [docs/architecture.md](docs/architecture.md). The short
version:

- **Control database:** stores tenants, user memberships, and API-key records.
  It does not store tenant workflow content.
- **Tenant databases:** each tenant gets one isolated MongoDB database for its
  workflows, versions, and (later) runs. The API resolves the database from the
  verified request principal, never from a database name sent by the client.
- **API request path:** security headers, IP rate limit, API-key or session
  authentication, tenant context, tenant rate limit, input validation, route
  handler, and one JSON error handler.
- **API keys:** random high-entropy keys. Only a one-way hash and a short prefix
  are stored. The raw key is shown once. Keys can expire, rotate, and be revoked.
- **Workflow canvas:** React Flow with custom nodes and edges. Pure validation
  functions check the graph in the browser for fast feedback. The API runs the
  same checks before a save or publish, so browser checks are never trusted.
- **Versions:** publishing creates an immutable workflow version. Future runs
  must point to an exact version.

### Multi-tenant database model

```text
workflow_control (one database per deployment)
├── tenants
├── memberships
└── apikeys

tenant_<generated-id> (one database per tenant, same cluster in Week 1)
├── workflows
├── workflowversions
└── reserved for later execution records
```

Database-per-tenant gives each tenant separate collections, indexes, and unique
constraints. It also makes export and deletion simpler. The trade-off is more
databases to manage, so a tenant connection manager and provisioning workflow
are part of Week 1.

### Week 1 request path (planned)

```text
Client
  -> security middleware (helmet, CORS, JSON size limit)
  -> IP rate limit
  -> authenticate API key -> req.auth + req.tenant
  -> tenant rate limit and scope check
  -> validate request (zod)
  -> route handler using req.tenant.db only
  -> JSON error handler
```

The tenant limiter runs after authentication because it needs the resolved
tenant. The IP limiter runs before authentication to slow down key guessing.

## Repository structure

```text
.
├── backend/
│   ├── src/
│   │   ├── config/                 # env.js, logger.js
│   │   ├── db/
│   │   │   ├── control/            # reserved: control DB connection
│   │   │   └── tenant/             # reserved: tenant connection manager
│   │   ├── middleware/             # reserved: auth, tenant context, limits
│   │   ├── modules/
│   │   │   ├── identity/           # reserved: API keys and principals
│   │   │   ├── tenants/            # reserved: tenant lifecycle
│   │   │   ├── workflows/          # reserved: workflows and versions
│   │   │   └── executions/         # reserved; execution engine not started
│   │   ├── routes/
│   │   │   └── health.routes.js    # active: GET /api/v1/health
│   │   ├── shared/
│   │   │   ├── errors/             # reserved: shared error types
│   │   │   └── validation/         # reserved: shared validation helpers
│   │   ├── app.js                  # active: Express app assembly
│   │   └── server.js               # active: HTTP server and shutdown
│   ├── tests/
│   │   ├── integration/            # reserved
│   │   └── unit/                   # reserved
│   ├── .env.example
│   └── package.json
├── frontend/
│   ├── src/
│   │   ├── app/App.jsx             # active: router shell
│   │   ├── assets/                 # reserved
│   │   ├── components/
│   │   │   ├── common/             # reserved: reusable UI
│   │   │   └── layout/             # reserved: page shells
│   │   ├── features/
│   │   │   ├── auth/               # reserved
│   │   │   ├── tenants/            # reserved
│   │   │   └── workflows/
│   │   │       ├── canvas/         # reserved: React Flow canvas
│   │   │       ├── edges/          # reserved: custom edges
│   │   │       ├── nodes/          # reserved: custom nodes
│   │   │       └── validation/     # reserved: graph validation
│   │   ├── hooks/                  # reserved
│   │   ├── lib/                    # reserved: small shared helpers
│   │   ├── pages/HomePage.jsx      # active: placeholder page
│   │   ├── services/               # reserved: API client modules
│   │   ├── styles/global.css       # active: responsive base styles
│   │   └── main.jsx                # active: React entry point
│   ├── .env.example
│   ├── index.html
│   ├── vite.config.js
│   └── package.json
├── docs/
│   └── architecture.md             # proposed design and decisions
├── .editorconfig
├── .gitignore
├── package.json                    # npm workspaces and root scripts
└── README.md
```

Empty folders contain a `.gitkeep` file. They mark planned boundaries; they do
not contain features.

## Dependencies

Versions are pinned in the two `package.json` files and resolved in
`package-lock.json`.

### Backend

| Package | Why it is included | Status |
| --- | --- | --- |
| `express` | HTTP server and routing | Active in base shell |
| `cors` | Allow only the configured client origin | Active in base shell |
| `helmet` | Safer HTTP response headers | Active in base shell |
| `dotenv` | Load local environment variables | Active in base shell |
| `zod` | Validate environment and request input | Active for env in base shell |
| `pino` | Structured JSON logs | Active for server logs |
| `mongoose` | MongoDB models and connections | Installed; not used yet |
| `express-rate-limit` | IP and tenant request limits | Installed; not used yet |

### Frontend

| Package | Why it is included | Status |
| --- | --- | --- |
| `react`, `react-dom` | User interface | Active in base shell |
| `react-router-dom` | Page routing | Active in base shell |
| `vite`, `@vitejs/plugin-react` | Development server and production build | Active in base shell |
| `@xyflow/react` | React Flow canvas library | Installed; not used yet |
| `axios` | API client | Installed; not used yet |
| `zustand` | Local workflow editor state | Installed; not used yet |
| `zod` | Browser-side input checks | Installed; not used yet |

### Root tooling

| Package | Purpose |
| --- | --- |
| `concurrently` | Run the API and client development servers together |

No CSS framework is used. The client uses plain CSS with variables and media
queries so the styling stays under project control.

## Setup

### Requirements

- Node.js 22.12 or newer
- npm 10 or newer
- MongoDB 8 (local or Atlas) for Week 1 database work. It is not needed for the
  current health route or placeholder page.

### Install and run

```bash
npm install
```

Create local environment files:

```bash
cp backend/.env.example backend/.env
cp frontend/.env.example frontend/.env.local
```

Start both apps:

```bash
npm run dev
```

Then open:

- Client: http://localhost:5173
- API health check: http://localhost:5000/api/v1/health

The client page is only a placeholder. The health route does not check MongoDB.

### Useful commands

| Command | Effect |
| --- | --- |
| `npm run dev` | Start API and client with live reload |
| `npm run dev:backend` | Start only the API on port 5000 |
| `npm run dev:frontend` | Start only the client on port 5173 |
| `npm run check` | Syntax-check backend files and build the client |
| `npm run build` | Build the client into `frontend/dist` |
| `npm start` | Start the API without watch mode |

### Environment variables

Never commit `.env` files or real credentials. `.gitignore` excludes them and
keeps only `.env.example` files.

| File | Variable | Current use |
| --- | --- | --- |
| `backend/.env` | `NODE_ENV` | Runtime mode: `development`, `test`, or `production` |
| `backend/.env` | `PORT` | API port; default `5000` |
| `backend/.env` | `CLIENT_ORIGIN` | Allowed browser origin for CORS |
| `backend/.env` | `MONGODB_URI` | Reserved for Week 1; commented in the example |
| `backend/.env` | `MONGODB_CONTROL_DB` | Reserved for Week 1; commented in the example |
| `backend/.env` | `API_KEY_PEPPER` | Reserved for Week 1; server-side secret for key hashing |
| `frontend/.env.local` | `VITE_API_BASE_URL` | Planned API base URL; not read by the placeholder page |

Only `VITE_` variables reach the browser. Do not put secrets in frontend
environment files.

## Scope boundary

Built now: workspace layout, base manifests, minimal Express app, minimal React
app, responsive placeholder styles, and design documentation.

Not built now: MongoDB connection, tenant models, tenant provisioning, API-key
issue or verification, rate limiting, auth, React Flow canvas, DAG validation,
workflow APIs, execution engine, saga engine, workers, and tests for those
features. Week 1 work starts only after approval of the proposed design.
