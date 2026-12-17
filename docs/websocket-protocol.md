# Live Execution Tracing WebSocket Protocol

Protocol version: `v1`.

The backend exposes authenticated live node execution tracing on the same
Express/Node.js HTTP server:

```text
/api/v1/ws/executions
```

Local development uses `ws://localhost:5000/api/v1/ws/executions`. Production
on HTTPS uses `wss://<host>/api/v1/ws/executions`. The React client derives the
URL from `VITE_API_BASE_URL`, or uses `VITE_WS_URL` when explicitly configured.

## Authentication flow

A browser WebSocket cannot send an `Authorization` header. Raw API keys must
never appear in a WebSocket URL or log line. The connection therefore uses a
short-lived, single-use ticket issued over the normal authenticated REST API.

1. The client calls:

   ```http
   POST /api/v1/executions/:executionId/trace-ticket
   Authorization: Bearer wfk_<keyId>_<secret>
   ```

   The route requires `executions:read`. It checks that the execution exists in
   the verified tenant before issuing anything. A cross-tenant execution ID
   returns 404.

2. The response contains safe ticket metadata only:

   ```json
   {
     "data": {
       "ticket": "<opaque single-use ticket>",
       "expiresAt": "2026-12-17T10:00:30.000Z",
       "expiresInMs": 30000,
       "protocolVersion": "v1"
     }
   }
   ```

3. The browser opens the WebSocket with two subprotocols:

   ```js
   new WebSocket('ws://localhost:5000/api/v1/ws/executions', [
     'wf-trace.v1',
     'wf-ticket.<ticket>',
   ]);
   ```

   The server negotiates `wf-trace.v1`. Tickets are random, stored only as a
   SHA-256 hash in process memory, bound to the verified tenant, key ID, and
   scopes, expire after `WS_TRACE_TICKET_TTL_MS` (default 30000 ms), and are
   consumed once during the upgrade. A reused, expired, missing, or raw API-key
   credential is rejected before the upgrade with HTTP 401.

4. After the connection opens, the client sends `SUBSCRIBE`. Every subscription
   is checked again against the verified tenant context and the
   `executions:read` scope. A different tenant's execution ID returns
   `SUBSCRIPTION_REJECTED` with code `EXECUTION_NOT_FOUND`; existence is not
   disclosed. Invalid IDs return `INVALID_EXECUTION_ID`.

The browser never sends a tenant ID. The server uses only the tenant bound in
the ticket, which comes from the existing API-key verification path.

## Event envelope

Every server event has this envelope. Optional fields are omitted when empty.

```json
{
  "protocolVersion": "v1",
  "eventId": "unique-uuid",
  "type": "NODE_COMPLETED",
  "timestamp": "2026-12-17T10:00:01.250Z",
  "executionId": "f8c1...",
  "nodeId": "task-1",
  "status": "COMPLETED",
  "progress": {
    "totalNodes": 4,
    "completedNodes": 2,
    "skippedNodes": 0,
    "failedNodes": 0,
    "percent": 50
  },
  "data": {
    "retryCount": 0
  }
}
```

- `eventId` is unique per published event. Clients must ignore duplicate IDs.
- `executionId` is `null` for connection-level events such as
  `CONNECTION_ESTABLISHED`, `HEARTBEAT`, and malformed-message errors.
- `status`, `progress`, and `data` are safe summaries only.
- Payloads never include API keys, tickets, tenant IDs, raw input, HTTP headers,
  external HTTP responses, node configuration text, or workflow snapshots.

## Server event types

| Event type | Meaning |
| --- | --- |
| `CONNECTION_ESTABLISHED` | Authenticated socket is ready. Includes heartbeat interval in `data.intervalMs`. |
| `SUBSCRIPTION_ACCEPTED` | Subscription is active. `data.snapshot` contains safe execution, node, and Saga state. |
| `SUBSCRIPTION_REJECTED` | Subscription failed. `data.error.code` is `FORBIDDEN`, `INVALID_EXECUTION_ID`, `EXECUTION_NOT_FOUND`, or `SUBSCRIPTION_LIMIT`. |
| `SUBSCRIPTION_REMOVED` | Unsubscribe succeeded. |
| `EXECUTION_STARTED` | Execution entered `RUNNING`. |
| `NODE_STARTED` | A node entered `RUNNING`. |
| `NODE_PROGRESS_UPDATED` | Safe progress counts changed after a node update. |
| `NODE_COMPLETED` | A node completed successfully. |
| `NODE_FAILED` | A node failed. `data.error` has safe `code` and `message`. |
| `NODE_SKIPPED` | A node was skipped. `data.skipReason` explains why. |
| `RETRY_SCHEDULED` | HTTP task retry was persisted and scheduled. Includes `attempt`, `maxAttempts`, `delayMs`, `failureCategory`, `retryStatus`, and a safe error summary. |
| `RETRY_STARTED` | A claimed durable retry started. Includes attempt and max attempts. |
| `RETRY_COMPLETED` | A retry attempt succeeded. |
| `RETRY_EXHAUSTED` | Retry attempts or the total retry duration budget are exhausted. |
| `DLQ_ITEM_CREATED` | A durable dead-letter record was created. Includes safe `dlqId`, status, failure category, and error summary. |
| `DLQ_ITEM_REPLAYED` | A dead-letter replay finished and resolution metadata was persisted. Includes `dlqId`, `replayExecutionId`, and resolution type. |
| `DLQ_ITEM_RESOLVED` | A dead-letter record was manually marked resolved. Includes safe `dlqId` and resolution type. |
| `SAGA_COMPENSATION_STARTED` | Execution entered `COMPENSATING`. Includes required compensation count. |
| `COMPENSATION_STARTED` | One Saga compensation step started. `nodeId` is the first failed step being compensated. |
| `COMPENSATION_COMPLETED` | One compensation step succeeded. |
| `COMPENSATION_FAILED` | A compensation attempt failed or its outcome is uncertain. |
| `EXECUTION_COMPLETED` | Execution reached `COMPLETED` or `COMPENSATED`. |
| `EXECUTION_FAILED` | Execution reached terminal `FAILED`. |
| `EXECUTION_CANCELLED` | Execution was cancelled safely. |
| `HEARTBEAT` | Server heartbeat or response to client `PING`. |
| `CONNECTION_ERROR` | Safe protocol/validation error. Does not include raw input. |

## Client message types

All client messages are JSON objects with `type` and `protocolVersion: "v1"`.
Unknown fields and malformed shapes are rejected safely.

```json
{ "type": "SUBSCRIBE", "protocolVersion": "v1", "executionId": "<id>" }
{ "type": "UNSUBSCRIBE", "protocolVersion": "v1", "executionId": "<id>" }
{ "type": "PING", "protocolVersion": "v1" }
```

Validation and limits:

- Maximum payload: `WS_TRACE_MAX_PAYLOAD_BYTES` (default 4096 bytes). Larger
  frames close with WebSocket code 1009.
- Client message rate: `WS_TRACE_MESSAGE_RATE_MAX` (default 30) per
  `WS_TRACE_MESSAGE_RATE_WINDOW_MS` (default 10000 ms) per connection. Excess
  messages return `CONNECTION_ERROR` with `RATE_LIMITED`, then close code 1008.
- Maximum connections per tenant: `WS_TRACE_MAX_CONNECTIONS_PER_TENANT`
  (default 20).
- Maximum subscriptions per connection:
  `WS_TRACE_MAX_SUBSCRIPTIONS_PER_CONNECTION` (default 20).
- Maximum subscriptions per tenant: `WS_TRACE_MAX_SUBSCRIPTIONS_PER_TENANT`
  (default 100).
- Server heartbeat and dead-connection detection:
  `WS_TRACE_HEARTBEAT_INTERVAL_MS` (default 30000 ms). The server sends a
  WebSocket ping and a `HEARTBEAT` event, and terminates connections that do
  not answer the ping.
- Outbound events use a bounded per-connection queue when the socket buffer is
  above `WS_TRACE_MAX_BUFFERED_BYTES` (default 65536 bytes). Oldest queued
  events are dropped first; events are not broadcast to unrelated clients.

## Backend publishing and durability

Tracing uses one publisher (`backend/src/modules/tracing/trace.publisher.js`).
Execution transitions, node updates, retry callbacks, and Saga compensation
writes publish through that publisher only after their MongoDB writes succeed.

MongoDB remains the durable record:

- `workflowexecutions` stores execution status, progress, errors, and timestamps.
- `nodeexecutions` stores per-node statuses, retries, skip reasons, and safe errors.
- `executionevents` stores state transition history.
- `sagas` stores forward steps and compensation attempts.

Live WebSocket delivery is **best effort**. A disconnected or slow client does
not fail workflow execution. The server does not claim guaranteed delivery and
does not persist a separate WebSocket event stream.

## Frontend reconnect and history reconciliation

The React client obtains a fresh single-use ticket for every connection attempt.
On disconnect it shows a reconnecting state with bounded backoff. After the
socket reconnects, the client sends `SUBSCRIBE` again. On
`SUBSCRIPTION_ACCEPTED`, it applies the safe snapshot and re-fetches durable
state from the REST API:

- `GET /api/v1/executions/:executionId`
- `GET /api/v1/executions/:executionId/nodes`
- `GET /api/v1/executions/:executionId/history`
- `GET /api/v1/executions/:executionId/saga`

The durable state fills gaps from missed events. The client deduplicates events
by `eventId`, so replayed events are not rendered twice. When the user leaves
the editor or stops tracing, the store closes the socket, sends no further
subscriptions, and releases all listeners.

## Example sequence

```text
POST /api/v1/executions/:id/trace-ticket
  -> 201 { data: { ticket, expiresAt, protocolVersion: "v1" } }

WebSocket upgrade with subprotocols wf-trace.v1, wf-ticket.<ticket>
  <- CONNECTION_ESTABLISHED

client -> { "type": "SUBSCRIBE", "protocolVersion": "v1", "executionId": "<id>" }
  <- SUBSCRIPTION_ACCEPTED { status, progress, data.snapshot }
  <- EXECUTION_STARTED
  <- NODE_STARTED { nodeId: "task-1", status: "RUNNING" }
  <- NODE_COMPLETED { nodeId: "task-1", status: "COMPLETED", progress }
  <- NODE_PROGRESS_UPDATED { nodeId: "task-1", progress }
  ...
  <- EXECUTION_COMPLETED { status: "COMPLETED", progress }
```

## Limitations

- Retry and dead-letter updates are emitted after their MongoDB writes through
  the same best-effort publisher. A missed event is recovered from the
  execution and DLQ REST APIs. Full retry and DLQ behavior is documented in
  [retries-and-dlq.md](retries-and-dlq.md).
- Tickets, connection counts, rate counters, and the event publisher are in
  memory in the single API process. Multiple API instances would need shared
  state and a shared event bus, which is not part of this phase.
- A connection authenticates with a short-lived ticket. Revoking the original
  API key does not immediately close an already-open WebSocket; new tickets and
  subscriptions fail after revocation.
- No MongoDB Change Streams, queues, or distributed workers are used. Live
  events are emitted by the process that runs the execution.
- `POST /api/v1/executions` still runs the workflow synchronously. To watch a
  run live, a client must subscribe while it is still running; fast executions
  may already be terminal when the first subscription arrives. The snapshot and
  durable REST reconcile still show the complete result.
- Tracing does not guarantee exactly-once delivery. Node and transition records
  in MongoDB remain the source of truth.
- The trace ticket is sent in the WebSocket subprotocol header, not the URL.
  Avoid custom proxies that log full request headers.
