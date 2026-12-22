# Security Review (Pre-Deployment)

**Review date:** December 18, 2026
**Scope:** Entire repository at the final release commit: backend API,
execution engine, sandbox, WebSocket tracing, retry/DLQ, admin analytics,
frontend, CI, Docker/Kubernetes preparation, environment templates, Git
history, and dependencies.
**Method:** Manual code inspection of routes, middleware, services,
repositories, validation, error handling, logging, frontend API/socket
clients, CI workflows, and configuration; targeted searches for secrets and
dangerous patterns; `npm audit`; existing automated tests; production-mode
smoke checks.

Passing tests do not prove the application is fully secure. This is a focused
code and configuration review, not a penetration test or formal security
certification.

## 1. Confirmed issues fixed before release

### 1.1 High — SSRF and unrestricted private-network egress in HTTP tasks

**Before:** `validateHttpUrl` blocked only the literal host names
`169.254.169.254` and `metadata.google.internal`. It accepted loopback, RFC1918
private ranges, link-local, reserved addresses, `localhost`, internal
hostnames, and DNS names resolving to private addresses. `performHttpRequest`
used `redirect: 'manual'` (good) and ignored response bodies, but did no
destination IP/DNS check. A tenant operator could submit an HTTP task or HTTP
compensation pointing at internal services or metadata endpoints.

**Fix:**

- Added `HTTP_TASK_ALLOW_PRIVATE_NETWORK`. Default is `false` when
  `NODE_ENV=production`; default `true` outside production so local tests and
  the load harness can call their own mock servers. Test/load processes that
  need local mocks set it explicitly in their own spawned environment.
- `validateHttpUrl` now always blocks cloud metadata host names and, when
  private egress is disabled, rejects literal loopback/private/link-local/
  reserved IPv4 and IPv6 addresses (including IPv4-mapped IPv6), `localhost`,
  `.localhost`, `.internal`, and related hostnames.
- `performHttpRequest` resolves DNS names before each attempt when private
  egress is disabled and rejects if any resolved address is blocked, using the
  same IP classification. Blocked dynamic destinations produce
  `HTTP_TASK_BLOCKED` (non-retryable) before `fetch` runs.
- Redirects remain `redirect: 'manual'` and are never followed; 3xx responses
  fail the task. Credentials in task URLs remain forbidden. Host and
  framing headers remain forbidden.
- Added six focused unit tests covering literal IPv4/IPv6, mapped addresses,
  private DNS resolution, metadata blocking, and allowed local-mock behavior.

**Residual risk:** DNS rebinding (TOCTOU) remains possible between the
pre-request DNS lookup and Node's `fetch` resolver re-resolving the name. A
fully closed fix requires pinning the resolved IP in a custom transport or
egress proxy, which was not added to keep the zero-dependency-change scope.
Cloud metadata metadata is still worth blocking at the network/platform layer.
Keep `HTTP_TASK_ALLOW_PRIVATE_NETWORK=false` in production.

### 1.2 High — production frontend hard-coded localhost API base

**Before:** `frontend/src/services/apiClient.js` and `traceSocket.js` defaulted
`VITE_API_BASE_URL` to `http://localhost:5000/api/v1`. A production build
without a build-time override would send browser API and WebSocket requests to
the user's own machine, breaking deployment and encouraging an absolute
cross-origin workaround.

**Fix:** defaults changed to relative `/api/v1`; WebSocket URL derives from the
same base, producing `wss://<same-origin>/api/v1/ws/executions`. Local
development sets `VITE_API_BASE_URL` in untracked `frontend/.env.local` as
shown in `frontend/.env.example`. The production build was checked to contain
no `localhost:5000` reference.

### 1.3 Medium — API documentation exposed in production

**Before:** `/api/v1/openapi.json` and `/api/v1/docs` were public without
authentication, and Swagger UI loads external assets from jsDelivr. The CSP
allows `cdn.jsdelivr.net` for the docs page.

**Fix:** added `API_DOCS_ENABLED`. Docs are enabled outside production and
disabled by default in production (returning the normal JSON 404). Production
smoke verified `/api/v1/docs` returns 404. Operators can enable docs
explicitly if they want a public API reference. When disabled, no docs route
is mounted.

### 1.4 CI quality

Added a non-deploying `docker build -t workflow-engine:ci .` step to GitHub
Actions. No production credentials are used in CI, and no deployment is
triggered. This step has not yet run in GitHub Actions.

## 2. Security controls verified

| Area | Verified control |
| --- | --- |
| Tenant isolation | Server-derived tenant only from verified API key; mandatory `tenantId`; tenant-scoped repositories; tenant-leading compound indexes; `X-Tenant-Id`/body/query spoofing rejected; cross-tenant integration tests for workflows, executions, Saga, DLQ, admin, WebSocket |
| Authorization | Scope checks on protected routes; admin roles stored server-side and resolved after key verification; public API key create/rotate reject `role`; tenant admin cannot access platform analytics |
| API keys | High-entropy random secret; only `keyId`, prefix, and HMAC-SHA256(pepper, secret) stored; timing-safe compare; raw key returned once; revocation/expiry; rotation; no raw keys in logs or errors; frontend holds key in memory only (no local/session storage) |
| Secrets in Git | No real credentials in tracked files or history; only placeholder/example values (`API_KEY_PEPPER=`, `REPLACE_ME`, example URI) in templates/tests; `.env` and `.env.*` ignored while example templates remain trackable |
| Logging | Structured Pino JSON on stdout; authorization, cookies, keys, pepper, password, token, and URI fields redacted; free-text redaction helper for Mongo URIs, `wfk_` keys, Bearer tokens, and secret assignments; request logs omit query strings, bodies, and auth headers; production smoke showed no URI in logs |
| Request validation | Zod schemas for env, auth, workflows, drafts, executions, DLQ, admin queries; 256 KB JSON body limit; graph node/edge/label/config limits; node config allowlists; unknown/forbidden fields rejected |
| Error handling | Central typed error handler; consistent JSON error shape; production hides 5xx internal messages and stack traces; malformed JSON 400; oversized body 413 |
| Rate limits | In-memory IP pre-auth and verified tenant/key post-auth limits with `Retry-After`; WebSocket connection/subscription/message-rate limits; bounded payload and outbound queue |
| CORS / headers | Single `CLIENT_ORIGIN`; Helmet with restrictive CSP, `frameAncestors 'none'`, `objectSrc 'none'`; `X-Powered-By` disabled; request IDs; `TRUST_PROXY_HOPS` limits proxy trust |
| Outbound HTTP | http/https only; no URL credentials; forbidden host/framing headers; manual redirects not followed; response bodies/headers not persisted; private egress blocked in production by default; metadata hosts always blocked; per-request timeout and abort |
| WebSocket auth | Short-lived single-use ticket issued via authenticated `executions:read` REST route; ticket sent in subprotocol, not URL/query; API key never on socket; origin checked against `CLIENT_ORIGIN` or request host; `SUBSCRIBE` re-checks scope and tenant ownership; events are tenant/execution indexed |
| Retry/replay | Persisted retries; atomic tenant-scoped claims; expired claims become `UNCERTAIN` and move to DLQ without automatic repeat; DLQ replay requires terminal failed original execution, re-validates graph/config, reuses idempotency key/scope; uncertain category requires `confirmUncertain: true`; manual resolution not replayable; concurrent replay returns 409 |
| Sandbox | Worker Thread + restricted `vm`; no process/filesystem/network/require/secrets in script context; script/input/output/time/memory/concurrency caps; timeouts terminate worker |
| Admin | Quota math from live tenant-scoped counts; bounded UTC date ranges (31 days, hourly <= 7 days); bounded rows/breakdowns; sanitized failures; platform endpoints require `platform_admin` role and permission; `workflowsTotal: null` avoids unbounded scan |
| Health/debug endpoints | Public `/api/v1/health` (liveness) and `/api/v1/ready` (readiness + DB ping) only; docs disabled in production by default; `LOAD_TEST_METRICS_FILE` is optional and exposes no HTTP endpoint; no admin/debug endpoint exposes secrets or environment |
| Dependencies | `npm audit --json`: 0 vulnerabilities (info 0, low 0, moderate 0, high 0, critical 0) |

## 3. Remaining risks and accepted limitations

| Risk | Severity | Status / mitigation |
| --- | --- | --- |
| DNS rebinding between SSRF check and fetch | Medium residual | Pre-request all-address DNS check blocks obvious private targets; no pinned-IP transport. Keep private egress disabled in production; restrict service network egress if available. |
| Node `vm` in Worker Thread is not a hostile-code boundary | Medium residual | Resource limits and no direct globals reduce abuse, but `vm` can be escaped by determined code. Treat workflow authors as trusted tenant operators. An OS/container sandbox is required for untrusted code. |
| Duplicate external side effects on replay/retry | Medium residual | Uncertain outcomes are never auto-repeated; idempotency keys are sent. If an external service ignores `Idempotency-Key`, operator replay or lost responses can duplicate effects. Operators must verify before `confirmUncertain` replay. |
| In-memory rate limits/WS state; single API replica | Medium residual | Limits reset on restart/sleep and can be split if multiple instances run. Keep one instance; no Redis approved. |
| WebSocket origin check accepts missing `Origin` | Low residual | Non-browser clients without `Origin` are allowed if they present a valid single-use ticket. Browsers always send `Origin`; same-origin host is accepted. |
| Public Swagger CDN assets if docs enabled | Low residual | Docs are off in production by default. If enabled, the page loads external jsDelivr scripts/styles allowed by CSP. |
| No human login or MFA | Medium product risk | Tenant identity is API-key based; anyone holding a key acts as that tenant. Privileged admin roles are provisioned internally. No account recovery/login UI exists by design. |
| Tenant API key in browser memory | Low residual | Key is held only in memory and clears on refresh; XSS would be required to read it, and CSP restricts script sources. Browser extensions are outside app control. |
| Quotas display-only | Medium abuse risk | One tenant can consume shared M0 operations/storage. Rate limits and graph limits reduce abuse but quotas are not enforced. |
| Atlas network access fallback `0.0.0.0/0` | Medium deployment risk | Render Free has no dedicated static outbound IP. Prefer published Render ranges if suitable; otherwise use a dedicated least-privilege Atlas user and strong password over TLS and record the exception. |
| Error/log telemetry retention | Low residual | Render log retention is limited; no paid logging/alerting. Sensitive text redaction is tested but cannot guarantee absence of every possible sensitive free-text value not covered by patterns. |
| No dependency-lockfile auditing beyond npm audit | Low residual | `npm audit` is clean now; future advisories require routine checks. Lockfile is committed. |
| Docker/Kubernetes runtime security not verified | Medium unverified | Manifests set non-root, read-only filesystem, dropped capabilities, no service account token, NetworkPolicy prepared. Docker/Kubernetes were unavailable; not built/applied. |
| CI Docker build step not yet executed | Low unverified | Workflow added; first push to GitHub will run it. No deployment step exists. |

## 4. Deployment security checklist

Before going live on Render Free + Atlas M0:

- Keep `NODE_ENV=production`, `HTTP_TASK_ALLOW_PRIVATE_NETWORK=false`,
  `API_DOCS_ENABLED=false`, and `TRUST_PROXY_HOPS=1`. Leave `CLIENT_ORIGIN`
  unset on Render so it uses the automatic `RENDER_EXTERNAL_URL`; set the exact
  `https://...` origin only for a custom domain or non-Render host.
- Store `MONGODB_URI` and `API_KEY_PEPPER` only in Render secret settings;
  never in Git, build commands, `VITE_` vars, or logs. Generate the pepper
  randomly (>= 32 chars).
- Use a dedicated Atlas M0 database user with read/write on `workflow_engine`,
  strong random password, and TLS (`mongodb+srv://`). Never use an Atlas admin
  account in the app. Restrict network access as narrowly as Render's outbound
  addresses allow.
- Keep one Render instance and one `onrender.com` HTTPS origin; no custom
  domain or paid plan needed.
- Provision a `tenant_user` key for normal use. Use `tenant_admin` or
  `platform_admin` only where needed. Revoke unused keys.
- Do not enable `LOAD_TEST_METRICS_FILE`, paid backups, workers, Redis, or any
  paid service. Do not put production credentials in CI.
- Run the non-destructive checks in
  [DEPLOYMENT_GUIDE.md](DEPLOYMENT_GUIDE.md) Section 6 and monitor logs and
  DLQ after deployment.
