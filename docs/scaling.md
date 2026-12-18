# Scaling Guide (Week 4 Task 3)

This guide describes what can scale safely in the current architecture and what
cannot. It is based on the measured local results in
[performance-report.md](performance-report.md) and the role design in
[worker-architecture.md](worker-architecture.md).

## Current scaling boundaries

| Component | Current scaling behavior | Safe to scale horizontally? |
| --- | --- | --- |
| API process (`PROCESS_ROLE=all`/`api`) | Synchronous workflow execution in one Node.js process; in-memory rate limits, WebSocket tickets, and trace publisher | **No** — keep 1 replica |
| Retry/DLQ scheduler (`PROCESS_ROLE=worker`) | Durable `RetryTask` records with atomic tenant-scoped claims and claim-expiry lease | **Yes** — multiple worker pods are safe for retry claims |
| MongoDB | Single shared database (Atlas M0 in the free-tier target) | External dependency; limited by M0 tier |
| Frontend | Static Vite build served by the Express API | Served by the single API instance; use a CDN only if separately approved |
| Workflow execution | Synchronous in API request; no durable execution worker queue | **No separate execution worker group yet** |
| WebSocket live tracing | In-memory per API process | Tied to the single API replica |
| Change Streams | Not implemented | N/A |

Measured local limits from the performance report:

- API CPU averaged about 94–107% of one core across mixed profiles, with peaks
  of 130–147%. Event-loop delay p95 was 20–44 ms and maximum reached 149 ms at
  1,000 VUs.
- HTTP p50 latency grew from 420 ms at 10 VUs to 19.8 seconds at 1,000 VUs
  because execution is synchronous. Throughput stayed roughly 19–39
  executions/s on the 4 vCPU / 8 GiB local host.
- MongoDB command latency stayed low (p50 4.7–8.0 ms, p95 10.3–19.2 ms) and the
  default pool of 10 had zero checkout failures. Increasing the pool to 50
  degraded performance in an earlier 2 vCPU / 4 GiB experiment and was not
  adopted.
- The sequential retry scheduler had p95 scheduler lag of 3.8 seconds when 100
  retries were due together. Worker concurrency across tenants is now
  configurable, but each tenant is still processed sequentially.
- Sandbox workers reject work above their concurrency limit rather than queue.
  With 2 workers and 20 VUs, 200 of 514 executions failed with sandbox
  concurrency rejections.

## Scaling the API

Do not increase API replicas until these are implemented and tested:

1. A durable execution queue with atomic claims and leases, so startup recovery
   does not treat another replica's live executions as interrupted.
2. A shared rate-limit store or an approved edge rate limit.
3. A shared WebSocket ticket store.
4. A cross-process live trace event mechanism (for example Change Streams after
   explicit approval and implementation, or another approved broker).

Until then:

- Keep `replicas: 1` in Kubernetes and one API container in Compose.
- Scale the API vertically (CPU and memory) within the chosen host limits.
- Keep `EXECUTION_AUTO_DRIVE_RETRIES=false` when workers are running, so the API
  does not block on inline retries and workers own durable retries.
- Reduce load with the existing in-memory rate limits. The defaults are 100
  requests per IP per minute and 60 requests per verified tenant/key per minute.
- Keep `TRUST_PROXY_HOPS` exact for the proxy path; never over-trust hops.

The vertical resource suggestions in the manifests (API requests 250m/512Mi,
limits 1500m/1Gi) are starting points; validate against real workload and host
capacity.

## Scaling the retry/DLQ worker group

Safe scaling levers:

| Lever | Default | Range | Effect |
| --- | --- | --- | --- |
| Worker replicas | 2 in K8s; 1 in Compose | Cluster/capacity dependent | More claimers; atomic claims prevent duplicate retries; each replica polls all tenants |
| `WORKER_CONCURRENCY` | 1 (2 in manifests) | 1–20 | Parallel tenants per worker process; each tenant's due records remain sequential |
| `RETRY_SCHEDULER_BATCH_SIZE` | 20 | 1–100 | Due retries per tenant per poll |
| `RETRY_SCHEDULER_POLL_INTERVAL_MS` | 1,000 ms | 100–60,000 ms | Faster polling lowers retry wait/lag but increases MongoDB command load |
| `RETRY_CLAIM_TTL_MS` | 60,000 ms | 1,000–600,000 ms | Must exceed the longest expected retry attempt to avoid marking live attempts uncertain |

Rules for safe worker scaling:

1. Keep claims atomic; never bypass the scheduler with a custom loop that does
   not use the existing claim path.
2. Do not set `RETRY_CLAIM_TTL_MS` below the longest expected external task
   timeout plus processing time. Expired claims become `UNCERTAIN` and move to
   the DLQ without repeating the external call.
3. Size worker replicas and concurrency with MongoDB Atlas M0 connection and
   operation limits in mind. Each API and worker process has its own pool
   (`MONGODB_MAX_POOL_SIZE`, default 10).
4. Watch retry scheduler lag, DLQ creation, uncertain retry/delivery outcomes,
   MongoDB connection use, and CPU throttling. The local performance report
   measured scheduler lag; the K8s HPA is prepared but not verified.
5. Scale down one pod at a time and allow graceful termination. A worker stops
   taking new tenants on `SIGTERM` and waits for in-flight work.
6. Keep `terminationGracePeriodSeconds` longer than the normal in-flight work
   you expect. A pod killed during an attempt leaves a claim that expires safely
   as `UNCERTAIN`/DLQ rather than repeating external calls.

Worker HPA:

- `deploy/k8s/worker-hpa.yaml` sets 1–4 replicas at 70% CPU with scale-up and
  scale-down stabilization.
- It is **prepared only**: no cluster or metrics server was available, and no
  autoscaling run was verified. Enable it only after load testing on your
  cluster.

## Scaling sandbox work

- `SANDBOX_MAX_CONCURRENT_WORKERS` (default 2, max 64) controls concurrent
  Worker Thread sandbox executions per process.
- Raising workers from 2 to 8 improved local sandbox throughput from 20.45 to
  26.98 executions/s, but API CPU averaged 2.4 cores and per-request latency
  rose. The sandbox is CPU-bound and starts/stops a worker per task.
- More sandbox concurrency than available CPU gives diminishing returns. Size
  sandbox limits with API CPU limits; do not oversubscribe the pod.
- Sandbox overload fails fast with `SANDBOX_FAILURE` DLQ records rather than
  queueing. Do not raise concurrency blindly without measuring failure and DLQ
  growth.

## Scaling MongoDB

- Production target is MongoDB Atlas M0, shared by API and workers.
- Use tenant-leading indexes already declared by the models; indexes are
  created automatically on startup (`model.init()`).
- Monitor Atlas M0 connection limits, storage, operations, and slow queries.
- Keep `MONGODB_MAX_POOL_SIZE` small for M0. The default 10 had no checkout
  failures locally; a pool of 50 was measured as worse in an earlier experiment
  and is not recommended.
- No database-per-tenant, Redis, or paid queue is introduced.

## Future execution worker group

A true execution worker group for new workflows requires an approved design
change:

- Durable execution queue records with atomic claims and leases.
- An API contract for asynchronous start/status (or a waiting/polling response
  model) without breaking existing synchronous clients.
- Crash recovery that distinguishes live leased workers from dead workers.
- Idempotent side-effect handling for interrupted external tasks.
- Cross-process trace delivery if live WebSocket trace is required for work
  executed outside the API process.

Those pieces are not implemented here and are not claimed to be safe today.
The implemented worker group covers durable retry/DLQ scheduling only.

## Free-tier deployment scaling

- **Render Free:** one small instance, sleeps after idle time, no horizontal
  autoscaling. Keep `PROCESS_ROLE=all` on that target; it fits the single
  process architecture.
- **MongoDB Atlas M0:** free tier with connection/storage/operation limits; no
  paid scaling.
- **Local Docker Compose:** scales the worker service with
  `docker compose up -d --scale worker=3` only if you remove the fixed Compose
  container name/ports conflict (the worker publishes no host port). MongoDB
  and API remain single instances. This local scaling was not run because Docker
  is unavailable in the task environment.
- **Kubernetes:** manifests support worker replicas and an optional HPA, but no
  cluster was deployed and no autoscaling was verified. A free local kind
  cluster can be used when Docker is available; cloud clusters and AWS ECS can
  create charges and were not used.
