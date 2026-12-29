# Environment Configuration Guide (Week 4 Task 3)

All configuration is environment based. No secret values are committed in
source, Dockerfiles, Compose, or Kubernetes manifests. The template is
`backend/.env.example`; copy it to `backend/.env` for local development and
never commit `.env`.

## Process role settings (new in Week 4 Task 3)

| Variable | Default | Range/values | Use |
| --- | --- | --- | --- |
| `PROCESS_ROLE` | `all` | `all`, `api`, `worker` | `all`: existing single process (API + WebSocket + startup recovery + retry scheduler). `api`: API + WebSocket + startup recovery, **no** retry scheduler; keep one replica. `worker`: retry/DLQ scheduler group with health listener only; no HTTP API, WebSocket, or startup recovery. |
| `WORKER_CONCURRENCY` | `1` | 1–20 | Maximum tenants a worker process handles in parallel per poll. Each tenant's due retries remain sequential. |
| `WORKER_HEALTH_PORT` | `5100` | 1024–65535 | Internal worker `/health` and `/ready` port. Not exposed publicly. |
| `WORKER_HEALTH_HOST` | `127.0.0.1` | Non-empty host string | Bind address for worker health. Containers and manifests set `0.0.0.0` so Kubernetes/Docker probes can reach it; keep loopback outside containers. |

Role requirements:

- `all` and `api` require `MONGODB_URI` and `API_KEY_PEPPER` (at least 32
  characters).
- `worker` requires `MONGODB_URI`; it does **not** require `API_KEY_PEPPER` and
  never receives it in the provided Compose/Kubernetes configuration.
- In split mode, set `EXECUTION_AUTO_DRIVE_RETRIES=false` on the API so workers
  own durable retries. Do not run multiple API replicas.

## Secrets

| Variable | Required by | Notes |
| --- | --- | --- |
| `MONGODB_URI` | All roles | Local: `mongodb://mongo:27017` in Compose or `mongodb://127.0.0.1:27017`. Production: Atlas M0 `mongodb+srv://...` URI. Never bake into an image or commit. |
| `API_KEY_PEPPER` | `all`, `api`, provisioning | At least 32 random characters. Keep only in the server environment, secret manager, Compose environment, or Kubernetes Secret. Never put in `VITE_` values, frontend env, logs, or images. |
| `API_KEY_PEPPER_VERSION` | Optional | Default `1`; non-secret. |
| TLS certificate/key | Ingress | Not an app env var. Store in a Kubernetes TLS Secret or platform certificate; never commit. |

Docker Compose reads `API_KEY_PEPPER` from your shell or an untracked local
`.env`. Kubernetes Deployments use `secretKeyRef` to the
`workflow-engine-secrets` Secret created with `kubectl`; the example file
contains only `REPLACE_ME` placeholders and is excluded from
`kustomization.yaml`.

## API and server settings

| Variable | Default | Range | Notes |
| --- | --- | --- | --- |
| `NODE_ENV` | `development` | `development`, `test`, `production` | Containers set `production`. |
| `PORT` | `5000` | 1–65535 | API HTTP/WebSocket port. |
| `CLIENT_ORIGIN` | `http://localhost:5173`, or `RENDER_EXTERNAL_URL` when Render sets it | Valid URL | Browser CORS origin and WebSocket origin check. On Render the backend uses the automatic `RENDER_EXTERNAL_URL` (e.g. `https://<service>.onrender.com`); set `CLIENT_ORIGIN` for a custom domain or a non-Render host. Same-origin Compose default is `http://localhost:5000`. |
| `TRUST_PROXY_HOPS` | `0` | 0–5 | Number of trusted proxy hops. `0` locally/direct; `1` behind one Ingress or Render proxy. Do not over-trust. |
| `API_DOCS_ENABLED` | unset | `true`, `false` | Public OpenAPI/Swagger routes. Enabled outside production and disabled in production unless explicitly `true`. |
| `HTTP_TASK_ALLOW_PRIVATE_NETWORK` | unset | `true`, `false` | Outbound HTTP task destination policy. Default `false` in production (blocks loopback, private, link-local, reserved, mapped, and metadata hosts) and `true` outside production for local test mocks. Set `true` only for trusted local/staging targets. |
| `MONGODB_URI` | None (required at start) | `mongodb://` or `mongodb+srv://` | Shared database connection string. |
| `MONGODB_DB_NAME` | `workflow_engine` | 1–63 letters/numbers/`_`/`-` | Shared database name. |
| `MONGODB_MAX_POOL_SIZE` | `10` | 1–100 | Per-process pool size. Applies to API and each worker process. |
| `LOAD_TEST_METRICS_FILE` | Unset | Path | Optional load-test JSONL metrics sink; disabled by default. Do not enable in production containers. |

## Execution, retry, DLQ, and scheduler settings

| Variable | Default | Range | Notes |
| --- | --- | --- | --- |
| `EXECUTION_TIMEOUT_MS` | `30000` | 100–300000 | Overall synchronous execution timeout. |
| `EXECUTION_AUTO_DRIVE_RETRIES` | `true` | `true`, `false` | `true` keeps existing synchronous API behavior. Split deployment sets `false` on API so workers own pending retries. |
| `HTTP_TASK_TIMEOUT_MS` | `5000` | 100–60000 | Default HTTP task timeout. |
| `HTTP_TASK_MAX_RETRIES` | `0` | 0–3 | Legacy retry default when a node has no retry policy. |
| `HTTP_TASK_RETRY_BACKOFF_MS` | `50` | 0–5000 | Legacy retry backoff. |
| `RECOVERY_CLAIM_TTL_MS` | `120000` | 1000–600000 | Startup recovery claim expiry. API role only. |
| `RETRY_CLAIM_TTL_MS` | `60000` | 1000–600000 | Durable retry claim/lease expiry. Must exceed normal attempt time; expired claims become `UNCERTAIN` and DLQ without repeating the external call. |
| `RETRY_SCHEDULER_POLL_INTERVAL_MS` | `1000` | 100–60000 | Worker poll interval. |
| `RETRY_SCHEDULER_BATCH_SIZE` | `20` | 1–100 | Max due retries per tenant per poll. |
| `SCHEDULE_SCHEDULER_POLL_INTERVAL_MS` | `5000` | 100–60000 | Poll interval for published schedule triggers. Runs in the `all` and `api` roles. |
| `WORKER_CONCURRENCY` | `1` | 1–20 | Parallel tenants per worker process. |

## Workflow graph limits

| Variable | Default | Range |
| --- | --- | --- |
| `WORKFLOW_MAX_NODES` | `100` | 1–500 |
| `WORKFLOW_MAX_EDGES` | `250` | 1–1000 |

## Sandbox limits

These hard caps are passed to the Worker Thread sandbox manager.

| Variable | Default | Range |
| --- | --- | --- |
| `SANDBOX_MAX_EXECUTION_TIME_MS` | `1000` | 10–60000 |
| `SANDBOX_MAX_SCRIPT_BYTES` | `10000` | 16–100000 |
| `SANDBOX_MAX_INPUT_BYTES` | `65536` | 1–262144 |
| `SANDBOX_MAX_OUTPUT_BYTES` | `65536` | 1–262144 |
| `SANDBOX_MAX_WORKER_MEMORY_MB` | `64` | 16–512 |
| `SANDBOX_MAX_CONCURRENT_WORKERS` | `2` | 1–64 |
| `SANDBOX_WORKER_STARTUP_TIMEOUT_MS` | `2000` | 10–30000 |
| `SANDBOX_WORKER_SHUTDOWN_TIMEOUT_MS` | `2000` | 10–30000 |

## WebSocket tracing limits

| Variable | Default | Range |
| --- | --- | --- |
| `WS_TRACE_TICKET_TTL_MS` | `30000` | 1000–300000 |
| `WS_TRACE_MAX_CONNECTIONS_PER_TENANT` | `20` | 1–10000 |
| `WS_TRACE_MAX_SUBSCRIPTIONS_PER_CONNECTION` | `20` | 1–1000 |
| `WS_TRACE_MAX_SUBSCRIPTIONS_PER_TENANT` | `100` | 1–10000 |
| `WS_TRACE_HEARTBEAT_INTERVAL_MS` | `30000` | 1000–300000 |
| `WS_TRACE_MESSAGE_RATE_WINDOW_MS` | `10000` | 1000–300000 |
| `WS_TRACE_MESSAGE_RATE_MAX` | `30` | 1–10000 |
| `WS_TRACE_MAX_BUFFERED_BYTES` | `65536` | 1024–10485760 |
| `WS_TRACE_MAX_PAYLOAD_BYTES` | `4096` | 256–1048576 |

WebSocket tickets, connection counts, and trace subscriptions are in-memory in
the API process. Keep one API replica.

## Rate limits

In-memory per API process; no Redis.

| Variable | Default | Range |
| --- | --- | --- |
| `RATE_LIMIT_IP_WINDOW_MS` | `60000` | 1000–3600000 |
| `RATE_LIMIT_IP_MAX` | `100` | 1–100000 |
| `RATE_LIMIT_TENANT_WINDOW_MS` | `60000` | 1000–3600000 |
| `RATE_LIMIT_TENANT_MAX` | `60` | 1–100000 |

## Frontend settings

| Variable | Default | Notes |
| --- | --- | --- |
| `VITE_API_BASE_URL` | unset (same-origin `/api/v1`) | Build-time public API base URL. If unset, the client uses relative `/api/v1` and derives the WebSocket URL from the same origin. Local development example in `frontend/.env.example`: `http://localhost:5000/api/v1`. Only `VITE_` values reach the browser. Never put secrets in frontend environment files. The Docker image builds the default same-origin frontend; override at build time only if you change the API origin. |
| `VITE_WS_URL` | unset (derived from `VITE_API_BASE_URL`) | Build-time public WebSocket URL for live execution traces. Leave unset for the same-origin default. Split deployment example: `wss://<service>.onrender.com/api/v1/ws/executions`. Never put secrets in frontend environment files. |

The production Express instance serves the frontend and API from the same origin,
so the default relative/same-origin request path works without a CORS
dependency. If hosting the frontend separately, set `CLIENT_ORIGIN` to that
origin. A complete production template is in `backend/.env.production.example`
(placeholders only); see [DEPLOYMENT_GUIDE.md](DEPLOYMENT_GUIDE.md).

## Environment validation

`backend/src/config/env.js` validates all values with Zod and exits with code 1
when configuration is invalid. Invalid numeric ranges, role names, missing
`MONGODB_URI`, missing `API_KEY_PEPPER` for API roles, or bad URLs stop startup
before listening. The worker role starts without `API_KEY_PEPPER`.

## Examples

Local single process (`backend/.env`, never commit):

```dotenv
NODE_ENV=development
PORT=5000
CLIENT_ORIGIN=http://localhost:5173
MONGODB_URI=mongodb://127.0.0.1:27017
MONGODB_DB_NAME=workflow_engine
API_KEY_PEPPER=<at least 32 random characters>
PROCESS_ROLE=all
EXECUTION_AUTO_DRIVE_RETRIES=true
```

Split API role, one instance:

```dotenv
PROCESS_ROLE=api
PORT=5000
EXECUTION_AUTO_DRIVE_RETRIES=false
API_KEY_PEPPER=<secret>
MONGODB_URI=<secret Atlas M0 URI>
MONGODB_DB_NAME=workflow_engine
TRUST_PROXY_HOPS=1
CLIENT_ORIGIN=https://workflow.example.com
```

Split worker role:

```dotenv
PROCESS_ROLE=worker
MONGODB_URI=<secret Atlas M0 URI>
MONGODB_DB_NAME=workflow_engine
WORKER_CONCURRENCY=2
WORKER_HEALTH_HOST=0.0.0.0
WORKER_HEALTH_PORT=5100
RETRY_SCHEDULER_POLL_INTERVAL_MS=1000
RETRY_SCHEDULER_BATCH_SIZE=20
RETRY_CLAIM_TTL_MS=60000
```
