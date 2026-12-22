# Failure Recovery and Safe Operator Guide

This guide covers failures in the single-instance Render Free + MongoDB Atlas
M0 deployment and in the prepared container/worker deployment. It is an
operator procedure guide, not a promise of automatic recovery.

## General safety rules

- Never blindly replay a failed execution or DLQ record. Check whether an
  external side effect happened before retrying.
- The system guarantees "do not repeat automatically when the outcome is
  uncertain." It **cannot** guarantee exactly-once external side effects.
  Duplicate effects remain possible if an external service ignores
  `Idempotency-Key`, or when an operator manually replays without checking.
- Never print `MONGODB_URI`, `API_KEY_PEPPER`, raw API keys, or authorization
  headers in logs, tickets, or chat.
- Do not run destructive database commands, drop collections, delete tenant
  data, or downgrade/upgrade paid plans to resolve an incident.
- Keep the API at one replica. A second API replica can race startup recovery
  and splits in-memory rate limits/WebSocket state.
- Prefer inspecting state through the tenant-authenticated REST API or a
  read-only MongoDB query with a safe projection over editing documents by
  hand. If you must change state, record why and back up first.

## 1. Application startup failure

**Symptoms:** Render deploy fails or restarts repeatedly; container exits
quickly; logs show `Service failed to start`, `Invalid environment
configuration`, `API_KEY_PEPPER is required`, or `MONGODB_URI is required`.

**Causes:** missing/invalid env var, invalid numeric range or URL, missing
`API_KEY_PEPPER`, missing or malformed `MONGODB_URI`, port conflict (local),
or database unreachable at startup.

**Safe procedure:**

1. Read the startup log. Configuration errors are logged as safe field errors
   without secrets.
2. Compare host environment values with
   `backend/.env.production.example` and
   [DEPLOYMENT_GUIDE.md](DEPLOYMENT_GUIDE.md) Section 3. Check
   `NODE_ENV=production`, `PROCESS_ROLE=all`, `CLIENT_ORIGIN`,
   `TRUST_PROXY_HOPS`, `API_DOCS_ENABLED`, and
   `HTTP_TASK_ALLOW_PRIVATE_NETWORK=false`.
3. Confirm the service is bound to the host-assigned `PORT` (do not hard-code
   a conflicting port on Render).
4. Fix the value in hosting provider settings and trigger a restart/redeploy.
5. For local startup, copy `backend/.env.example` to an untracked
   `backend/.env`, use a local MongoDB, and never commit it.
6. If the process starts but `/api/v1/ready` stays 503, treat it as a MongoDB
   failure (Section 2).

**Do not:** print the environment or database URI to diagnose; disable
validation or commit a real `.env`.

## 2. MongoDB unavailable

**Symptoms:** `/api/v1/ready` returns 503
(`database: "disconnected"` or `"unavailable"`); API requests that use the
database fail with a safe 503/500 JSON error; logs show `MongoDB connection
error` or `Could not connect to MongoDB` with redacted details.

**Causes:** Atlas cluster paused (30 days idle), network access list missing
Render egress, wrong user/password/database, Atlas limit reached (512 MB,
500 connections, ~100 ops/s, 10 GB rolling traffic), or transient network
failure.

**Safe procedure:**

1. Check Render logs and `/api/v1/ready`. Readiness pings MongoDB; 503 means
   the app is alive but the database is not usable.
2. In Atlas, verify cluster state (not paused), database user status, and
   Network Access rules for Render egress. Validate the connection string
   format in a secret editor without displaying it in shared logs.
3. Check Atlas metrics for storage, connections, operations, and data transfer
   against M0 limits. If storage is full, stop writes and plan a manual export
   or cleanup with owner approval; do not delete data automatically.
4. When Atlas returns, the MongoDB driver reconnects automatically and
   readiness recovers after a successful ping. No manual process restart is
   normally needed if the process is healthy; restart only after fixing
   persistent connection state.
5. If startup cannot connect, the process exits 1 and the host restarts it.
   This is expected fail-safe behavior; fix connectivity before retrying.

**Duplicate-effect warning:** Requests that were in flight during a database
outage may have reached an external service before the DB write failed. Check
execution/Saga records and external idempotency before any manual retry.

## 3. Change Stream disconnection

**Current status: not applicable — Change Streams are not implemented.**

There is no Change Stream listener, watcher, or resume-token store in this
repository. No Change Stream disconnection can occur.

If a Change Stream listener is added later, it must persist resume tokens,
distinguish transient disconnects from invalid tokens, pause/reconnect with
bounded backoff, and use durable idempotent handling for triggered executions.
Do not claim Change Stream recovery support until that code and testing exist.

## 4. Invalid resume token

**Current status: not applicable — no resume tokens are stored or used.**

Future implementation guidance: an invalid/expired resume token should be
handled by a documented fallback (start-at-now with an explicit gap record or
full reconciliation scan), never by silently duplicating triggered workflows.
No such procedure is active today.

## 5. Interrupted execution

**Symptoms:** API process crashed, redeployed, or was killed while an
execution was `PENDING`, `RUNNING`, or `WAITING`. After restart, the execution
may be `FAILED` with error code `EXECUTION_INTERRUPTED`, or a waiting retry
may later complete.

**Actual behavior:**

- On API startup, startup recovery claims interrupted active executions with
  atomic tenant-scoped updates. Recovery claim TTL is
  `RECOVERY_CLAIM_TTL_MS` (default 120000 ms) to allow takeover if the process
  dies during recovery.
- An interrupted forward execution is **not re-run automatically**. It is
  marked `FAILED` (`EXECUTION_INTERRUPTED`) for review.
- A `WAITING` execution with a pending/live retry is left for the durable
  retry scheduler. After restart the scheduler resumes from the failed node;
  completed forward nodes are not run again.
- Compensation resumes only from persisted safe states (`PENDING` or a
  recorded `FAILED` attempt) using the existing idempotency keys. Unknown
  external outcomes become `UNCERTAIN` (`EXTERNAL_OUTCOME_UNKNOWN`).

**Safe procedure:**

1. Inspect the execution, nodes, history, Saga, and any DLQ record through
   the tenant API (`/executions/:id`, `/nodes`, `/history`, `/saga`, `/dlq`).
2. Identify which external side effects were definitely completed, which were
   not attempted, and which have unknown outcomes.
3. For a failed forward execution, decide whether to start a new execution
   (safe only if remaining side effects are idempotent or known not to have
   occurred) or compensate/clean up completed steps manually.
4. Never edit execution status to `RUNNING`/`COMPLETED` by hand.
5. If an uncertain step exists, verify the external system before any replay
   or new execution.

## 6. Uncertain external API outcome

**Symptoms:** a retry claim expired, a process died around an external call,
or compensation outcome is unknown. Records show `UNCERTAIN` status and/or
`EXTERNAL_OUTCOME_UNKNOWN`, often with an open DLQ item requiring confirmation.

**Meaning:** the request may have reached the external service even though the
local result is unknown. The system deliberately does **not** repeat it
automatically.

**Safe procedure:**

1. Treat the outcome as "may have happened."
2. Query the external service using your own correlation information (for
   example the execution ID, node ID, or `Idempotency-Key` scope:
   `<executionId>:<nodeId>`) if the service exposes a safe lookup. Do not log
   or share credentials while doing this.
3. If the external effect did **not** happen, you may replay/resolve through
   the normal authorized path. DLQ replay of an uncertain item requires
   `{ "confirmUncertain": true }` after your check.
4. If it did happen, mark the DLQ item resolved with a note instead of
   replaying, or perform only the missing compensation with operator
   verification.
5. Record the decision and evidence in the incident notes.

**Duplicate-effect warning:** replaying an uncertain item can duplicate a
side effect if the external service is not idempotent or ignores
`Idempotency-Key`.

## 7. Failed compensation

**Symptoms:** Saga status `PARTIALLY_COMPENSATED` or `FAILED`; a compensation
attempt is `FAILED` or `UNCERTAIN`; DLQ may contain the original failed task
and/or compensation failure appears in Saga steps and analytics.

**Safe procedure:**

1. Inspect the Saga (`GET /api/v1/executions/:executionId/saga`) and node
   history to list completed forward steps, attempted compensations, and
   failed/uncertain compensation steps.
2. Check whether each compensation's external effect happened. Compensation
   HTTP calls use an idempotency key ending in `:compensate` for the original
   execution/node; reuse is safe only if the external service honors it.
3. Fix the external condition (for example the compensation endpoint is down
   or credentials expired).
4. Safe recovery from persisted `PENDING`/recorded `FAILED` compensation
   states is attempted by startup recovery with the existing idempotency
   keys. An `UNCERTAIN` compensation is never repeated automatically; resolve
   it manually after verification.
5. If the workflow is replayed from the DLQ, the normal Saga path applies.
   Check whether old completed compensations or side effects could run again.

**Duplicate-effect warning:** compensation is best-effort business rollback,
not a distributed transaction. Manual compensation reruns can duplicate
effects if the external service is not idempotent.

## 8. Retry exhaustion

**Symptoms:** retry task status `EXHAUSTED`, failed node/Saga step, an
`OPEN` DLQ record, execution `FAILED` or `COMPENSATED` after the normal failure
path; WebSocket trace events `RETRY_EXHAUSTED` and `DLQ_ITEM_CREATED`.

**Safe procedure:**

1. Inspect the DLQ record and attempt history
   (`GET /api/v1/dlq/:dlqId/attempts`) for the failure category, safe error,
   status code, and retry policy.
2. Determine whether the failure is permanent (bad config/auth/4xx) or
   transient but long enough to exhaust attempts/budget.
3. Fix configuration or external availability first. Invalid task
   configuration cannot be replayed successfully until the draft is fixed.
4. Decide between replay (creates a new execution with idempotency key
   `dlq:<dlqId>`) and manual resolve with a note.
5. Check that a retry was not in an uncertain external state before replay.

**Do not:** increase retry limits repeatedly without fixing the root cause;
each attempt can repeat external effects.

## 9. DLQ inspection and replay

**Inspection (safe, read-only):**

- `GET /api/v1/dlq?limit=20&sort=-createdAt` (scope `dlq:read`)
- `GET /api/v1/dlq/:dlqId`
- `GET /api/v1/dlq/:dlqId/attempts`
- The React editor Dead-letter panel provides the same tenant-scoped view.

Use only a key from the owning tenant. Cross-tenant records return 404. DLQ
records contain safe error summaries and attempt history; raw responses,
headers, request bodies, URLs, and secrets are not stored.

**Replay procedure:**

1. Confirm the DLQ record status is `OPEN`, the original execution is terminal
   and failed, and no active duplicate execution blocks the workflow.
2. Inspect the saved draft/snapshot because replay re-validates the workflow
   and can fail with 422 if configuration is invalid.
3. If the failure category is `UNKNOWN` or error is `EXTERNAL_OUTCOME_UNKNOWN`,
   verify the external outcome and include `{ "confirmUncertain": true }` only
   after that check.
4. Call `POST /api/v1/dlq/:dlqId/replay` with `dlq:write`. The record moves to
   `REPLAYING` atomically; concurrent replays get 409.
5. The replay runs as a new execution with idempotency key `dlq:<dlqId>` and
   reuses the original execution's HTTP `Idempotency-Key` scope
   (`<originalExecutionId>:<nodeId>`). A repeated replay request returns the
   same execution with `Idempotency-Replayed: true`.
6. Inspect the new execution, nodes, Saga, and DLQ resolution. A replay failure
   creates a new DLQ record for the new execution.

**Manual resolve:** `POST /api/v1/dlq/:dlqId/resolve` with an optional note
sets `RESOLVED`; manually resolved records cannot be replayed.

**Duplicate-effect warning:** replay safety depends on the external service
honoring `Idempotency-Key`. Never replay uncertain or non-idempotent external
effects blindly.

## 10. Sandbox worker timeout or failure

**Symptoms:** task failure with a safe sandbox error code (for example
timeout/limit/sandbox failure) or `SANDBOX_FAILURE` category; DLQ record with
category `SANDBOX_FAILURE`; at concurrency overload, immediate rejection
rather than queueing.

**Safe procedure:**

1. Inspect the script size, input/output size, execution time, and configured
   limits (`SANDBOX_*` variables).
2. Check for infinite loops or expensive operations in the script. Scripts
   have no filesystem/network/process access; an escape is not expected but
   the Worker Thread/`vm` sandbox is not a hostile-code security boundary.
3. Adjust limits only within hard caps and only if Render Free resources
   (0.1 CPU / 512 MB) can support it. Higher concurrency can increase latency
   and memory use.
4. A timed-out worker is terminated by the sandbox manager. Retry/replay
   follows the normal DLQ rules; sandbox failures are non-retryable by default
   (`SANDBOX_FAILURE`), so fix the script/limits first.

## 11. WebSocket disconnection

**Symptoms:** browser trace panel shows reconnecting/disconnected; server
heartbeat closes dead sockets; events may be missed.

**Expected behavior:**

- Clients obtain a fresh short-lived single-use ticket from
  `POST /api/v1/executions/:executionId/trace-ticket` and reconnect to
  `wss://<origin>/api/v1/ws/executions` with `wf-trace.v1` and
  `wf-ticket.<ticket>`.
- The client re-subscribes, receives a current snapshot, reconciles durable
  REST execution/node/Saga history, and deduplicates events by `eventId`.
- Server enforces connection/subscription/message-rate/payload/buffer limits
  and terminates dead connections on heartbeat timeout.
- Live trace delivery is best effort, in-memory, and not a durable event
  stream. Durable state is in MongoDB.

**Safe procedure:**

1. If the service was asleep or redeployed, wake/reload the page and let the
   client reconnect with a new ticket.
2. Check `CLIENT_ORIGIN` matches the public HTTPS origin; WebSocket origin
   checks use it (same-host origin is also accepted). On Render, leave
   `CLIENT_ORIGIN` unset to use the automatic `RENDER_EXTERNAL_URL`.
3. If tickets fail, confirm the API key is valid, not revoked/expired, has
   `executions:read`, and owns the execution; ticket TTL is 30 s by default.
4. Do not expose API keys in WebSocket URLs or query strings.
5. In split `api`/`worker` mode, live events produced by worker processes are
   not delivered to API subscribers; rely on REST reconciliation.

## 12. Worker termination (split/container deployments)

**Expected behavior:**

- On `SIGTERM`/`SIGINT`, the worker stops claiming new tenant work, waits for
  in-flight work to finish (bounded by the termination grace period), closes
  the internal health server, stops runtime metrics, and disconnects MongoDB.
- A worker killed mid-attempt can leave a `CLAIMED` retry task. When its claim
  expires (`RETRY_CLAIM_TTL_MS`), the scheduler marks the retry `UNCERTAIN`
  with `EXTERNAL_OUTCOME_UNKNOWN`, creates a DLQ record, and runs the normal
  failure/compensation path. It does **not** repeat the attempt automatically.
- Workers must never run startup recovery; that belongs to the API role.
- Keep API replicas at one. Worker replicas are coordinated by atomic
  MongoDB claims, but Kubernetes/HPA scaling was not applied or verified.

**Safe procedure:**

1. Check worker `/ready` and `/health` on `WORKER_HEALTH_PORT` (internal only).
2. Restart the worker normally. Do not immediately replay uncertain retries;
   follow Section 6.
3. If the API was terminated, inspect startup recovery outcomes as in
   Section 5.

## 13. Deployment rollback

1. In Render, open the service -> **Deploys** -> choose the last known good
   deploy -> **Rollback**. This keeps Git history intact and does not force
   push.
2. If the failure is caused by an environment variable, correct it in Render
   settings; the service restarts with the corrected value.
3. Check `/api/v1/health` and `/api/v1/ready` after rollback.
4. If a release changed data format or index definitions, verify startup
   index creation finishes and inspect logs; do not run destructive migrations
   or delete collections.
5. Database changes are not rolled back by a code rollback. Use manual
   `mongodump` backups taken before risky changes; restore to a safe/new
   database where possible, never over live data without a verified backup.
6. Record the incident, the bad commit, and the verified rollback deploy.

## 14. Environment-variable mistakes

| Mistake | Effect | Safe fix |
| --- | --- | --- |
| `NODE_ENV` not `production` | Dev error details, docs enabled, private HTTP task egress allowed by default | Set `NODE_ENV=production` and restart |
| Wrong `CLIENT_ORIGIN` | Wrong CORS and WebSocket origin checks | Leave it unset on Render to use `RENDER_EXTERNAL_URL`, or set the exact `https://<service>.onrender.com` (or custom domain) URL; restart |
| Missing `API_KEY_PEPPER` or shorter than 32 chars | API exits 1 at startup | Set a >=32-character secret in host settings; restart |
| Wrong `TRUST_PROXY_HOPS` | Wrong client IP for IP rate limits | `1` behind Render, `0` local/no proxy |
| `HTTP_TASK_ALLOW_PRIVATE_NETWORK=true` in production | Allows loopback/private/metadata targets (metadata hosts still blocked) | Set `false` and restart; use only for trusted local mocks |
| `API_DOCS_ENABLED=true` in production | Swagger/OpenAPI become public | Set `false` unless intentionally public |
| Rotating `API_KEY_PEPPER` without migration | All existing API keys fail authentication (only one active pepper version is supported) | Restore previous pepper or re-issue keys after planning; there is no multi-pepper migration |
| Wrong `MONGODB_URI` or database name | Startup/readiness fails | Fix secret; expect 503 until connectivity works |
| Invalid numeric range or URL | Startup validation exits 1 | Fix to documented range |
| `PROCESS_ROLE=worker` on Render Free | No HTTP API/frontend/WebSocket served | Use `PROCESS_ROLE=all` for Render Free |
| `VITE_API_BASE_URL` pointing at localhost | Browser cannot reach API in production | Leave unset (same-origin `/api/v1`) or rebuild with the public API URL |

Never commit corrected values to Git. Change them only in Render's environment
settings or your untracked local `.env`.

## 15. Database recovery considerations

- **Backups:** Atlas M0 free-tier backup options are limited/private preview
  and may be unavailable or paid. Do not enable paid backup resources. The
  free, supported approach is manual export:

  ```bash
  # Read-only export using a URI supplied through the environment, never on
  # the command line history or in Git. Store exports securely; they contain
  # tenant data.
  mongodump --uri="$MONGODB_URI" --db=workflow_engine --archive=backup.archive
  ```

  Restore only to a safe/new database first where possible:

  ```bash
  mongorestore --uri="$MONGODB_URI" --nsInclude="workflow_engine.*" backup.archive
  ```

- **Permissions:** use a dedicated Atlas database user with read/write and
  index permissions for `workflow_engine`; do not use an Atlas admin account.
- **Indexes:** `model.init()` creates declared indexes at startup. If a restore
  is incomplete, restart the API and let index creation run; verify no unique
  index conflicts were introduced by partial restore. Never drop indexes to
  bypass isolation or uniqueness.
- **Data loss/corruption:** stop accepting traffic if feasible (pause/stop the
  Render service), preserve an export of the current state, and inspect before
  restoring. Do not delete collections or tenant documents without explicit
  owner authorization and a backup.
- **Storage full:** M0 has a hard 512 MB limit. Stop creating large workflows
  or executions, export data, and remove only data the owner approves.
- **Change Streams:** not used, so there is no resume token to recover. Do not
  attempt oplog/resume-token manual edits.
- **Credentials compromised:** rotate the Atlas database user password and
  update `MONGODB_URI` in Render; restrict network access. Rotate
  `API_KEY_PEPPER` only with key re-issuance planning because changing it
  invalidates existing API keys. Revoke exposed tenant API keys through
  `/api/v1/api-keys/:keyId/revoke` using an authorized key.
