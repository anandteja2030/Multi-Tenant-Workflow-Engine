import http from 'node:http';
import { WebSocket } from 'ws';
import { percentileStats, round, sleep } from './runtime.mjs';

function httpJson(agent, { host, port, method, path, apiKey, body, timeoutMs = 8000 }) {
  return new Promise((resolve, reject) => {
    const payload = body === undefined ? null : JSON.stringify(body);
    const request = http.request(
      {
        host,
        port,
        method,
        path,
        agent,
        timeout: timeoutMs,
        headers: {
          Authorization: `Bearer ${apiKey}`,
          ...(payload
            ? {
                'Content-Type': 'application/json',
                'Content-Length': Buffer.byteLength(payload),
              }
            : {}),
        },
      },
      (response) => {
        const chunks = [];
        response.on('data', (chunk) => chunks.push(chunk));
        response.on('end', () => {
          let json = null;
          try {
            json = JSON.parse(Buffer.concat(chunks).toString('utf8'));
          } catch {
            json = null;
          }
          resolve({ status: response.statusCode, json });
        });
      },
    );
    request.on('timeout', () => {
      request.destroy(new Error('HTTP timeout'));
    });
    request.on('error', reject);
    if (payload) request.write(payload);
    request.end();
  });
}

async function runClient({ workflow, apiKey, host, port, wsUrl, agent }) {
  const result = {
    tenantSlug: workflow.tenantSlug,
    workflowId: workflow.workflowId,
    executionId: null,
    wsConnected: false,
    subscribed: false,
    postStatus: null,
    finalStatus: null,
    ticketDurationMs: null,
    wsHandshakeMs: null,
    connectionSetupMs: null,
    subscribeMs: null,
    eventsReceived: 0,
    eventTypes: {},
    deliveryLagsMs: [],
    error: null,
  };

  try {
    const postPromise = httpJson(agent, {
      host,
      port,
      method: 'POST',
      path: '/api/v1/executions',
      apiKey,
      body: { workflowId: workflow.workflowId, input: { amount: 75, value: 1 } },
      timeoutMs: 15000,
    }).catch((error) => ({ error }));

    let executionId = null;
    const pollDeadline = Date.now() + 4000;
    while (Date.now() < pollDeadline) {
      const list = await httpJson(agent, {
        host,
        port,
        method: 'GET',
        path: `/api/v1/executions?workflowId=${workflow.workflowId}&limit=3`,
        apiKey,
        timeoutMs: 4000,
      });
      const items = list.json?.data ?? [];
      const match = items.find((item) => item.workflowId === workflow.workflowId);
      if (match?.executionId) {
        executionId = match.executionId;
        break;
      }
      await sleep(15);
    }

    if (!executionId) throw new Error('Execution ID was not visible before timeout.');
    result.executionId = executionId;

    const ticketStart = Date.now();
    const ticketResponse = await httpJson(agent, {
      host,
      port,
      method: 'POST',
      path: `/api/v1/executions/${executionId}/trace-ticket`,
      apiKey,
      timeoutMs: 4000,
    });
    result.ticketDurationMs = Date.now() - ticketStart;
    if (ticketResponse.status !== 201) {
      throw new Error(`Trace ticket failed with HTTP ${ticketResponse.status}.`);
    }
    const ticket = ticketResponse.json?.data?.ticket;
    if (!ticket) throw new Error('Trace ticket was missing from response.');

    const wsHandshakeStart = Date.now();
    await new Promise((resolve, reject) => {
      const ws = new WebSocket(wsUrl, ['wf-trace.v1', `wf-ticket.${ticket}`]);
      let acceptedAt = null;
      let settled = false;
      const finish = (error) => {
        if (settled) return;
        settled = true;
        clearTimeout(timeout);
        try {
          ws.close();
        } catch {
          // Ignore close errors in teardown.
        }
        if (error) reject(error);
        else resolve();
      };
      const timeout = setTimeout(() => {
        finish(new Error('Timed out waiting for EXECUTION_COMPLETED.'));
      }, 8000);
      timeout.unref?.();

      ws.on('open', () => {
        result.wsConnected = true;
        result.wsHandshakeMs = Date.now() - wsHandshakeStart;
        result.connectionSetupMs = Date.now() - ticketStart;
      });
      ws.on('unexpected-response', (_request, response) => {
        response.resume();
        finish(new Error(`WebSocket handshake failed with HTTP ${response.statusCode}.`));
      });
      ws.on('error', (error) => finish(error));
      ws.on('message', (raw) => {
        const receivedAt = Date.now();
        let message;
        try {
          message = JSON.parse(raw.toString('utf8'));
        } catch {
          return;
        }

        if (message.type === 'CONNECTION_ESTABLISHED') {
          ws.send(
            JSON.stringify({
              type: 'SUBSCRIBE',
              protocolVersion: 'v1',
              executionId,
            }),
          );
          return;
        }

        if (
          message.type === 'SUBSCRIPTION_ACCEPTED' &&
          message.executionId === executionId
        ) {
          result.subscribed = true;
          result.subscribeMs = Date.now() - ticketStart;
          acceptedAt = receivedAt;
          return;
        }

        if (message.type === 'SUBSCRIPTION_REJECTED') {
          finish(
            new Error(
              `Subscription rejected: ${message.data?.error?.code ?? 'UNKNOWN'}`,
            ),
          );
          return;
        }

        if (!acceptedAt) return;
        if (message.timestamp) {
          const timestampMs = Date.parse(message.timestamp);
          if (Number.isFinite(timestampMs)) {
            result.deliveryLagsMs.push(Math.max(0, receivedAt - timestampMs));
          }
        }
        result.eventsReceived += 1;
        result.eventTypes[message.type] = (result.eventTypes[message.type] ?? 0) + 1;

        if (message.executionId === executionId && message.type === 'EXECUTION_COMPLETED') {
          finish(null);
        } else if (message.executionId === executionId && message.type === 'EXECUTION_FAILED') {
          finish(null);
        }
      });
    });

    const postResult = await postPromise;
    if (postResult?.error) {
      result.error = `Execution POST failed: ${postResult.error.message}`;
    } else {
      result.postStatus = postResult.status;
      result.finalStatus = postResult.json?.data?.status ?? null;
    }
  } catch (error) {
    result.error = error?.message ?? 'Unknown WebSocket client error.';
  }

  return result;
}

export async function runWebsocketScenario({ manifest, server }) {
  const host = '127.0.0.1';
  const port = server.port;
  const agent = new http.Agent({ keepAlive: true, maxSockets: 500 });
  const startedAt = Date.now();

  const workflows = manifest.workflows;
  const clients = await Promise.all(
    workflows.map((workflow) =>
      runClient({
        workflow,
        apiKey: manifest.tenantKeys[workflow.tenantSlug],
        host,
        port,
        wsUrl: server.wsUrl,
        agent,
      }),
    ),
  );

  agent.destroy();
  const endedAt = Date.now();
  const deliveryLags = clients.flatMap((client) => client.deliveryLagsMs);
  const connectionSetup = clients
    .map((client) => client.connectionSetupMs)
    .filter((value) => value !== null);
  const ticketDurations = clients
    .map((client) => client.ticketDurationMs)
    .filter((value) => value !== null);
  const wsHandshakeDurations = clients
    .map((client) => client.wsHandshakeMs)
    .filter((value) => value !== null);
  const subscribeTimes = clients
    .map((client) => client.subscribeMs)
    .filter((value) => value !== null);
  const eventTypes = {};
  for (const client of clients) {
    for (const [type, count] of Object.entries(client.eventTypes)) {
      eventTypes[type] = (eventTypes[type] ?? 0) + count;
    }
  }

  return {
    startedAt: new Date(startedAt).toISOString(),
    endedAt: new Date(endedAt).toISOString(),
    durationMs: endedAt - startedAt,
    connectionAttempts: clients.length,
    wsConnected: clients.filter((client) => client.wsConnected).length,
    subscriptionsAccepted: clients.filter((client) => client.subscribed).length,
    executionsCompleted: clients.filter((client) => client.finalStatus === 'COMPLETED').length,
    eventsReceived: clients.reduce((total, client) => total + client.eventsReceived, 0),
    eventsByType: eventTypes,
    deliveryLagMs: percentileStats(deliveryLags),
    connectionSetupMs: percentileStats(connectionSetup),
    ticketDurationMs: percentileStats(ticketDurations),
    wsHandshakeMs: percentileStats(wsHandshakeDurations),
    ticketToSubscribeMs: percentileStats(subscribeTimes),
    errors: clients
      .filter((client) => client.error)
      .slice(0, 10)
      .map((client) => ({ tenantSlug: client.tenantSlug, workflowId: client.workflowId, error: client.error })),
    errorCount: clients.filter((client) => client.error).length,
    tenantsWithSubscriptions: new Set(
      clients.filter((client) => client.subscribed).map((client) => client.tenantSlug),
    ).size,
    averageEventsPerConnection: round(
      clients.reduce((total, client) => total + client.eventsReceived, 0) / Math.max(1, clients.length),
      2,
    ),
  };
}
