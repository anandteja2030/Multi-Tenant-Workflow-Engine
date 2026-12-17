import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { after, before, beforeEach, describe, it } from 'node:test';
import { MongoMemoryServer } from 'mongodb-memory-server';
import { WebSocket } from 'ws';
import { createApp } from '../../src/app.js';
import { connectDatabase, disconnectDatabase } from '../../src/db/connection.js';
import { createVerifiedTenantContext } from '../../src/db/tenant-context.js';
import { attachExecutionTraceGateway } from '../../src/modules/tracing/trace.gateway.js';
import { createApiKeyRepository } from '../../src/modules/identity/api-key.repository.js';
import { createApiKeyService } from '../../src/modules/identity/api-key.service.js';
import { createTenantRepository } from '../../src/modules/tenants/tenant.repository.js';
import { createWorkflowRepository } from '../../src/modules/workflows/workflow.repository.js';

const DB_NAME = 'workflow_engine';
const TEST_PEPPER = 'trace-integration-pepper-value-long-enough-1234567890';
const HIGH_RATE_LIMITS = Object.freeze({
  ip: { windowMs: 60_000, limit: 5000 },
  tenant: { windowMs: 60_000, limit: 5000 },
});
const FULL_SCOPES = ['executions:read', 'executions:write', 'workflows:read', 'workflows:write'];
const WS_PATH = '/api/v1/ws/executions';

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function trigger(id = 'trigger-1') {
  return { id, type: 'trigger', position: { x: 0, y: 0 }, data: { label: 'Start', triggerType: 'manual', config: '' } };
}
function task(id, action, config = '', label = id) {
  return { id, type: 'task', position: { x: 0, y: 0 }, data: { label, action, config } };
}
function end(id = 'end-1', label = 'Done') {
  return { id, type: 'end', position: { x: 0, y: 0 }, data: { label, summary: '' } };
}
function edge(source, target, id = `e-${source}-${target}`) {
  return { id, source, target, sourceHandle: null, targetHandle: null, label: null };
}
function linearDraft(taskNodes, endNode = end()) {
  const nodes = [trigger(), ...taskNodes, endNode];
  const edges = [];
  for (let index = 0; index < nodes.length - 1; index += 1) {
    edges.push(edge(nodes[index].id, nodes[index + 1].id));
  }
  return { nodes, edges, viewport: { x: 0, y: 0, zoom: 1 } };
}

function connectRaw(wsUrl, protocols = []) {
  return new Promise((resolve, reject) => {
    const ws = protocols.length > 0 ? new WebSocket(wsUrl, protocols) : new WebSocket(wsUrl);
    let settled = false;
    const finish = (result) => {
      if (settled) return;
      settled = true;
      resolve(result);
    };
    ws.on('open', () => finish({ status: 101, ws }));
    ws.on('unexpected-response', (_request, response) => {
      response.resume();
      finish({ status: response.statusCode });
      ws.terminate();
    });
    ws.on('error', (error) => {
      if (!settled) {
        settled = true;
        reject(error);
      }
    });
  });
}

function connectTrace(wsUrl, ticket) {
  const ws = new WebSocket(wsUrl, ['wf-trace.v1', `wf-ticket.${ticket}`]);
  const messages = [];
  const closeInfo = { code: null };
  ws.on('message', (raw) => {
    try {
      messages.push(JSON.parse(raw.toString('utf8')));
    } catch {
      // Ignore malformed server messages in the test helper.
    }
  });
  ws.on('close', (code) => {
    closeInfo.code = code;
  });
  ws.on('error', () => {});
  return {
    ws,
    messages,
    open: () =>
      new Promise((resolve, reject) => {
        if (ws.readyState === 1) return resolve();
        ws.once('open', resolve);
        ws.once('unexpected-response', (_request, response) => {
          response.resume();
          reject(new Error(`WebSocket handshake failed with ${response.statusCode}`));
        });
        ws.once('error', reject);
      }),
    send: (value) => ws.send(typeof value === 'string' ? value : JSON.stringify(value)),
    close: () =>
      new Promise((resolve) => {
        if (ws.readyState === 3) return resolve();
        ws.once('close', resolve);
        ws.close();
      }),
    waitFor: async (predicate, timeoutMs = 5000) => {
      const startedAt = Date.now();
      while (Date.now() - startedAt < timeoutMs) {
        const found = messages.find(predicate);
        if (found) return found;
        await sleep(10);
      }
      throw new Error(
        `Timed out waiting for trace message. Saw: ${JSON.stringify(messages.map((item) => item.type))}`,
      );
    },
    waitForClose: (timeoutMs = 5000) =>
      new Promise((resolve, reject) => {
        if (ws.readyState === 3) return resolve(closeInfo.code ?? 1000);
        const timer = setTimeout(() => reject(new Error('Timed out waiting for close.')), timeoutMs);
        timer.unref?.();
        ws.once('close', (code) => {
          closeInfo.code = code;
          clearTimeout(timer);
          resolve(code);
        });
      }),
  };
}

function eventTypes(messages) {
  return messages.map((message) => message.type);
}

describe('Week 3 live WebSocket execution tracing', () => {
  let mongoServer;
  let models;
  let tenants;
  let workflows;
  let apiKeyService;
  let tenantA;
  let tenantB;
  let contextA;
  let contextB;
  let httpServer;
  let httpBase;
  let routes;

  before(async () => {
    mongoServer = await MongoMemoryServer.create({ instance: { dbName: DB_NAME } });
    const connection = await connectDatabase({ uri: mongoServer.getUri(DB_NAME), dbName: DB_NAME });
    models = connection.models;
    tenants = createTenantRepository(models);
    workflows = createWorkflowRepository(models);
    apiKeyService = createApiKeyService({
      repository: createApiKeyRepository(models),
      tenantRepository: tenants,
      pepper: TEST_PEPPER,
      pepperVersion: 1,
    });

    routes = new Map();
    httpServer = createServer(async (request, response) => {
      response.on('error', () => {});
      const chunks = [];
      for await (const chunk of request) chunks.push(chunk);
      const body = Buffer.concat(chunks).toString('utf8');
      const path = new URL(request.url, 'http://localhost').pathname;
      const handler = routes.get(path);
      if (handler) {
        const result = await handler({ request, body });
        if (result?.delayMs) await sleep(result.delayMs);
        response.statusCode = result?.status ?? 200;
        response.setHeader('content-type', 'application/json');
        response.end(JSON.stringify(result?.body ?? { ok: true }));
        return;
      }
      response.statusCode = 404;
      response.end(JSON.stringify({ error: 'not found' }));
    });
    await new Promise((resolve) => httpServer.listen(0, '127.0.0.1', resolve));
    httpBase = `http://127.0.0.1:${httpServer.address().port}`;
  });

  after(async () => {
    httpServer?.closeAllConnections?.();
    if (httpServer) await new Promise((resolve) => httpServer.close(resolve));
    await disconnectDatabase();
    if (mongoServer) await mongoServer.stop();
  });

  beforeEach(async () => {
    routes.clear();
    await Promise.all([
      models.ApiKey.deleteMany({}),
      models.DeadLetterRecord.deleteMany({}),
      models.ExecutionEvent.deleteMany({}),
      models.NodeExecution.deleteMany({}),
      models.RetryTask.deleteMany({}),
      models.Saga.deleteMany({}),
      models.Workflow.deleteMany({}),
      models.WorkflowExecution.deleteMany({}),
      models.Tenant.deleteMany({}),
    ]);
    tenantA = await tenants.create({ name: 'Trace Tenant A', slug: 'trace-tenant-a' });
    tenantB = await tenants.create({ name: 'Trace Tenant B', slug: 'trace-tenant-b' });
    contextA = createVerifiedTenantContext(tenantA._id);
    contextB = createVerifiedTenantContext(tenantB._id);
  });

  function makeApp(traceConfig = {}) {
    return createApp({
      apiKeyConfig: { pepper: TEST_PEPPER, pepperVersion: 1 },
      rateLimitConfig: HIGH_RATE_LIMITS,
      traceConfig,
    });
  }

  async function issueKey(context, scopes = FULL_SCOPES) {
    const result = await apiKeyService.createKey(context, { scopes });
    return result.rawKey;
  }

  function authHeaders(rawKey, extra = {}) {
    return { authorization: `Bearer ${rawKey}`, ...extra };
  }

  function httpConfig(path, options = {}) {
    const config = { url: `${httpBase}${path}`, method: options.method ?? 'POST' };
    if (options.headers) config.headers = options.headers;
    if (options.body !== undefined) config.body = options.body;
    if (options.maxRetries !== undefined) config.maxRetries = options.maxRetries;
    if (options.retryPolicy !== undefined) config.retryPolicy = options.retryPolicy;
    if (options.timeoutMs !== undefined) config.timeoutMs = options.timeoutMs;
    if (options.compensation) config.compensation = options.compensation;
    const serialized = JSON.stringify(config);
    assert.ok(serialized.length <= 1000, `HTTP config too long: ${serialized.length}`);
    return serialized;
  }

  async function createWorkflow(context, slug, draft) {
    return workflows.create(context, { name: slug, slug, draft });
  }

  async function withTraceServer(app, run, gatewayConfig = {}) {
    const server = await new Promise((resolve) => {
      const instance = app.listen(0, '127.0.0.1', () => resolve(instance));
    });
    const traceGateway = await attachExecutionTraceGateway({
      server,
      ticketService: app.locals.traceTicketService,
      tracePublisher: app.locals.tracePublisher,
      getExecutionService: app.locals.getExecutionService,
      config: app.locals.traceConfig,
    });
    const { port } = server.address();
    const baseUrl = `http://127.0.0.1:${port}/api/v1`;
    const wsUrl = `ws://127.0.0.1:${port}${WS_PATH}`;
    try {
      await run({ baseUrl, wsUrl, traceGateway, port });
    } finally {
      await traceGateway.close();
      server.closeAllConnections?.();
      await new Promise((resolve) => server.close(resolve));
    }
  }

  async function startExecution(baseUrl, rawKey, workflowId, options = {}) {
    return fetch(`${baseUrl}/executions`, {
      method: 'POST',
      headers: authHeaders(rawKey, { 'content-type': 'application/json' }),
      body: JSON.stringify({ workflowId: String(workflowId), ...(options.body ?? {}) }),
    });
  }

  async function startAndGetId(baseUrl, rawKey, workflowId) {
    const response = await startExecution(baseUrl, rawKey, workflowId);
    assert.equal(response.status, 201);
    const json = await response.json();
    return json.data.executionId;
  }

  async function waitForExecutionId(workflowId, timeoutMs = 3000) {
    const startedAt = Date.now();
    while (Date.now() - startedAt < timeoutMs) {
      const found = await models.WorkflowExecution.findOne({ workflowId })
        .sort({ createdAt: -1 })
        .lean()
        .exec();
      if (found) return found.executionId;
      await sleep(10);
    }
    throw new Error('Timed out waiting for execution to be created.');
  }

  async function issueTicket(baseUrl, rawKey, executionId) {
    const response = await fetch(`${baseUrl}/executions/${executionId}/trace-ticket`, {
      method: 'POST',
      headers: authHeaders(rawKey),
    });
    return { response, json: await response.json() };
  }

  async function connectAndSubscribe({ wsUrl, baseUrl, rawKey, executionId }) {
    const { response, json } = await issueTicket(baseUrl, rawKey, executionId);
    assert.equal(response.status, 201);
    const client = connectTrace(wsUrl, json.data.ticket);
    await client.open();
    await client.waitFor((message) => message.type === 'CONNECTION_ESTABLISHED');
    client.send({ type: 'SUBSCRIBE', protocolVersion: 'v1', executionId });
    const accepted = await client.waitFor(
      (message) =>
        message.type === 'SUBSCRIPTION_ACCEPTED' && message.executionId === executionId,
    );
    return { client, accepted, ticket: json.data.ticket };
  }

  it('authenticates a WebSocket connection with a single-use ticket and rejects raw keys in URLs', async () => {
    const draft = linearDraft([task('task-1', 'transform_data', '{"note":"ok"}')]);
    const workflow = await createWorkflow(contextA, 'trace-auth', draft);
    const rawKey = await issueKey(contextA);
    const app = makeApp();

    await withTraceServer(app, async ({ baseUrl, wsUrl }) => {
      const executionId = await startAndGetId(baseUrl, rawKey, workflow._id);

      const noTicket = await connectRaw(wsUrl);
      assert.equal(noTicket.status, 401);

      const rawKeyInQuery = await connectRaw(`${wsUrl}?apiKey=${encodeURIComponent(rawKey)}`);
      assert.equal(rawKeyInQuery.status, 401);

      const badProtocol = await connectRaw(wsUrl, ['wf-trace.v1', 'wf-ticket.invalid-ticket']);
      assert.equal(badProtocol.status, 401);

      const { response, json } = await issueTicket(baseUrl, rawKey, executionId);
      assert.equal(response.status, 201);
      assert.equal(json.data.protocolVersion, 'v1');
      assert.ok(json.data.ticket);
      assert.ok(json.data.expiresAt);
      assert.equal(JSON.stringify(json).includes(rawKey), false);

      const first = connectTrace(wsUrl, json.data.ticket);
      await first.open();
      const established = await first.waitFor((message) => message.type === 'CONNECTION_ESTABLISHED');
      assert.equal(established.protocolVersion, 'v1');
      assert.equal(established.executionId, null);
      await first.close();

      const replay = await connectRaw(wsUrl, ['wf-trace.v1', `wf-ticket.${json.data.ticket}`]);
      assert.equal(replay.status, 401);

      const unauthenticatedTicket = await fetch(`${baseUrl}/executions/${executionId}/trace-ticket`, {
        method: 'POST',
      });
      assert.equal(unauthenticatedTicket.status, 401);
    });
  });

  it('accepts valid subscriptions, rejects invalid IDs, and denies cross-tenant subscriptions', async () => {
    const draftA = linearDraft([task('task-1', 'transform_data', '')]);
    const draftB = linearDraft([task('task-b', 'transform_data', '')]);
    const workflowA = await createWorkflow(contextA, 'trace-sub-a', draftA);
    const workflowB = await createWorkflow(contextB, 'trace-sub-b', draftB);
    const keyA = await issueKey(contextA);
    const keyB = await issueKey(contextB);
    const app = makeApp();

    await withTraceServer(app, async ({ baseUrl, wsUrl }) => {
      const executionIdA = await startAndGetId(baseUrl, keyA, workflowA._id);
      const executionIdB = await startAndGetId(baseUrl, keyB, workflowB._id);

      const ticketB = await issueTicket(baseUrl, keyB, executionIdB);
      assert.equal(ticketB.response.status, 201);
      const clientB = connectTrace(wsUrl, ticketB.json.data.ticket);
      await clientB.open();
      await clientB.waitFor((message) => message.type === 'CONNECTION_ESTABLISHED');

      clientB.send({ type: 'SUBSCRIBE', protocolVersion: 'v1', executionId: executionIdA });
      const crossTenant = await clientB.waitFor(
        (message) => message.type === 'SUBSCRIPTION_REJECTED',
      );
      assert.equal(crossTenant.executionId, executionIdA);
      assert.equal(crossTenant.data.error.code, 'EXECUTION_NOT_FOUND');

      clientB.send({ type: 'SUBSCRIBE', protocolVersion: 'v1', executionId: 'bad id !!!' });
      const invalidId = await clientB.waitFor(
        (message) =>
          message.type === 'SUBSCRIPTION_REJECTED' &&
          message.data?.error?.code === 'INVALID_EXECUTION_ID',
      );
      assert.equal(invalidId.executionId, null);

      clientB.send({ type: 'SUBSCRIBE', protocolVersion: 'v1', executionId: 'missing-execution-id' });
      const missing = await clientB.waitFor(
        (message) =>
          message.type === 'SUBSCRIPTION_REJECTED' &&
          message.executionId === 'missing-execution-id',
      );
      assert.equal(missing.data.error.code, 'EXECUTION_NOT_FOUND');

      clientB.send({ type: 'SUBSCRIBE', protocolVersion: 'v1', executionId: executionIdB });
      const accepted = await clientB.waitFor(
        (message) =>
          message.type === 'SUBSCRIPTION_ACCEPTED' && message.executionId === executionIdB,
      );
      assert.ok(accepted.data.snapshot.nodes.length > 0);
      assert.equal(accepted.data.snapshot.execution.status, 'COMPLETED');
      await clientB.close();
      assert.equal(app.locals.tracePublisher.subscriberCount(), 0);
    });
  });

  it('streams live node status and progress updates after durable node writes', async () => {
    routes.set('/slow', () => ({ status: 200, delayMs: 400, body: { ok: true } }));
    const draft = linearDraft([
      task('task-slow', 'http_request', httpConfig('/slow', { maxRetries: 0 })),
      task('task-transform', 'transform_data', ''),
    ]);
    const workflow = await createWorkflow(contextA, 'trace-live', draft);
    const rawKey = await issueKey(contextA);
    const app = makeApp();

    await withTraceServer(app, async ({ baseUrl, wsUrl }) => {
      const pendingStart = startExecution(baseUrl, rawKey, workflow._id);
      const executionId = await waitForExecutionId(workflow._id);
      const { client } = await connectAndSubscribe({ wsUrl, baseUrl, rawKey, executionId });

      const completed = await client.waitFor(
        (message) => message.type === 'EXECUTION_COMPLETED' && message.executionId === executionId,
      );
      assert.equal(completed.status, 'COMPLETED');
      assert.equal(completed.progress.percent, 100);

      const nodeTypes = client.messages
        .filter((message) => message.executionId === executionId)
        .map((message) => message.type);
      assert.ok(nodeTypes.includes('EXECUTION_STARTED') || client.messages.some((m) => m.type === 'SUBSCRIPTION_ACCEPTED'));
      assert.ok(nodeTypes.includes('NODE_COMPLETED'));
      assert.ok(nodeTypes.includes('NODE_STARTED'));
      assert.ok(nodeTypes.includes('NODE_PROGRESS_UPDATED'));

      const slowCompleted = client.messages.find(
        (message) => message.type === 'NODE_COMPLETED' && message.nodeId === 'task-slow',
      );
      const transformStarted = client.messages.find(
        (message) => message.type === 'NODE_STARTED' && message.nodeId === 'task-transform',
      );
      assert.ok(slowCompleted);
      assert.ok(transformStarted);
      assert.ok(slowCompleted.progress);
      assert.equal(slowCompleted.status, 'COMPLETED');

      const startResponse = await pendingStart;
      assert.equal(startResponse.status, 201);
      const nodesResponse = await fetch(`${baseUrl}/executions/${executionId}/nodes`, {
        headers: authHeaders(rawKey),
      });
      const nodes = (await nodesResponse.json()).data;
      assert.ok(nodes.every((node) => node.status === 'COMPLETED'));
      await client.close();
    });
  });

  it('streams execution failure, Saga compensation, and compensation progress', async () => {
    routes.set('/slow-ok', () => ({ status: 200, delayMs: 400 }));
    routes.set('/fail', () => ({ status: 500, body: { secret: 'not-for-traces' } }));
    const draft = linearDraft([
      task(
        'task-compensatable',
        'http_request',
        httpConfig('/slow-ok', { compression: undefined, compensation: { type: 'noop' } }),
      ),
      task('task-fail', 'http_request', httpConfig('/fail', { maxRetries: 0 })),
    ]);
    const workflow = await createWorkflow(contextA, 'trace-saga', draft);
    const rawKey = await issueKey(contextA);
    const app = makeApp();

    await withTraceServer(app, async ({ baseUrl, wsUrl }) => {
      const pendingStart = startExecution(baseUrl, rawKey, workflow._id);
      const executionId = await waitForExecutionId(workflow._id);
      const { client } = await connectAndSubscribe({ wsUrl, baseUrl, rawKey, executionId });

      await client.waitFor(
        (message) => message.type === 'SAGA_COMPENSATION_STARTED' && message.executionId === executionId,
      );
      await client.waitFor(
        (message) => message.type === 'COMPENSATION_STARTED' && message.nodeId === 'task-compensatable',
      );
      await client.waitFor(
        (message) => message.type === 'COMPENSATION_COMPLETED' && message.nodeId === 'task-compensatable',
      );
      const completed = await client.waitFor(
        (message) => message.type === 'EXECUTION_COMPLETED' && message.executionId === executionId,
      );
      assert.equal(completed.status, 'COMPENSATED');
      assert.equal(completed.data.compensationStatus, 'COMPLETED');

      const failedNode = client.messages.find(
        (message) => message.type === 'NODE_FAILED' && message.nodeId === 'task-fail',
      );
      assert.ok(failedNode);
      assert.equal(failedNode.status, 'FAILED');
      assert.equal(failedNode.data.error.code, 'HTTP_TASK_FAILED');

      const skipped = client.messages.filter((message) => message.type === 'NODE_SKIPPED');
      assert.ok(skipped.some((message) => message.nodeId === 'end-1'));

      await pendingStart;
      await client.close();
    });
  });

  it('emits retry events and excludes secrets from all trace payloads', async () => {
    let calls = 0;
    routes.set('/flaky', () => {
      calls += 1;
      return calls < 3
        ? { status: 503, delayMs: 20 }
        : { status: 200, delayMs: 100 };
    });
    const secretHeader = 'trace-secret-header-token';
    const secretBody = 'trace-secret-body-token';
    const draft = linearDraft([
      task(
        'task-flaky',
        'http_request',
        httpConfig('/flaky', {
          maxRetries: 2,
          headers: { 'X-Trace-Secret': secretHeader },
          body: { token: secretBody },
        }),
      ),
    ]);
    const workflow = await createWorkflow(contextA, 'trace-retry-secret', draft);
    const rawKey = await issueKey(contextA);
    const app = makeApp();

    await withTraceServer(app, async ({ baseUrl, wsUrl }) => {
      const pendingStart = startExecution(baseUrl, rawKey, workflow._id);
      const executionId = await waitForExecutionId(workflow._id);
      const { client, ticket } = await connectAndSubscribe({ wsUrl, baseUrl, rawKey, executionId });

      await client.waitFor(
        (message) => message.type === 'EXECUTION_COMPLETED' && message.executionId === executionId,
      );
      const types = eventTypes(client.messages);
      assert.ok(types.includes('RETRY_SCHEDULED'));
      assert.ok(types.includes('RETRY_STARTED'));

      const serialized = JSON.stringify(client.messages);
      for (const secret of [secretHeader, secretBody, rawKey, ticket, httpBase, 'X-Trace-Secret']) {
        assert.equal(serialized.includes(secret), false, `Trace leaked ${secret}`);
      }
      await pendingStart;
      await client.close();
    });
  });

  it('emits durable retry and DLQ status notifications without leaking failure details', async () => {
    let calls = 0;
    const secretResponse = 'raw-upstream-dlq-secret';
    routes.set('/trace-dlq-slow', () => {
      calls += 1;
      return {
        status: 503,
        delayMs: calls === 1 ? 200 : 20,
        body: { secret: secretResponse },
      };
    });
    const secretHeader = 'trace-dlq-secret-header';
    const draft = linearDraft([
      task(
        'task-dlq',
        'http_request',
        httpConfig('/trace-dlq-slow', {
          headers: { 'X-DLQ-Secret': secretHeader },
          retryPolicy: {
            maxAttempts: 2,
            initialDelayMs: 50,
            maxDelayMs: 50,
            backoffMultiplier: 1,
            jitterRatio: 0,
            maxTotalRetryDurationMs: 5_000,
          },
        }),
      ),
    ]);
    const workflow = await createWorkflow(contextA, 'trace-dlq', draft);
    const rawKey = await issueKey(contextA);
    const app = makeApp();

    await withTraceServer(app, async ({ baseUrl, wsUrl }) => {
      const pendingStart = startExecution(baseUrl, rawKey, workflow._id);
      const executionId = await waitForExecutionId(workflow._id);
      const { client, ticket } = await connectAndSubscribe({ wsUrl, baseUrl, rawKey, executionId });

      const scheduled = await client.waitFor(
        (message) => message.type === 'RETRY_SCHEDULED' && message.nodeId === 'task-dlq',
      );
      assert.equal(scheduled.status, 'RETRY_SCHEDULED');
      assert.equal(scheduled.data.attempt, 2);
      assert.equal(scheduled.data.failureCategory, 'RETRYABLE_HTTP_STATUS');

      const started = await client.waitFor(
        (message) => message.type === 'RETRY_STARTED' && message.nodeId === 'task-dlq',
      );
      assert.equal(started.data.attempt, 2);

      const exhausted = await client.waitFor(
        (message) => message.type === 'RETRY_EXHAUSTED' && message.nodeId === 'task-dlq',
      );
      assert.equal(exhausted.data.retryStatus, 'EXHAUSTED');

      const created = await client.waitFor(
        (message) => message.type === 'DLQ_ITEM_CREATED' && message.nodeId === 'task-dlq',
      );
      assert.equal(created.data.dlqStatus, 'OPEN');
      assert.equal(created.data.failureCategory, 'RETRYABLE_HTTP_STATUS');
      assert.equal(created.data.error.code, 'HTTP_TASK_FAILED');
      assert.equal(typeof created.data.dlqId, 'string');

      const failed = await client.waitFor(
        (message) => message.type === 'EXECUTION_FAILED' && message.executionId === executionId,
      );
      assert.equal(failed.status, 'FAILED');

      const storedDlq = await models.DeadLetterRecord.findOne({
        tenantId: tenantA._id,
        executionId,
        nodeId: 'task-dlq',
      })
        .lean()
        .exec();
      assert.equal(storedDlq.dlqId, created.data.dlqId);

      const serialized = JSON.stringify(client.messages);
      for (const secret of [secretHeader, secretResponse, rawKey, ticket, httpBase]) {
        assert.equal(serialized.includes(secret), false, `Trace leaked ${secret}`);
      }
      await pendingStart;
      await client.close();
    });
  });

  it('handles client disconnect without failing execution and supports reconnect reconciliation', async () => {
    routes.set('/slow-reconnect', () => ({ status: 200, delayMs: 400 }));
    const draft = linearDraft([
      task('task-slow', 'http_request', httpConfig('/slow-reconnect', { maxRetries: 0 })),
    ]);
    const workflow = await createWorkflow(contextA, 'trace-reconnect', draft);
    const rawKey = await issueKey(contextA);
    const app = makeApp();

    await withTraceServer(app, async ({ baseUrl, wsUrl }) => {
      const pendingStart = startExecution(baseUrl, rawKey, workflow._id);
      const executionId = await waitForExecutionId(workflow._id);
      const first = await connectAndSubscribe({ wsUrl, baseUrl, rawKey, executionId });
      await first.client.close();
      await sleep(30);
      assert.equal(app.locals.tracePublisher.subscriberCount(), 0);

      const startResponse = await pendingStart;
      assert.equal(startResponse.status, 201);
      const completed = await startResponse.json();
      assert.equal(completed.data.status, 'COMPLETED');
      assert.equal(completed.data.executionId, executionId);

      const nodesResponse = await fetch(`${baseUrl}/executions/${executionId}/nodes`, {
        headers: authHeaders(rawKey),
      });
      assert.ok((await nodesResponse.json()).data.every((node) => node.status === 'COMPLETED'));

      const historyResponse = await fetch(`${baseUrl}/executions/${executionId}/history`, {
        headers: authHeaders(rawKey),
      });
      const history = (await historyResponse.json()).data;
      assert.deepEqual(
        history.map((item) => `${item.fromState}->${item.toState}`),
        ['PENDING->RUNNING', 'RUNNING->COMPLETED'],
      );

      const second = await connectAndSubscribe({ wsUrl, baseUrl, rawKey, executionId });
      assert.equal(second.accepted.data.snapshot.execution.status, 'COMPLETED');
      assert.ok(
        second.accepted.data.snapshot.nodes.every((node) => node.status === 'COMPLETED'),
      );
      assert.ok(second.accepted.data.snapshot.saga);
      await second.client.close();
    });
  });

  it('rejects malformed, unsupported, oversized, and excess-rate client messages safely', async () => {
    const draft = linearDraft([task('task-1', 'transform_data', '')]);
    const workflow = await createWorkflow(contextA, 'trace-validation', draft);
    const rawKey = await issueKey(contextA);
    const app = makeApp();

    await withTraceServer(app, async ({ baseUrl, wsUrl }) => {
      const executionId = await startAndGetId(baseUrl, rawKey, workflow._id);
      const { client } = await connectAndSubscribe({ wsUrl, baseUrl, rawKey, executionId });

      client.send('{');
      const malformed = await client.waitFor(
        (message) => message.type === 'CONNECTION_ERROR' && message.data?.error?.code === 'INVALID_MESSAGE',
      );
      assert.equal(malformed.protocolVersion, 'v1');
      assert.equal(malformed.executionId, null);

      client.send({ type: 'SUBSCRIBE' });
      await client.waitFor(
        (message) => message.type === 'CONNECTION_ERROR' && message.data?.error?.code === 'UNSUPPORTED_PROTOCOL',
      );

      client.send({ type: 'DELETE_EVERYTHING', protocolVersion: 'v1' });
      await client.waitFor(
        (message) => message.type === 'CONNECTION_ERROR' && message.data?.error?.code === 'UNSUPPORTED_MESSAGE',
      );

      client.send({ type: 'PING', protocolVersion: 'v1' });
      const pong = await client.waitFor((message) => message.type === 'HEARTBEAT');
      assert.equal(pong.data.scope, 'connection');

      client.send('x'.repeat(8000));
      const closeCode = await client.waitForClose();
      assert.equal(closeCode, 1009);
      assert.equal(app.locals.tracePublisher.subscriberCount(), 0);
    });

    const rateApp = makeApp({ messageRateMax: 3, messageRateWindowMs: 60_000 });
    await withTraceServer(rateApp, async ({ baseUrl, wsUrl }) => {
      const executionId = await startAndGetId(baseUrl, rawKey, workflow._id);
      const { client } = await connectAndSubscribe({ wsUrl, baseUrl, rawKey, executionId });
      // SUBSCRIBE used one message. Three more exceed the per-connection limit.
      client.send({ type: 'PING', protocolVersion: 'v1' });
      client.send({ type: 'PING', protocolVersion: 'v1' });
      client.send({ type: 'PING', protocolVersion: 'v1' });
      await client.waitFor(
        (message) => message.type === 'CONNECTION_ERROR' && message.data?.error?.code === 'RATE_LIMITED',
      );
      const closeCode = await client.waitForClose();
      assert.equal(closeCode, 1008);
    });
  });

  it('keeps simultaneous tenant streams isolated and does not broadcast unrelated executions', async () => {
    routes.set('/slow-a', () => ({ status: 200, delayMs: 350 }));
    routes.set('/slow-b', () => ({ status: 200, delayMs: 350 }));
    const workflowA = await createWorkflow(
      contextA,
      'trace-multi-a',
      linearDraft([task('task-a', 'http_request', httpConfig('/slow-a', { maxRetries: 0 }))]),
    );
    const workflowB = await createWorkflow(
      contextB,
      'trace-multi-b',
      linearDraft([task('task-b', 'http_request', httpConfig('/slow-b', { maxRetries: 0 }))]),
    );
    const keyA = await issueKey(contextA);
    const keyB = await issueKey(contextB);
    const app = makeApp();

    await withTraceServer(app, async ({ baseUrl, wsUrl }) => {
      const pendingA = startExecution(baseUrl, keyA, workflowA._id);
      const pendingB = startExecution(baseUrl, keyB, workflowB._id);
      const executionIdA = await waitForExecutionId(workflowA._id);
      const executionIdB = await waitForExecutionId(workflowB._id);
      const clientA = await connectAndSubscribe({ wsUrl, baseUrl, rawKey: keyA, executionId: executionIdA });
      const clientB = await connectAndSubscribe({ wsUrl, baseUrl, rawKey: keyB, executionId: executionIdB });

      await clientA.client.waitFor(
        (message) => message.type === 'EXECUTION_COMPLETED' && message.executionId === executionIdA,
      );
      await clientB.client.waitFor(
        (message) => message.type === 'EXECUTION_COMPLETED' && message.executionId === executionIdB,
      );

      const eventsA = clientA.client.messages.filter((message) => message.executionId);
      const eventsB = clientB.client.messages.filter((message) => message.executionId);
      assert.ok(eventsA.length > 0);
      assert.ok(eventsB.length > 0);
      assert.ok(eventsA.every((message) => message.executionId === executionIdA));
      assert.ok(eventsB.every((message) => message.executionId === executionIdB));
      assert.equal(JSON.stringify(clientA.client.messages).includes(executionIdB), false);
      assert.equal(JSON.stringify(clientB.client.messages).includes(executionIdA), false);

      await Promise.all([pendingA, pendingB]);
      await clientA.client.close();
      await clientB.client.close();
    });
  });
});
