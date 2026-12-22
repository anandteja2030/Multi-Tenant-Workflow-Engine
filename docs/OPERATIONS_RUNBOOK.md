# Operations Runbook

**Deployment target:** Render Free single web service + MongoDB Atlas M0 free
cluster (`PROCESS_ROLE=all`). Container/worker split deployments are prepared
but not deployed or verified in this environment.

**Current status:** not deployed. This runbook covers both local verification
and the operations to perform once authorized deployment exists.

## 1. Health and readiness

| Check | Endpoint | Expected |
| --- | --- | --- |
| API liveness | `GET /api/v1/health` | 200 `{"status":"ok","service":"workflow-engine-api",...}` |
| API readiness | `GET /api/v1/ready` | 200 `status:"ready"`, `database:"connected"`; 503 `not_ready` when MongoDB is unavailable |
| Worker liveness (split mode only) | `GET http://<worker>:5100/health` | 200 `status:"ok"`, `role:"worker"` |
| Worker readiness (split mode only) | `GET http://<worker>:5100/ready` | 200 `ready` with `database:"connected"` and worker concurrency; 503 when stopping/unavailable |
| Frontend | `GET /` and a refreshed client route | 200 HTML served by Express |
| WebSocket path | `wss://<origin>/api/v1/ws/executions` | Ticket-authenticated upgrade; invalid/missing ticket 401 |

Render's configured health check path is `/api/v1/health`. A wake from sleep
can take about one minute; a slow first health check is expected on the free
plan. Use `/api/v1/ready` to separate process health from database health.

Container healthcheck script (for prepared Docker/Kubernetes use):
`node backend/scripts/container-healthcheck.js` (uses Node built-ins, selects
the API path for `all`/`api` roles and `/health` on `WORKER_HEALTH_PORT` for
`worker`).

## 2. Logs and monitoring

- Logs are structured JSON on stdout via Pino (`info` outside tests). Render
  collects them; no log file volume is needed. Use Render's log view/search.
- Never log or paste secrets, `Authorization` headers, raw API keys, query
  strings, or `MONGODB_URI`. The logger redacts common secret patterns; if an
  external error contains sensitive free text outside those patterns, report
  it through a private channel, not a public ticket.
- Useful log events: startup role/port/environment (no URI), `API server is
  listening` (includes WebSocket path and retry scheduler settings), `HTTP
  request completed` (request ID, tenant/key IDs, method, path without query,
  status, duration), `MongoDB connection error` (safe error fields),
  `Recovered interrupted executions`, shutdown messages.
- There is **no Prometheus/metrics HTTP endpoint** and no paid APM. Runtime
  metrics are optional load-test-only JSONL when `LOAD_TEST_METRICS_FILE` is
  set; keep it unset in production.
- Atlas provides limited free monitoring metrics (connections, operations,
  storage, traffic). Check them against M0 limits.
- Admin analytics endpoints (`/api/v1/admin/...`) provide tenant-scoped and
  platform-admin operational visibility from persisted data; use a privileged
  key only when needed.
- Alerting/uptime monitoring is not configured because no paid service is
  approved. A basic manual/external free check of `/api/v1/health` is possible
  if added later, but keep the sleep/idle behavior in mind.

## 3. Routine operations

### Deploy a new release

1. Merge/push to `main` (no force-push, no history rewrite). CI runs backend
   tests, frontend tests, syntax check, production frontend build, and the
   Docker build validation step. No production credentials are in CI.
2. Render deploys the new commit (Blueprint/manual Git integration). Watch
   build and deploy logs.
3. Verify `/api/v1/health` and `/api/v1/ready` return 200 and `/` loads.
4. Check startup logs for recovered interrupted executions or errors.
5. Keep one instance; do not enable scaling on the free web service.

### Provision a tenant / API key

Tenant creation and privileged roles are internal operations, not public
endpoints. Use the provisioning script with `MONGODB_URI` and
`API_KEY_PEPPER` supplied through environment variables from a trusted
machine:

```bash
MONGODB_URI="$MONGODB_URI" API_KEY_PEPPER="$API_KEY_PEPPER" \
npm run provision --workspace backend -- \
  --name "Tenant name" --slug tenant-slug --role tenant_user
```

Use `tenant_user` by default; `tenant_admin` only for dashboard access;
`platform_admin` only for cross-tenant platform analytics. The raw key is
printed once. Deliver it through a secure channel; never commit or email it
in plain text. Rotate/revoke through the authenticated `/api/v1/api-keys`
routes.

### Rotate a tenant API key

1. Create a replacement key with `/api/v1/api-keys` (or rotate endpoint; note
   rotation immediately revokes the old key with no overlap window).
2. Update the client securely.
3. Confirm old key returns 401 and new key works.
4. Revoke unused keys; check `lastUsedAt` metadata when investigating.

### Rotate the server pepper (`API_KEY_PEPPER`)

**Warning:** only one active pepper version is supported. Changing
`API_KEY_PEPPER` invalidates all existing API keys because stored hashes no
longer match. Multi-pepper migration is not implemented. Plan a maintenance
window, re-issue keys, or restore the old pepper if accidental. Never commit
either pepper.

### Environment changes

Update variables in Render settings (not in Git), then allow restart. Keep a
secure record of known-good values. Verify health/readiness after every change.
Refer to [FAILURE_RECOVERY.md](FAILURE_RECOVERY.md) Section 14 for common
mistakes.

### Free-tier sleep behavior

Render Free sleeps after 15 idle minutes without inbound HTTP or WebSocket
messages. The next request wakes it in about a minute. In-memory rate-limit
counters, WebSocket connections/tickets, and in-process timers stop during
sleep. Pending retries in MongoDB resume when the service runs again. Do not
run long workflows that depend on an always-on scheduler; use short bounded
workflows on the demo deployment.

### Backup (manual)

There is no reliable free automated backup. Before risky operations, take a
manual export with a URI supplied through the environment:

```bash
mongodump --uri="$MONGODB_URI" --db=workflow_engine --archive=backup-$(date +%Y%m%d).archive
```

Store exports outside Git and treat them as sensitive tenant data. Restore to
a safe/new database first where practical. Never run destructive database
commands on production data without explicit authorization and a verified
backup.

## 4. DLQ and failure operations

Use an owning tenant key with `dlq:read` for inspection and `dlq:write` for
actions:

1. List open records: `GET /api/v1/dlq?status=OPEN&limit=20&sort=-createdAt`.
2. Inspect one record and attempts: `/api/v1/dlq/:dlqId` and
   `/api/v1/dlq/:dlqId/attempts`.
3. Check execution, nodes, history, and Saga:
   `/api/v1/executions/:executionId`, `/nodes`, `/history`, `/saga`.
4. Fix the root cause (draft config, external availability, external auth,
   sandbox limits).
5. For uncertain (`UNKNOWN` / `EXTERNAL_OUTCOME_UNKNOWN`) records, verify the
   external effect before any replay. Replay only with explicit confirmation
   if appropriate: `POST /api/v1/dlq/:dlqId/replay` with optional
   `{ "confirmUncertain": true }`.
6. Otherwise resolve with a note: `POST /api/v1/dlq/:dlqId/resolve`
   `{ "note": "..." }`.
7. Watch the trace/events and verify the new execution result. Do not blindly
   replay; replayed external effects can duplicate if the external service is
   not idempotent.

Detailed procedures are in [FAILURE_RECOVERY.md](FAILURE_RECOVERY.md).

## 5. WebSocket operations

- Tickets are single-use, issued by
  `POST /api/v1/executions/:executionId/trace-ticket`, default TTL 30 s.
- Limits: 20 connections/tenant, 20 subscriptions/connection, 100
  subscriptions/tenant, 30 client messages per 10 s, 4096-byte payload,
  65536-byte buffered output, 30 s heartbeat.
- In `all`/`api` single process, trace events are published after durable
  writes. If a client disconnects, it must get a new ticket and reconcile
  through REST history; do not treat live events as durable.
- In split `api`/`worker` mode, worker-emitted events are not bridged to API
  WebSocket clients. Use REST polling/reconciliation for durable updates.
- Origin checks accept the configured `CLIENT_ORIGIN` or same request host.
  On Render, `CLIENT_ORIGIN` defaults to the automatic `RENDER_EXTERNAL_URL`;
  set it only for a custom domain.

## 6. Worker role operations (prepared split/container mode only)

Not used on Render Free (no free background workers). For the prepared
Compose/Kubernetes deployment:

- API role (`PROCESS_ROLE=api`): one replica only, `EXECUTION_AUTO_DRIVE_RETRIES=false`,
  owns HTTP/WebSocket/startup recovery; no retry scheduler.
- Worker role (`PROCESS_ROLE=worker`): bounds durable retry/DLQ scheduling with
  `WORKER_CONCURRENCY` (parallel tenants per poll), exposes `/health` and
  `/ready` on `WORKER_HEALTH_PORT` (default 5100, keep internal), needs
  `MONGODB_URI` but not `API_KEY_PEPPER`.
- Workers coordinate by atomic MongoDB retry claims. Each tenant is processed
  sequentially by a worker; all workers poll all active tenants.
- Termination: SIGTERM stops new claims, waits for in-flight work within the
  grace period, closes health, disconnects DB. A killed attempt whose claim
  expires becomes `UNCERTAIN` and moves to DLQ without automatic repeat.
- Kubernetes worker HPA is prepared but **not applied or verified**; do not
  claim autoscaling is live.

## 7. Atlas M0 operations and limits

- Check storage (512 MB), connections (500 max; app pool default 10 per
  process), operations (~100/s), and rolling 7-day data transfer (10 GB in/out).
- If Atlas pauses after 30 days of no connections, resume it from Atlas; then
  check `/api/v1/ready`.
- Database access: use a dedicated app user with read/write and index
  permissions on `workflow_engine`; never an Atlas admin user. Keep the IP
  access list as narrow as Render's outbound addresses allow. If `0.0.0.0/0`
  is unavoidable on free hosting, record the exception and keep the user
  least-privileged with a strong password.
- Indexes are created at startup by `model.init()`; there is no separate
  migration command. Startup fails safely if indexes cannot be created.
- Change Streams are not used by the application; do not configure or claim
  Change Stream recovery.
- Do not enable paid free-cluster backups or upgrade the cluster without
  explicit approval. Use manual `mongodump`.
- Do not run `dropDatabase`, `deleteMany`, or collection drops during normal
  operations.

## 8. Incident response quick reference

| Symptom | First checks | Safe action |
| --- | --- | --- |
| Service sleeping / slow first response | Render free sleep after 15 min idle | Wait ~1 min; reload; avoid long workflows on demo tier |
| Deploy fails at startup | Render logs for config error; missing pepper/URI; invalid ranges | Fix env in Render settings; redeploy |
| `/ready` 503 | Atlas cluster state, network access, user/password secret, M0 limits | Fix Atlas access/limits; do not print URI |
| 401 for a valid-looking key | Key revoked/expired/wrong pepper/tenant suspended | Check key metadata via authorized key; restore pepper or issue new key |
| 403 on admin routes | Key role is `tenant_user` or tenant admin on platform route | Use correctly provisioned role; do not bypass server auth |
| 429 responses | Rate limit window active | Wait for `Retry-After`; check for abuse; limits reset on restart |
| DLQ growing | Check failure categories, Atlas/external availability, sandbox limits | Fix root cause; inspect then replay/resolve; never blind replay |
| Interrupted executions after restart | Startup recovery logs, execution error `EXECUTION_INTERRUPTED` | Inspect nodes/Saga/history; decide new execution vs compensation after checking external effects |
| WebSocket trace not updating | Ticket expiry, key scope, `CLIENT_ORIGIN`, sleep/restart, split worker mode | Reconnect for new ticket; reconcile via REST; check origin config |
| Suspected secret leak | Which secret/key was exposed | Rotate Atlas user/password or revoke tenant key; change pepper only with key re-issuance; audit logs |

## 9. Release and rollback checklist

- [ ] CI passes on `main`: backend tests, frontend tests, syntax check,
      production build, Docker build validation.
- [ ] No secrets in diff or tracked files; `.env` ignored.
- [ ] `render.yaml` and production env values unchanged or intentionally
      updated; `HTTP_TASK_ALLOW_PRIVATE_NETWORK=false`,
      `API_DOCS_ENABLED=false`, `TRUST_PROXY_HOPS=1`.
- [ ] `/api/v1/health` and `/api/v1/ready` return 200 after deploy.
- [ ] Frontend `/` and a refreshed client route load over HTTPS.
- [ ] Non-destructive tenant/workflow/execution check succeeds; no
      cross-tenant exposure.
- [ ] Logs show no secrets or unexpected 5xx errors.
- [ ] Rollback plan: Render Deploys -> previous successful deploy; database
      backup taken if data risk exists. No force-push or history rewrite.
