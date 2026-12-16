import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { createServer } from 'node:http';
import { after, before, beforeEach, describe, it } from 'node:test';
import { MongoMemoryServer } from 'mongodb-memory-server';
import { createApp } from '../../src/app.js';
import { logger } from '../../src/config/logger.js';
import { connectDatabase, disconnectDatabase } from '../../src/db/connection.js';
import { createVerifiedTenantContext } from '../../src/db/tenant-context.js';
import { createExecutionEventRepository } from '../../src/modules/execution/execution-event.repository.js';
import { createExecutionRepository } from '../../src/modules/execution/execution.repository.js';
import { createExecutionServiceForModels } from '../../src/modules/execution/execution.service.js';
import { createNodeExecutionRepository } from '../../src/modules/execution/node-execution.repository.js';
import { createSagaRepository } from '../../src/modules/execution/saga.repository.js';
import { createApiKeyRepository } from '../../src/modules/identity/api-key.repository.js';
import { createApiKeyService } from '../../src/modules/identity/api-key.service.js';
import { createTenantRepository } from '../../src/modules/tenants/tenant.repository.js';
import { createWorkflowRepository } from '../../src/modules/workflows/workflow.repository.js';
import { InvalidStateTransitionError } from '../../src/shared/errors/index.js';

const DB_NAME = 'workflow_engine';
const TEST_PEPPER = 'execution-integration-pepper-value-long-enough-1234567890';
const HIGH_RATE_LIMITS = Object.freeze({
  ip: { windowMs: 60_000, limit: 5000 },
  tenant: { windowMs: 60_000, limit: 5000 },
});
const FULL_SCOPES = ['executions:read', 'executions:write', 'workflows:read', 'workflows:write'];

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function trigger(id = 'trigger-1') {
  return {
    id,
    type: 'trigger',
    position: { x: 0, y: 0 },
    data: { label: 'Start', triggerType: 'manual', config: '' },
  };
}

function task(id, action, config = '', label = id) {
  return {
    id,
    type: 'task',
    position: { x: 0, y: 0 },
    data: { label, action, config },
  };
}

function condition(id, expression, label = id) {
  return {
    id,
    type: 'condition',
    position: { x: 0, y: 0 },
    data: { label, expression },
  };
}

function end(id = 'end-1', label = 'Done') {
  return { id, type: 'end', position: { x: 0, y: 0 }, data: { label, summary: '' } };
}

function edge(source, target, sourceHandle = null, id = `e-${source}-${target}-${sourceHandle ?? 'out'}`) {
  return {
    id,
    source,
    target,
    sourceHandle,
    targetHandle: null,
    label: null,
  };
}

function linearDraft(taskNodes, endNode = end()) {
  const nodes = [trigger(), ...taskNodes, endNode];
  const edges = [];

  for (let index = 0; index < nodes.length - 1; index += 1) {
    edges.push(edge(nodes[index].id, nodes[index + 1].id));
  }

  return { nodes, edges, viewport: { x: 0, y: 0, zoom: 1 } };
}

function snapshotFromDraft(draft) {
  return {
    nodes: draft.nodes.map((node) => ({ id: node.id, type: node.type, data: node.data })),
    edges: draft.edges.map((item) => ({
      id: item.id,
      source: item.source,
      target: item.target,
      sourceHandle: item.sourceHandle ?? null,
      targetHandle: item.targetHandle ?? null,
      label: item.label ?? null,
    })),
  };
}

describe('Week 2 execution engine and saga orchestration integration', () => {
  let mongoServer;
  let models;
  let tenants;
  let workflows;
  let apiKeyRepository;
  let apiKeyService;
  let executionRepository;
  let nodeExecutionRepository;
  let executionEventRepository;
  let sagaRepository;
  let tenantA;
  let tenantB;
  let contextA;
  let contextB;

  let httpServer;
  let httpBase;
  let routeHandlers;
  let calls;

  before(async () => {
    mongoServer = await MongoMemoryServer.create({ instance: { dbName: DB_NAME } });
    const connection = await connectDatabase({
      uri: mongoServer.getUri(DB_NAME),
      dbName: DB_NAME,
    });
    models = connection.models;
    tenants = createTenantRepository(models);
    workflows = createWorkflowRepository(models);
    apiKeyRepository = createApiKeyRepository(models);
    executionRepository = createExecutionRepository(models);
    nodeExecutionRepository = createNodeExecutionRepository(models);
    executionEventRepository = createExecutionEventRepository(models);
    sagaRepository = createSagaRepository(models);

    routeHandlers = new Map();
    calls = [];
    httpServer = createServer(async (request, response) => {
      response.on('error', () => {});
      const chunks = [];
      for await (const chunk of request) {
        chunks.push(chunk);
      }
      const rawBody = Buffer.concat(chunks).toString('utf8');
      const path = new URL(request.url, 'http://localhost').pathname;
      const call = {
        path,
        method: request.method,
        headers: request.headers,
        body: rawBody,
      };
      calls.push(call);
      const handler = routeHandlers.get(path);

      if (!handler) {
        response.statusCode = 404;
        response.setHeader('content-type', 'application/json');
        response.end(JSON.stringify({ error: 'not found' }));
        return;
      }

      let result;
      try {
        result = await handler({
          request,
          body: rawBody,
          headers: request.headers,
          count: calls.filter((item) => item.path === path).length,
        });
      } catch {
        result = { status: 500, body: { error: 'handler-failed' } };
      }

      if (result.delayMs) {
        await sleep(result.delayMs);
      }

      if (response.destroyed || response.writableEnded) {
        return;
      }

      response.statusCode = result.status ?? 200;
      response.setHeader('content-type', 'application/json');
      response.end(JSON.stringify(result.body ?? { ok: true }));
    });
    await new Promise((resolve) => httpServer.listen(0, '127.0.0.1', resolve));
    httpBase = `http://127.0.0.1:${httpServer.address().port}`;
  });

  after(async () => {
    httpServer?.closeAllConnections?.();
    if (httpServer) {
      await new Promise((resolve) => httpServer.close(resolve));
    }
    await disconnectDatabase();
    if (mongoServer) {
      await mongoServer.stop();
    }
  });

  beforeEach(async () => {
    routeHandlers.clear();
    calls.length = 0;
    await Promise.all([
      models.ApiKey.deleteMany({}),
      models.ExecutionEvent.deleteMany({}),
      models.NodeExecution.deleteMany({}),
      models.Saga.deleteMany({}),
      models.Workflow.deleteMany({}),
      models.WorkflowExecution.deleteMany({}),
      models.Tenant.deleteMany({}),
    ]);

    tenantA = await tenants.create({ name: 'Tenant A', slug: 'tenant-a' });
    tenantB = await tenants.create({ name: 'Tenant B', slug: 'tenant-b' });
    contextA = createVerifiedTenantContext(tenantA._id);
    contextB = createVerifiedTenantContext(tenantB._id);
    apiKeyService = createApiKeyService({
      repository: apiKeyRepository,
      tenantRepository: tenants,
      pepper: TEST_PEPPER,
      pepperVersion: 1,
    });
  });

  function makeApp() {
    return createApp({
      apiKeyConfig: { pepper: TEST_PEPPER, pepperVersion: 1 },
      rateLimitConfig: HIGH_RATE_LIMITS,
    });
  }

  async function issueKey(context, scopes = FULL_SCOPES) {
    const result = await apiKeyService.createKey(context, { scopes });
    return result.rawKey;
  }

  function authHeaders(rawKey, extra = {}) {
    return { authorization: `Bearer ${rawKey}`, ...extra };
  }

  function httpTaskConfig(path, options = {}) {
    const config = {
      url: `${httpBase}${path}`,
      method: options.method ?? 'POST',
    };

    if (options.headers) config.headers = options.headers;
    if (options.body !== undefined) config.body = options.body;
    if (options.timeoutMs !== undefined) config.timeoutMs = options.timeoutMs;
    if (options.maxRetries !== undefined) config.maxRetries = options.maxRetries;
    if (options.retryBackoffMs !== undefined) config.retryBackoffMs = options.retryBackoffMs;
    if (options.compensationPath) {
      config.compensation = {
        type: 'http_request',
        url: `${httpBase}${options.compensationPath}`,
        method: 'POST',
      };
      if (options.compensationMaxRetries !== undefined) {
        config.compensation.maxRetries = options.compensationMaxRetries;
      }
      if (options.compensationRetryBackoffMs !== undefined) {
        config.compensation.retryBackoffMs = options.compensationRetryBackoffMs;
      }
    }

    const serialized = JSON.stringify(config);
    assert.ok(serialized.length <= 1000, `HTTP task config is too long: ${serialized.length}`);
    return serialized;
  }

  async function createWorkflow(context, slug, draft) {
    return workflows.create(context, {
      name: slug,
      slug,
      draft,
    });
  }

  async function withServer(app, run) {
    const server = await new Promise((resolve) => {
      const instance = app.listen(0, '127.0.0.1', () => resolve(instance));
    });
    const baseUrl = `http://127.0.0.1:${server.address().port}/api/v1`;

    try {
      await run(baseUrl);
    } finally {
      server.closeAllConnections?.();
      await new Promise((resolve) => server.close(resolve));
    }
  }

  async function startExecution(baseUrl, rawKey, body) {
    const response = await fetch(`${baseUrl}/executions`, {
      method: 'POST',
      headers: authHeaders(rawKey, { 'content-type': 'application/json' }),
      body: JSON.stringify(body),
    });
    const json = await response.json();
    return { response, json };
  }

  async function seedExecution({
    context,
    workflow,
    draft,
    status = 'PENDING',
    executionId = randomUUID(),
    idempotencyKey,
  }) {
    const snapshot = snapshotFromDraft(draft);
    const execution = await executionRepository.create(context, {
      executionId,
      workflowId: workflow._id,
      workflowRevision: workflow.draftRevision,
      workflowVersion: `draft:${workflow.draftRevision}`,
      workflowSnapshotHash: 'a'.repeat(64),
      workflowSnapshot: snapshot,
      status: 'PENDING',
      activeLock: workflow._id,
      ...(idempotencyKey ? { idempotencyKey, idempotencyHash: 'b'.repeat(64) } : {}),
      input: null,
      progress: {
        totalNodes: snapshot.nodes.length,
        completedNodes: 0,
        skippedNodes: 0,
        failedNodes: 0,
        percent: 0,
      },
      retry: { totalRetries: 0 },
    });

    if (status !== 'PENDING') {
      await executionRepository.transition(context, executionId, 'RUNNING', {
        startedAt: new Date(),
        currentNodeId: snapshot.nodes[0]?.id ?? null,
      });
      if (status === 'WAITING') {
        await executionRepository.transition(context, executionId, 'WAITING', {});
      } else if (status === 'COMPENSATING') {
        await executionRepository.transition(context, executionId, 'COMPENSATING', {
          error: {
            code: 'HTTP_TASK_FAILED',
            message: 'HTTP task failed with status 500.',
            nodeId: 'task-2',
          },
        });
      } else if (status !== 'RUNNING') {
        throw new Error(`Unsupported seed status: ${status}`);
      }
    }

    return { execution, snapshot };
  }

  it('creates tenant-leading indexes for execution, node, event, and saga collections', async () => {
    const modelEntries = [
      ['WorkflowExecution', models.WorkflowExecution],
      ['NodeExecution', models.NodeExecution],
      ['ExecutionEvent', models.ExecutionEvent],
      ['Saga', models.Saga],
    ];

    for (const [label, model] of modelEntries) {
      const indexes = await model.collection.indexes();
      for (const index of indexes.filter((item) => item.name !== '_id_')) {
        assert.equal(
          Object.keys(index.key)[0],
          'tenantId',
          `${label} index ${index.name} must begin with tenantId`,
        );
      }
    }

    const executionIndexes = await models.WorkflowExecution.collection.indexes();
    const idempotencyIndex = executionIndexes.find(
      (index) => index.name === 'uniq_execution_tenant_idempotency_key',
    );
    const activeIndex = executionIndexes.find(
      (index) => index.name === 'uniq_execution_tenant_active_lock',
    );
    assert.equal(idempotencyIndex.unique, true);
    assert.equal(activeIndex.unique, true);
    assert.ok(idempotencyIndex.partialFilterExpression);
    assert.ok(activeIndex.partialFilterExpression);

    const sagaIndexes = await models.Saga.collection.indexes();
    assert.ok(sagaIndexes.some((index) => index.name === 'uniq_saga_tenant_execution_id'));
  });

  it('executes a multi-node DAG with a true conditional branch and records history', async () => {
    routeHandlers.set('/branch-a', () => ({ status: 200, body: { ok: true } }));
    const draft = {
      nodes: [
        trigger(),
        task('task-a', 'http_request', httpTaskConfig('/branch-a', { body: { id: 1 } }), 'HTTP A'),
        condition('condition-1', 'order.total > 100', 'Big order?'),
        task('task-b', 'transform_data', JSON.stringify({ note: 'approved' }), 'Approve'),
        task('task-f', 'transform_data', JSON.stringify({ note: 'rejected' }), 'Reject'),
        end('end-approved', 'Approved'),
        end('end-rejected', 'Rejected'),
      ],
      edges: [
        edge('trigger-1', 'task-a'),
        edge('task-a', 'condition-1'),
        edge('condition-1', 'task-b', 'true'),
        edge('condition-1', 'task-f', 'false'),
        edge('task-b', 'end-approved'),
        edge('task-f', 'end-rejected'),
      ],
      viewport: { x: 0, y: 0, zoom: 1 },
    };
    const workflow = await createWorkflow(contextA, 'branch-true', draft);
    const rawKey = await issueKey(contextA);
    const app = makeApp();

    await withServer(app, async (baseUrl) => {
      const start = await startExecution(baseUrl, rawKey, {
        workflowId: String(workflow._id),
        input: { order: { total: 150 } },
      });
      assert.equal(start.response.status, 201);
      const execution = start.json.data;
      assert.equal(execution.status, 'COMPLETED');
      assert.equal(execution.workflowId, String(workflow._id));
      assert.equal(execution.workflowRevision, 0);
      assert.equal(execution.workflowVersion, 'draft:0');
      assert.equal(execution.currentNodeId, null);
      assert.equal(execution.error, null);
      assert.equal(execution.progress.percent, 100);
      assert.equal(execution.progress.totalNodes, 7);
      assert.equal(execution.progress.completedNodes, 5);
      assert.equal(execution.progress.skippedNodes, 2);
      assert.equal(execution.progress.failedNodes, 0);
      assert.equal(execution.output.compensation.status, 'NOT_REQUIRED');
      assert.ok(execution.startedAt);
      assert.ok(execution.completedAt);

      assert.equal(calls.filter((call) => call.path === '/branch-a').length, 1);
      const forwardCall = calls.find((call) => call.path === '/branch-a');
      assert.equal(forwardCall.headers['idempotency-key'], `${execution.executionId}:task-a`);
      assert.equal(forwardCall.headers['content-type'], 'application/json');

      const getResponse = await fetch(`${baseUrl}/executions/${execution.executionId}`, {
        headers: authHeaders(rawKey),
      });
      assert.equal(getResponse.status, 200);
      const fetched = await getResponse.json();
      assert.equal(fetched.data.executionId, execution.executionId);
      assert.equal(JSON.stringify(fetched.data).includes('"workflowSnapshot":'), false);
      assert.equal(JSON.stringify(fetched.data).includes('activeLock'), false);
      assert.equal(JSON.stringify(fetched.data).includes('http://127.0.0.1'), false);

      const nodesResponse = await fetch(
        `${baseUrl}/executions/${execution.executionId}/nodes`,
        { headers: authHeaders(rawKey) },
      );
      assert.equal(nodesResponse.status, 200);
      const nodes = (await nodesResponse.json()).data;
      assert.equal(nodes.length, 7);
      const byNodeId = new Map(nodes.map((node) => [node.nodeId, node]));
      assert.equal(byNodeId.get('task-a').status, 'COMPLETED');
      assert.equal(byNodeId.get('task-a').output.statusCode, 200);
      assert.equal(byNodeId.get('task-a').output.attempts, 1);
      assert.equal(byNodeId.get('task-b').status, 'COMPLETED');
      assert.deepEqual(byNodeId.get('task-b').output, {
        transformed: true,
        note: 'approved',
      });
      assert.equal(byNodeId.get('condition-1').output.branch, 'true');
      assert.equal(byNodeId.get('task-f').status, 'SKIPPED');
      assert.equal(byNodeId.get('task-f').skipReason, 'branch_not_taken');
      assert.equal(byNodeId.get('end-rejected').status, 'SKIPPED');
      assert.equal(byNodeId.get('end-approved').status, 'COMPLETED');

      const historyResponse = await fetch(
        `${baseUrl}/executions/${execution.executionId}/history`,
        { headers: authHeaders(rawKey) },
      );
      assert.equal(historyResponse.status, 200);
      const history = (await historyResponse.json()).data;
      assert.deepEqual(
        history.map((item) => `${item.fromState}->${item.toState}`),
        ['PENDING->RUNNING', 'RUNNING->COMPLETED'],
      );
      assert.ok(history.every((item) => item.createdAt));

      const sagaResponse = await fetch(
        `${baseUrl}/executions/${execution.executionId}/saga`,
        { headers: authHeaders(rawKey) },
      );
      assert.equal(sagaResponse.status, 200);
      const saga = (await sagaResponse.json()).data;
      assert.equal(saga.status, 'COMPLETED');
      assert.equal(saga.steps.length, 2);
      assert.deepEqual(
        saga.steps.map((step) => step.stepId),
        ['task-a', 'task-b'],
      );
      assert.ok(saga.steps.every((step) => step.status === 'COMPLETED'));
      assert.equal(JSON.stringify(saga).includes('http://127.0.0.1'), false);
    });
  });

  it('takes the false conditional branch and marks unselected nodes skipped', async () => {
    const draft = {
      nodes: [
        trigger(),
        condition('condition-1', 'order.total > 100'),
        task('task-true', 'transform_data', '{"note":"true"}'),
        task('task-false', 'transform_data', '{"note":"false"}'),
        end('end-true', 'True end'),
        end('end-false', 'False end'),
      ],
      edges: [
        edge('trigger-1', 'condition-1'),
        edge('condition-1', 'task-true', 'true'),
        edge('condition-1', 'task-false', 'false'),
        edge('task-true', 'end-true'),
        edge('task-false', 'end-false'),
      ],
      viewport: { x: 0, y: 0, zoom: 1 },
    };
    const workflow = await createWorkflow(contextA, 'branch-false', draft);
    const rawKey = await issueKey(contextA);
    const app = makeApp();

    await withServer(app, async (baseUrl) => {
      const start = await startExecution(baseUrl, rawKey, {
        workflowId: String(workflow._id),
        input: { order: { total: 50 } },
      });
      assert.equal(start.response.status, 201);
      assert.equal(start.json.data.status, 'COMPLETED');
      assert.equal(start.json.data.progress.completedNodes, 4);
      assert.equal(start.json.data.progress.skippedNodes, 2);

      const nodesResponse = await fetch(
        `${baseUrl}/executions/${start.json.data.executionId}/nodes`,
        { headers: authHeaders(rawKey) },
      );
      const nodes = (await nodesResponse.json()).data;
      const byNodeId = new Map(nodes.map((node) => [node.nodeId, node]));
      assert.equal(byNodeId.get('task-false').status, 'COMPLETED');
      assert.equal(byNodeId.get('task-true').status, 'SKIPPED');
      assert.equal(byNodeId.get('task-true').skipReason, 'branch_not_taken');
      assert.equal(byNodeId.get('end-true').status, 'SKIPPED');
      assert.equal(byNodeId.get('end-false').status, 'COMPLETED');
      assert.equal(byNodeId.get('condition-1').output.branch, 'false');
    });
  });

  it('rejects invalid graphs, missing dependencies, and invalid task or compensation config before creating executions', async () => {
    const rawKey = await issueKey(contextA);
    const app = makeApp();

    const missingEnd = await createWorkflow(contextA, 'missing-end', {
      nodes: [trigger()],
      edges: [],
      viewport: null,
    });
    const missingTarget = await createWorkflow(contextA, 'missing-target', {
      nodes: [trigger(), end()],
      edges: [edge('trigger-1', 'missing-node')],
      viewport: null,
    });
    const badHttp = await createWorkflow(
      contextA,
      'bad-http-config',
      linearDraft([task('task-1', 'http_request', '{"method":"POST"}')]),
    );
    const badCondition = await createWorkflow(contextA, 'bad-condition', {
      nodes: [
        trigger(),
        condition('condition-1', 'process.exit()'),
        end('end-1'),
        end('end-2'),
      ],
      edges: [
        edge('trigger-1', 'condition-1'),
        edge('condition-1', 'end-1', 'true'),
        edge('condition-1', 'end-2', 'false'),
      ],
      viewport: null,
    });
    const badCompensation = await createWorkflow(
      contextA,
      'bad-compensation',
      linearDraft([
        task(
          'task-1',
          'http_request',
          JSON.stringify({
            url: `${httpBase}/unused`,
            compensation: { type: 'shell', command: 'echo unsafe' },
          }),
        ),
      ]),
    );

    await withServer(app, async (baseUrl) => {
      for (const [workflow, expectedIssueCode] of [
        [missingEnd, 'END_NODE_REQUIRED'],
        [missingTarget, 'EDGE_ENDPOINT_MISSING'],
        [badHttp, 'INVALID_TASK_CONFIG'],
        [badCondition, 'INVALID_CONDITION_EXPRESSION'],
        [badCompensation, 'INVALID_COMPENSATION_CONFIG'],
      ]) {
        const result = await startExecution(baseUrl, rawKey, {
          workflowId: String(workflow._id),
        });
        assert.equal(result.response.status, 422, expectedIssueCode);
        assert.equal(result.json.error.code, 'VALIDATION_ERROR');
        assert.ok(
          result.json.error.details.some((item) => item.code === expectedIssueCode),
          `Expected ${expectedIssueCode} in ${JSON.stringify(result.json.error.details)}`,
        );
      }

      const missingWorkflow = await startExecution(baseUrl, rawKey, {
        workflowId: 'a'.repeat(24),
      });
      assert.equal(missingWorkflow.response.status, 404);
      assert.equal(missingWorkflow.json.error.code, 'NOT_FOUND');

      const badId = await startExecution(baseUrl, rawKey, { workflowId: 'not-an-id' });
      assert.equal(badId.response.status, 422);

      assert.equal(await models.WorkflowExecution.countDocuments({}), 0);
      assert.equal(await models.NodeExecution.countDocuments({}), 0);
      assert.equal(await models.ExecutionEvent.countDocuments({}), 0);
      assert.equal(await models.Saga.countDocuments({}), 0);
    });
  });

  it('handles failed HTTP tasks with sanitized errors and allows later executions', async () => {
    routeHandlers.set('/fail', () => ({ status: 500, body: { secret: 'response-secret' } }));
    const secretHeader = 'super-secret-header-token';
    const secretBody = 'super-secret-body-token';
    const draft = linearDraft([
      task(
        'task-fail',
        'http_request',
        httpTaskConfig('/fail', {
          headers: { 'X-Webhook-Secret': secretHeader },
          body: { token: secretBody },
          maxRetries: 0,
        }),
      ),
    ]);
    const workflow = await createWorkflow(contextA, 'failing-http', draft);
    const rawKey = await issueKey(contextA);
    const app = makeApp();
    const capturedLogs = [];
    const originalInfo = logger.info;
    const originalWarn = logger.warn;
    const originalError = logger.error;
    logger.info = (...args) => capturedLogs.push(args);
    logger.warn = (...args) => capturedLogs.push(args);
    logger.error = (...args) => capturedLogs.push(args);

    try {
      await withServer(app, async (baseUrl) => {
        const first = await startExecution(baseUrl, rawKey, {
          workflowId: String(workflow._id),
        });
        assert.equal(first.response.status, 201);
        const execution = first.json.data;
        assert.equal(execution.status, 'FAILED');
        assert.deepEqual(execution.error, {
          code: 'HTTP_TASK_FAILED',
          message: 'HTTP task failed with status 500.',
          nodeId: 'task-fail',
        });
        assert.equal(execution.currentNodeId, 'task-fail');
        assert.equal(execution.progress.failedNodes, 1);
        assert.equal(execution.progress.skippedNodes, 1);
        assert.equal(execution.progress.percent, 100);
        assert.equal(execution.output.compensation.status, 'NOT_REQUIRED');

        const serializedResponse = JSON.stringify(first.json);
        for (const secret of [
          secretHeader,
          secretBody,
          'response-secret',
          httpBase,
          'X-Webhook-Secret',
        ]) {
          assert.equal(serializedResponse.includes(secret), false, secret);
        }

        const call = calls.find((item) => item.path === '/fail');
        assert.ok(call);
        assert.equal(call.headers['x-webhook-secret'], secretHeader);
        assert.match(call.body, /super-secret-body-token/);

        const nodesResponse = await fetch(
          `${baseUrl}/executions/${execution.executionId}/nodes`,
          { headers: authHeaders(rawKey) },
        );
        const nodes = (await nodesResponse.json()).data;
        const byNodeId = new Map(nodes.map((node) => [node.nodeId, node]));
        assert.equal(byNodeId.get('task-fail').status, 'FAILED');
        assert.deepEqual(byNodeId.get('task-fail').error, {
          code: 'HTTP_TASK_FAILED',
          message: 'HTTP task failed with status 500.',
        });
        assert.equal(byNodeId.get('end-1').status, 'SKIPPED');
        assert.equal(byNodeId.get('end-1').skipReason, 'upstream_failed');

        const historyResponse = await fetch(
          `${baseUrl}/executions/${execution.executionId}/history`,
          { headers: authHeaders(rawKey) },
        );
        const history = (await historyResponse.json()).data;
        assert.deepEqual(
          history.map((item) => item.toState),
          ['RUNNING', 'FAILED'],
        );

        const sagaResponse = await fetch(
          `${baseUrl}/executions/${execution.executionId}/saga`,
          { headers: authHeaders(rawKey) },
        );
        const saga = (await sagaResponse.json()).data;
        assert.equal(saga.status, 'FAILED');
        assert.equal(saga.failureReason.code, 'HTTP_TASK_FAILED');
        assert.equal(saga.failureReason.nodeId, 'task-fail');
        assert.equal(JSON.stringify(saga).includes(secretHeader), false);
        assert.equal(JSON.stringify(saga).includes(httpBase), false);

        // The failed execution released activeLock, so the workflow can run again.
        const second = await startExecution(baseUrl, rawKey, {
          workflowId: String(workflow._id),
        });
        assert.equal(second.response.status, 201);
        assert.notEqual(second.json.data.executionId, execution.executionId);
        assert.equal(second.json.data.status, 'FAILED');

        const rawStored = await models.WorkflowExecution.findOne({
          executionId: execution.executionId,
        })
          .lean()
          .exec();
        assert.equal(rawStored.activeLock, undefined);
        assert.equal(await models.WorkflowExecution.countDocuments({ tenantId: tenantA._id }), 2);
      });
    } finally {
      logger.info = originalInfo;
      logger.warn = originalWarn;
      logger.error = originalError;
    }

    const logText = JSON.stringify(capturedLogs);
    for (const secret of [secretHeader, secretBody, 'response-secret', rawKey, TEST_PEPPER]) {
      assert.equal(logText.includes(secret), false, secret);
    }
  });

  it('retries transient HTTP failures with bounded backoff and records retries', async () => {
    routeHandlers.set('/flaky', ({ count }) =>
      count < 3 ? { status: 503, body: { error: 'busy' } } : { status: 200, body: { ok: true } },
    );
    const workflow = await createWorkflow(
      contextA,
      'flaky-http',
      linearDraft([
        task(
          'task-flaky',
          'http_request',
          httpTaskConfig('/flaky', { maxRetries: 2, retryBackoffMs: 5 }),
        ),
      ]),
    );
    const rawKey = await issueKey(contextA);
    const app = makeApp();

    await withServer(app, async (baseUrl) => {
      const result = await startExecution(baseUrl, rawKey, {
        workflowId: String(workflow._id),
      });
      assert.equal(result.response.status, 201);
      assert.equal(result.json.data.status, 'COMPLETED');
      assert.equal(result.json.data.retry.totalRetries, 2);
      assert.equal(calls.filter((call) => call.path === '/flaky').length, 3);

      const nodesResponse = await fetch(
        `${baseUrl}/executions/${result.json.data.executionId}/nodes`,
        { headers: authHeaders(rawKey) },
      );
      const nodes = (await nodesResponse.json()).data;
      const flakyNode = nodes.find((node) => node.nodeId === 'task-flaky');
      assert.equal(flakyNode.retryCount, 2);
      assert.equal(flakyNode.output.attempts, 3);
      assert.equal(flakyNode.output.statusCode, 200);

      const executionCalls = calls.filter((call) => call.path === '/flaky');
      for (const call of executionCalls) {
        assert.equal(
          call.headers['idempotency-key'],
          `${result.json.data.executionId}:task-flaky`,
        );
      }
    });
  });

  it('enforces a configurable HTTP timeout and records a sanitized timeout error', async () => {
    routeHandlers.set('/slow', () => ({ status: 200, delayMs: 250, body: { ok: true } }));
    const workflow = await createWorkflow(
      contextA,
      'timeout-http',
      linearDraft([
        task(
          'task-slow',
          'http_request',
          httpTaskConfig('/slow', { timeoutMs: 100, maxRetries: 0 }),
        ),
      ]),
    );
    const rawKey = await issueKey(contextA);
    const app = makeApp();

    await withServer(app, async (baseUrl) => {
      const startedAt = Date.now();
      const result = await startExecution(baseUrl, rawKey, {
        workflowId: String(workflow._id),
      });
      const elapsed = Date.now() - startedAt;
      assert.equal(result.response.status, 201);
      assert.equal(result.json.data.status, 'FAILED');
      assert.equal(result.json.data.error.code, 'HTTP_TASK_TIMEOUT');
      assert.equal(result.json.data.error.nodeId, 'task-slow');
      assert.equal(JSON.stringify(result.json).includes(httpBase), false);
      assert.ok(elapsed < 2000, `Timeout took too long: ${elapsed}ms`);
    });
  });

  it('handles network errors with sanitized error records', async () => {
    const closedServer = createServer();
    await new Promise((resolve) => closedServer.listen(0, '127.0.0.1', resolve));
    const closedPort = closedServer.address().port;
    await new Promise((resolve) => closedServer.close(resolve));

    const draft = linearDraft([
      task(
        'task-network',
        'http_request',
        JSON.stringify({
          url: `http://127.0.0.1:${closedPort}/unreachable`,
          method: 'POST',
          timeoutMs: 500,
          maxRetries: 0,
        }),
      ),
    ]);
    const workflow = await createWorkflow(contextA, 'network-error-flow', draft);
    const rawKey = await issueKey(contextA);
    const app = makeApp();

    await withServer(app, async (baseUrl) => {
      const result = await startExecution(baseUrl, rawKey, {
        workflowId: String(workflow._id),
      });
      assert.equal(result.response.status, 201);
      assert.equal(result.json.data.status, 'FAILED');
      assert.deepEqual(result.json.data.error, {
        code: 'HTTP_TASK_NETWORK_ERROR',
        message: 'HTTP task failed because the network request could not be completed.',
        nodeId: 'task-network',
      });
      assert.equal(JSON.stringify(result.json).includes(String(closedPort)), false);
    });
  });

  it('enforces idempotency replay, idempotency conflicts, and active duplicate protection', async () => {
    routeHandlers.set('/slow-step', () => ({ status: 200, delayMs: 200, body: { ok: true } }));
    const simpleWorkflow = await createWorkflow(
      contextA,
      'idempotent-flow',
      linearDraft([task('task-1', 'transform_data', '{"note":"once"}')]),
    );
    const slowWorkflow = await createWorkflow(
      contextA,
      'slow-flow',
      linearDraft([task('task-slow', 'http_request', httpTaskConfig('/slow-step'))]),
    );
    const rawKey = await issueKey(contextA);
    const app = makeApp();

    await withServer(app, async (baseUrl) => {
      const body = {
        workflowId: String(simpleWorkflow._id),
        idempotencyKey: 'order-1234-run-1',
        input: { order: { id: '1234' } },
      };
      const first = await startExecution(baseUrl, rawKey, body);
      assert.equal(first.response.status, 201);
      assert.equal(first.response.headers.get('idempotency-replayed'), null);
      const firstExecutionId = first.json.data.executionId;

      const replay = await startExecution(baseUrl, rawKey, body);
      assert.equal(replay.response.status, 200);
      assert.equal(replay.response.headers.get('idempotency-replayed'), 'true');
      assert.equal(replay.json.data.executionId, firstExecutionId);
      assert.equal(await models.WorkflowExecution.countDocuments({}), 1);

      const conflictInput = await startExecution(baseUrl, rawKey, {
        ...body,
        input: { order: { id: '9999' } },
      });
      assert.equal(conflictInput.response.status, 409);
      assert.equal(conflictInput.json.error.code, 'CONFLICT');

      const conflictWorkflow = await startExecution(baseUrl, rawKey, {
        workflowId: String(slowWorkflow._id),
        idempotencyKey: body.idempotencyKey,
      });
      assert.equal(conflictWorkflow.response.status, 409);
      assert.equal(conflictWorkflow.json.error.code, 'CONFLICT');

      const [firstRace, secondRace] = await Promise.all([
        fetch(`${baseUrl}/executions`, {
          method: 'POST',
          headers: authHeaders(rawKey, { 'content-type': 'application/json' }),
          body: JSON.stringify({ workflowId: String(slowWorkflow._id) }),
        }),
        fetch(`${baseUrl}/executions`, {
          method: 'POST',
          headers: authHeaders(rawKey, { 'content-type': 'application/json' }),
          body: JSON.stringify({ workflowId: String(slowWorkflow._id) }),
        }),
      ]);
      const raceStatuses = [firstRace.status, secondRace.status].sort();
      assert.deepEqual(raceStatuses, [201, 409]);
      const raceBodies = await Promise.all([firstRace.json(), secondRace.json()]);
      const rejected = raceBodies.find((item) => item.error);
      assert.equal(rejected.error.code, 'ACTIVE_EXECUTION_EXISTS');
      assert.equal(
        await models.WorkflowExecution.countDocuments({
          workflowId: slowWorkflow._id,
        }),
        1,
      );
    });
  });

  it('makes execution state transitions atomic under concurrent updates', async () => {
    const draft = linearDraft([task('task-1', 'transform_data', '')]);
    const workflow = await createWorkflow(contextA, 'atomic-flow', draft);
    const { execution } = await seedExecution({
      context: contextA,
      workflow,
      draft,
      status: 'PENDING',
    });
    await executionRepository.transition(contextA, execution.executionId, 'RUNNING', {});

    const results = await Promise.allSettled([
      executionRepository.transition(contextA, execution.executionId, 'COMPLETED', {
        completedAt: new Date(),
      }),
      executionRepository.transition(contextA, execution.executionId, 'FAILED', {
        completedAt: new Date(),
      }),
    ]);
    const fulfilled = results.filter((item) => item.status === 'fulfilled');
    const rejected = results.filter((item) => item.status === 'rejected');

    assert.equal(fulfilled.length, 1);
    assert.equal(rejected.length, 1);
    assert.ok(rejected[0].reason instanceof InvalidStateTransitionError);
    assert.equal(rejected[0].reason.code, 'INVALID_STATE_TRANSITION');

    const stored = await executionRepository.findByExecutionId(
      contextA,
      execution.executionId,
    );
    assert.equal(stored.status, fulfilled[0].value.execution.status);
    assert.equal(stored.activeLock, undefined);
  });

  it('cancels a pending execution safely and rejects unsafe cancellation', async () => {
    const draft = linearDraft([task('task-1', 'transform_data', '')]);
    const workflow = await createWorkflow(contextA, 'cancel-flow', draft);
    const { execution, snapshot } = await seedExecution({
      context: contextA,
      workflow,
      draft,
      status: 'PENDING',
    });
    await nodeExecutionRepository.initializeForExecution(contextA, {
      executionId: execution.executionId,
      workflowId: workflow._id,
      nodes: snapshot.nodes,
    });
    const rawKey = await issueKey(contextA);
    const app = makeApp();

    await withServer(app, async (baseUrl) => {
      const cancelResponse = await fetch(
        `${baseUrl}/executions/${execution.executionId}/cancel`,
        {
          method: 'POST',
          headers: authHeaders(rawKey),
        },
      );
      assert.equal(cancelResponse.status, 200);
      const cancelled = (await cancelResponse.json()).data;
      assert.equal(cancelled.status, 'CANCELLED');
      assert.equal(cancelled.currentNodeId, null);
      assert.equal(cancelled.output.compensation.status, 'CANCELLED');
      assert.ok(cancelled.completedAt);

      const nodesResponse = await fetch(
        `${baseUrl}/executions/${execution.executionId}/nodes`,
        { headers: authHeaders(rawKey) },
      );
      const nodes = (await nodesResponse.json()).data;
      assert.ok(nodes.every((node) => node.status === 'SKIPPED'));
      assert.ok(nodes.every((node) => node.skipReason === 'execution_cancelled'));

      const historyResponse = await fetch(
        `${baseUrl}/executions/${execution.executionId}/history`,
        { headers: authHeaders(rawKey) },
      );
      const history = (await historyResponse.json()).data;
      assert.equal(history.at(-1).fromState, 'PENDING');
      assert.equal(history.at(-1).toState, 'CANCELLED');

      const secondCancel = await fetch(
        `${baseUrl}/executions/${execution.executionId}/cancel`,
        {
          method: 'POST',
          headers: authHeaders(rawKey),
        },
      );
      assert.equal(secondCancel.status, 409);
      assert.equal((await secondCancel.json()).error.code, 'INVALID_STATE_TRANSITION');

      const completedWorkflow = await createWorkflow(
        contextA,
        'cancel-completed',
        linearDraft([task('task-1', 'transform_data', '')]),
      );
      const completed = await startExecution(baseUrl, rawKey, {
        workflowId: String(completedWorkflow._id),
      });
      assert.equal(completed.response.status, 201);
      const cancelCompleted = await fetch(
        `${baseUrl}/executions/${completed.json.data.executionId}/cancel`,
        { method: 'POST', headers: authHeaders(rawKey) },
      );
      assert.equal(cancelCompleted.status, 409);
      assert.equal((await cancelCompleted.json()).error.code, 'INVALID_STATE_TRANSITION');
    });
  });

  it('enforces tenant isolation and execution scopes on execution and saga APIs', async () => {
    routeHandlers.set('/isolated', () => ({ status: 200 }));
    const draftA = linearDraft([
      task('task-a', 'http_request', httpTaskConfig('/isolated', { compensationPath: '/rollback-a' })),
    ]);
    const draftB = linearDraft([task('task-b', 'transform_data', '')]);
    const workflowA = await createWorkflow(contextA, 'isolated-a', draftA);
    const workflowB = await createWorkflow(contextB, 'isolated-b', draftB);
    const keyA = await issueKey(contextA);
    const keyB = await issueKey(contextB);
    const readOnlyKey = await issueKey(contextA, ['executions:read']);
    const workflowOnlyKey = await issueKey(contextA, ['workflows:read', 'workflows:write']);
    const app = makeApp();

    await withServer(app, async (baseUrl) => {
      const started = await startExecution(baseUrl, keyA, {
        workflowId: String(workflowA._id),
      });
      assert.equal(started.response.status, 201);
      const executionId = started.json.data.executionId;

      const storedExecution = await models.WorkflowExecution.findOne({ executionId })
        .lean()
        .exec();
      assert.equal(String(storedExecution.tenantId), String(tenantA._id));
      const storedNodes = await models.NodeExecution.find({ executionId }).lean().exec();
      assert.ok(storedNodes.length > 0);
      assert.ok(storedNodes.every((item) => String(item.tenantId) === String(tenantA._id)));
      const storedEvents = await models.ExecutionEvent.find({ executionId }).lean().exec();
      assert.ok(storedEvents.length > 0);
      assert.ok(storedEvents.every((item) => String(item.tenantId) === String(tenantA._id)));
      const storedSaga = await models.Saga.findOne({ workflowExecutionId: executionId })
        .lean()
        .exec();
      assert.equal(String(storedSaga.tenantId), String(tenantA._id));

      for (const path of [
        `/executions/${executionId}`,
        `/executions/${executionId}/nodes`,
        `/executions/${executionId}/history`,
        `/executions/${executionId}/saga`,
      ]) {
        const crossTenant = await fetch(`${baseUrl}${path}`, {
          headers: authHeaders(keyB),
        });
        assert.equal(crossTenant.status, 404, path);
        assert.equal((await crossTenant.json()).error.code, 'NOT_FOUND', path);
      }

      const crossCancel = await fetch(`${baseUrl}/executions/${executionId}/cancel`, {
        method: 'POST',
        headers: authHeaders(keyB),
      });
      assert.equal(crossCancel.status, 404);

      const crossStart = await startExecution(baseUrl, keyB, {
        workflowId: String(workflowA._id),
      });
      assert.equal(crossStart.response.status, 404);

      const listB = await fetch(`${baseUrl}/executions`, { headers: authHeaders(keyB) });
      assert.equal(listB.status, 200);
      assert.deepEqual((await listB.json()).data, []);

      const listA = await fetch(`${baseUrl}/executions?status=COMPLETED&workflowId=${workflowA._id}&limit=10&skip=0`, {
        headers: authHeaders(keyA),
      });
      assert.equal(listA.status, 200);
      const listBody = await listA.json();
      assert.equal(listBody.data.length, 1);
      assert.equal(listBody.data[0].executionId, executionId);
      assert.deepEqual(listBody.pagination, { limit: 10, skip: 0, total: 1 });

      const badFilter = await fetch(`${baseUrl}/executions?sort=tenantId`, {
        headers: authHeaders(keyA),
      });
      assert.equal(badFilter.status, 422);

      const spoofQuery = await fetch(
        `${baseUrl}/executions?tenantId=${tenantB._id}`,
        { headers: authHeaders(keyA) },
      );
      assert.equal(spoofQuery.status, 403);
      assert.equal((await spoofQuery.json()).error.code, 'TENANT_ISOLATION_VIOLATION');

      const spoofBody = await startExecution(baseUrl, keyA, {
        workflowId: String(workflowA._id),
        tenantId: String(tenantB._id),
      });
      assert.equal(spoofBody.response.status, 403);
      assert.equal(spoofBody.json.error.code, 'TENANT_ISOLATION_VIOLATION');

      const spoofInput = await startExecution(baseUrl, keyA, {
        workflowId: String(workflowA._id),
        input: { tenantId: String(tenantB._id) },
      });
      assert.equal(spoofInput.response.status, 422);

      const workflowOnlyStart = await startExecution(baseUrl, workflowOnlyKey, {
        workflowId: String(workflowA._id),
      });
      assert.equal(workflowOnlyStart.response.status, 403);
      assert.equal(workflowOnlyStart.json.error.code, 'FORBIDDEN');

      const workflowOnlyList = await fetch(`${baseUrl}/executions`, {
        headers: authHeaders(workflowOnlyKey),
      });
      assert.equal(workflowOnlyList.status, 403);

      const readOnlyStart = await startExecution(baseUrl, readOnlyKey, {
        workflowId: String(workflowA._id),
      });
      assert.equal(readOnlyStart.response.status, 403);
      assert.equal(readOnlyStart.json.error.code, 'FORBIDDEN');

      const readOnlyGet = await fetch(`${baseUrl}/executions/${executionId}`, {
        headers: authHeaders(readOnlyKey),
      });
      assert.equal(readOnlyGet.status, 200);

      const unauthenticated = await fetch(`${baseUrl}/executions`);
      assert.equal(unauthenticated.status, 401);
      assert.equal((await unauthenticated.json()).error.code, 'UNAUTHENTICATED');
    });
  });

  it('completes a saga with compensatable steps and makes no compensation calls on success', async () => {
    routeHandlers.set('/step-a', () => ({ status: 200 }));
    routeHandlers.set('/step-b', () => ({ status: 200 }));
    routeHandlers.set('/comp-a', () => ({ status: 200 }));
    routeHandlers.set('/comp-b', () => ({ status: 200 }));
    const draft = linearDraft([
      task(
        'task-a',
        'http_request',
        httpTaskConfig('/step-a', { compensationPath: '/comp-a', body: { step: 'a' } }),
      ),
      task(
        'task-b',
        'http_request',
        httpTaskConfig('/step-b', { compensationPath: '/comp-b', body: { step: 'b' } }),
      ),
    ]);
    const workflow = await createWorkflow(contextA, 'saga-success', draft);
    const rawKey = await issueKey(contextA);
    const app = makeApp();

    await withServer(app, async (baseUrl) => {
      const result = await startExecution(baseUrl, rawKey, {
        workflowId: String(workflow._id),
      });
      assert.equal(result.response.status, 201);
      const execution = result.json.data;
      assert.equal(execution.status, 'COMPLETED');
      assert.equal(execution.output.compensation.status, 'NOT_REQUIRED');

      const sagaResponse = await fetch(
        `${baseUrl}/executions/${execution.executionId}/saga`,
        { headers: authHeaders(rawKey) },
      );
      assert.equal(sagaResponse.status, 200);
      const saga = (await sagaResponse.json()).data;
      assert.equal(saga.status, 'COMPLETED');
      assert.equal(saga.failureReason, null);
      assert.deepEqual(saga.compensationSummary, {
        requiredSteps: 2,
        completedSteps: 0,
        failedSteps: 0,
        pendingSteps: 2,
      });
      assert.deepEqual(
        saga.steps.map((step) => step.stepId),
        ['task-a', 'task-b'],
      );
      for (const step of saga.steps) {
        assert.equal(step.status, 'COMPLETED');
        assert.equal(step.compensatable, true);
        assert.equal(step.compensation.handler, 'http_request');
        assert.equal(step.compensation.status, 'PENDING');
        assert.equal(step.compensation.attempts, 0);
        assert.deepEqual(step.compensation.attemptHistory, []);
        assert.equal(step.forwardResult.statusCode, 200);
      }

      assert.deepEqual(
        calls.map((call) => call.path),
        ['/step-a', '/step-b'],
      );
      assert.equal(calls.some((call) => call.path.startsWith('/comp')), false);
      assert.equal(calls[0].headers['idempotency-key'], `${execution.executionId}:task-a`);
      assert.equal(calls[1].headers['idempotency-key'], `${execution.executionId}:task-b`);
    });
  });

  it('runs compensations in reverse completion order after a downstream failure', async () => {
    routeHandlers.set('/step1', () => ({ status: 200 }));
    routeHandlers.set('/step2', () => ({ status: 200 }));
    routeHandlers.set('/step3', () => ({ status: 500 }));
    routeHandlers.set('/comp1', () => ({ status: 200 }));
    routeHandlers.set('/comp2', () => ({ status: 200 }));
    const draft = linearDraft([
      task(
        'task-1',
        'http_request',
        httpTaskConfig('/step1', { compensationPath: '/comp1', body: { step: 1 } }),
      ),
      task(
        'task-2',
        'http_request',
        httpTaskConfig('/step2', { compensationPath: '/comp2', body: { step: 2 } }),
      ),
      task('task-3', 'http_request', httpTaskConfig('/step3', { maxRetries: 0 })),
    ]);
    const workflow = await createWorkflow(contextA, 'saga-rollback', draft);
    const rawKey = await issueKey(contextA);
    const app = makeApp();

    await withServer(app, async (baseUrl) => {
      const result = await startExecution(baseUrl, rawKey, {
        workflowId: String(workflow._id),
      });
      assert.equal(result.response.status, 201);
      const execution = result.json.data;
      const executionId = execution.executionId;

      assert.equal(execution.status, 'COMPENSATED');
      assert.deepEqual(execution.error, {
        code: 'HTTP_TASK_FAILED',
        message: 'HTTP task failed with status 500.',
        nodeId: 'task-3',
      });
      assert.equal(execution.output.compensation.status, 'COMPLETED');
      assert.equal(execution.output.compensation.requiredSteps, 2);
      assert.deepEqual(execution.output.compensation.completedStepIds, ['task-2', 'task-1']);
      assert.deepEqual(execution.output.compensation.failedSteps, []);
      assert.equal(execution.progress.failedNodes, 1);
      assert.equal(execution.progress.skippedNodes, 1);
      assert.equal(execution.progress.percent, 100);

      assert.deepEqual(
        calls.map((call) => call.path),
        ['/step1', '/step2', '/step3', '/comp2', '/comp1'],
      );
      const comp2Call = calls.find((call) => call.path === '/comp2');
      const comp1Call = calls.find((call) => call.path === '/comp1');
      assert.equal(comp2Call.headers['idempotency-key'], `${executionId}:task-2:compensate`);
      assert.equal(comp1Call.headers['idempotency-key'], `${executionId}:task-1:compensate`);

      const sagaResponse = await fetch(`${baseUrl}/executions/${executionId}/saga`, {
        headers: authHeaders(rawKey),
      });
      assert.equal(sagaResponse.status, 200);
      const saga = (await sagaResponse.json()).data;
      assert.equal(saga.status, 'COMPENSATED');
      assert.equal(saga.failureReason.code, 'HTTP_TASK_FAILED');
      assert.equal(saga.failureReason.nodeId, 'task-3');
      assert.deepEqual(saga.compensationSummary, {
        requiredSteps: 2,
        completedSteps: 2,
        failedSteps: 0,
        pendingSteps: 0,
      });
      const stepById = new Map(saga.steps.map((step) => [step.stepId, step]));
      assert.equal(stepById.get('task-3').status, 'FAILED');
      assert.equal(stepById.get('task-3').compensation.status, 'NOT_REQUIRED');
      for (const stepId of ['task-1', 'task-2']) {
        const step = stepById.get(stepId);
        assert.equal(step.status, 'COMPLETED');
        assert.equal(step.compensation.status, 'COMPLETED');
        assert.equal(step.compensation.attempts, 1);
        assert.equal(step.compensation.attemptHistory.length, 1);
        assert.equal(step.compensation.attemptHistory[0].status, 'SUCCEEDED');
        assert.ok(step.compensation.compensatedAt);
      }

      const historyResponse = await fetch(
        `${baseUrl}/executions/${executionId}/history`,
        { headers: authHeaders(rawKey) },
      );
      const history = (await historyResponse.json()).data;
      assert.deepEqual(
        history.map((item) => item.toState),
        ['RUNNING', 'COMPENSATING', 'COMPENSATED'],
      );
    });
  });

  it('continues compensation after a failure and reports partial compensation', async () => {
    routeHandlers.set('/p-step1', () => ({ status: 200 }));
    routeHandlers.set('/p-step2', () => ({ status: 200 }));
    routeHandlers.set('/p-step3', () => ({ status: 500 }));
    routeHandlers.set('/p-comp1', () => ({ status: 200 }));
    routeHandlers.set('/p-comp2', () => ({ status: 500 }));
    const draft = linearDraft([
      task(
        'task-1',
        'http_request',
        httpTaskConfig('/p-step1', { compensationPath: '/p-comp1' }),
      ),
      task(
        'task-2',
        'http_request',
        httpTaskConfig('/p-step2', {
          compensationPath: '/p-comp2',
          compensationMaxRetries: 1,
          compensationRetryBackoffMs: 5,
        }),
      ),
      task('task-3', 'http_request', httpTaskConfig('/p-step3', { maxRetries: 0 })),
    ]);
    const workflow = await createWorkflow(contextA, 'saga-partial', draft);
    const rawKey = await issueKey(contextA);
    const app = makeApp();

    await withServer(app, async (baseUrl) => {
      const result = await startExecution(baseUrl, rawKey, {
        workflowId: String(workflow._id),
      });
      assert.equal(result.response.status, 201);
      const execution = result.json.data;
      const executionId = execution.executionId;

      assert.equal(execution.status, 'FAILED');
      assert.deepEqual(execution.error, {
        code: 'HTTP_TASK_FAILED',
        message: 'HTTP task failed with status 500.',
        nodeId: 'task-3',
      });
      assert.equal(execution.output.compensation.status, 'PARTIAL');
      assert.equal(execution.output.compensation.requiredSteps, 2);
      assert.deepEqual(execution.output.compensation.completedStepIds, ['task-1']);
      assert.equal(execution.output.compensation.failedSteps.length, 1);
      assert.equal(execution.output.compensation.failedSteps[0].stepId, 'task-2');
      assert.deepEqual(execution.output.compensation.failedSteps[0].error, {
        code: 'HTTP_TASK_FAILED',
        message: 'HTTP task failed with status 500.',
      });

      assert.deepEqual(
        calls.map((call) => call.path),
        ['/p-step1', '/p-step2', '/p-step3', '/p-comp2', '/p-comp2', '/p-comp1'],
      );

      const sagaResponse = await fetch(`${baseUrl}/executions/${executionId}/saga`, {
        headers: authHeaders(rawKey),
      });
      const saga = (await sagaResponse.json()).data;
      assert.equal(saga.status, 'PARTIALLY_COMPENSATED');
      assert.equal(saga.failureReason.code, 'HTTP_TASK_FAILED');
      assert.equal(saga.failureReason.nodeId, 'task-3');
      assert.deepEqual(saga.compensationSummary, {
        requiredSteps: 2,
        completedSteps: 1,
        failedSteps: 1,
        pendingSteps: 0,
      });

      const stepById = new Map(saga.steps.map((step) => [step.stepId, step]));
      const failedStep = stepById.get('task-2');
      assert.equal(failedStep.compensation.status, 'FAILED');
      assert.equal(failedStep.compensation.attempts, 2);
      assert.equal(failedStep.compensation.attemptHistory.length, 2);
      assert.ok(
        failedStep.compensation.attemptHistory.every((attempt) => attempt.status === 'FAILED'),
      );
      assert.deepEqual(failedStep.compensation.lastError, {
        code: 'HTTP_TASK_FAILED',
        message: 'HTTP task failed with status 500.',
      });
      assert.equal(stepById.get('task-1').compensation.status, 'COMPLETED');

      const historyResponse = await fetch(
        `${baseUrl}/executions/${executionId}/history`,
        { headers: authHeaders(rawKey) },
      );
      const history = (await historyResponse.json()).data;
      assert.deepEqual(
        history.map((item) => item.toState),
        ['RUNNING', 'COMPENSATING', 'FAILED'],
      );
    });
  });

  it('recovers interrupted executions after restart and releases workflow locks', async () => {
    const draft = linearDraft([task('task-1', 'transform_data', '')]);
    const workflow = await createWorkflow(contextA, 'recover-running', draft);
    const { execution, snapshot } = await seedExecution({
      context: contextA,
      workflow,
      draft,
      status: 'RUNNING',
    });
    await nodeExecutionRepository.initializeForExecution(contextA, {
      executionId: execution.executionId,
      workflowId: workflow._id,
      nodes: snapshot.nodes,
    });
    await nodeExecutionRepository.updateNode(contextA, execution.executionId, 'trigger-1', {
      status: 'COMPLETED',
      startedAt: new Date(),
      completedAt: new Date(),
    });
    await nodeExecutionRepository.updateNode(contextA, execution.executionId, 'task-1', {
      status: 'RUNNING',
      startedAt: new Date(),
    });
    await sagaRepository.create(contextA, {
      sagaId: randomUUID(),
      workflowExecutionId: execution.executionId,
      workflowId: workflow._id,
      status: 'RUNNING',
      failureReason: null,
      compensationSummary: { requiredSteps: 0, completedSteps: 0, failedSteps: 0, pendingSteps: 0 },
      steps: [
        {
          stepId: 'task-1',
          action: 'transform_data',
          label: 'task-1',
          status: 'RUNNING',
          compensatable: false,
          compensation: {
            handler: null,
            status: 'NOT_REQUIRED',
            attempts: 0,
            attemptHistory: [],
            lastError: null,
            startedAt: null,
            compensatedAt: null,
          },
          forwardResult: null,
          retryCount: 0,
          error: null,
          startedAt: new Date(),
          completedAt: null,
        },
      ],
      startedAt: new Date(),
    });

    const restartedService = createExecutionServiceForModels(models);
    const recovered = await restartedService.recoverInterruptedExecutions(contextA);
    assert.deepEqual(recovered, [
      { executionId: execution.executionId, status: 'FAILED' },
    ]);

    const storedExecution = await executionRepository.findByExecutionId(
      contextA,
      execution.executionId,
    );
    assert.equal(storedExecution.status, 'FAILED');
    assert.equal(storedExecution.error.code, 'EXECUTION_INTERRUPTED');
    assert.equal(storedExecution.activeLock, undefined);
    assert.ok(storedExecution.completedAt);

    const storedNodes = await nodeExecutionRepository.listByExecution(
      contextA,
      execution.executionId,
    );
    const interruptedNode = storedNodes.find((node) => node.nodeId === 'task-1');
    assert.equal(interruptedNode.status, 'SKIPPED');
    assert.equal(interruptedNode.skipReason, 'execution_interrupted');

    const storedSaga = await sagaRepository.findByExecutionId(contextA, execution.executionId);
    assert.equal(storedSaga.status, 'FAILED');
    assert.equal(storedSaga.failureReason.code, 'EXECUTION_INTERRUPTED');

    const events = await executionEventRepository.listByExecution(
      contextA,
      execution.executionId,
    );
    assert.equal(events.at(-1).toState, 'FAILED');
    assert.equal(events.at(-1).reason, 'recovered after process restart');

    const rawKey = await issueKey(contextA);
    const app = makeApp();
    await withServer(app, async (baseUrl) => {
      const newRun = await startExecution(baseUrl, rawKey, {
        workflowId: String(workflow._id),
      });
      assert.equal(newRun.response.status, 201);
      assert.equal(newRun.json.data.status, 'COMPLETED');
      assert.notEqual(newRun.json.data.executionId, execution.executionId);
    });
  });

  it('resumes persisted compensation for a COMPENSATING execution after restart', async () => {
    routeHandlers.set('/recovery-comp', () => ({ status: 200 }));
    const draft = linearDraft([
      task(
        'task-1',
        'http_request',
        httpTaskConfig('/recovery-unused', { compensationPath: '/recovery-comp' }),
      ),
      task('task-2', 'http_request', httpTaskConfig('/recovery-unused-2')),
    ]);
    const workflow = await createWorkflow(contextA, 'recover-compensating', draft);
    const { execution, snapshot } = await seedExecution({
      context: contextA,
      workflow,
      draft,
      status: 'COMPENSATING',
    });
    const failure = {
      code: 'HTTP_TASK_FAILED',
      message: 'HTTP task failed with status 500.',
      nodeId: 'task-2',
    };
    await executionRepository.updateFields(contextA, execution.executionId, {
      error: failure,
      currentNodeId: 'task-2',
    });
    await nodeExecutionRepository.initializeForExecution(contextA, {
      executionId: execution.executionId,
      workflowId: workflow._id,
      nodes: snapshot.nodes,
    });
    const now = new Date();
    await nodeExecutionRepository.updateNode(contextA, execution.executionId, 'trigger-1', {
      status: 'COMPLETED',
      startedAt: now,
      completedAt: now,
    });
    await nodeExecutionRepository.updateNode(contextA, execution.executionId, 'task-1', {
      status: 'COMPLETED',
      startedAt: now,
      completedAt: now,
    });
    await nodeExecutionRepository.updateNode(contextA, execution.executionId, 'task-2', {
      status: 'FAILED',
      startedAt: now,
      completedAt: now,
      error: { code: failure.code, message: failure.message },
    });
    await sagaRepository.create(contextA, {
      sagaId: randomUUID(),
      workflowExecutionId: execution.executionId,
      workflowId: workflow._id,
      status: 'RUNNING',
      failureReason: null,
      compensationSummary: { requiredSteps: 1, completedSteps: 0, failedSteps: 0, pendingSteps: 1 },
      steps: [
        {
          stepId: 'task-1',
          action: 'http_request',
          label: 'task-1',
          status: 'COMPLETED',
          compensatable: true,
          compensation: {
            handler: 'http_request',
            status: 'PENDING',
            attempts: 0,
            attemptHistory: [],
            lastError: null,
            startedAt: null,
            compensatedAt: null,
          },
          forwardResult: { statusCode: 200, durationMs: 1, attempts: 1 },
          retryCount: 0,
          error: null,
          startedAt: now,
          completedAt: now,
        },
        {
          stepId: 'task-2',
          action: 'http_request',
          label: 'task-2',
          status: 'FAILED',
          compensatable: false,
          compensation: {
            handler: null,
            status: 'NOT_REQUIRED',
            attempts: 0,
            attemptHistory: [],
            lastError: null,
            startedAt: null,
            compensatedAt: null,
          },
          forwardResult: null,
          retryCount: 0,
          error: { code: failure.code, message: failure.message },
          startedAt: now,
          completedAt: now,
        },
      ],
      startedAt: now,
    });
    await sagaRepository.transitionStatus(contextA, execution.executionId, 'COMPENSATING', {
      failureReason: failure,
    });

    const restartedService = createExecutionServiceForModels(models);
    const recovered = await restartedService.recoverInterruptedExecutions(contextA);
    assert.deepEqual(recovered, [
      { executionId: execution.executionId, status: 'COMPENSATED' },
    ]);

    assert.equal(calls.filter((call) => call.path === '/recovery-comp').length, 1);
    assert.equal(
      calls.find((call) => call.path === '/recovery-comp').headers['idempotency-key'],
      `${execution.executionId}:task-1:compensate`,
    );

    const storedExecution = await executionRepository.findByExecutionId(
      contextA,
      execution.executionId,
    );
    assert.equal(storedExecution.status, 'COMPENSATED');
    assert.deepEqual(storedExecution.error, failure);
    assert.equal(storedExecution.output.compensation.status, 'COMPLETED');
    assert.deepEqual(storedExecution.output.compensation.completedStepIds, ['task-1']);
    assert.equal(storedExecution.activeLock, undefined);

    const storedSaga = await sagaRepository.findByExecutionId(contextA, execution.executionId);
    assert.equal(storedSaga.status, 'COMPENSATED');
    assert.equal(storedSaga.steps[0].compensation.status, 'COMPLETED');
    assert.equal(storedSaga.steps[0].compensation.attempts, 1);
    assert.equal(storedSaga.steps[0].compensation.attemptHistory.length, 1);
    assert.equal(storedSaga.steps[0].compensation.attemptHistory[0].status, 'SUCCEEDED');
    assert.equal(storedSaga.compensationSummary.completedSteps, 1);
    assert.equal(storedSaga.failureReason.code, failure.code);

    const events = await executionEventRepository.listByExecution(
      contextA,
      execution.executionId,
    );
    assert.equal(events.at(-1).fromState, 'COMPENSATING');
    assert.equal(events.at(-1).toState, 'COMPENSATED');
    assert.equal(events.at(-1).reason, 'recovered compensation after restart');
  });
});
