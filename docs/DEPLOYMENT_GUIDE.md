# Production Deployment Guide (Zero-Cost Architecture)

## 1. Current deployment status

**Status: prepared, not deployed.**

No Render or MongoDB Atlas account credentials are available in the deployment
environment, and no account action was authorized or performed. Therefore:

- No Render service, Atlas cluster, or live URL exists yet.
- No live verification was performed.
- `render.yaml`, `backend/.env.production.example`, the production build/serve
  path, and the production-mode smoke test were verified locally.

The approved zero-cost target is:

| Part | Choice | Plan |
| --- | --- | --- |
| Web/API | Render Free web service, one instance | Free |
| Database | MongoDB Atlas M0 free cluster | Free |
| Static frontend | Built React `frontend/dist` served by the same Express instance | No extra service |
| TLS | Render-managed HTTPS on `onrender.com` | Free |
| Retry/DLQ scheduler | In-process scheduler (`PROCESS_ROLE=all`) | Free |
| Change Streams / workers | Not deployed; Render Free has no free workers/cron | N/A |

Do not add a payment method, upgrade a plan, buy a domain, or create paid
resources. If any provider flow asks for billing details, stop and reassess.

## 2. Free-tier facts checked (December 2026)

Recheck provider documentation before relying on these limits. Free tiers can
change.

### MongoDB Atlas M0

- Free forever; one free cluster per project; three-node replica set; no
  sharding.
- 512 MB storage for uncompressed data and indexes.
- Shared CPU/RAM, roughly 100 operations/s, 500 connections.
- 10 GB in and 10 GB out per rolling seven days.
- Pauses after 30 days with zero connections.
- IP access list is required.
- Free-cluster backups are limited/private preview and must not be relied on.
  Use manual `mongodump` for exports.
- Supports database Change Streams at platform level, but this application has
  no Change Streams listener and does not use them.

### Render Free web service

- 0.1 CPU and 512 MB RAM; one instance; ephemeral local filesystem.
- Spins down after 15 minutes without inbound traffic (HTTP requests or
  WebSocket messages); cold start is about one minute.
- 750 free instance hours per workspace per month.
- Shared workspace limits include 5 GB outbound data and 500 build pipeline
  minutes per month. Without a payment method, overage suspends free services
  instead of billing.
- Inbound WebSocket connections are supported. No free background workers or
  cron jobs are available.
- HTTP health checks are supported.
- Render states free instances are not for production and have no uptime
  guarantee. Treat this as a public demonstration deployment.

## 3. Production configuration reference

All values are environment variables. Secrets belong only in host environment
settings. `backend/.env.production.example` contains placeholders only.

| Area | Variable | Production value / note |
| --- | --- | --- |
| Runtime | `NODE_ENV` | `production` |
| Runtime | `PROCESS_ROLE` | `all` for Render Free single instance |
| Runtime | `PORT` | Render supplies it automatically (default web port 10000). Do not hard-code unless the host requires it. |
| Database | `MONGODB_URI` | Atlas M0 `mongodb+srv://<user>:<password>@<cluster>.mongodb.net/workflow_engine?retryWrites=true&w=majority` stored as a secret. Never commit or log it. |
| Database | `MONGODB_DB_NAME` | `workflow_engine` |
| Database | `MONGODB_MAX_POOL_SIZE` | `10` (range 1–100; one API process = at most 10 app connections) |
| Auth | `API_KEY_PEPPER` | Random secret at least 32 characters, stored only in host secrets. Never put in `VITE_` vars or Git. |
| Auth | `API_KEY_PEPPER_VERSION` | `1` |
| CORS / WS origin | `CLIENT_ORIGIN` | Optional on Render: defaults to Render's automatic `RENDER_EXTERNAL_URL` (e.g. `https://<service>.onrender.com`). Set only for a custom domain or a non-Render host. |
| Proxy / HTTPS | `TRUST_PROXY_HOPS` | `1` behind Render's single proxy hop; `0` locally |
| Rate limits | `RATE_LIMIT_IP_WINDOW_MS` / `RATE_LIMIT_IP_MAX` | `60000` / `100` |
| Rate limits | `RATE_LIMIT_TENANT_WINDOW_MS` / `RATE_LIMIT_TENANT_MAX` | `60000` / `60` |
| Execution | `EXECUTION_TIMEOUT_MS` | `30000` |
| Execution | `EXECUTION_AUTO_DRIVE_RETRIES` | `true` for single process `all` mode |
| Execution | `HTTP_TASK_TIMEOUT_MS` | `5000` |
| Execution | `HTTP_TASK_MAX_RETRIES` / `HTTP_TASK_RETRY_BACKOFF_MS` | `0` / `50` |
| Execution | `RECOVERY_CLAIM_TTL_MS` | `120000` |
| Outbound HTTP | `HTTP_TASK_ALLOW_PRIVATE_NETWORK` | **`false`** in production. Blocks loopback, private, link-local, reserved, and cloud metadata destinations. |
| Retry scheduler | `RETRY_CLAIM_TTL_MS` / `RETRY_SCHEDULER_POLL_INTERVAL_MS` / `RETRY_SCHEDULER_BATCH_SIZE` | `60000` / `1000` / `20` |
| Retry scheduler | `WORKER_CONCURRENCY` | `1` in `all` mode |
| Workflow graph | `WORKFLOW_MAX_NODES` / `WORKFLOW_MAX_EDGES` | `100` / `250` |
| Sandbox | `SANDBOX_MAX_EXECUTION_TIME_MS` | `1000` |
| Sandbox | `SANDBOX_MAX_SCRIPT_BYTES` / `SANDBOX_MAX_INPUT_BYTES` / `SANDBOX_MAX_OUTPUT_BYTES` | `10000` / `65536` / `65536` |
| Sandbox | `SANDBOX_MAX_WORKER_MEMORY_MB` / `SANDBOX_MAX_CONCURRENT_WORKERS` | `64` / `2` |
| Sandbox | `SANDBOX_WORKER_STARTUP_TIMEOUT_MS` / `SANDBOX_WORKER_SHUTDOWN_TIMEOUT_MS` | `2000` / `2000` |
| WebSocket | `WS_TRACE_TICKET_TTL_MS` | `30000` |
| WebSocket | `WS_TRACE_MAX_CONNECTIONS_PER_TENANT` / `WS_TRACE_MAX_SUBSCRIPTIONS_PER_CONNECTION` / `WS_TRACE_MAX_SUBSCRIPTIONS_PER_TENANT` | `20` / `20` / `100` |
| WebSocket | `WS_TRACE_HEARTBEAT_INTERVAL_MS` / `WS_TRACE_MESSAGE_RATE_WINDOW_MS` / `WS_TRACE_MESSAGE_RATE_MAX` | `30000` / `10000` / `30` |
| WebSocket | `WS_TRACE_MAX_BUFFERED_BYTES` / `WS_TRACE_MAX_PAYLOAD_BYTES` | `65536` / `4096` |
| API docs | `API_DOCS_ENABLED` | `false` in production unless public OpenAPI/Swagger is wanted |
| Logging | Pino JSON to stdout | No separate env needed; level is `info` outside test. Collect from Render logs. Do not enable `LOAD_TEST_METRICS_FILE` in production. |
| Frontend | `VITE_API_BASE_URL` | Leave unset. The built client defaults to same-origin `/api/v1` and derives `wss://.../api/v1/ws/executions`. Set only if the API is on another origin. |

Change Stream configuration is **not applicable** because Change Streams are
not implemented. Worker-group settings (`PROCESS_ROLE=worker`,
`WORKER_HEALTH_PORT`, `WORKER_HEALTH_HOST`) are for the prepared container or
Kubernetes split deployment and are not used by the Render Free single
instance.

### Fail-safe configuration behavior

- Zod validates environment variables at startup. Invalid values exit with
  code 1.
- Missing `API_KEY_PEPPER` for the API role exits with code 1.
- Missing `MONGODB_URI` exits with code 1.
- Missing `CLIENT_ORIGIN` uses `RENDER_EXTERNAL_URL` when Render sets it, and
  `http://localhost:5173` otherwise. On Render with the default `onrender.com`
  URL, no manual value is needed. Set `CLIENT_ORIGIN` for a custom domain or a
  non-Render host. A value that is not a valid URL exits with code 1.
- Invalid `MONGODB_URI` or database name fails safely without printing the
  URI.
- Production 5xx responses hide internal error messages; 404/401/403/429 use
  the documented JSON error shape.

## 4. Database readiness: Atlas M0 manual setup

The application does not create Atlas resources. Follow these steps in the
Atlas UI after you authorize account setup:

1. Create a free MongoDB Atlas account and a project. Do not add a payment
   method and do not select a paid cluster.
2. Click **Create** and create a **Free (M0)** cluster. Choose a cloud provider
   and region reasonably close to your Render region. Keep the default
   3-node replica set.
3. In **Database Access**, create a dedicated database user for the app with
   password authentication (SCRAM-SHA-256) and a strong random password. Grant
   read/write access to the `workflow_engine` database (the built-in
   "Read and write to any database" role on this dedicated cluster is
   acceptable; do not use an Atlas organization/project admin or the cluster
   admin account for the app). The app needs normal find/insert/update/remove,
   index creation/listing, collection listing, and `ping`.
4. In **Network Access**, add an IP access entry:
   - Prefer allowing the Render outbound IP ranges for your chosen region
     from Render's current documentation if they are available for your
     workspace/plan.
   - Render Free does not provide a dedicated static outbound IP per service.
     If no usable published range can be allowlisted, the fallback is
     `0.0.0.0/0` with the dedicated least-privilege user, a strong password,
     and TLS (`mongodb+srv://`). Record this as an accepted risk in your
     deployment notes.
   - Never allow unrestricted access with an admin user or weak password.
5. Select **Connect -> Drivers -> Node.js** and copy the `mongodb+srv://` URI.
   Replace the user/password placeholders (percent-encode special characters
   in the password) and confirm the database path is `/workflow_engine`. Keep this URI out of files, shell history, tickets, and
   chat. It goes only into Render environment settings.
6. Do not delete or modify existing data during setup.

### Schema, indexes, and connection behavior

- There is no separate migration command. On startup `connectDatabase()`
  connects with `bufferCommands: false`, creates Mongoose models, and runs
  `model.init()` on every model to create declared indexes before serving
  requests.
- Tenant-owned collections have compound indexes starting with `tenantId`;
  unique indexes include `tenantId` where uniqueness is tenant-scoped.
  `apikeys.keyId` and `tenants.slug` are global unique indexes.
- Pool size is `MONGODB_MAX_POOL_SIZE` (default 10) per process. One API
  instance uses at most that many application connections, well below the M0
  500-connection limit.
- If MongoDB is unavailable at startup, the connection attempt times out
  (default server selection timeout 10 seconds), logs a safe error without the
  URI, and the process exits with code 1. Render restarts it according to its
  restart behavior.
- If MongoDB becomes unavailable after startup, readiness (`/api/v1/ready`)
  returns 503 and requests that need the database fail safely. The MongoDB
  driver reconnects automatically when connectivity returns; readiness
  succeeds again after a ping. The API itself does not exit on transient loss.
- On `SIGTERM`/`SIGINT`, the server stops the retry scheduler, closes the
  WebSocket gateway and HTTP server (with a 10-second forced-close timer),
  stops runtime metrics, and disconnects MongoDB before exiting.
- Replica set: Atlas M0 is a replica set, so the driver can use it normally.
  The app does **not** open a Change Stream; no resume token is stored.

## 5. Render deployment

Fast path: open
<https://render.com/deploy?repo=https://github.com/anandteja2030/Multi-Tenant-Workflow-Engine>
to start the Blueprint.

Use either the Blueprint (`render.yaml`) or manual Web Service creation. Do
not add a paid service, paid worker, paid Key Value instance, or payment
method.

### Required repository settings

| Setting | Value |
| --- | --- |
| Repository | `https://github.com/anandteja2030/Multi-Tenant-Workflow-Engine` |
| Branch | `main` |
| Runtime | Node |
| Node version | `22.12.0` (`NODE_VERSION` in `render.yaml`; hot path also works on Node 24 LTS; CI uses Node 22) |
| Root directory | Repository root (blank) |
| Build command | `npm ci --include=dev && npm run build` (`NODE_ENV=production` is set during the build, and plain `npm ci` then skips the Vite build devDependencies) |
| Start command | `npm start` |
| Health check path | `/api/v1/health` |
| Readiness path | `/api/v1/ready` (returns 503 until MongoDB is reachable) |
| Plan | Free |
| Static frontend | Built by `npm run build` into `frontend/dist`; served by Express with SPA fallback for non-API GET requests |
| WebSocket path | `/api/v1/ws/executions` (same service, HTTPS origin -> `wss://`) |
| Instance count | 1 |

### Option A: Blueprint (`render.yaml`)

1. Push the final release commit to `origin/main`.
2. Sign in to Render, choose **New -> Blueprint**, and connect GitHub if
   prompted. Select the repository and branch `main`.
3. Render reads `render.yaml` and shows one free web service
   `workflow-engine`. It prompts for the `sync: false` values:
   - `MONGODB_URI`: Atlas M0 URI from Section 4.
   - `API_KEY_PEPPER`: generate with
     `node -e "console.log(require('crypto').randomBytes(48).toString('base64url'))"`
     and paste only into Render's secret field.
4. Confirm the plan shows **Free** and no payment method is requested. Create
   the Blueprint and wait for the first deploy.
5. No `CLIENT_ORIGIN` update is needed for the default `onrender.com` URL:
   Render sets `RENDER_EXTERNAL_URL`, and the backend uses it. Set
   `CLIENT_ORIGIN=https://<custom-domain>` only when you attach a custom domain.

### Option B: Manual Web Service

1. In Render choose **New -> Web Service** and connect the GitHub repository
   `anandteja2030/Multi-Tenant-Workflow-Engine`.
2. Set name, region, branch `main`, runtime Node, plan **Free**.
3. Set build command `npm ci --include=dev && npm run build`, start command
   `npm start`, health check path `/api/v1/health`.
4. Add environment variables from Section 3 (or copy the keys from
   `backend/.env.production.example`). Use **Add Secret** / secret env fields
   for `MONGODB_URI` and `API_KEY_PEPPER`; do not add secrets as build-time
   frontend variables.
5. Set `NODE_VERSION=22.12.0`, `NODE_ENV=production`, `PROCESS_ROLE=all`,
   `MONGODB_DB_NAME=workflow_engine`, `TRUST_PROXY_HOPS=1`,
   `HTTP_TASK_ALLOW_PRIVATE_NETWORK=false`, and `API_DOCS_ENABLED=false`.
   `CLIENT_ORIGIN` is optional on Render (it uses `RENDER_EXTERNAL_URL`); set
   it only for a custom domain.
6. Create the service and watch the deploy logs. The service is not ready
   until `/api/v1/ready` returns 200.

### After first deploy: provision a tenant

Public API-key creation requires an existing key, and tenant creation is an
internal privileged step, not a public endpoint. Run the provisioning script
from a machine that can reach Atlas (not from committed files), using the same
`API_KEY_PEPPER` as Render and the Atlas URI as an environment variable:

```bash
MONGODB_URI='<Atlas M0 URI>' MONGODB_DB_NAME=workflow_engine \
API_KEY_PEPPER='<same pepper value>' \
npm run provision --workspace backend -- \
  --name "Demo tenant" --slug demo-tenant --role platform_admin
```

The machine that runs this command must be allowed by the Atlas network
access list. Use `--role platform_admin` for the owner key (it can read both
dashboard tabs), or `--role tenant_admin` for a tenant-only admin key. The raw
API key is printed once. Store it securely and do not paste it into source
control, issue trackers, or shared logs. The provisioning script creates the
tenant record and hashed key only; it creates no database per tenant.

## 6. Verification after deployment (manual)

These checks were **not run live** because deployment was not performed. Run
them only after the service is live and authorized; keep them non-destructive.

1. HTTPS and frontend:
   - Open `https://<service>.onrender.com/` in a browser. The frozen Render
     Free instance may take about a minute to wake.
   - Confirm the page loads over HTTPS and refresh a client route such as
     `/admin` or `/workflows/demo`; the SPA should still load through Express.
   - Confirm static JS/CSS assets return 200 and CSP/security headers exist.
2. Health:
   - `curl -fsS https://<service>.onrender.com/api/v1/health` returns HTTP 200
     `{"status":"ok",...}`.
   - `curl -fsS https://<service>.onrender.com/api/v1/ready` returns HTTP 200
     `{"status":"ready","database":"connected",...}`; 503 means Atlas access
     list, credentials, or cluster state is wrong.
   - `/api/v1/openapi.json` and `/api/v1/docs` should return 404 unless you set
     `API_DOCS_ENABLED=true`.
3. Authentication and tenant isolation (non-destructive):
   - Create two temporary tenants and keys as above.
   - With key A, `GET /api/v1/workflows` returns only A's workflows; reading a
     workflow ID belonging to B returns 404.
   - Requests without a key return 401; `X-Tenant-Id` spoofing is rejected.
4. Workflow, execution, history, Saga:
   - Create a small safe draft workflow with Trigger -> delay task -> End.
   - Start an execution with `POST /api/v1/executions`.
   - Check execution status (`GET /api/v1/executions/:id`), nodes, history,
     Saga (`/nodes`, `/history`, `/saga`) with the same tenant key.
   - Do not use destructive external URLs or real production endpoints.
5. WebSocket tracing:
   - Request a trace ticket with `POST /api/v1/executions/:id/trace-ticket`,
     connect to `wss://<service>/api/v1/ws/executions` with subprotocols
     `wf-trace.v1` and `wf-ticket.<ticket>`, subscribe to the execution, and
     confirm snapshot/events. API keys must not appear in the WebSocket URL.
6. Retry and DLQ:
   - Use a safe test workflow whose external task returns a retryable status
     against a test endpoint you control, or create a DLQ item via a
     non-retryable failure. Inspect `/api/v1/dlq`. Do not replay records with
     uncertain external effects; if testing replay, use a test endpoint that
     honors `Idempotency-Key`.
7. Admin authorization:
   - A `tenant_admin` key can read `/api/v1/admin/dashboard/overview`; a
     `tenant_user` key gets 403; a tenant admin gets 403 on
     `/api/v1/admin/platform/overview`; a `platform_admin` key can read it.
8. Restart/recovery:
   - Render restarts/redeploys trigger startup recovery. Avoid killing
     production work during verification. Restart behavior is covered by
     local tests; if you restart a demo service, check that in-flight work
     either completes or is marked failed/uncertain per
     [FAILURE_RECOVERY.md](FAILURE_RECOVERY.md).
9. Change Stream-triggered execution is **not implemented**; there is nothing
   to verify live. Local verification instructions for all implemented
   features are in the README and the test suite.

## 7. Deployment and restart behavior

- Render builds with `npm ci --include=dev && npm run build`, then starts `npm start`
  (`node backend/src/server.js`). Only production dependencies are needed at
  run time; the build uses dev dependencies for Vite.
- On deploy or restart, the process starts once, connects to Atlas, ensures
  indexes, runs startup recovery (API role), starts the retry scheduler, and
  attaches WebSocket tracing. It listens on `PORT` and binds all interfaces so
  the Render proxy can reach it.
- Render Free sleeps after 15 idle minutes; the next HTTP/WebSocket request
  wakes it. Pending retries in MongoDB resume when it runs again. A sleeping
  service runs no in-process timers, so scheduled retries are delayed until
  wake/restart.
- The service must stay at **one instance**. Do not enable manual scaling or
  run a second free service against the same database: rate limits, WebSocket
  tickets, trace routing, and startup recovery assume one API owner. Worker
  role splitting is only for the prepared container/Kubernetes deployment.
- Graceful shutdown handles `SIGTERM` within Render's shutdown window. The app
  targets a 10-second internal shutdown timeout, and Render's default maximum
  shutdown delay is 30 seconds.
- Logs are structured JSON on stdout, collected by Render. Never print secrets;
  test logs show no MongoDB URI output. Do not enable `LOAD_TEST_METRICS_FILE`
  in production.

## 8. Rollback

- Render Dashboard -> service -> **Deploys** -> choose a previous successful
  deploy -> **Rollback** (or redeploy a previous commit). This does not rewrite
  Git history and does not force-push.
- Environment changes take effect on restart; keep a secure record of known
  good values for `MONGODB_URI`, `API_KEY_PEPPER`, and `CLIENT_ORIGIN` (if set).
- Database rollback is separate: there is no automatic backup on the free
  tier. Use manual `mongodump` exports before risky changes and restore into a
  safe database with `mongorestore`; never delete data to "fix" a deploy.
- See [FAILURE_RECOVERY.md](FAILURE_RECOVERY.md) for recovery after failed
  deploys, interrupted executions, uncertain external outcomes, and DLQ
  handling.

## 9. Docker and container deployment (not used by Render Free)

The repository includes `Dockerfile`, `docker-compose.yml`, and prepared
Kubernetes manifests under `deploy/k8s/` for environments that can run
containers. These were **not built or applied** in this environment because
Docker and Kubernetes tooling are unavailable. GitHub Actions now includes a
non-deploying `docker build -t workflow-engine:ci .` validation step. For
container details, see [docker-deployment.md](docker-deployment.md),
[worker-architecture.md](worker-architecture.md), and
[kubernetes-deployment.md](kubernetes-deployment.md). Auto-scaling is prepared
as an optional worker HPA only and is **not live**.

## 10. Manual actions still required

1. Create/authorize a MongoDB Atlas account and create one free M0 cluster,
   database user, and network access rule.
2. Create/authorize a Render account and create the free web service using
   `render.yaml` or the manual settings above.
3. Provide `MONGODB_URI` and `API_KEY_PEPPER` in Render environment settings
   (set `CLIENT_ORIGIN` only for a custom domain). Never put them in Git or
   chat.
4. Provision the first tenant and API key internally.
5. Run the non-destructive live verification in Section 6 and record the
   verified URL and results separately. Until then, no live URL is claimed.
