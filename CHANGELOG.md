# Changelog

All notable changes to this project are listed in this file.

## [0.1.0] - 2026-12-29

First complete release of the multi-tenant workflow and saga engine.

### Added

- Tenant provisioning script and hashed API keys with `tenant_user`,
  `tenant_admin`, and `platform_admin` roles.
- Visual workflow editor with draft save, publish, version history, and JSON
  import and export.
- Webhook and schedule triggers for published workflows, with webhook token
  rotation.
- State-machine execution engine with condition, task, transformation, and
  approval nodes, plus Saga compensation for failed steps.
- Isolated transformation sandbox with time, memory, and payload limits.
- Live execution tracing over WebSocket with short-lived tickets.
- Durable retries with backoff and a tenant-scoped dead-letter queue.
- Role-based admin dashboard with quotas, failure heatmaps, and latency
  analytics.
- Separate `all`, `api`, and `worker` process roles with Docker, Compose,
  Kubernetes, and Render deployment files.
- Load-test harness and reports under `load-tests/`.
- Light web theme for the landing page, editor, admin dashboard, and API key
  page.
