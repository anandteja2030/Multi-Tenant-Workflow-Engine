# Docker Deployment Guide (Week 4 Task 3)

## Validation status

Docker is **not installed** in the task environment (`docker: command not found`).
Therefore:

- The image was **not built** and was **not started** in this environment.
- The Compose stack was **not started**.
- The Dockerfile, `.dockerignore`, Compose file, and Kubernetes manifests were
  reviewed statically.
- The Node.js process roles were tested directly with Node.js and the backend
  test suite (see [worker-architecture.md](worker-architecture.md) and
  [operations-and-cost.md](operations-and-cost.md)).

Do not treat the commands below as executed. They are the reproducible
commands to run on a machine with Docker Engine and Docker Compose v2.

## Image design

The root [Dockerfile](../Dockerfile) builds one multi-stage production image
that runs both the API role and the retry worker role. The role is selected with
`PROCESS_ROLE`; the default `all` keeps the existing single-process behavior.

| Stage | Purpose | Notes |
| --- | --- | --- |
| `frontend-build` | Builds the React app with Vite | Installs the lockfile dependencies in the builder stage only; copies `frontend/dist` to the runtime image |
| `backend-deps` | Installs backend production dependencies | Runs `npm ci --omit=dev --workspace @workflow-engine/backend --include-workspace-root=false`; no devDependencies, Vite, React, or test packages |
| `runtime` | Minimal Node.js runtime | `node:24.22.1-bookworm-slim`, non-root user `node` (uid 1000), backend source, backend production `node_modules`, built frontend, healthcheck and provisioning scripts |

Runtime properties:

- Base image tag is pinned to Node.js `24.22.1`; `npm ci` uses the committed
  `package-lock.json`. Pin the base image digest as well if your registry
  requires stricter reproducibility.
- No `.env` file, API key, pepper, or MongoDB connection string is copied into
  the image. `.dockerignore` excludes environment files and local secrets.
- The API and built frontend are served by the same Express process when
  `PROCESS_ROLE=all` or `api`. The worker role does not start an HTTP API or
  WebSocket gateway.
- `STOPSIGNAL SIGTERM` and the application signal handlers stop accepting new
  work, wait for in-flight work, close connections, and exit.
- `HEALTHCHECK` uses `backend/scripts/container-healthcheck.js` (Node.js
  built-ins only, no `curl` or `wget`): API/all roles call `/api/v1/health`;
  worker roles call `/health` on `WORKER_HEALTH_PORT`.
- The application runs with `NODE_ENV=production`. Run containers with a
  read-only root filesystem and a writable `/tmp` tmpfs if the platform supports
  it; the application writes logs to stdout, not to its root filesystem.
- No Docker socket, host path, or privileged capability is required or mounted.

## Build the image

From the repository root:

```bash
docker build -t workflow-engine:local .
```

The image does not contain credentials. Build arguments only select the Node
version (`--build-arg NODE_VERSION=24.22.1` by default).

## Local stack with Docker Compose

[docker-compose.yml](../docker-compose.yml) defines three services:

| Service | Role | Ports | Notes |
| --- | --- | --- | --- |
| `mongo` | Local MongoDB 8.0 | None published | Local development only; no auth; named volume `mongo-data` |
| `api` | `PROCESS_ROLE=api` | `127.0.0.1:5000` | Serves API, built frontend, and WebSocket trace; no retry scheduler |
| `worker` | `PROCESS_ROLE=worker` | Internal 5100 | Retry/DLQ worker group; no HTTP API; health only |

The API sets `EXECUTION_AUTO_DRIVE_RETRIES=false`, so the worker process owns
durable retries and DLQ scheduling. The Compose API is a single instance.
`TRUST_PROXY_HOPS=0` because there is no proxy in the local stack.

Set a local secret in your shell (never commit it) and start the stack:

```bash
# Generate a local-only pepper; keep it out of Git and logs.
export API_KEY_PEPPER="$(node -e "console.log(require('crypto').randomBytes(48).toString('base64url'))")"

docker compose up -d --build
```

Compose reads `.env` only for variable substitution if you create one locally;
`.env` is ignored by Git and `.dockerignore`. The real `API_KEY_PEPPER` is
passed as an environment variable and is never baked into the image.

For a local stack against Atlas M0 instead of the local `mongo` container, set
`MONGODB_URI` in your shell before starting. The default points only at the
local `mongo` service. For production, use a platform secret or Kubernetes
Secret, not Compose.

### Health checks

```bash
curl -fsS http://127.0.0.1:5000/api/v1/health
curl -fsS http://127.0.0.1:5000/api/v1/ready
docker compose exec worker node backend/scripts/container-healthcheck.js
docker compose ps
```

Expected:

- `/api/v1/health` returns HTTP 200 with `status: "ok"`.
- `/api/v1/ready` returns HTTP 200 with `status: "ready"` and
  `database: "connected"` only after MongoDB is reachable.
- The worker has no published port. Its internal health endpoints are
  `/health` and `/ready` on port 5100 in the Compose network.

### Indexes and migrations

There is no separate migration command. The backend connects to MongoDB and
creates the declared model indexes with `model.init()` before the API or worker
becomes ready. Startup recovery for interrupted synchronous executions runs
only in the API role. Do not run recovery from worker pods.

### Provision a tenant in the local stack

The provisioning script is included in the image. It prints the raw API key
once; do not commit or paste that key into shared logs.

```bash
docker compose exec api node backend/scripts/provision-tenant.js \
  --name "Demo tenant" --slug demo-tenant --role tenant_admin
```

### Logs

```bash
docker compose logs -f api worker
docker compose logs --tail=200 api
```

Logs are structured JSON on stdout. The logger redacts authorization headers,
API keys, peppers, passwords, tokens, and MongoDB URIs.

### Stop and clean up

```bash
# Stop containers and keep the local MongoDB named volume.
docker compose down

# Stop containers and remove the local MongoDB volume (local development data only).
docker compose down -v
```

`docker compose down -v` deletes the local `mongo-data` volume. Use it only for
local development data you no longer need. Do not run it against a production
database; production uses Atlas M0 and is not stored in this volume.

### Clean up the image

```bash
docker image rm workflow-engine:local
```

## Security defaults in Compose

- Containers run as the non-root `node` user from the image.
- `cap_drop: [ALL]` and `no-new-privileges:true` are set for API and worker.
- `read_only: true` with `/tmp` tmpfs is set for API and worker.
- No Docker socket and no sensitive host path is mounted. The only host-backed
  storage is the local named volume for the local `mongo` service.
- API binds to `127.0.0.1:5000` only; the worker health port is not published.
- Resource limits: API 1.5 CPU / 1 GiB; worker 0.5 CPU / 512 MiB.
- `init: true` forwards signals and reaps child processes.
- TLS is not terminated by Compose. For a public deployment, terminate TLS at a
  trusted proxy or Ingress, set `CLIENT_ORIGIN` to the public HTTPS origin, and
  set `TRUST_PROXY_HOPS` to the exact number of trusted proxy hops (1 behind one
  ingress). Keep `TRUST_PROXY_HOPS=0` when there is no proxy.

## Render Free note

The approved zero-cost production target remains Render Free single-instance
deployment, which does not require Docker. Do not deploy the Compose stack to a
paid host. The image and worker manifests are prepared for environments that
can run containers. The final phase added a non-deploying `docker build`
validation step to GitHub Actions; it was not run locally because Docker is
unavailable. See [DEPLOYMENT_GUIDE.md](DEPLOYMENT_GUIDE.md) for the manual
zero-cost deployment steps. Live deployment was not performed.
