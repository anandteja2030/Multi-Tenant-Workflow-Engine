import { TRACE_PROTOCOL_VERSION } from '../features/execution/traceState.js';

export function getTraceWebSocketUrl() {
  const configured = import.meta.env?.VITE_WS_URL;
  if (configured) return configured;

  const apiBase = import.meta.env?.VITE_API_BASE_URL || 'http://localhost:5000/api/v1';
  const base =
    typeof window !== 'undefined' && window.location?.origin
      ? new URL(apiBase, window.location.origin)
      : new URL(apiBase);
  base.protocol = base.protocol === 'https:' ? 'wss:' : 'ws:';
  base.pathname = `${base.pathname.replace(/\/$/, '')}/ws/executions`;
  base.search = '';
  base.hash = '';
  return base.toString();
}

/**
 * Small reconnecting WebSocket client for one execution subscription. Each
 * reconnect asks the REST API for a new single-use ticket and subscribes
 * again. API keys never appear in the WebSocket URL.
 */
export function createTraceSocketClient({
  executionId,
  getTicket,
  onMessage,
  onStatus,
  wsUrl = getTraceWebSocketUrl(),
  WebSocketImpl = globalThis.WebSocket,
  reconnectDelaysMs = [500, 1000, 2000, 4000],
}) {
  let socket = null;
  let closedByUser = false;
  let reconnectTimer = null;
  let attempt = 0;
  let generation = 0;
  let connecting = false;

  function setStatus(status) {
    onStatus?.(status);
  }

  function clearReconnect() {
    if (reconnectTimer) {
      clearTimeout(reconnectTimer);
      reconnectTimer = null;
    }
  }

  function scheduleReconnect() {
    if (closedByUser) return;
    clearReconnect();
    const delay =
      reconnectDelaysMs[Math.min(attempt, reconnectDelaysMs.length - 1)] ?? 4000;
    attempt += 1;
    setStatus('reconnecting');
    reconnectTimer = setTimeout(() => {
      reconnectTimer = null;
      connect();
    }, delay);
  }

  async function connect() {
    if (closedByUser || connecting) return;
    connecting = true;
    const currentGeneration = ++generation;
    setStatus(attempt > 0 ? 'reconnecting' : 'connecting');

    let ticket;
    try {
      ticket = await getTicket(executionId);
    } catch (error) {
      connecting = false;
      if (!closedByUser && currentGeneration === generation) {
        onMessage?.({
          type: 'CONNECTION_ERROR',
          protocolVersion: TRACE_PROTOCOL_VERSION,
          eventId: `client-ticket-${Date.now()}`,
          timestamp: new Date().toISOString(),
          executionId,
          data: {
            error: {
              code: 'TICKET_FAILED',
              message: 'Could not get a live trace ticket.',
            },
          },
        });
        scheduleReconnect();
      }
      return;
    }

    if (closedByUser || currentGeneration !== generation) {
      connecting = false;
      return;
    }

    if (typeof WebSocketImpl !== 'function') {
      connecting = false;
      scheduleReconnect();
      return;
    }

    let nextSocket;
    try {
      nextSocket = new WebSocketImpl(wsUrl, [
        'wf-trace.v1',
        `wf-ticket.${ticket}`,
      ]);
    } catch {
      connecting = false;
      scheduleReconnect();
      return;
    }

    socket = nextSocket;

    nextSocket.onopen = () => {
      if (currentGeneration !== generation || socket !== nextSocket) return;
      connecting = false;
      attempt = 0;
      setStatus('connected');
      try {
        nextSocket.send(
          JSON.stringify({
            type: 'SUBSCRIBE',
            protocolVersion: TRACE_PROTOCOL_VERSION,
            executionId,
          }),
        );
      } catch {
        // The close handler will schedule a reconnect.
      }
    };

    nextSocket.onmessage = (event) => {
      if (currentGeneration !== generation || socket !== nextSocket) return;
      let message;
      try {
        message = JSON.parse(String(event.data));
      } catch {
        return;
      }
      if (
        message &&
        typeof message === 'object' &&
        message.protocolVersion === TRACE_PROTOCOL_VERSION
      ) {
        onMessage?.(message);
      }
    };

    nextSocket.onerror = () => {
      if (currentGeneration !== generation || socket !== nextSocket) return;
    };

    nextSocket.onclose = () => {
      if (currentGeneration !== generation || socket !== nextSocket) return;
      connecting = false;
      socket = null;
      if (closedByUser) {
        setStatus('disconnected');
        return;
      }
      scheduleReconnect();
    };
  }

  function close() {
    closedByUser = true;
    generation += 1;
    connecting = false;
    clearReconnect();
    if (socket) {
      const current = socket;
      socket = null;
      try {
        current.close();
      } catch {
        // Ignore close errors during cleanup.
      }
    }
    setStatus('disconnected');
  }

  return {
    connect,
    close,
  };
}
