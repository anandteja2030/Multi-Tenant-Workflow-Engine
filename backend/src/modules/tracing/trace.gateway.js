import { env } from '../../config/env.js';
import { createVerifiedTenantContext } from '../../db/tenant-context.js';
import {
  noteWebSocketConnectionClosed,
  noteWebSocketConnectionOpened,
  noteWebSocketSubscriptionAdded,
  noteWebSocketSubscriptionRemoved,
} from '../../observability/runtime-metrics.js';
import {
  TRACE_CLIENT_MESSAGE_TYPES,
  TRACE_EXECUTION_ID_PATTERN,
  TRACE_PROTOCOL_VERSION,
  TRACE_SUBPROTOCOL,
  TRACE_TICKET_PROTOCOL_PREFIX,
  TRACE_WS_PATH,
} from './trace.constants.js';
import { buildTraceEnvelope, sanitizeTraceError } from './trace.publisher.js';

const CLIENT_TYPES = new Set(TRACE_CLIENT_MESSAGE_TYPES);

function rejectUpgrade(socket, statusCode, statusText) {
  if (socket.destroyed) return;
  socket.write(
    `HTTP/1.1 ${statusCode} ${statusText}\r\nConnection: close\r\nContent-Length: 0\r\n\r\n`,
  );
  socket.destroy();
}

function parseProtocols(header) {
  if (typeof header !== 'string') return [];
  return header
    .split(',')
    .map((value) => value.trim())
    .filter(Boolean);
}

function originAllowed(origin, request) {
  if (!origin) return true;
  try {
    const parsedOrigin = new URL(origin);
    const configured = new URL(env.CLIENT_ORIGIN);
    if (parsedOrigin.origin === configured.origin) return true;
    const host = request.headers.host;
    return Boolean(host && parsedOrigin.host === host);
  } catch {
    return false;
  }
}

function normalizeSnapshot(execution, nodes, saga) {
  return {
    execution: {
      executionId: execution.executionId,
      status: execution.status,
      currentNodeId: execution.currentNodeId ?? null,
      progress: execution.progress,
      error: execution.error ?? null,
      startedAt: execution.startedAt ?? null,
      completedAt: execution.completedAt ?? null,
    },
    nodes: nodes.map((node) => ({
      nodeId: node.nodeId,
      nodeType: node.nodeType,
      status: node.status,
      retryCount: node.retryCount ?? 0,
      skipReason: node.skipReason ?? null,
      error: sanitizeTraceError(node.error),
    })),
    saga: saga
      ? {
          status: saga.status,
          compensationSummary: saga.compensationSummary ?? {
            requiredSteps: 0,
            completedSteps: 0,
            failedSteps: 0,
            pendingSteps: 0,
          },
          steps: (saga.steps ?? []).map((step) => ({
            stepId: step.stepId,
            status: step.status,
            compensatable: Boolean(step.compensatable),
            compensationStatus: step.compensation?.status ?? 'NOT_REQUIRED',
            compensationAttempts: step.compensation?.attempts ?? 0,
          })),
        }
      : null,
  };
}

/**
 * Attaches the authenticated WebSocket tracing endpoint to the existing HTTP
 * server. Browser clients never send API keys in the WebSocket URL. They use a
 * short-lived, single-use ticket issued over the authenticated REST API.
 */
export function attachExecutionTraceGateway({
  server,
  ticketService,
  tracePublisher,
  getExecutionService,
  logger,
  config = {},
}) {
  if (!server || !ticketService || !tracePublisher || typeof getExecutionService !== 'function') {
    throw new TypeError('WebSocket gateway dependencies are required.');
  }

  const settings = {
    maxConnectionsPerTenant:
      config.maxConnectionsPerTenant ?? env.WS_TRACE_MAX_CONNECTIONS_PER_TENANT,
    maxSubscriptionsPerConnection:
      config.maxSubscriptionsPerConnection ?? env.WS_TRACE_MAX_SUBSCRIPTIONS_PER_CONNECTION,
    maxSubscriptionsPerTenant:
      config.maxSubscriptionsPerTenant ?? env.WS_TRACE_MAX_SUBSCRIPTIONS_PER_TENANT,
    heartbeatIntervalMs:
      config.heartbeatIntervalMs ?? env.WS_TRACE_HEARTBEAT_INTERVAL_MS,
    messageRateWindowMs:
      config.messageRateWindowMs ?? env.WS_TRACE_MESSAGE_RATE_WINDOW_MS,
    messageRateMax: config.messageRateMax ?? env.WS_TRACE_MESSAGE_RATE_MAX,
    maxBufferedBytes: config.maxBufferedBytes ?? env.WS_TRACE_MAX_BUFFERED_BYTES,
    maxQueuedEvents: config.maxQueuedEvents ?? 100,
    maxPayloadBytes: config.maxPayloadBytes ?? env.WS_TRACE_MAX_PAYLOAD_BYTES,
  };

  let WebSocketServer;
  let wss = null;
  const connections = new Set();
  const connectionsByTenant = new Map();
  const subscriptionsByTenant = new Map();
  let heartbeatTimer = null;
  let closed = false;

  function sendEnvelope(connection, envelope) {
    if (connection.closed || connection.ws.readyState !== 1) return;

    let serialized;
    try {
      serialized = JSON.stringify(envelope);
    } catch (error) {
      logger?.warn?.({ errorName: error?.name }, 'Trace event serialization failed');
      return;
    }

    if (
      connection.queue.length > 0 ||
      connection.ws.bufferedAmount > settings.maxBufferedBytes
    ) {
      connection.queue.push(serialized);
      while (connection.queue.length > settings.maxQueuedEvents) {
        connection.queue.shift();
      }
      scheduleFlush(connection);
      return;
    }

    connection.ws.send(serialized, () => {});
  }

  function scheduleFlush(connection) {
    if (connection.flushTimer || connection.closed) return;
    connection.flushTimer = setTimeout(() => {
      connection.flushTimer = null;
      flushConnection(connection);
    }, 25);
    connection.flushTimer.unref?.();
  }

  function flushConnection(connection) {
    if (connection.closed || connection.ws.readyState !== 1) return;
    while (
      connection.queue.length > 0 &&
      connection.ws.bufferedAmount <= settings.maxBufferedBytes
    ) {
      connection.ws.send(connection.queue.shift(), () => {});
    }
    if (connection.queue.length > 0) {
      scheduleFlush(connection);
    }
  }

  function sendConnectionError(connection, code, message) {
    sendEnvelope(
      connection,
      buildTraceEnvelope({
        type: 'CONNECTION_ERROR',
        data: { error: { code, message } },
      }),
    );
  }

  function releaseSubscription(connection, executionId) {
    const listener = connection.subscriptions.get(executionId);
    if (!listener) return false;
    listener();
    connection.subscriptions.delete(executionId);
    noteWebSocketSubscriptionRemoved();
    const tenantId = connection.auth.tenantId;
    const count = subscriptionsByTenant.get(tenantId) ?? 0;
    if (count <= 1) subscriptionsByTenant.delete(tenantId);
    else subscriptionsByTenant.set(tenantId, count - 1);
    return true;
  }

  function cleanupConnection(connection) {
    if (connection.closed) return;
    connection.closed = true;
    if (connection.flushTimer) {
      clearTimeout(connection.flushTimer);
      connection.flushTimer = null;
    }
    connection.queue.length = 0;
    for (const executionId of [...connection.subscriptions.keys()]) {
      releaseSubscription(connection, executionId);
    }
    connections.delete(connection);
    noteWebSocketConnectionClosed();
    const tenantId = connection.auth.tenantId;
    const count = (connectionsByTenant.get(tenantId) ?? 1) - 1;
    if (count <= 0) connectionsByTenant.delete(tenantId);
    else connectionsByTenant.set(tenantId, count);
  }

  async function handleSubscribe(connection, message) {
    const executionId =
      typeof message.executionId === 'string' ? message.executionId.trim() : '';

    if (!connection.auth.scopes.includes('executions:read')) {
      sendEnvelope(
        connection,
        buildTraceEnvelope({
          type: 'SUBSCRIPTION_REJECTED',
          executionId: executionId || null,
          status: 'REJECTED',
          data: { error: { code: 'FORBIDDEN', message: 'Execution read scope is required.' } },
        }),
      );
      return;
    }

    if (!TRACE_EXECUTION_ID_PATTERN.test(executionId)) {
      sendEnvelope(
        connection,
        buildTraceEnvelope({
          type: 'SUBSCRIPTION_REJECTED',
          executionId: null,
          status: 'REJECTED',
          data: { error: { code: 'INVALID_EXECUTION_ID', message: 'The execution ID is invalid.' } },
        }),
      );
      return;
    }

    if (!connection.subscriptions.has(executionId)) {
      if (connection.subscriptions.size >= settings.maxSubscriptionsPerConnection) {
        sendEnvelope(
          connection,
          buildTraceEnvelope({
            type: 'SUBSCRIPTION_REJECTED',
            executionId,
            status: 'REJECTED',
            data: {
              error: {
                code: 'SUBSCRIPTION_LIMIT',
                message: 'This connection has reached its subscription limit.',
              },
            },
          }),
        );
        return;
      }

      const tenantSubscriptions = subscriptionsByTenant.get(connection.auth.tenantId) ?? 0;
      if (tenantSubscriptions >= settings.maxSubscriptionsPerTenant) {
        sendEnvelope(
          connection,
          buildTraceEnvelope({
            type: 'SUBSCRIPTION_REJECTED',
            executionId,
            status: 'REJECTED',
            data: {
              error: {
                code: 'SUBSCRIPTION_LIMIT',
                message: 'This tenant has reached its live trace subscription limit.',
              },
            },
          }),
        );
        return;
      }
    }

    if (connection.closed) return;
    const context = createVerifiedTenantContext(connection.auth.tenantId);
    const service = getExecutionService();

    let execution;
    try {
      execution = await service.getExecution(context, executionId);
    } catch {
      if (connection.closed) return;
      sendEnvelope(
        connection,
        buildTraceEnvelope({
          type: 'SUBSCRIPTION_REJECTED',
          executionId,
          status: 'REJECTED',
          data: { error: { code: 'EXECUTION_NOT_FOUND', message: 'Execution not found.' } },
        }),
      );
      return;
    }

    if (connection.closed) return;

    if (!connection.subscriptions.has(executionId)) {
      const listener = tracePublisher.subscribe(
        connection.auth.tenantId,
        executionId,
        (event) => {
          if (connection.subscriptions.has(executionId)) {
            sendEnvelope(connection, event);
          }
        },
      );
      connection.subscriptions.set(executionId, listener);
      noteWebSocketSubscriptionAdded();
      subscriptionsByTenant.set(
        connection.auth.tenantId,
        (subscriptionsByTenant.get(connection.auth.tenantId) ?? 0) + 1,
      );
    }

    let nodes = [];
    let saga = null;
    try {
      [nodes, saga] = await Promise.all([
        service.listExecutionNodes(context, executionId),
        service.getSagaForExecution(context, executionId).catch(() => null),
      ]);
    } catch {
      nodes = [];
    }

    if (connection.closed) return;

    sendEnvelope(
      connection,
      buildTraceEnvelope({
        type: 'SUBSCRIPTION_ACCEPTED',
        executionId,
        status: execution.status,
        progress: execution.progress,
        data: {
          snapshot: normalizeSnapshot(execution, nodes, saga),
        },
      }),
    );
  }

  function handleClientMessage(connection, raw) {
    const currentTime = Date.now();
    if (currentTime - connection.windowStart >= settings.messageRateWindowMs) {
      connection.windowStart = currentTime;
      connection.messageCount = 0;
    }
    connection.messageCount += 1;
    if (connection.messageCount > settings.messageRateMax) {
      sendConnectionError(connection, 'RATE_LIMITED', 'Too many client messages.');
      connection.ws.close(1008, 'Rate limit');
      return;
    }

    let text;
    if (Buffer.isBuffer(raw)) {
      if (raw.byteLength > settings.maxPayloadBytes) {
        sendConnectionError(connection, 'MESSAGE_TOO_LARGE', 'The message is too large.');
        connection.ws.close(1009, 'Message too large');
        return;
      }
      text = raw.toString('utf8');
    } else if (typeof raw === 'string') {
      if (Buffer.byteLength(raw, 'utf8') > settings.maxPayloadBytes) {
        sendConnectionError(connection, 'MESSAGE_TOO_LARGE', 'The message is too large.');
        connection.ws.close(1009, 'Message too large');
        return;
      }
      text = raw;
    } else {
      sendConnectionError(connection, 'INVALID_MESSAGE', 'The message is invalid.');
      return;
    }

    let message;
    try {
      message = JSON.parse(text);
    } catch {
      sendConnectionError(connection, 'INVALID_MESSAGE', 'Malformed JSON message.');
      return;
    }

    if (
      !message ||
      typeof message !== 'object' ||
      Array.isArray(message) ||
      typeof message.type !== 'string'
    ) {
      sendConnectionError(connection, 'INVALID_MESSAGE', 'The message shape is invalid.');
      return;
    }

    if (message.protocolVersion !== TRACE_PROTOCOL_VERSION) {
      sendConnectionError(
        connection,
        'UNSUPPORTED_PROTOCOL',
        `Use protocolVersion "${TRACE_PROTOCOL_VERSION}".`,
      );
      return;
    }

    if (!CLIENT_TYPES.has(message.type)) {
      sendConnectionError(connection, 'UNSUPPORTED_MESSAGE', 'The message type is not supported.');
      return;
    }

    if (message.type === 'PING') {
      sendEnvelope(
        connection,
        buildTraceEnvelope({
          type: 'HEARTBEAT',
          data: { scope: 'connection', intervalMs: settings.heartbeatIntervalMs },
        }),
      );
      return;
    }

    if (message.type === 'UNSUBSCRIBE') {
      const executionId =
        typeof message.executionId === 'string' ? message.executionId.trim() : '';
      if (!TRACE_EXECUTION_ID_PATTERN.test(executionId)) {
        sendConnectionError(connection, 'INVALID_EXECUTION_ID', 'The execution ID is invalid.');
        return;
      }
      releaseSubscription(connection, executionId);
      sendEnvelope(
        connection,
        buildTraceEnvelope({
          type: 'SUBSCRIPTION_REMOVED',
          executionId,
          status: 'UNSUBSCRIBED',
        }),
      );
      return;
    }

    handleSubscribe(connection, message).catch(() => {
      sendConnectionError(connection, 'INTERNAL_ERROR', 'The subscription could not be processed.');
    });
  }

  function handleConnection(ws, request, auth) {
    const tenantId = auth.tenantId;
    if ((connectionsByTenant.get(tenantId) ?? 0) >= settings.maxConnectionsPerTenant) {
      ws.close(1008, 'Connection limit');
      return;
    }
    const connection = {
      ws,
      auth,
      subscriptions: new Map(),
      queue: [],
      flushTimer: null,
      windowStart: Date.now(),
      messageCount: 0,
      isAlive: true,
      closed: false,
    };

    connections.add(connection);
    noteWebSocketConnectionOpened();
    connectionsByTenant.set(tenantId, (connectionsByTenant.get(tenantId) ?? 0) + 1);

    ws.on('pong', () => {
      connection.isAlive = true;
    });
    ws.on('message', (raw, isBinary) => {
      if (isBinary) {
        sendConnectionError(connection, 'INVALID_MESSAGE', 'Binary messages are not supported.');
        return;
      }
      handleClientMessage(connection, raw);
    });
    ws.on('close', () => cleanupConnection(connection));
    ws.on('error', (error) => {
      logger?.warn?.(
        { tenantId, errorName: error?.name },
        'WebSocket connection error',
      );
      cleanupConnection(connection);
    });

    sendEnvelope(
      connection,
      buildTraceEnvelope({
        type: 'CONNECTION_ESTABLISHED',
        data: {
          intervalMs: settings.heartbeatIntervalMs,
        },
      }),
    );
  }

  function handleUpgrade(request, socket, head) {
    let pathname;
    try {
      pathname = new URL(request.url, 'http://localhost').pathname;
    } catch {
      return;
    }
    if (pathname !== TRACE_WS_PATH) {
      return;
    }

    socket.on('error', () => {});
    if (!originAllowed(request.headers.origin, request)) {
      rejectUpgrade(socket, 403, 'Forbidden');
      return;
    }

    const protocols = parseProtocols(request.headers['sec-websocket-protocol']);
    const hasVersion = protocols.includes(TRACE_SUBPROTOCOL);
    const ticketProtocol = protocols.find((value) =>
      value.startsWith(TRACE_TICKET_PROTOCOL_PREFIX),
    );
    const ticket = ticketProtocol?.slice(TRACE_TICKET_PROTOCOL_PREFIX.length);

    if (!hasVersion || !ticket) {
      rejectUpgrade(socket, 401, 'Unauthorized');
      return;
    }

    const auth = ticketService.consume(ticket);
    if (!auth || !auth.scopes.includes('executions:read')) {
      rejectUpgrade(socket, 401, 'Unauthorized');
      return;
    }

    if ((connectionsByTenant.get(auth.tenantId) ?? 0) >= settings.maxConnectionsPerTenant) {
      rejectUpgrade(socket, 429, 'Too Many Requests');
      return;
    }

    wss.handleUpgrade(request, socket, head, (ws) => {
      if (closed) {
        ws.close(1001, 'Server shutting down');
        return;
      }
      handleConnection(ws, request, auth);
    });
  }

  return Promise.resolve()
    .then(async () => {
      const wsModule = await import('ws');
      WebSocketServer = wsModule.WebSocketServer;

      wss = new WebSocketServer({
        noServer: true,
        maxPayload: settings.maxPayloadBytes,
        handleProtocols(protocols) {
          return protocols.has(TRACE_SUBPROTOCOL) ? TRACE_SUBPROTOCOL : false;
        },
      });

      server.on('upgrade', handleUpgrade);
      heartbeatTimer = setInterval(() => {
        for (const connection of [...connections]) {
          if (!connection.isAlive) {
            connection.ws.terminate();
            cleanupConnection(connection);
            continue;
          }
          connection.isAlive = false;
          try {
            connection.ws.ping();
          } catch {
            cleanupConnection(connection);
          }
          sendEnvelope(
            connection,
            buildTraceEnvelope({
              type: 'HEARTBEAT',
              data: { scope: 'connection', intervalMs: settings.heartbeatIntervalMs },
            }),
          );
        }
      }, settings.heartbeatIntervalMs);
      heartbeatTimer.unref?.();

      return Object.freeze({
        path: TRACE_WS_PATH,
        connectionCount: () => connections.size,
        subscriptionCount: () => tracePublisher.subscriberCount(),
        close() {
          if (closed) return Promise.resolve();
          closed = true;
          if (heartbeatTimer) {
            clearInterval(heartbeatTimer);
            heartbeatTimer = null;
          }
          server.off('upgrade', handleUpgrade);
          for (const connection of [...connections]) {
            cleanupConnection(connection);
            try {
              connection.ws.close(1001, 'Server shutting down');
            } catch {
              // Best effort during shutdown.
            }
          }
          return new Promise((resolve) => {
            if (!wss) {
              resolve();
              return;
            }
            wss.close(() => resolve());
          });
        },
      });
    });
}
