# Concurrent Workflow Stress and Performance Report (Week 4 Task 2)

## 1. Outcome

The local stress suite demonstrates **1,000 concurrent executing workflow
pipelines** in the `p1000` profile: 1,000 constant k6 VUs plus one dashboard
VU, 1,312 submitted executions, peak 1,000 active and 1,000 executing
persisted executions, 100% HTTP success, 100% expected outcomes, and all 1,312
executions persisted as `COMPLETED` with zero leftover active executions.

This is a **local result only**. No deployed production load test was run, and
no production result is claimed. The target was 1,000 concurrent pipelines;
**more than 1,000 (for example 2,000) was not tested**.

MongoDB Change Streams are not implemented in this repository (Week 2 Task 3
was not implemented). Change Stream lag and Change Stream-triggered workflow
scenarios are therefore **N/A** and are not estimated or faked.

The full suite is reproducible with the commands in Section 9. Raw JSON results
for all 14 profiles are committed in `load-tests/reports/local/`.

## 2. Environment and configuration

| Item | Value |
| --- | --- |
| Host | Local cloud sandbox VM, Linux 4.19.0-gvisor x86_64 |
| CPU / RAM | 4 vCPU, 8 GiB RAM (8,589,934,592 bytes) |
| Co-location | k6, API server, ephemeral MongoDB, and mock external service share the same VM |
| Node.js | v24.22.1 |
| npm | 11.19.1 |
| k6 | v2.4.0 (go1.26.11, linux/amd64) |
| MongoDB | 8.3.16 via `mongodb-memory-server` 12.0.0, ephemeral standalone, WiredTiger, no auth/TLS, no replica set |
| Database name | `workflow_engine_loadtest_<pid>_<timestamp>` (isolated per run) |
| API mode | `NODE_ENV=production`, one API process |
| Rate limits during load runs | `RATE_LIMIT_IP_MAX=100000`, `RATE_LIMIT_TENANT_MAX=100000` per 60 s (raised only for the spawned test process) |
| Execution timeout | `EXECUTION_TIMEOUT_MS=30000` |
| HTTP task timeout | `HTTP_TASK_TIMEOUT_MS=5000` |
| Retry scheduler | poll `1000 ms`, batch `20`, claim TTL `60000 ms` |
| Retry driving | `EXECUTION_AUTO_DRIVE_RETRIES=true` except `scheduler` profile (`false`) |
| MongoDB pool | `MONGODB_MAX_POOL_SIZE=10` (default) |
| Sandbox workers | `2` default; `8` in `sandbox_w8`; `2` in `sandbox_overload` |
| WebSocket limits | 25 connections/tenant, 1 subscription/connection, 25 subscriptions/tenant, message rate 100 |
| Runtime metrics | Enabled via `LOAD_TEST_METRICS_FILE`: event-loop delay, CPU/memory, MongoDB command monitoring, pool events, sandbox counters, WebSocket gauges |

All final runs include the runtime-metrics instrumentation overhead. The host is
a shared VM; repeated runs showed noticeable variance (for example baseline
throughput ranged from about 19 to 54 executions/s and `p100` from about 34 to
50 executions/s across runs). The tables below report the single final run
stored in each committed JSON file; they are samples, not statistical
guarantees.

## 3. Concurrency definitions

| Term | Definition used in this report |
| --- | --- |
| Submitted | k6 `execution_attempts` counter: each started `POST /api/v1/executions` request, including 409 conflicts. Final runs had 0 conflicts. |
| Active | Persisted executions whose `[createdAt, completedAt]` interval overlaps the peak, plus in-flight submissions. Reported as `peakConcurrentActive`. |
| Executing | Persisted executions in `RUNNING` whose `[startedAt, completedAt]` interval overlaps the peak. Reported as `peakConcurrentExecuting`. |
| Waiting | Executions in `WAITING` during a durable retry delay, or nodes in `RETRY_SCHEDULED`; counted from retry records and persisted status. |
| Completed | HTTP 2xx responses and persisted terminal executions (`COMPLETED`, `FAILED`, `COMPENSATED`, `CANCELLED`). |
| Expected outcome | HTTP 2xx and persisted terminal status matches the workflow expectation (for example transient retry workflows complete, compensation workflows end `COMPENSATED`, permanent failures end `FAILED`, and sandbox overload failures are expected to fail). |
| Target concurrency | k6 VUs. Each VU maps to a unique workflow via `(__VU - 1) % WORKFLOWS.length`; seed counts exceed maximum VUs plus the dashboard VU. The unique partial index `(tenantId, activeLock)` allows one active execution per workflow. |

The synchronous `POST /api/v1/executions` API returns only after the workflow
finishes (including inline retries when `EXECUTION_AUTO_DRIVE_RETRIES=true`).
HTTP request duration therefore includes execution time. In the `scheduler`
profile, POST returns `WAITING` and k6 polls until the background scheduler
completes the retry.

## 4. Scenarios

| Profile | Load shape | Seeded workflows | Notes |
| --- | --- | --- | --- |
| `baseline` | 10 VUs, 10 s | 2 tenants × 6 | Low-load reference |
| `ramp` | 10 → 25 → 50 → 100 VUs, 5 s stages | 10 × 11 | Gradual concurrency increase |
| `p100` | 100 VUs, 15 s | 10 × 11 | 100 concurrent pipelines |
| `p500` | 500 VUs, 20 s | 25 × 21 | 500 concurrent pipelines |
| `p1000` | 1,000 VUs, 20 s | 50 × 21 | 1,000 concurrent pipeline target |
| `sustained` | 100 VUs, 60 s | 10 × 11 | Steady-state memory and latency |
| `burst` | 0 → 500 VUs in 2 s, 6 s hold, 2 s ramp down | 25 × 21 | Sudden burst |
| `failure_heavy` | 100 VUs, 20 s | 10 × 11 | 40% transient retries, 30% Saga compensation, 30% permanent DLQ failures |
| `scheduler` | 100 VUs × 1 iteration, max 90 s | 10 × 11 | Durable retry scheduler with inline retry driving disabled |
| `sandbox` | 2 VUs, 10 s, 2 workers | 1 × 3 | Worker Thread transform at default worker limit |
| `sandbox_w8` | 8 VUs, 10 s, 8 workers | 2 × 5 | Worker Thread transform with 8 workers |
| `sandbox_overload` | 20 VUs, 10 s, 2 workers | 5 × 5 | Sandbox concurrency-limit rejection and DLQ creation |
| `websocket` | 100 WS clients across 5 tenants | 5 × 20 | Ticket, handshake, subscription, live delivery |
| `recovery` | SIGKILL during long delay + waiting retry | 1 × 2 | Restart recovery and scheduler resume |

Mixed profiles use a deterministic mix of short delay, small DAG, condition,
and larger DAG workflows. The dashboard scenario uses one additional VU and
calls the tenant and platform admin overview endpoints. External HTTP tasks
call only the local mock server (`/ok`, `/flaky`, `/always-503`,
`/compensate`).

## 5. Results

### 5.1 Mixed workflow profiles

All values are from the final committed JSON files. HTTP p50/p95/p99 are
request durations in milliseconds. Outcomes are persisted terminal statuses:
C = `COMPLETED`, F = `FAILED`, Comp = `COMPENSATED`.

| Profile | Submitted | HTTP ok | Expected | Outcomes | Throughput (exec/s) | HTTP p50 / p95 / p99 (ms) | Peak active / executing | Execution p50 / p95 (ms) | Node p50 / p95 (ms) |
| --- | ---: | ---: | ---: | --- | ---: | --- | --- | --- | --- |
| `baseline` | 228 | 100% | 100% | 228 C | 19.40 | 420.47 / 643.36 / 716.65 | 10 / 10 | 313.5 / 448.95 | 21 / 126.85 |
| `ramp` | 638 | 100% | 100% | 638 C | 28.95 | 1057.17 / 2658.21 / 3293.91 | 86 / 78 | 793.5 / 2087.1 | 64.5 / 308.15 |
| `p100` | 592 | 100% | 100% | 592 C | 34.44 | 2520.81 / 4137.9 / 4542.33 | 100 / 99 | 1865 / 3231.35 | 139 / 415.1 |
| `p500` | 605 | 100% | 100% | 605 C | 21.37 | 22144.28 / 25140.93 / 25533.88 | 493 / 491 | 13186 / 18403 | 937 / 2332.15 |
| `p1000` | 1312 | 100% | 100% | 1312 C | 32.91 | 19795.54 / 27537.3 / 29081.7 | 1000 / 1000 | 14982 / 22088.1 | 998 / 2603 |
| `sustained` | 1735 | 100% | 100% | 1735 C | 28.25 | 3395.8 / 5341.57 / 6414.18 | 99 / 99 | 2616 / 4147 | 190 / 533.55 |
| `burst` | 519 | 100% | 100% | 519 C | 22.23 | 18437.19 / 20143.13 / 20413.67 | 492 / 487 | 12960 / 16337.6 | 946.5 / 2406.05 |

Additional observations:

- `p1000` end-to-end duration (submit to persisted terminal state) p50/p95 was
  20,528 / 28,538 ms. `p500` end-to-end p50/p95 was 22,267 / 25,255.8 ms.
- `p1000` had 1,312 submitted attempts from 1,000 constant VUs because faster
  workflows completed and their VU started another iteration within the 20 s
  window. Peak active and peak executing both reached 1,000. All 1,312
  executions completed, with 0 leftover active executions and 0 DLQ records.
- `sustained` ran 60 s with 100 VUs, 1,735 completed executions, 0 failures,
  0 leftover active executions, and no growth in leftover state. Server RSS
  peaked at 455 MB.
- `failure_heavy` and `scheduler` are reported separately in Section 5.2
  because their expected outcomes include failures and retries.

### 5.2 Resources, MongoDB, event loop, and dashboard

CPU is the Node API process as a percentage of one core (100% = one full core;
the host has 4 vCPU). RSS is the API process maximum. Event-loop delay is the
peak p95 and maximum of the runtime-metrics sampling windows. MongoDB latency
is from command monitoring. Pool is maximum checked-out connections / checkout
failures. Dashboard p95 is the tenant overview / platform overview endpoint
duration under the concurrent dashboard VU.

| Profile | CPU avg / peak (% of 1 core) | RSS max (MB) | Heap used max (MB) | Event loop p95 / max (ms) | MongoDB p50 / p95 / p99 (ms) | Pool max / failures | Dashboard tenant / platform p95 (ms) |
| --- | --- | ---: | ---: | --- | --- | --- | --- |
| `baseline` | 93.99 / 137.64 | 369 | 111 | 25.17 / 50.82 | 7.9 / 18 / 25.8 | 10 / 0 | 137.86 / 121.99 |
| `ramp` | 100.65 / 129.4 | 435 | 149 | 20.66 / 43.78 | 5.7 / 10.8 / 14.5 | 10 / 0 | 240.36 / 247.8 |
| `p100` | 105.73 / 135.62 | 444 | 168 | 24.76 / 43.19 | 5.1 / 12.3 / 16.7 | 10 / 0 | 663.15 / 444.08 |
| `p500` | 103.62 / 131.81 | 508 | 206 | 44.01 / 78.25 | 7.8 / 19.2 / 27.2 | 10 / 0 | 8657.76 / 1914.13 |
| `p1000` | 93.98 / 146.61 | 626 | 293 | 39.81 / 149.29 | 4.7 / 10.3 / 15.6 | 10 / 0 | 5096.75 / 2548.53 |
| `sustained` | 104.44 / 143.77 | 455 | 179 | 29.7 / 46.92 | 6.7 / 14.8 / 21.7 | 10 / 0 | 550.46 / 501.91 |
| `burst` | 103.21 / 139.89 | 482 | 202 | 22.48 / 55.41 | 8 / 15.6 / 21.7 | 10 / 0 | 3847.88 / 1893.14 |

Memory on the shared VM during `p1000`: API RSS max 626 MB, k6 RSS max
2,527 MB, `mongod` RSS max 405 MB. During `p500`: API 508 MB, k6 764 MB,
`mongod` 397 MB. During `baseline`: API 369 MB, k6 75 MB, `mongod` 362 MB.

### 5.3 Failure-heavy and durable retry scheduler

| Metric | `failure_heavy` | `scheduler` |
| --- | ---: | ---: |
| Submitted | 829 | 100 |
| HTTP ok / expected outcome | 100% / 100% | 100% / 100% |
| Outcomes | 344 C, 291 F, 194 Comp | 100 C |
| Throughput (POST attempts/s) | 38.9 | 4.62 |
| HTTP p50 / p95 / p99 (ms) | 2652.28 / 3231.15 / 3749.9 | 2407.4 / 2644.78 / 2647.98 |
| End-to-end p50 / p95 (ms) | — | 4576 / 6005.95 |
| Peak active / executing | 100 / 99 | 100 / 100 |
| Execution p50 / p95 (ms) | 2093 / 2504.2 | 3088.5 / 4848 |
| Node p50 / p95 (ms) | 131 / 1058 | 130.5 / 3930 |
| Retry records | 344 | 100 (`COMPLETED`) |
| Retry wait p50 / p95 (ms) | 633 / 769 | 2172.5 / 3901.35 |
| Scheduler lag p50 / p95 (ms) | 533 / 669 | 2072.5 / 3801.35 |
| DLQ created | 485 `OPEN`, category `RETRYABLE_HTTP_STATUS` | 0 |
| Saga states | 344 `COMPLETED`, 194 `COMPENSATED`, 291 `FAILED` | 100 `COMPLETED` |
| CPU avg / peak (% of 1 core) | 107.13 / 135.03 | 37.58 / 134.01 |
| RSS max (MB) | 479 | 356 |
| Event loop p95 / max (ms) | 22.38 / 32.03 | 20.25 / 43.75 |
| MongoDB p50 / p95 / p99 (ms) | 4.9 / 8.9 / 11.6 | 1.7 / 11.4 / 16.5 |
| Pool max / failures | 10 / 0 | 10 / 0 |

`failure_heavy` details:

- Mock external calls: `/flaky` 688, `/ok` 194, `/always-503` 485,
  `/compensate` 194.
- The 485 DLQ records equal the 291 permanently failed executions plus the 194
  compensated executions whose failed step exhausted retries and created a DLQ
  record before compensation succeeded. All 485 were `OPEN` with category
  `RETRYABLE_HTTP_STATUS`.
- DLQ API inspection (`GET /api/v1/dlq?limit=20&sort=-createdAt`) returned HTTP
  200 in 9 ms, returned 20 records, and reported pagination total 57 for the
  first tenant. The remaining records belong to the other seeded tenants.

`scheduler` details:

- `EXECUTION_AUTO_DRIVE_RETRIES=false`; each of 100 VUs submitted one
  transient-failure workflow. POST returned `WAITING`; k6 polled until the
  background MongoDB retry scheduler completed each execution.
- Mock `/flaky` received 200 calls (two attempts per execution).
- The 4.62/s figure is the POST completion rate. End-to-end completion p50 was
  4.58 s and p95 was 6.01 s. The scheduler is a single in-flight poll loop with
  sequential processing per tenant and per due retry; with 100 retries due
  together, scheduler lag reached p95 3.80 s.

### 5.4 Sandbox worker profiles

| Metric | `sandbox` (2 workers) | `sandbox_w8` (8 workers) | `sandbox_overload` (2 workers) |
| --- | ---: | ---: | ---: |
| VUs | 2 | 8 | 20 |
| Submitted | 208 | 276 | 514 |
| HTTP ok / expected outcome | 100% / 100% | 100% / 100% | 100% / 61.09% |
| Outcomes | 208 C | 276 C | 314 C, 200 F |
| Throughput (exec/s) | 20.45 | 26.98 | 49.24 |
| HTTP p50 / p95 / p99 (ms) | 88.61 / 136.41 / 169.82 | 280.76 / 376.98 / 706.21 | 391.06 / 508.56 / 545.19 |
| Peak active / executing | 2 / 2 | 8 / 8 | 20 / 20 |
| Peak workers / workers started | 2 / 208 | 8 / 276 | 2 / 314 |
| Concurrency rejections | 0 | 0 | 200 |
| Transform node p50 / p95 (ms) | 52 / 79.65 | 99 / 144.5 | 81 / 117 |
| CPU avg / peak (% of 1 core) | 176.09 / 204 | 240.7 / 277.71 | 219.86 / 251.06 |
| RSS max (MB) | 279 | 409 | 415 |
| Event loop p95 / max (ms) | 12.71 / 33.08 | 34.21 / 46.01 | 18.69 / 32.23 |
| MongoDB p50 / p95 / p99 (ms) | 0.7 / 1.8 / 3 | 4.3 / 10.4 / 15.4 | 4.9 / 9.1 / 12.9 |
| Pool max / failures | 3 / 0 | 9 / 0 | 10 / 0 |
| DLQ created | 0 | 0 | 200 `OPEN`, category `SANDBOX_FAILURE` |

`sandbox_overload` HTTP success is 100% because the API returns a normal
execution response and the execution ends `FAILED`; the expected-outcome rate
of 61.09% captures the 200 sandbox concurrency-limit failures. The 200
rejections created 200 `SANDBOX_FAILURE` DLQ records.

### 5.5 WebSocket tracing

100 WebSocket clients across 5 tenants (20 per tenant) subscribed to 100
executions of a 1.5 s delay workflow.

| Metric | Result |
| --- | --- |
| Connected / subscribed / completed | 100 / 100 / 100 |
| Events received | 818 |
| Delivery lag p50 / p95 / p99 / max (ms) | 0 / 1 / 1 / 1 |
| Connection setup p50 / p95 / p99 (ms) | 875 / 987.05 / 994.05 |
| Ticket request p50 / p95 (ms) | 570.5 / 647.15 |
| WebSocket handshake p50 / p95 (ms) | 303 / 513.05 |
| Ticket-to-subscribe p50 / p95 (ms) | 1225.5 / 1250.05 |
| Server peak connections / subscriptions | 100 / 100 |
| Active connections / subscriptions at end | 0 / 0 |
| Execution duration p50 / p95 (ms) | 3579.5 / 3596.05 |
| CPU avg / peak (% of 1 core) | 91.2 / 137.63 |
| RSS max (MB) | 385 |
| Event loop p95 / max (ms) | 33.78 / 156.11 |
| MongoDB p50 / p95 / p99 (ms) | 6.4 / 18.2 / 32.9 |
| Pool max / failures | 10 / 0 |

Delivery lag is client receive time minus the server event timestamp on the
same VM. Connection setup is dominated by the ticket POST waiting behind
synchronous executions; the WebSocket handshake itself was p50 303 ms. The
broadcast path delivered 818 events with p95 1 ms lag at 100 subscribers.

### 5.6 Restart recovery

The `recovery` profile started one long delay execution (`RUNNING`) and one
transient retry execution (`WAITING`), then sent `SIGKILL` to the API process
and restarted it.

| Metric | Result |
| --- | --- |
| In-flight HTTP requests during kill | 2 network errors (`fetch failed`) |
| API ready after restart | 525 ms |
| Long execution before kill | `RUNNING` |
| Long execution final status | `FAILED`, error `EXECUTION_INTERRUPTED` |
| Waiting retry before kill | `WAITING` |
| Waiting retry final status | `COMPLETED` |
| Waiting retry completion after restart | 1,567 ms |
| Retry wait / scheduler lag | 1,796 ms / 296 ms |
| Persisted executions | 2 terminal (1 `COMPLETED`, 1 `FAILED`), 0 leftover active |
| Post-restart CPU avg / peak (% of 1 core) | 24.51 / 31.01 |
| Post-restart RSS max (MB) | 215.8 |
| Post-restart event loop p95 / max (ms) | 11.09 / 26.92 |
| Post-restart MongoDB p50 / p95 (ms) | 0.5 / 1.5 |
| Post-restart pool max / failures | 2 / 0 |

The interrupted forward execution was not re-run automatically; it was marked
`FAILED` with `EXECUTION_INTERRUPTED` for review. The durable waiting retry
survived the restart and was completed by the scheduler.

## 6. Bottleneck analysis

1. **Synchronous execution in one Node.js process is the primary limit.**
   `POST /api/v1/executions` holds the HTTP request until the full DAG finishes.
   HTTP p50 grew from 420 ms at 10 VUs to 2.52 s at 100 VUs, 22.1 s at 500 VUs,
   and 19.8 s at 1,000 VUs. Throughput stayed roughly 19–39 executions/s across
   profiles, consistent with one API process and a bounded amount of work per
   execution. There is no queue, backpressure, or separate worker pool for
   workflow execution.

2. **Single-threaded API CPU and event-loop delay.** API CPU averaged about
   94–107% of one core across mixed profiles, with peaks of 130–147%. Event-loop
   delay p95 was 20–44 ms and the maximum reached 149 ms at 1,000 VUs. The event
   loop is not continuously blocked, but one JS thread plus synchronous request
   work caps throughput. The dashboard VU competes for the same thread and
   database: tenant overview p95 rose from 138 ms at baseline to 8.66 s at 500
   VUs and 5.10 s at 1,000 VUs.

3. **MongoDB was not the primary bottleneck at the default pool size.**
   MongoDB command p50 was 4.7–8.0 ms and p95 10.3–19.2 ms across mixed
   profiles. The pool reached its maximum of 10 checked-out connections in
   every mixed profile, but checkout failures were 0. At 1,000 VUs, 60,486
   commands completed with p99 15.6 ms. No missing-index or slow-query evidence
   appeared in command latency; index usage was not separately profiled with
   `explain`.

4. **Durable retry scheduler is sequential.** With 100 retries due together,
   scheduler lag was p50 2.07 s and p95 3.80 s, and end-to-end completion p95
   was 6.01 s. Inline retry driving in `failure_heavy` also showed retry wait
   p50 633 ms and scheduler lag p50 533 ms under 100 VUs. The scheduler is a
   single-instance polling loop with sequential per-tenant/per-record
   processing; it is the main limit for retry-heavy workloads.

5. **Sandbox workers reject rather than queue.** With 2 workers and 20 VUs,
   200 of 514 executions failed immediately with sandbox concurrency-limit
   rejections and created 200 `SANDBOX_FAILURE` DLQ records. With 8 workers and
   8 VUs, throughput rose from 20.45 to 26.98 executions/s, but CPU averaged
   240.7% of one core (2.4 cores) and HTTP p50 rose from 88.6 ms to 280.8 ms
   because 8 VUs and 8 worker threads competed on 4 vCPU. Worker threads are
   CPU-bound and each task starts and stops a worker.

6. **WebSocket broadcast was not a bottleneck at 100 subscribers.** Delivery
   lag p95/p99 was 1 ms for 818 events. Connection setup p50 875 ms was
   dominated by the ticket POST waiting behind synchronous executions, not by
   the WebSocket handshake (p50 303 ms). Scaling beyond 100 subscribers was not
   tested.

7. **Failure and compensation paths add database work but stayed bounded.**
   `failure_heavy` completed 829 attempts with 100% expected outcomes, 344
   retry records, 485 DLQ records, and 194 compensated Sagas. MongoDB p95 was
   8.9 ms and the pool had 0 checkout failures. DLQ inspection returned in
   9 ms.

## 7. Optimizations and measured changes

### 7.1 Sandbox environment wiring fix (adopted)

**Problem:** `SANDBOX_*` environment variables were parsed in
`backend/src/config/env.js` but were not passed to
`createNodeExecutorRegistry`, so the sandbox always used its default limit of
2 concurrent workers even when `SANDBOX_MAX_CONCURRENT_WORKERS` was set.

**Change:** `backend/src/modules/execution/node-executor.registry.js` now
passes the configured sandbox limits (execution time, script/input/output
bytes, worker memory, concurrent workers, startup/shutdown timeouts) into the
sandbox manager. Defaults are unchanged (2 workers).

**Measured effect:**

- Before the fix, an earlier `sandbox_w8` run on a 2 vCPU / 4 GiB host peaked
  at 2 workers and had 34 concurrency rejections out of 92 attempts (58
  completed), even though 8 workers were requested.
- After the fix, the final `sandbox_w8` run on the 4 vCPU / 8 GiB host peaked
  at 8 workers with 0 rejections and 276/276 completed. The `sandbox` profile
  peaked at 2 workers with 0 rejections, and `sandbox_overload` produced the
  expected 200 rejections and 200 `SANDBOX_FAILURE` DLQ records with 2 workers.
- The before and after runs used different hosts, so throughput is not a
  controlled comparison; the worker-limit behavior and rejection counts are the
  direct evidence that the configuration is now honored.

### 7.2 MongoDB pool size experiment (not adopted)

On the earlier 2 vCPU / 4 GiB host, `p100` was run with
`LOAD_TEST_MAX_POOL_SIZE=50` and compared with the default pool of 10:

| Metric | Pool 10 | Pool 50 |
| --- | ---: | ---: |
| HTTP p50 | 4.62 s | 5.12 s |
| HTTP p95 | 6.71 s | 7.77 s |
| Throughput | 19.44 exec/s | 18.45 exec/s |
| Event-loop mean | 14.8 ms | 51.1 ms |

The larger pool degraded latency, throughput, and event-loop delay. It was not
adopted; the default `MONGODB_MAX_POOL_SIZE=10` remains. On the final host,
pool 10 reached max checked-out 10 with 0 checkout failures in all mixed
profiles.

### 7.3 Measurement instrumentation (test-only, env-gated)

`backend/src/observability/runtime-metrics.js` writes JSONL runtime metrics only
when `LOAD_TEST_METRICS_FILE` is set. It records event-loop delay, CPU/memory,
MongoDB command latency via command monitoring, pool events, sandbox counters,
and WebSocket connection/subscription gauges. `MONGODB_MAX_POOL_SIZE` and
`EXECUTION_AUTO_DRIVE_RETRIES` were added as configuration with defaults that
preserve existing behavior. These are measurement/config changes, not
architecture changes.

No Redis, paid queue, paid database, or paid infrastructure was added. No
silent architecture change was made. Change Streams were not implemented.

## 8. Limitations

- **Local only:** all results are from an ephemeral standalone MongoDB 8.3.16
  on the same VM as k6 and the API. There is no replica set, network latency,
  Atlas M0 behavior, or deployed production result. Production results must be
  collected and reported separately.
- **Shared VM variance:** k6, API, MongoDB, and the mock service share 4 vCPU /
  8 GiB. Repeated runs showed significant variance; each profile has one final
  run. There was no warm-up or multi-run statistical analysis.
- **Measurement overhead:** runtime metrics enable MongoDB command monitoring
  and event-loop sampling in every final run. The overhead is included in all
  reported numbers.
- **Raised rate limits:** load runs raised IP and tenant limits to 100,000 per
  minute. Production defaults (100 IP / 60 tenant per minute) would throttle
  much earlier and were not tested under load.
- **Synchronous API:** the API returns only after execution completes. There is
  no background continuation, queue, or backpressure. Long executions occupy
  HTTP connections and VUs.
- **1,000 target only:** `p1000` demonstrates 1,000 concurrent executing
  pipelines. More than 1,000 concurrent pipelines was not tested. k6 used about
  2.5 GiB RSS at 1,000 VUs; a 4 GiB host triggered the safety stop in an earlier
  attempt.
- **Change Streams N/A:** Change Streams are not implemented, so Change Stream
  lag and Change Stream-triggered workflows are N/A.
- **Retry scheduler:** single-instance polling, sequential processing, batch 20
  per poll, poll interval 1,000 ms. Multi-instance scheduling and exact-time
  guarantees were not tested.
- **Sandbox scope:** only a small transform script was tested. Worker threads
  are started and stopped per task; CPU-bound behavior on 4 vCPU limits the
  benefit of 8 workers. Long-running scripts, timeouts, and memory-limit
  enforcement under load were not stress-tested.
- **WebSocket scope:** 100 subscribers across 5 tenants, with per-tenant limits
  raised to 25 connections/subscriptions. Larger fan-out and multi-instance
  broadcast were not tested.
- **Recovery scope:** only API process `SIGKILL` and restart were tested.
  MongoDB restart/failover, network partitions, and repeated crash loops were
  not tested.
- **Dashboard scope:** one dashboard VU calls tenant and platform overview
  endpoints. Full dashboard usage by many admins was not tested.
- **Index usage:** MongoDB command latency was measured, but query plans were
  not inspected with `explain`.
- **Mock external services only:** no real third-party API, credentials, or
  paid service was used. Mock latency is local and very low compared with real
  networks.

## 9. Reproducibility

### Setup

```bash
npm ci

mkdir -p /tmp/k6bin
cd /tmp/k6bin
curl -fsSL -o k6.tar.gz \
  https://github.com/grafana/k6/releases/download/v2.4.0/k6-v2.4.0-linux-amd64.tar.gz
tar -xzf k6.tar.gz
export K6_BIN=/tmp/k6bin/k6-v2.4.0-linux-amd64/k6
cd /path/to/repository
```

### Run

```bash
# One profile
K6_BIN=/tmp/k6bin/k6-v2.4.0-linux-amd64/k6 \
  node load-tests/run-profile.mjs --profile p1000

# All 14 profiles sequentially
K6_BIN=/tmp/k6bin/k6-v2.4.0-linux-amd64/k6 \
  node load-tests/run-suite.mjs

# Selected profiles
node load-tests/run-suite.mjs baseline p100 failure_heavy
```

Each profile writes `load-tests/reports/local/<profile>.json`. The runner
creates an isolated `workflow_engine_loadtest_*` database, starts an ephemeral
MongoDB and local mock external server, spawns the API with temporary keys and
load-test settings, runs k6 or the Node scenario, analyzes persisted records,
and cleans up temporary files and processes. The safety monitor stops a run if
free memory, k6 RSS, or server RSS exceeds thresholds scaled to total RAM.

See [load-tests/README.md](../load-tests/README.md) for profile details,
environment variables, concurrency definitions, safety rules, and
higher-capacity guidance.

### Higher-capacity or production-like runs

The committed `p1000` profile is the highest tested concurrency. For more than
1,000 concurrent pipelines or production-like measurements:

1. Run k6 on a separate load-generator machine.
2. Use at least 8 vCPU / 16 GiB for the combined API and database host, or a
   managed MongoDB replica set with adequate capacity.
3. Add a profile with more seeded tenants/workflows and VUs, keeping seed count
   greater than maximum VUs plus the dashboard VU.
4. Keep the isolated database guard, bounded durations, safety monitor, and
   cleanup.
5. Run deployed production measurements separately and label them as
   production results; do not mix them with these local results.

No paid infrastructure or service was provisioned for this task.

## 10. Conclusion

- **1,000 concurrent executing pipelines was achieved locally** in `p1000`:
  peak 1,000 active / 1,000 executing, 1,312 submitted, 1,312 completed, 100%
  HTTP success, 100% expected outcomes, 0 leftover active executions.
- **More than 1,000 was not tested.** No claim is made for 1,000+ beyond the
  1,000 target.
- **No deployed production results exist.** All numbers are local.
- **Change Stream lag is N/A** because Change Streams are not implemented.
- The main measured limits are the synchronous single-process execution model,
  single-threaded API CPU/event-loop capacity, the sequential retry scheduler,
  and sandbox worker concurrency/CPU. MongoDB at pool 10 was not the primary
  bottleneck in these runs.
- The only adopted code optimization was the sandbox environment wiring fix;
  the pool-size experiment was not adopted.
