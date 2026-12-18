# Operational Limitations, Validation, and Cost Notes (Week 4 Task 3)

## What was actually done

- Added a multi-stage production `Dockerfile` and `.dockerignore` for the real
  Express backend, React frontend build, and backend production dependencies.
- Added a local `docker-compose.yml` with a local MongoDB container, one API
  role container, and one retry-worker role container.
- Added a process-role switch (`PROCESS_ROLE=all|api|worker`), bounded retry
  worker concurrency (`WORKER_CONCURRENCY`), and worker health/readiness
  endpoints on an internal port.
- Added `backend/scripts/container-healthcheck.js` using Node built-ins.
- Added prepared Kubernetes manifests under `deploy/k8s/` with Deployments,
  Service, ConfigMap, Secret references, probes, resource limits, non-root
  read-only security contexts, Ingress TLS termination, optional worker HPA, and
  NetworkPolicy.
- Added tests for retry scheduler bounded concurrency/graceful stop and for real
  worker and API child processes (health, readiness, claim completion, API role
  not running the retry scheduler, clean `SIGTERM` exit).
- Added deployment, worker architecture, environment, scaling, Kubernetes/ECS,
  and operations/cost documentation.

## What was not done

| Item | Status | Reason |
| --- | --- | --- |
| Docker image build | **Not run** | `docker` is not installed in this environment |
| Docker Compose startup | **Not run** | Docker unavailable |
| Kubernetes manifest apply / rollout | **Not run** | No cluster, `kubectl`, `kustomize`, `kind`, or `minikube` available |
| Worker HPA autoscaling | **Not run or verified** | No cluster/metrics server; configuration is prepared only |
| AWS ECS task/service | **Not created** | ECS/Fargate can create AWS charges and does not fit the zero-cost constraint |
| Final production deployment | **Not done** | No Render/Atlas credentials or authorized account action in this environment; final phase prepared `render.yaml`, production config template, and manual steps |
| Separate execution worker group | **Not implemented** | Would require a durable execution queue, leases, and an API contract change; not silently added |
| Change Stream listener | **Not implemented** | Week 2 Task 3 Change Streams are absent from this repository |
| Paid Redis, queue, database, or infrastructure | **Not used** | Violates zero-cost project constraints |

The Node.js API and worker roles were tested directly without Docker. Kubernetes
YAML was parsed and checked structurally; this is not a substitute for applying
it to a cluster.

## Operational limitations

### Single API instance

The API must stay at one replica. Synchronous workflow execution, startup
recovery, in-memory WebSocket tickets, in-memory rate limits, and the in-memory
trace publisher are not safe for multiple API replicas. Kubernetes uses
`replicas: 1` and `strategy: Recreate`. Rolling updates of the API cause brief
downtime; this is deliberate until durable execution leases and shared state
exist.

### Synchronous execution remains in the API

Moving new execution to worker pods is not supported. A POST execution request
still runs the full workflow in the API process. Measured local throughput
plateaued around 19–39 executions/s, and HTTP p50 latency reached 19.8 seconds
at 1,000 concurrent VUs. See [performance-report.md](performance-report.md).

### Retry worker group scope

The worker group only owns durable retry/DLQ scheduling. It does not own new
executions, DLQ replay, startup recovery, or WebSocket connections.

### Live WebSocket trace in split mode

In split role mode, retry workers have their own in-memory trace publisher with
no WebSocket subscribers. Live trace events emitted while a worker completes a
retry are not delivered to WebSocket clients connected to the API process.
Durable execution state, node state, retry records, and DLQ records remain in
MongoDB and are available through the REST API. Live WebSocket delivery is best
effort and is not a durable event stream.

### Retry scheduler limits

- Single poll loop per worker process; multiple processes are coordinated only
  by atomic MongoDB claims.
- Sequential per-tenant retry processing; `WORKER_CONCURRENCY` parallelizes
  across tenants only.
- No priority queue, exact-time scheduling, or lease renewal.
- A retry attempt longer than `RETRY_CLAIM_TTL_MS` can expire and become
  `UNCERTAIN`/DLQ. This prevents automatic duplicate external calls but needs
  operator review.
- All workers poll all active tenants; adding replicas increases MongoDB poll
  traffic.
- Retry claim and expiry safety is tested for concurrent claims and expired
  claims; multi-pod Kubernetes behavior was not run here.

### Sandbox limits

Sandbox Worker Threads run in the API process. Workers above the concurrency
limit are rejected immediately with `SANDBOX_FAILURE` DLQ records. Sandbox
workers are CPU-bound; raising concurrency on small pods can increase latency.

### MongoDB Atlas M0

- Shared free-tier cluster with connection, storage, and operation limits.
- No replica-set failover test or Change Streams were run in this task.
- Indexes are created automatically by `model.init()` on service start; there
  is no separate migration tool.
- Backup remains manual `mongodump` on the free tier.
- Connection pools are per process; adding workers consumes Atlas M0
  connections.

### Security notes

- Tenant authorization stays in the application; Ingress/network policy does
  not replace Bearer API-key authentication.
- TLS terminates at the Ingress/proxy in the prepared deployment. The app reads
  `TRUST_PROXY_HOPS` and `CLIENT_ORIGIN`; set them correctly.
- NetworkPolicy manifests are prepared but not applied/verified. Egress allows
  public HTTP/HTTPS/MongoDB 27017 because Atlas M0 egress IPs are not fixed;
  tighten after Atlas IPs are known.
- Containers run as non-root with all capabilities dropped, read-only root
  filesystem, no service account token, no Docker socket, and no hostPath.
- Secrets must be created in the platform secret store; only references and
  `REPLACE_ME` examples are committed.

### Shutdown and interrupted work

- API and worker handle `SIGTERM`/`SIGINT`, stop taking new work, wait for
  in-flight work, close health/WS/HTTP listeners, stop runtime metrics, and
  disconnect MongoDB.
- Kubernetes termination grace is 30 seconds. A retry attempt that runs longer
  than the grace period can be killed; its claim expires safely as
  `UNCERTAIN`/DLQ without automatic repetition.
- API crash during synchronous execution is handled by startup recovery on next
  API start.

## Monitoring and health checks

- API liveness: `GET /api/v1/health` (process alive).
- API readiness: `GET /api/v1/ready` (MongoDB connected and ping succeeds).
- Worker liveness: `GET /health` on `WORKER_HEALTH_PORT`.
- Worker readiness: `GET /ready` on `WORKER_HEALTH_PORT` (not shutting down,
  scheduler started, MongoDB connected and ping succeeds).
- Container healthcheck: `node backend/scripts/container-healthcheck.js`.
- Logs: structured JSON on stdout via Pino; secrets and sensitive fields are
  redacted. Collect logs with the platform log driver; no log file volume is
  required.
- No Prometheus metrics endpoint is added. Runtime metrics remain optional
  load-test-only JSONL when `LOAD_TEST_METRICS_FILE` is set.

## Cost and free-tier notes

| Resource | Choice | Cost |
| --- | --- | --- |
| Database | MongoDB Atlas M0 | Free tier; limits apply; no paid cluster |
| Production host (approved target) | Render Free single instance | Free; sleeps when idle; no horizontal autoscaling |
| Local container stack | Docker Engine + Compose + local `mongo:8.0` | Free and local only |
| Local Kubernetes | kind/minikube on a developer machine | Free if Docker is available; not available in this environment |
| Cloud Kubernetes (EKS/GKE/etc.) | Not used | Can create cluster, node, load balancer, storage, and egress charges; not approved |
| AWS ECS/Fargate/ALB/ECR/NAT | Not used | Can create AWS charges; rejected for zero-cost constraint |
| Queue/cache | None | No Redis, no paid queue |
| CI | Existing GitHub Actions free runners | Free; CI runs tests, checks, frontend build, and a non-deploying Docker build validation step (added in the final phase; not yet run in GitHub Actions) |

No cloud resources were created in this task. No final production deployment
was performed. The zero-cost single-process deployment remains the production
target until a container platform is explicitly approved and paid-resource
implications are accepted. The final phase prepared the single-instance Render
Free + Atlas M0 deployment; see [DEPLOYMENT_GUIDE.md](DEPLOYMENT_GUIDE.md).
