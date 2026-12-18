# Local load and stress tests

This folder contains the Week 4 Task 2 load-testing harness for the workflow
engine. It uses open-source [k6](https://k6.io/) for HTTP load and a small Node.js
companion harness for isolated MongoDB seeding, a local mock external service,
API process start/stop/restart, runtime metrics collection, persisted-state
analysis, WebSocket tracing, and restart recovery.

The measured results and analysis are in
[docs/performance-report.md](../docs/performance-report.md). All committed
results are **local** runs against an ephemeral local MongoDB. No deployed
production load test has been run.

## Safety and isolation

- The runner refuses to start unless `MONGODB_URI` points to a local host and
  the database name starts with `workflow_engine_loadtest_`. It never uses the
  development database.
- Each run starts its own `mongodb-memory-server` MongoDB process, seeds only
  that database, and stops it on exit. Temporary manifests, API keys, and logs
  are written with restrictive permissions and deleted by the runner.
- External HTTP tasks call only the local mock server started by the harness
  (`/ok`, `/flaky`, `/always-503`, `/compensate`). No real third-party service,
  credential, or paid provider is used.
- Runs are bounded by profile duration, k6 `gracefulStop`, and polling
  timeouts. A memory/process safety monitor stops the run if free memory, k6
  RSS, or server RSS crosses a threshold scaled to total RAM.
- The harness raises rate limits only for the spawned test API process. It does
  not change the repository defaults.
- Reports contain only ObjectIds, execution IDs, timings, and counters. They
  contain no API keys, peppers, authorization headers, or external secrets.

## Requirements

- Node.js 22 or newer (the final local run used Node.js v24.22.1).
- Dependencies installed from the lockfile: `npm ci`.
- k6 v2.4.0 or compatible v2 binary. The binary is not committed.

Install k6 v2.4.0 for Linux amd64:

```bash
mkdir -p /tmp/k6bin
cd /tmp/k6bin
curl -fsSL -o k6.tar.gz \
  https://github.com/grafana/k6/releases/download/v2.4.0/k6-v2.4.0-linux-amd64.tar.gz
tar -xzf k6.tar.gz
export K6_BIN=/tmp/k6bin/k6-v2.4.0-linux-amd64/k6
```

If `K6_BIN` is not set, the runner looks for `k6` on `PATH`.

## Run a profile

From the repository root:

```bash
K6_BIN=/tmp/k6bin/k6-v2.4.0-linux-amd64/k6 \
  node load-tests/run-profile.mjs --profile p1000
```

Each run writes `load-tests/reports/local/<profile>.json`. Use `--output` to
write to another path:

```bash
node load-tests/run-profile.mjs --profile baseline --output /tmp/baseline.json
```

Run the full suite (all 14 profiles, sequentially):

```bash
K6_BIN=/tmp/k6bin/k6-v2.4.0-linux-amd64/k6 node load-tests/run-suite.mjs
```

Run selected profiles:

```bash
node load-tests/run-suite.mjs baseline p100 failure_heavy
```

The full suite takes several minutes. The `p1000` profile needs roughly 8 GiB
RAM because k6 uses about 2.5 GiB at 1,000 VUs; on a 4 GiB host the safety
monitor stops the run instead of exhausting memory.

## Profiles

| Profile | Shape | Seeded workflows | Purpose |
| --- | --- | --- | --- |
| `baseline` | 10 VUs, 10 s | 2 tenants × 6 | Low-load reference |
| `ramp` | 10 → 25 → 50 → 100 VUs, 5 s stages | 10 × 11 | Gradual concurrency increase |
| `p100` | 100 VUs, 15 s | 10 × 11 | 100 concurrent pipelines |
| `p500` | 500 VUs, 20 s | 25 × 21 | 500 concurrent pipelines |
| `p1000` | 1,000 VUs, 20 s | 50 × 21 | 1,000 concurrent pipeline target |
| `sustained` | 100 VUs, 60 s | 10 × 11 | Steady-state memory and latency |
| `burst` | 0 → 500 VUs in 2 s, 6 s hold, 2 s ramp down | 25 × 21 | Sudden burst |
| `failure_heavy` | 100 VUs, 20 s | 10 × 11 | 40% transient retries, 30% Saga compensation, 30% permanent DLQ failures |
| `scheduler` | 100 VUs × 1 iteration, max 90 s | 10 × 11 | Durable retry scheduler with `EXECUTION_AUTO_DRIVE_RETRIES=false` |
| `sandbox` | 2 VUs, 10 s, 2 workers | 1 × 3 | Worker Thread transform at default worker limit |
| `sandbox_w8` | 8 VUs, 10 s, 8 workers | 2 × 5 | Worker Thread transform with `SANDBOX_MAX_CONCURRENT_WORKERS=8` |
| `sandbox_overload` | 20 VUs, 10 s, 2 workers | 5 × 5 | Sandbox concurrency-limit rejection and DLQ creation |
| `websocket` | 100 WS clients across 5 tenants | 5 × 20 | Ticket, handshake, subscription, and live event delivery |
| `recovery` | SIGKILL during long delay + waiting retry | 1 × 2 | Restart recovery and scheduler resume |

Mixed profiles use a deterministic mix of short delay, small DAG, condition,
and larger DAG workflows. Each k6 VU maps to a unique workflow using
`(__VU - 1) % WORKFLOWS.length`; the runner asserts that the seed count exceeds
the maximum VUs plus the dashboard VU so the one-active-execution-per-workflow
index does not serialize the test. The dashboard scenario uses one additional
VU and calls the tenant and platform admin overview endpoints.

## Concurrency definitions

- **Submitted:** k6 `execution_attempts` counter; each started
  `POST /api/v1/executions` request, including any 409 conflict.
- **Active:** persisted executions whose `[createdAt, completedAt]` interval
  overlaps the peak, plus in-flight submissions. Reported as
  `peakConcurrentActive`.
- **Executing:** persisted executions in `RUNNING` whose
  `[startedAt, completedAt]` interval overlaps the peak. Reported as
  `peakConcurrentExecuting`.
- **Waiting:** executions in `WAITING` during a durable retry delay, or nodes in
  `RETRY_SCHEDULED`; counted from retry records and persisted status.
- **Completed:** HTTP 2xx responses and persisted terminal executions
  (`COMPLETED`, `FAILED`, `COMPENSATED`, `CANCELLED`).
- **Expected outcome:** HTTP 2xx and persisted terminal status matches the
  workflow's expected result (for example transient retry workflows complete,
  compensation workflows end `COMPENSATED`, permanent failures end `FAILED`,
  and sandbox overload failures are expected to fail).

## Environment variables used by the harness

| Variable | Use |
| --- | --- |
| `K6_BIN` | Path to the k6 binary; defaults to `k6` on `PATH` |
| `LOAD_TEST_MAX_POOL_SIZE` | Overrides `MONGODB_MAX_POOL_SIZE` for the spawned API; default `10` |
| `LOAD_TEST_METRICS_FILE` | Internal temp JSONL path set by the runner for runtime metrics; not needed by the caller |
| `EXECUTION_AUTO_DRIVE_RETRIES` | Set to `false` by the `scheduler` profile; default `true` |
| `SANDBOX_MAX_CONCURRENT_WORKERS` | Set by sandbox profiles (`2` or `8`) |

The runner also sets `NODE_ENV=production`, a temporary `API_KEY_PEPPER`,
high load-test rate limits, and a temporary database name for the spawned API
process only. No real credentials are required or stored.

## What is measured

- k6 HTTP throughput, status/expected-outcome rates, HTTP request duration
  p50/p95/p99, end-to-end duration, and 409 conflicts.
- Persisted execution and node durations, terminal statuses, peak active and
  executing overlap, retry records, retry wait, scheduler lag, Saga states, and
  DLQ creation.
- Runtime metrics from the API process: event-loop delay, CPU, memory, MongoDB
  command latency, connection-pool usage, sandbox workers/rejections, and
  WebSocket connections/subscriptions.
- WebSocket ticket, handshake, subscription, and event delivery latency.
- Restart recovery: API ready time, interrupted execution outcome, waiting
  retry completion, and scheduler resume lag.

## Change Streams

MongoDB Change Streams are not implemented in this repository (Week 2 Task 3
was not implemented). Change Stream lag is therefore **N/A** and no Change
Stream scenario is run. The harness does not fake or estimate Change Stream
metrics.

## Higher-capacity or production-like runs

The committed `p1000` profile demonstrates 1,000 concurrent executing pipelines
on the local 4 vCPU / 8 GiB host. It does not test more than 1,000 concurrent
pipelines. For a higher-capacity or production-like run:

1. Run k6 on a separate machine from the API and database.
2. Use at least 8 vCPU / 16 GiB for the combined API + database host, or a
   managed MongoDB replica set with adequate capacity.
3. Add a profile with more seeded tenants/workflows and VUs, keeping the seed
   count greater than the maximum VUs plus the dashboard VU.
4. Keep the same safety monitor, isolated database guard, bounded durations,
   and cleanup.
5. Report deployed production results separately from these local results.

No Redis, paid queue, paid database, or paid infrastructure is used or added.
