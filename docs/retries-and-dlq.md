# Durable Retries and Dead-Letter Queue

Week 3 Task 3 adds one policy-driven retry path for HTTP task failures and a
tenant-scoped dead-letter queue. It extends the existing execution engine and
Saga path. There is no second retry loop and no Redis or paid queue.

## Retry policy

A retry policy is configured on an HTTP task node in `data.config.retryPolicy`.
The legacy `maxRetries` (0 to 3) and `retryBackoffMs` fields still work and map
to the same policy (`maxAttempts = maxRetries + 1`, `initialDelayMs =
retryBackoffMs`).

```json
{
  "url": "https://api.example.test/orders",
  "method": "POST",
  "timeoutMs": 5000,
  "retryPolicy": {
    "maxAttempts": 4,
    "initialDelayMs": 100,
    "maxDelayMs": 5000,
    "backoffMultiplier": 2,
    "jitterRatio": 0.2,
    "maxTotalRetryDurationMs": 30000,
    "retryableStatusCodes": [408, 425, 429, 500, 502, 503, 504],
    "retryableNetworkErrorCategories": [
      "CONNECTION_RESET",
      "CONNECTION_TIMEOUT",
      "DNS_FAILURE",
      "NETWORK_UNREACHABLE"
    ],
    "nonRetryableCategories": [
      "PERMANENT_CLIENT_ERROR",
      "INVALID_TASK_CONFIG",
      "AUTH_FAILURE",
      "SANDBOX_FAILURE",
      "COMPENSATION_FAILURE"
    ]
  }
}
```

Hard bounds validate every value before an execution can start:

| Setting | Meaning | Allowed range | Default |
| --- | --- | --- | --- |
| `maxAttempts` | Total attempts, including the first attempt | 1 to 10 | `HTTP_TASK_MAX_RETRIES + 1` (default 1) |
| `initialDelayMs` | First backoff delay | 0 to 5000 | `HTTP_TASK_RETRY_BACKOFF_MS` (default 50) |
| `maxDelayMs` | Maximum delay for any attempt, including `Retry-After` | 0 to 30000; must be >= `initialDelayMs` | max(initial delay, 5000) |
| `backoffMultiplier` | Exponential factor | 1 to 4 | 2 |
| `jitterRatio` | Multiplicative jitter fraction | 0 to 1 | 0.2 |
| `maxTotalRetryDurationMs` | Total budget from first failure to next retry | 0 to 60000 | 30000 |
| `retryableStatusCodes` | HTTP statuses that can retry | Integers 400 to 599, at most 20 | `[408, 425, 429, 500, 502, 503, 504]` |
| `retryableNetworkErrorCategories` | Network failure kinds that can retry | Listed categories only | All four network categories |
| `nonRetryableCategories` | Categories forced to permanent failure | Fixed failure categories | Permanent categories |

Unknown fields, out-of-range values, non-integer delays, invalid status codes,
and arrays that are too large reject workflow validation with HTTP 422 before
the workflow starts. Unbounded retries and arbitrary user-controlled delays are
not possible.

The default policy is safe and opt-in: without a policy, `maxAttempts` is 1
(the initial attempt only) unless `HTTP_TASK_MAX_RETRIES` enables more retries.
Other task types do not have retryable third-party failures, so they use the
same permanent failure and DLQ path without automatic retry.

## Failure classification

`backend/src/modules/execution/retry.policy.js` classifies every failed node.
Only explicitly retryable categories are scheduled again.

| Category | Examples | Retryable |
| --- | --- | --- |
| `TRANSIENT_NETWORK` | Reset connection, DNS failure, unreachable network, depending on configured network categories | Yes when the network category is enabled |
| `CONNECTION_TIMEOUT` | Per-attempt HTTP timeout, HTTP 408 when listed | Yes when the policy allows the category |
| `RATE_LIMITED` | HTTP 429 when listed | Yes |
| `RETRYABLE_HTTP_STATUS` | Configured HTTP 5xx or other configured 4xx responses such as 425 | Yes |
| `PERMANENT_CLIENT_ERROR` | Unconfigured 4xx responses such as 400 or 404 | No |
| `INVALID_TASK_CONFIG` | Invalid URL, body, headers, retry policy, or task action | No |
| `AUTH_FAILURE` | HTTP 401 or 403 | No |
| `SANDBOX_FAILURE` | Sandbox runtime or script failure | No |
| `COMPENSATION_FAILURE` | Compensation handler failure | No |
| `UNKNOWN` | Unclassified failure, unlisted 5xx, or an uncertain external outcome | No |

HTTP `Retry-After` is parsed for delta-seconds and HTTP-date values. When it is
present, it sets a floor for the next delay and is then clamped to
`maxDelayMs` and the remaining `maxTotalRetryDurationMs` budget. If the needed
delay exceeds the total budget, the retry is not scheduled. Backoff is
exponential with optional multiplicative jitter and is always clamped to
`maxDelayMs`.

## Durable retry scheduling

A failed retryable attempt persists a `retrytasks` record before any timer or
network wait:

- `tenantId`, `retryId`, `executionId`, `workflowId`, `nodeId`.
- `attemptNumber` (the next attempt number), `maxAttempts`, `firstFailedAt`,
  `nextAttemptAt`, `lastAttemptAt`.
- Sanitized `retryPolicy` snapshot, `failureCategory`, safe `error`, and
  `attemptHistory`.
- `status` (`PENDING`, `CLAIMED`, `EXHAUSTED`, `COMPLETED`, `CANCELLED`,
  `UNCERTAIN`) and claim fields (`claimId`, `claimedAt`, `claimExpiresAt`).

The engine executes the initial node attempt and, for a scheduled retry, can
wait for the due time and atomically claim its own durable record. This keeps
the existing synchronous `POST /executions` behavior for short retries. The
process also runs a bounded MongoDB-backed scheduler in
`backend/src/modules/reliability/retry.scheduler.js`:

- Poll interval: `RETRY_SCHEDULER_POLL_INTERVAL_MS`, default 1000 ms.
- Batch limit: `RETRY_SCHEDULER_BATCH_SIZE`, default 20 claims per tenant per
  poll.
- Claim lifetime: `RETRY_CLAIM_TTL_MS`, default 60000 ms.
- Scheduling accuracy: attempts run at or after `nextAttemptAt`, normally within
  one poll interval plus query and worker time. There is no exact-time promise.
- Each poll lists active tenants, builds a verified tenant context for each
  tenant, resolves expired claims, and claims due records with an atomic
  `findOneAndUpdate` filter on `tenantId`, `status: PENDING`, and
  `nextAttemptAt <= now`. Only one worker can hold a record.
- A claim that is still live is skipped. Expired claims are not repeated:
  the attempt is marked `UNCERTAIN` (`EXTERNAL_OUTCOME_UNKNOWN`), moved to the
  DLQ, and the execution follows the normal failure and compensation path.
- A process is not required to stay alive for a pending retry to survive.
  Startup recovery leaves an active execution with a pending or live claimed
  retry for the scheduler. The scheduler resumes from the failed node using the
  persisted node and Saga progress. Completed forward nodes are not run again.

The scheduler is a single-instance, polling design for the free deployment. It
is not a production-grade distributed queue and does not claim sub-second
accuracy or multi-region guarantees.

## Dead-letter queue

When a retryable failure runs out of attempts or budget, or when a permanent
failure occurs, the failed task moves to `deadletterrecords`. A record stores:

- `tenantId`, `dlqId`, `executionId`, `workflowId`, `nodeId`.
- `failureCategory`, sanitized `error` summary, `attemptHistory`, and the
  original `retryPolicy` snapshot.
- `createdAt`, `updatedAt`, `lastAttemptAt`.
- `status` (`OPEN`, `REPLAYING`, `RESOLVED`) and `resolution` metadata
  (`type`, `replayExecutionId`, `replayStatus`, `note`, `startedAt`,
  `resolvedAt`, `resolvedByKeyId`).

Raw external responses, headers, URLs, request bodies, and API keys are never
stored. Errors contain only a safe code, safe message, and optional HTTP status
code.

DLQ status flow:

1. `OPEN`: created after exhausted retries or a permanent failure. It can be
   inspected, replayed, or manually resolved.
2. `REPLAYING`: claimed atomically by one replay request. Concurrent replays are
   rejected with HTTP 409.
3. `RESOLVED`: a replay finished or an operator marked it resolved. The
   resolution metadata records which case applies.

Replay of an `UNKNOWN` category or `EXTERNAL_OUTCOME_UNKNOWN` error needs
`{ "confirmUncertain": true }`. A manual resolution cannot be replayed.

## API and scopes

All routes require the normal Bearer key, verified tenant context, and tenant
rate limit. Cross-tenant records return 404.

| Route | Scope | Effect |
| --- | --- | --- |
| `GET /api/v1/dlq` | `dlq:read` | List DLQ records with pagination, sort, status, executionId, and failureCategory filters |
| `GET /api/v1/dlq/:dlqId` | `dlq:read` | Get one safe DLQ record |
| `GET /api/v1/dlq/:dlqId/attempts` | `dlq:read` | Inspect safe attempt history and the original retry policy |
| `POST /api/v1/dlq/:dlqId/replay` | `dlq:write` | Replay an eligible record as a new execution |
| `POST /api/v1/dlq/:dlqId/resolve` | `dlq:write` | Mark an open record resolved with optional note |

The React editor includes a small Dead-letter panel that lists records, shows
attempts, and supports replay and manual resolution. It is not the future Week
4 admin dashboard.

## Replay safety, idempotency, and Saga behavior

Replay does not bypass workflow validation, execution idempotency, or the Saga
engine:

1. The saved workflow draft and the original immutable snapshot are validated
   again. Invalid configuration is rejected with HTTP 422.
2. The original execution must be terminal and failed.
3. The new execution uses the normal idempotency key `dlq:<dlqId>` and the
   normal idempotency hash. A repeated replay returns the same execution with
   HTTP 200 and `Idempotency-Replayed: true`. The same workflow active-lock rule
   still applies.
4. HTTP tasks in a replay use the original execution scope in their
   `Idempotency-Key` (`<originalExecutionId>:<nodeId>`) so an external service
   that honors `Idempotency-Key` can deduplicate effects from the failed run.
5. The new execution runs through the normal DAG, Saga forward steps,
   compensation, and retry policy. A replay failure creates its own DLQ record
   for the new execution.

Idempotency keys reduce duplicate effects only when the external service
implements idempotency correctly. A service that ignores `Idempotency-Key`, or
a non-idempotent side effect with an unknown outcome, can still be duplicated
by a manual replay. Operators must confirm uncertain outcomes and check the
external service before replay. The system never automatically repeats an
uncertain expired-claim attempt or failed compensation.

## Saga integration

- While a valid retry is pending, the execution is `WAITING`, the node is
  `RETRY_SCHEDULED`, and the Saga step stays `RUNNING`. The engine does not
  compensate for a pending retry.
- When attempts or the total budget are exhausted, or the failure is permanent,
  the node becomes `FAILED`, the forward Saga step becomes `FAILED`, and the
  DLQ record is persisted. The existing failure path then runs: unexecuted nodes
  are skipped, completed compensatable steps run in reverse order, and
  compensation attempts and partial or uncertain outcomes are persisted as in
  Week 2.
- An explicitly cancelled `WAITING` execution cancels pending retry records and
  does not run more attempts. Cancellation keeps the existing Week 2 semantics
  and does not start compensation.
- An expired retry claim is recorded as `UNCERTAIN`. The failed step stays
  uncertain, previous completed steps are compensated through the normal Saga
  path, and the uncertain attempt is never repeated automatically.
- Compensation failures remain explicit. A failed compensation keeps its
  attempts and error on the Saga step and produces `PARTIALLY_COMPENSATED` and
  execution `FAILED` when steps remain failed or uncertain.

## WebSocket tracing events

The existing `v1` WebSocket trace protocol emits these additional events after
the matching MongoDB write:

| Event | Meaning |
| --- | --- |
| `RETRY_SCHEDULED` | Retry record persisted and execution moved to `WAITING`. Includes attempt, max attempts, delay, failure category, and retry status. |
| `RETRY_STARTED` | A claimed retry started. |
| `RETRY_COMPLETED` | A retry attempt succeeded. |
| `RETRY_EXHAUSTED` | Attempts or total budget are exhausted. |
| `DLQ_ITEM_CREATED` | A DLQ record was persisted. Includes safe `dlqId`, status, category, and error summary. |
| `DLQ_ITEM_REPLAYED` | A DLQ replay finished and resolution was stored. |
| `DLQ_ITEM_RESOLVED` | A DLQ record was manually resolved. |

## Configuration

| Variable | Default | Use |
| --- | --- | --- |
| `HTTP_TASK_MAX_RETRIES` | 0 | Default legacy retry count when a node has no policy (range 0 to 3) |
| `HTTP_TASK_RETRY_BACKOFF_MS` | 50 | Default legacy initial delay (range 0 to 5000) |
| `RETRY_CLAIM_TTL_MS` | 60000 | Retry claim lifetime before it is considered expired (range 1000 to 600000) |
| `RETRY_SCHEDULER_POLL_INTERVAL_MS` | 1000 | Scheduler poll interval (range 100 to 60000) |
| `RETRY_SCHEDULER_BATCH_SIZE` | 20 | Maximum retries processed per tenant per poll (range 1 to 100) |

## Operational limitations

- The scheduler is an in-process poller for one API instance. MongoDB atomic
  claims prevent duplicate claims between concurrent polls or instances, but
  there is no dedicated worker fleet, priority queue, dead-worker heartbeat
  service, or distributed scheduling guarantee.
- Tickets, trace routing, and rate limits remain in process memory.
- `POST /api/v1/executions` and DLQ replay still run synchronously in the API
  process. An execution with a pending retry can return `WAITING` when the
  background scheduler owns the retry; clients should reconcile through the
  execution REST API and live trace.
- A crash during a retry attempt can make the external outcome uncertain.
  Recovery records that outcome and moves it to the DLQ instead of repeating
  it automatically.
- Retry-After values are clamped to policy bounds. A service that demands a
  longer wait can therefore be retried sooner than requested, up to the
  configured maximum.
- No Change Streams, Redis, paid queue, Week 4 dashboard, or deployment work is
  included.
