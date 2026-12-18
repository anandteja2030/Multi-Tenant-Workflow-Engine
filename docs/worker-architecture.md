# Worker Group and Service Role Architecture (Week 4 Task 3)

## Role ownership

The original application runs API, WebSocket tracing, synchronous execution,
startup recovery, and the retry/DLQ scheduler in one process. Week 4 Task 3 adds
a `PROCESS_ROLE` switch with three roles while preserving `all` as the default.

| Responsibility | `all` | `api` | `worker` |
| --- | --- | --- | --- |
| HTTP API, static frontend, docs | Yes | Yes | No |
| Live WebSocket trace gateway and ticket service | Yes | Yes | No |
| Synchronous workflow execution and DLQ replay | Yes | Yes | No |
| Startup recovery for interrupted executions | Yes | Yes | No |
| Retry/DLQ scheduler | Yes | No | Yes (worker group) |
| Retry/DLQ claim, lease, and expiry handling | Yes | No | Yes |
| Health endpoint | `/api/v1/health` | `/api/v1/health` | `/health` on `WORKER_HEALTH_PORT` |
| Readiness endpoint | `/api/v1/ready` | `/api/v1/ready` | `/ready` on `WORKER_HEALTH_PORT` |

MongoDB Change Streams are **not implemented** (Week 2 Task 3 was not
implemented). There is no Change Stream listener role in this repository.

## Why only the retry/DLQ scheduler is separated

The current architecture cannot safely split synchronous execution into a
separate worker group without a new durable execution queue:

- `POST /api/v1/executions` starts and runs a workflow synchronously in the API
  process and returns the terminal result. Existing clients and tests depend on
  that contract.
- New executions have no durable "ready to claim" queue with execution leases.
  Adding one would change the execution API and requires new lease, retry, and
  crash-recovery behavior. That change is not part of this task and is not
  silently introduced.
- WebSocket trace tickets, rate-limit counters, and the trace publisher are
  in-memory per API process. Splitting WebSocket into another process would need
  a shared ticket store and a cross-process event bus. Without Change Streams or
  Redis, that is not safely available.
- Retry tasks already have durable MongoDB records, tenant-scoped indexes,
  atomic claims, claim expiry, DLQ integration, and tests for concurrent
  claims and expired leases. The retry/DLQ scheduler is therefore the one
  background responsibility that can be moved to a worker group safely.

Consequences that are documented, not hidden:

- **API must remain one replica.** Startup recovery assumes the API process owns
  live synchronous executions. A second API replica starting recovery could
  mark the first replica's live executions as interrupted. API rate limits,
  WebSocket tickets, and the trace hub are also in-memory per process. The
  Kubernetes API Deployment uses `replicas: 1` and `strategy: Recreate`.
- **Worker pods must not run startup recovery.** Only the `all` and `api` roles
  run it.
- **In split role mode, API sets `EXECUTION_AUTO_DRIVE_RETRIES=false`.** The
  worker group owns durable retries and DLQ scheduling. With `true`, the API
  would drive retries inline; atomic claims still prevent duplicate execution,
  but ownership would be unclear.
- **Live WebSocket trace events from workers are not bridged to API
  subscribers.** The trace publisher is in-memory per process. The worker
  persists execution transitions, retry state, and DLQ records in MongoDB;
  clients can use the REST snapshot/reconcile path. WebSocket live delivery is
  best effort and remains authoritative only for events emitted in the API
  process.
- **DLQ replay and new executions stay in the API role.** They execute
  synchronously in the API process.

## Safe transition plan

1. Keep the zero-cost single-process deployment on `PROCESS_ROLE=all` (the
   default) until the split stack is verified.
2. Create the production secret with `MONGODB_URI` and `API_KEY_PEPPER`.
3. Start one API instance with `PROCESS_ROLE=api`,
   `EXECUTION_AUTO_DRIVE_RETRIES=false`, and the normal API port.
4. Start one worker with `PROCESS_ROLE=worker`, `WORKER_CONCURRENCY=1` (raise
   later), and a private health port. Confirm `/ready`.
5. Submit a workflow with a transient failure and confirm it returns `WAITING`,
   the worker completes it, and no duplicate external attempt occurs.
6. Raise `WORKER_CONCURRENCY` or worker replicas gradually. Watch MongoDB
   connection use and retry lag.
7. To roll back, stop the workers, start one `PROCESS_ROLE=all` instance, and
   restore inline retry driving if required. Do not run multiple API replicas
   during rollback.

Never run two API instances that both perform startup recovery or own
in-memory WebSocket state. Multiple worker instances are safe for retry claims
because claims are atomic, but all workers poll all active tenants; scaling adds
polling load on MongoDB.

## Worker-group coordination

### Durable retry claims and leases

The existing `RetryTask` collection stores each durable retry with a tenant ID,
execution ID, node ID, attempt number, policy snapshot, next attempt time, and
claim fields.

- A worker claims due work with an atomic `findOneAndUpdate` filtered by
  `tenantId`, `status: "PENDING"`, and `nextAttemptAt <= now`. It sets
  `status: "CLAIMED"`, a unique `claimId`, `claimedAt`, and `claimExpiresAt`.
- The lease is `claimExpiresAt`, derived from `RETRY_CLAIM_TTL_MS` (default
  60,000 ms, range 1,000–600,000 ms).
- Only one worker can win a given claim. Existing tests prove concurrent
  scheduler claims do not run the same retry twice.
- Expired claims are found with `claimExpiresAt <= now`. The worker marks the
  retry `UNCERTAIN`, records the attempt as uncertain, moves it to the DLQ with
  error category `UNKNOWN` / `EXTERNAL_OUTCOME_UNKNOWN`, and does **not** repeat
  the external call. Existing tests cover this expiry path.
- There is no lease renewal. A retry attempt that runs longer than the claim
  TTL can be treated as expired and marked uncertain. Size `RETRY_CLAIM_TTL_MS`
  above the longest expected attempt time. This is a safety tradeoff: no
  automatic duplicate side effect.

### Concurrency and bounds

- `WORKER_CONCURRENCY` (default `1`, range 1–20) bounds how many tenants one
  worker process handles in parallel. Each tenant's due retries are still
  processed sequentially by that worker call.
- `RETRY_SCHEDULER_POLL_INTERVAL_MS` (default 1,000 ms) sets the poll interval.
- `RETRY_SCHEDULER_BATCH_SIZE` (default 20, range 1–100) bounds due retries
  processed per tenant per poll.
- `RETRY_SCHEDULER_POLL_INTERVAL_MS` and batch limits bound database work. There
  is no unbounded queue in memory.
- Multiple pods form a worker group. Each pod polls all active tenants, but
  atomic tenant-scoped claims prevent duplicate retries. Increasing replicas
  increases polling traffic; tune poll interval and concurrency with MongoDB M0
  limits.
- Configuration changes apply after a pod restart or rolling update.

### Tenant isolation

- Each tenant is processed with a verified tenant context. All retry, execution,
  node, Saga, and DLQ queries use tenant-leading indexes and a verified
  `tenantId`; no worker query crosses tenants for work execution.
- A failure in one tenant is logged and does not stop work for other tenants.
- The worker's readiness check only pings the database; it does not expose
  tenant data.

### Interrupted work and crash recovery

- **API crash during synchronous execution:** on API startup, recovery claims
  active executions atomically and marks interrupted forward work failed with
  `EXECUTION_INTERRUPTED` (or resumes only safe persisted compensation states).
  It does not repeat unknown external effects. This is existing Week 2/3
  behavior, owned by the API role.
- **Worker crash during a claimed retry:** the claim remains in MongoDB until
  `claimExpiresAt`. The next worker poll marks it `UNCERTAIN`, creates a DLQ
  record, and does not repeat the external call automatically. An operator must
  review and replay with explicit confirmation where required.
- **Graceful worker shutdown:** `SIGTERM` marks the worker not ready, stops the
  timer, stops taking new tenant work, and waits for in-flight tenant work
  before closing the health server and database connection. A unit test covers
  stopping new tenant claims and waiting for in-flight work; an integration test
  covers `SIGTERM` exit code 0.
- **Shutdown timeout:** the application has a 10-second shutdown warning timer;
  Kubernetes `terminationGracePeriodSeconds` is 30 seconds. If a retry attempt
  runs longer than the grace period, the pod can be killed; its claim expiry
  path then prevents an automatic duplicate external call.

### Health and readiness

Worker role:

- `GET /health` returns HTTP 200 while the process is alive.
- `GET /ready` returns HTTP 200 only when the worker is not shutting down, the
  scheduler is started, MongoDB is connected, and a `ping` succeeds. Otherwise
  it returns HTTP 503.
- These routes listen on `WORKER_HEALTH_HOST:WORKER_HEALTH_PORT` (default
  `127.0.0.1:5100`). Containers set `WORKER_HEALTH_HOST=0.0.0.0`; the port is
  internal and no Service or Ingress exposes it.

API role:

- Existing `GET /api/v1/health` and `GET /api/v1/ready` endpoints are used for
  liveness and readiness. Readiness pings MongoDB.

## What is not implemented

- A separate execution worker group with a durable execution queue.
- Change Stream listener (Change Streams not implemented).
- Distributed WebSocket service or cross-process live trace delivery.
- Redis, a paid queue, or any new paid infrastructure.
- Multi-API active/active coordination, shared rate-limit store, or shared
  WebSocket ticket store.

The worker group above is real and tested with Node.js processes. It is not
claimed to coordinate synchronous new-execution work, WebSocket live events, or
multi-API recovery. See [operations-and-cost.md](operations-and-cost.md) for
the operational limits and [performance-report.md](performance-report.md) for
measured bottlenecks.
