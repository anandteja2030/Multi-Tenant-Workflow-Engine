import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { createServer } from 'node:http';
import { after, before, beforeEach, describe, it } from 'node:test';
import { MongoMemoryServer } from 'mongodb-memory-server';
import { createApp } from '../../src/app.js';
import { connectDatabase, disconnectDatabase } from '../../src/db/connection.js';
import { createVerifiedTenantContext } from '../../src/db/tenant-context.js';
import { createExecutionRepository } from '../../src/modules/execution/execution.repository.js';
import { createExecutionServiceForModels } from '../../src/modules/execution/execution.service.js';
import { recoverInterruptedExecutionsForAllTenants } from '../../src/modules/execution/recovery.js';
import { createRetryScheduler } from '../../src/modules/reliability/retry.scheduler.js';
import { createApiKeyRepository } from '../../src/modules/identity/api-key.repository.js';
import { createApiKeyService } from '../../src/modules/identity/api-key.service.js';
import { createTenantRepository } from '../../src/modules/tenants/tenant.repository.js';
import { createWorkflowRepository } from '../../src/modules/workflows/workflow.repository.js';

const DB_NAME = 'workflow_engine';
const TEST_PEPPER = 'retry-dlq-integration-pepper-value-long-enough-1234567890';
const HIGH_RATE_LIMITS = Object.freeze({
  ip: { windowMs: 60_000, limit: 5000 },
  tenant: { windowMs: 60_000, limit: 5000 },
});
const EXECUTION_SCOPES = [
  'executions:read',
  'executions:write',
  'workflows:read',
  'workflows:write',
];
const FULL_SCOPES = [...EXECUTION_SCOPES, 'dlq:read', 'dlq:write'];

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
  return { id, type: 'task', position: { x: 0, y: 0 }, data: { label, action, config } };
}
function end(id = 'end-1', label = 'Done') {
  return { id, type: 'end', position: { x: 0, y: 0 }, data: { label, summary: '' } };
}
function edge(source, target, id = `e-${source}-${target}`) {
  return {
    id,
    source,
    target,
    sourceHandle: null,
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

describe('Week 3 durable retries and dead-letter queue integration', () => {
  let mongoServer;
  let models;
  let tenants;
  let workflows;
  let apiKeyService;
  let executionRepository;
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
    const connection = await connectDatabase({ uri: mongoServer.getUri(DB_NAME), dbName: DB_NAME });
    models = connection.models;
    tenants = createTenantRepository(models);
    workflows = createWorkflowRepository(models);
    executionRepository = createExecutionRepository(models);
    apiKeyService = createApiKeyService({
      repository: createApiKeyRepository(models),
      tenantRepository: tenants,
      pepper: TEST_PEPPER,
      pepperVersion: 1,
    });

    routeHandlers = new Map();
    calls = [];
    httpServer = createServer(async (request, response) => {
      response.on('error', () => {});
      const chunks = [];
      for await (const chunk of request) chunks.push(chunk);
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
      if (result.delayMs) await sleep(result.delayMs);
      if (response.destroyed || response.writableEnded) return;
      response.statusCode = result.status ?? 200;
      for (const [name, value] of Object.entries(result.headers ?? {})) {
        response.setHeader(name, value);
      }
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
    if (mongoServer) await mongoServer.stop();
  });

  beforeEach(async () => {
    routeHandlers.clear();
    calls.length = 0;
    await Promise.all([
      models.DeadLetterRecord.deleteMany({}),
      models.ExecutionEvent.deleteMany({}),
      models.NodeExecution.deleteMany({}),
      models.RetryTask.deleteMany({}),
      models.Saga.deleteMany({}),
      models.Workflow.deleteMany({}),
      models.WorkflowExecution.deleteMany({}),
      models.Tenant.deleteMany({}),
    ]);
    tenantA = await tenants.create({ name: 'Tenant A', slug: 'tenant-a' });
    tenantB = await tenants.create({ name: 'Tenant B', slug: 'tenant-b' });
    contextA = createVerifiedTenantContext(tenantA._id);
    contextB = createVerifiedTenantContext(tenantB._id);
  });

  function makeApp(options = {}) {
    return createApp({
      apiKeyConfig: { pepper: TEST_PEPPER, pepperVersion: 1 },
      rateLimitConfig: HIGH_RATE_LIMITS,
      executionConfig: {
        autoDriveRetries: options.autoDriveRetries ?? true,
        retryClaimTtlMs: options.retryClaimTtlMs ?? 60_000,
      },
    });
  }

  function makeService(options = {}) {
    return createExecutionServiceForModels(models, {
      envConfig: {
        retryClaimTtlMs: options.retryClaimTtlMs ?? 60_000,
        autoDriveRetries: options.autoDriveRetries ?? true,
      },
      sleep: options.sleep,
      nowMs: options.nowMs,
      random: options.random ?? (() => 0),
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
    if (options.retryPolicy !== undefined) config.retryPolicy = options.retryPolicy;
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
    return JSON.stringify(config);
  }

  async function createWorkflow(context, slug, draft) {
    return workflows.create(context, { name: slug, slug, draft });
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

  it('persists retry attempts and honors clamped Retry-After before succeeding', async () => {
    routeHandlers.set('/retry-after', ({ count }) =>
      count < 2
        ? {
            status: 429,
            headers: { 'retry-after': '120' },
            body: { error: 'slow down' },
          }
        : { status: 200, body: { ok: true } },
    );
    const workflow = await createWorkflow(
      contextA,
      'retry-after-workflow',
      linearDraft([
        task(
          'task-1',
          'http_request',
          httpTaskConfig('/retry-after', {
            retryPolicy: {
              maxAttempts: 3,
              initialDelayMs: 10,
              maxDelayMs: 120,
              backoffMultiplier: 2,
              jitterRatio: 0,
              maxTotalRetryDurationMs: 5_000,
            },
          }),
        ),
      ]),
    );
    const rawKey = await issueKey(contextA);
    const app = makeApp();
    const startedAt = Date.now();

    await withServer(app, async (baseUrl) => {
      const result = await startExecution(baseUrl, rawKey, {
        workflowId: String(workflow._id),
      });
      assert.equal(result.response.status, 201);
      assert.equal(result.json.data.status, 'COMPLETED');
      const executionId = result.json.data.executionId;
      assert.equal(calls.filter((call) => call.path === '/retry-after').length, 2);
      assert.ok(Date.now() - startedAt < 3_000, 'Retry-After of 120 seconds must be clamped');

      const retry = await models.RetryTask.findOne({
        tenantId: tenantA._id,
        executionId,
        nodeId: 'task-1',
      })
        .lean()
        .exec();
      assert.equal(retry.status, 'COMPLETED');
      assert.equal(retry.attemptHistory.length, 2);
      assert.equal(retry.attemptHistory[0].attempt, 1);
      assert.equal(retry.attemptHistory[0].status, 'FAILED');
      assert.equal(retry.attemptHistory[0].failureCategory, 'RATE_LIMITED');
      assert.equal(retry.attemptHistory[0].retryAfterMs, 120_000);
      assert.equal(retry.attemptHistory[1].attempt, 2);
      assert.equal(retry.attemptHistory[1].status, 'SUCCEEDED');
      assert.deepEqual(retry.retryPolicy.retryableStatusCodes, [408, 425, 429, 500, 502, 503, 504]);

      const nodesResponse = await fetch(`${baseUrl}/executions/${executionId}/nodes`, {
        headers: authHeaders(rawKey),
      });
      const nodes = (await nodesResponse.json()).data;
      const node = nodes.find((item) => item.nodeId === 'task-1');
      assert.equal(node.retryCount, 1);
      assert.equal(node.output.attempts, 2);
      assert.equal(node.output.statusCode, 200);
    });
  });

  it('does not retry permanent client errors and creates one DLQ record', async () => {
    routeHandlers.set('/bad-request', () => ({ status: 400, body: { secret: 'raw-upstream' } }));
    const workflow = await createWorkflow(
      contextA,
      'permanent-failure',
      linearDraft([
        task(
          'task-1',
          'http_request',
          httpTaskConfig('/bad-request', {
            headers: { 'X-Secret': 'retry-secret-token' },
            retryPolicy: {
              maxAttempts: 5,
              initialDelayMs: 10,
              maxDelayMs: 50,
              jitterRatio: 0,
            },
          }),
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
      assert.equal(result.json.data.status, 'FAILED');
      const executionId = result.json.data.executionId;
      assert.equal(calls.filter((call) => call.path === '/bad-request').length, 1);
      assert.equal(
        await models.RetryTask.countDocuments({ tenantId: tenantA._id, executionId }),
        0,
      );

      const dlq = await models.DeadLetterRecord.findOne({
        tenantId: tenantA._id,
        executionId,
        nodeId: 'task-1',
      })
        .lean()
        .exec();
      assert.ok(dlq);
      assert.equal(dlq.status, 'OPEN');
      assert.equal(dlq.failureCategory, 'PERMANENT_CLIENT_ERROR');
      assert.equal(dlq.error.code, 'HTTP_TASK_FAILED');
      assert.equal(dlq.error.statusCode, 400);
      assert.equal(dlq.attemptHistory.length, 1);
      assert.equal(dlq.attemptHistory[0].status, 'FAILED');
      assert.equal(dlq.retryPolicy.maxAttempts, 5);
      const serialized = JSON.stringify(dlq);
      assert.equal(serialized.includes('raw-upstream'), false);
      assert.equal(serialized.includes('retry-secret-token'), false);
    });
  });

  it('moves retries to DLQ after exhaustion, supports scoped inspection and idempotent safe replay', async () => {
    let failMode = true;
    routeHandlers.set('/eventually-ok', () => {
      if (failMode) {
        return { status: 503, body: { error: 'unavailable', secret: 'upstream-secret' } };
      }
      return { status: 200, body: { ok: true } };
    });
    const workflow = await createWorkflow(
      contextA,
      'exhaust-and-replay',
      linearDraft([
        task(
          'task-1',
          'http_request',
          httpTaskConfig('/eventually-ok', {
            retryPolicy: {
              maxAttempts: 3,
              initialDelayMs: 2,
              maxDelayMs: 4,
              backoffMultiplier: 1,
              jitterRatio: 0,
              maxTotalRetryDurationMs: 2_000,
            },
          }),
        ),
      ]),
    );
    const fullKey = await issueKey(contextA);
    const readOnlyKey = await issueKey(contextA, ['dlq:read']);
    const otherTenantKey = await issueKey(contextB);
    const app = makeApp();

    await withServer(app, async (baseUrl) => {
      const original = await startExecution(baseUrl, fullKey, {
        workflowId: String(workflow._id),
      });
      assert.equal(original.response.status, 201);
      assert.equal(original.json.data.status, 'FAILED');
      const executionId = original.json.data.executionId;
      assert.equal(calls.filter((call) => call.path === '/eventually-ok').length, 3);

      const retry = await models.RetryTask.findOne({
        tenantId: tenantA._id,
        executionId,
        nodeId: 'task-1',
      })
        .lean()
        .exec();
      assert.equal(retry.status, 'EXHAUSTED');
      assert.equal(retry.attemptNumber, 3);
      assert.equal(retry.attemptHistory.length, 3);
      assert.deepEqual(
        retry.attemptHistory.map((item) => item.attempt),
        [1, 2, 3],
      );
      assert.equal(retry.failureCategory, 'RETRYABLE_HTTP_STATUS');
      assert.equal(retry.error.statusCode, 503);
      assert.equal(JSON.stringify(retry).includes('upstream-secret'), false);

      const listResponse = await fetch(`${baseUrl}/dlq?status=OPEN`, {
        headers: authHeaders(fullKey),
      });
      assert.equal(listResponse.status, 200);
      const listBody = await listResponse.json();
      assert.equal(listBody.data.length, 1);
      const dlqId = listBody.data[0].dlqId;
      assert.equal(listBody.data[0].executionId, executionId);
      assert.equal(listBody.data[0].nodeId, 'task-1');
      assert.equal(listBody.data[0].attemptHistory.length, 3);
      assert.equal(JSON.stringify(listBody).includes('upstream-secret'), false);

      const attemptsResponse = await fetch(`${baseUrl}/dlq/${dlqId}/attempts`, {
        headers: authHeaders(fullKey),
      });
      assert.equal(attemptsResponse.status, 200);
      const attemptsBody = await attemptsResponse.json();
      assert.equal(attemptsBody.data.attempts.length, 3);
      assert.equal(attemptsBody.data.retryPolicy.maxAttempts, 3);

      const readOnlyList = await fetch(`${baseUrl}/dlq`, {
        headers: authHeaders(readOnlyKey),
      });
      assert.equal(readOnlyList.status, 200);
      const readOnlyReplay = await fetch(`${baseUrl}/dlq/${dlqId}/replay`, {
        method: 'POST',
        headers: authHeaders(readOnlyKey, { 'content-type': 'application/json' }),
        body: JSON.stringify({}),
      });
      assert.equal(readOnlyReplay.status, 403);

      const otherList = await fetch(`${baseUrl}/dlq`, {
        headers: authHeaders(otherTenantKey),
      });
      assert.deepEqual((await otherList.json()).data, []);
      const otherGet = await fetch(`${baseUrl}/dlq/${dlqId}`, {
        headers: authHeaders(otherTenantKey),
      });
      assert.equal(otherGet.status, 404);
      const otherReplay = await fetch(`${baseUrl}/dlq/${dlqId}/replay`, {
        method: 'POST',
        headers: authHeaders(otherTenantKey, { 'content-type': 'application/json' }),
        body: JSON.stringify({}),
      });
      assert.equal(otherReplay.status, 404);

      failMode = false;
      const replay = await fetch(`${baseUrl}/dlq/${dlqId}/replay`, {
        method: 'POST',
        headers: authHeaders(fullKey, { 'content-type': 'application/json' }),
        body: JSON.stringify({}),
      });
      assert.equal(replay.status, 201);
      const replayBody = await replay.json();
      assert.equal(replayBody.data.execution.status, 'COMPLETED');
      assert.equal(replayBody.data.deadLetter.status, 'RESOLVED');
      assert.equal(replayBody.data.deadLetter.resolution.type, 'REPLAY');
      const replayExecutionId = replayBody.data.execution.executionId;
      assert.notEqual(replayExecutionId, executionId);
      assert.equal(
        replayBody.data.deadLetter.resolution.replayExecutionId,
        replayExecutionId,
      );
      assert.equal(calls.filter((call) => call.path === '/eventually-ok').length, 4);

      const originalIdempotencyKey = `${executionId}:task-1`;
      for (const call of calls.filter((item) => item.path === '/eventually-ok')) {
        assert.equal(call.headers['idempotency-key'], originalIdempotencyKey);
      }

      const repeatedReplay = await fetch(`${baseUrl}/dlq/${dlqId}/replay`, {
        method: 'POST',
        headers: authHeaders(fullKey, { 'content-type': 'application/json' }),
        body: JSON.stringify({}),
      });
      assert.equal(repeatedReplay.status, 200);
      assert.equal(repeatedReplay.headers.get('idempotency-replayed'), 'true');
      const repeatedBody = await repeatedReplay.json();
      assert.equal(repeatedBody.data.execution.executionId, replayExecutionId);
      assert.equal(calls.filter((call) => call.path === '/eventually-ok').length, 4);

      const replayAgainManual = await fetch(`${baseUrl}/dlq/${dlqId}/replay`, {
        method: 'POST',
        headers: authHeaders(fullKey, { 'content-type': 'application/json' }),
        body: JSON.stringify({}),
      });
      assert.equal(replayAgainManual.status, 200);
    });
  });

  it('requires confirmation before replaying an uncertain outcome and allows manual resolution', async () => {
    let failMode = true;
    routeHandlers.set('/uncertain', () => {
      if (failMode) return { status: 503, body: { error: 'down' } };
      return { status: 200, body: { ok: true } };
    });
    const workflow = await createWorkflow(
      contextA,
      'uncertain-replay',
      linearDraft([
        task(
          'task-1',
          'http_request',
          httpTaskConfig('/uncertain', {
            retryPolicy: {
              maxAttempts: 2,
              initialDelayMs: 2,
              maxDelayMs: 4,
              jitterRatio: 0,
            },
          }),
        ),
      ]),
    );
    const rawKey = await issueKey(contextA);
    const app = makeApp();

    await withServer(app, async (baseUrl) => {
      const result = await startExecution(baseUrl, rawKey, {
        workflowId: String(workflow._id),
      });
      const executionId = result.json.data.executionId;
      const dlq = await models.DeadLetterRecord.findOne({
        tenantId: tenantA._id,
        executionId,
      })
        .lean()
        .exec();
      await models.DeadLetterRecord.updateOne(
        { _id: dlq._id },
        {
          $set: {
            failureCategory: 'UNKNOWN',
            'error.code': 'EXTERNAL_OUTCOME_UNKNOWN',
            'error.message': 'The external outcome is unknown.',
          },
        },
      );

      failMode = false;
      const unconfirmed = await fetch(`${baseUrl}/dlq/${dlq.dlqId}/replay`, {
        method: 'POST',
        headers: authHeaders(rawKey, { 'content-type': 'application/json' }),
        body: JSON.stringify({}),
      });
      assert.equal(unconfirmed.status, 409);
      assert.equal(
        calls.filter((call) => call.path === '/uncertain').length,
        2,
      );

      const confirmed = await fetch(`${baseUrl}/dlq/${dlq.dlqId}/replay`, {
        method: 'POST',
        headers: authHeaders(rawKey, { 'content-type': 'application/json' }),
        body: JSON.stringify({ confirmUncertain: true }),
      });
      assert.equal(confirmed.status, 201);
      assert.equal((await confirmed.json()).data.execution.status, 'COMPLETED');

      const secondWorkflow = await createWorkflow(
        contextA,
        'manual-resolve',
        linearDraft([
          task(
            'task-1',
            'http_request',
            httpTaskConfig('/uncertain-fail', {
              retryPolicy: { maxAttempts: 1, initialDelayMs: 0, maxDelayMs: 0 },
            }),
          ),
        ]),
      );
      routeHandlers.set('/uncertain-fail', () => ({ status: 500 }));
      const second = await startExecution(baseUrl, rawKey, {
        workflowId: String(secondWorkflow._id),
      });
      const secondDlq = await models.DeadLetterRecord.findOne({
        tenantId: tenantA._id,
        executionId: second.json.data.executionId,
      })
        .lean()
        .exec();
      const resolved = await fetch(`${baseUrl}/dlq/${secondDlq.dlqId}/resolve`, {
        method: 'POST',
        headers: authHeaders(rawKey, { 'content-type': 'application/json' }),
        body: JSON.stringify({ note: 'Reviewed by operator' }),
      });
      assert.equal(resolved.status, 200);
      const resolvedBody = await resolved.json();
      assert.equal(resolvedBody.data.status, 'RESOLVED');
      assert.equal(resolvedBody.data.resolution.type, 'MANUAL');
      assert.equal(resolvedBody.data.resolution.note, 'Reviewed by operator');
      assert.ok(resolvedBody.data.resolution.resolvedByKeyId);

      const replayResolved = await fetch(`${baseUrl}/dlq/${secondDlq.dlqId}/replay`, {
        method: 'POST',
        headers: authHeaders(rawKey, { 'content-type': 'application/json' }),
        body: JSON.stringify({}),
      });
      assert.equal(replayResolved.status, 409);
    });
  });

  it('compensates completed steps only after retries are exhausted', async () => {
    routeHandlers.set('/step-1', () => ({ status: 200 }));
    routeHandlers.set('/step-2', () => ({ status: 503 }));
    routeHandlers.set('/comp-1', () => ({ status: 200 }));
    const workflow = await createWorkflow(
      contextA,
      'retry-then-compensate',
      linearDraft([
        task(
          'task-1',
          'http_request',
          httpTaskConfig('/step-1', { compensationPath: '/comp-1' }),
        ),
        task(
          'task-2',
          'http_request',
          httpTaskConfig('/step-2', {
            retryPolicy: {
              maxAttempts: 3,
              initialDelayMs: 2,
              maxDelayMs: 4,
              backoffMultiplier: 1,
              jitterRatio: 0,
            },
          }),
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
      assert.equal(result.json.data.status, 'COMPENSATED');
      const executionId = result.json.data.executionId;
      assert.equal(calls.filter((call) => call.path === '/step-1').length, 1);
      assert.equal(calls.filter((call) => call.path === '/step-2').length, 3);
      assert.equal(calls.filter((call) => call.path === '/comp-1').length, 1);

      const sagaResponse = await fetch(`${baseUrl}/executions/${executionId}/saga`, {
        headers: authHeaders(rawKey),
      });
      const saga = (await sagaResponse.json()).data;
      assert.equal(saga.status, 'COMPENSATED');
      const step1 = saga.steps.find((step) => step.stepId === 'task-1');
      const step2 = saga.steps.find((step) => step.stepId === 'task-2');
      assert.equal(step1.compensation.status, 'COMPLETED');
      assert.equal(step1.compensation.attempts, 1);
      assert.equal(step2.status, 'FAILED');
      assert.equal(step2.retryCount, 2);

      const dlq = await models.DeadLetterRecord.findOne({
        tenantId: tenantA._id,
        executionId,
        nodeId: 'task-2',
      })
        .lean()
        .exec();
      assert.equal(dlq.status, 'OPEN');
      assert.equal(dlq.attemptHistory.length, 3);
    });
  });

  it('keeps compensation failures explicit after exhausted retries', async () => {
    routeHandlers.set('/keep-step', () => ({ status: 200 }));
    routeHandlers.set('/fail-step', () => ({ status: 503 }));
    routeHandlers.set('/comp-fail', () => ({ status: 500 }));
    const workflow = await createWorkflow(
      contextA,
      'compensation-failure-with-dlq',
      linearDraft([
        task(
          'task-1',
          'http_request',
          httpTaskConfig('/keep-step', { compensationPath: '/comp-fail' }),
        ),
        task(
          'task-2',
          'http_request',
          httpTaskConfig('/fail-step', {
            retryPolicy: {
              maxAttempts: 2,
              initialDelayMs: 2,
              maxDelayMs: 4,
              backoffMultiplier: 1,
              jitterRatio: 0,
            },
          }),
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
      assert.equal(result.json.data.status, 'FAILED');
      assert.equal(result.json.data.output.compensation.status, 'PARTIAL');
      const executionId = result.json.data.executionId;
      assert.equal(calls.filter((call) => call.path === '/fail-step').length, 2);
      assert.equal(calls.filter((call) => call.path === '/comp-fail').length, 1);

      const sagaResponse = await fetch(`${baseUrl}/executions/${executionId}/saga`, {
        headers: authHeaders(rawKey),
      });
      const saga = (await sagaResponse.json()).data;
      assert.equal(saga.status, 'PARTIALLY_COMPENSATED');
      const step1 = saga.steps.find((step) => step.stepId === 'task-1');
      assert.equal(step1.compensation.status, 'FAILED');
      assert.equal(step1.compensation.attempts, 1);
      assert.equal(step1.compensation.lastError.code, 'HTTP_TASK_FAILED');

      const dlq = await models.DeadLetterRecord.findOne({
        tenantId: tenantA._id,
        executionId,
        nodeId: 'task-2',
      })
        .lean()
        .exec();
      assert.ok(dlq);
      assert.equal(dlq.attemptHistory.length, 2);
    });
  });

  it('restart recovery leaves pending retries for the scheduler and resumes them', async () => {
    let failFirst = true;
    routeHandlers.set('/restart-step-1', () => ({ status: 200 }));
    routeHandlers.set('/restart-step-2', () => {
      if (failFirst) {
        failFirst = false;
        return { status: 503 };
      }
      return { status: 200 };
    });
    const workflow = await createWorkflow(
      contextA,
      'restart-retry',
      linearDraft([
        task('task-1', 'http_request', httpTaskConfig('/restart-step-1')),
        task(
          'task-2',
          'http_request',
          httpTaskConfig('/restart-step-2', {
            retryPolicy: {
              maxAttempts: 3,
              initialDelayMs: 5_000,
              maxDelayMs: 5_000,
              jitterRatio: 0,
              maxTotalRetryDurationMs: 20_000,
            },
          }),
        ),
      ]),
    );
    const rawKey = await issueKey(contextA, EXECUTION_SCOPES);
    const app = makeApp({ autoDriveRetries: false });

    await withServer(app, async (baseUrl) => {
      const started = await startExecution(baseUrl, rawKey, {
        workflowId: String(workflow._id),
      });
      assert.equal(started.response.status, 201);
      assert.equal(started.json.data.status, 'WAITING');
      const executionId = started.json.data.executionId;
      assert.equal(calls.filter((call) => call.path === '/restart-step-1').length, 1);
      assert.equal(calls.filter((call) => call.path === '/restart-step-2').length, 1);

      const pendingRetry = await models.RetryTask.findOne({
        tenantId: tenantA._id,
        executionId,
        nodeId: 'task-2',
      })
        .lean()
        .exec();
      assert.equal(pendingRetry.status, 'PENDING');
      assert.equal(pendingRetry.attemptNumber, 2);
      assert.equal(pendingRetry.attemptHistory.length, 1);

      const recovered = await recoverInterruptedExecutionsForAllTenants(models, {
        envConfig: { autoDriveRetries: false },
      });
      assert.equal(recovered.length, 0);
      const waitingExecution = await executionRepository.findByExecutionId(contextA, executionId);
      assert.equal(waitingExecution.status, 'WAITING');

      await models.RetryTask.updateOne(
        { _id: pendingRetry._id },
        { $set: { nextAttemptAt: new Date(Date.now() - 100) } },
      );
      const service = makeService({ autoDriveRetries: false });
      const entries = await service.processDueRetries(contextA, { limit: 5 });
      assert.equal(entries.length, 1);
      assert.equal(entries[0].status, 'COMPLETED');

      const finalExecution = await executionRepository.findByExecutionId(contextA, executionId);
      assert.equal(finalExecution.status, 'COMPLETED');
      assert.equal(calls.filter((call) => call.path === '/restart-step-1').length, 1);
      assert.equal(calls.filter((call) => call.path === '/restart-step-2').length, 2);
      const doneRetry = await models.RetryTask.findOne({
        tenantId: tenantA._id,
        executionId,
        nodeId: 'task-2',
      })
        .lean()
        .exec();
      assert.equal(doneRetry.status, 'COMPLETED');
      assert.equal(doneRetry.attemptHistory.length, 2);
    });
  });

  it('prevents concurrent scheduler claims from running the same retry twice', async () => {
    routeHandlers.set('/concurrent-retry', () => ({ status: 503 }));
    const workflow = await createWorkflow(
      contextA,
      'concurrent-retry',
      linearDraft([
        task(
          'task-1',
          'http_request',
          httpTaskConfig('/concurrent-retry', {
            retryPolicy: {
              maxAttempts: 3,
              initialDelayMs: 1_000,
              maxDelayMs: 5_000,
              backoffMultiplier: 2,
              jitterRatio: 0,
              maxTotalRetryDurationMs: 20_000,
            },
          }),
        ),
      ]),
    );
    const rawKey = await issueKey(contextA, EXECUTION_SCOPES);
    const app = makeApp({ autoDriveRetries: false });

    await withServer(app, async (baseUrl) => {
      const started = await startExecution(baseUrl, rawKey, {
        workflowId: String(workflow._id),
      });
      assert.equal(started.json.data.status, 'WAITING');
      const executionId = started.json.data.executionId;
      assert.equal(calls.filter((call) => call.path === '/concurrent-retry').length, 1);

      const firstService = makeService({ autoDriveRetries: false });
      const secondService = makeService({ autoDriveRetries: false });
      const claimNow = new Date(Date.now() + 1_500);
      const [firstEntries, secondEntries] = await Promise.all([
        firstService.processDueRetries(contextA, { limit: 5, now: claimNow }),
        secondService.processDueRetries(contextA, { limit: 5, now: claimNow }),
      ]);
      const processed = [...firstEntries, ...secondEntries].filter(
        (entry) => entry.status !== 'SCHEDULER_FAILED',
      );
      assert.equal(processed.length, 1);
      assert.equal(calls.filter((call) => call.path === '/concurrent-retry').length, 2);

      const retry = await models.RetryTask.findOne({
        tenantId: tenantA._id,
        executionId,
        nodeId: 'task-1',
      })
        .lean()
        .exec();
      assert.equal(retry.status, 'PENDING');
      assert.equal(retry.attemptHistory.length, 2);
      assert.equal(retry.attemptNumber, 3);

      const execution = await executionRepository.findByExecutionId(contextA, executionId);
      assert.equal(execution.status, 'WAITING');
    });
  });

  it('runs due retries through the tenant-scoped bounded scheduler', async () => {
    let failFirst = true;
    routeHandlers.set('/scheduler-step', () => {
      if (failFirst) {
        failFirst = false;
        return { status: 503 };
      }
      return { status: 200 };
    });
    const workflow = await createWorkflow(
      contextA,
      'scheduler-run',
      linearDraft([
        task(
          'task-1',
          'http_request',
          httpTaskConfig('/scheduler-step', {
            retryPolicy: {
              maxAttempts: 2,
              initialDelayMs: 500,
              maxDelayMs: 500,
              jitterRatio: 0,
              maxTotalRetryDurationMs: 5_000,
            },
          }),
        ),
      ]),
    );
    const rawKey = await issueKey(contextA, EXECUTION_SCOPES);
    const app = makeApp({ autoDriveRetries: false });

    await withServer(app, async (baseUrl) => {
      const started = await startExecution(baseUrl, rawKey, {
        workflowId: String(workflow._id),
      });
      assert.equal(started.json.data.status, 'WAITING');
      const executionId = started.json.data.executionId;

      const scheduler = createRetryScheduler({
        tenantRepository: tenants,
        getExecutionService: () => makeService({ autoDriveRetries: false }),
        logger: { error() {}, warn() {}, info() {} },
        config: { pollIntervalMs: 1_000, batchSize: 5, claimTtlMs: 30_000 },
        now: () => new Date(Date.now() + 2_000),
      });
      await models.RetryTask.updateOne(
        { tenantId: tenantA._id, executionId },
        { $set: { nextAttemptAt: new Date(Date.now() - 100) } },
      );
      const results = await scheduler.runOnce();
      assert.ok(results.some((item) => item.executionId === executionId));
      const finalExecution = await executionRepository.findByExecutionId(contextA, executionId);
      assert.equal(finalExecution.status, 'COMPLETED');
      assert.equal(calls.filter((call) => call.path === '/scheduler-step').length, 2);
      await scheduler.stop();
    });
  });

  it('marks expired retry claims UNCERTAIN, moves them to DLQ, and does not repeat external calls', async () => {
    routeHandlers.set('/safe-step', () => ({ status: 200 }));
    routeHandlers.set('/unsafe-step', () => ({ status: 503 }));
    routeHandlers.set('/safe-comp', () => ({ status: 200 }));
    const workflow = await createWorkflow(
      contextA,
      'uncertain-expired-claim',
      linearDraft([
        task(
          'task-1',
          'http_request',
          httpTaskConfig('/safe-step', { compensationPath: '/safe-comp' }),
        ),
        task(
          'task-2',
          'http_request',
          httpTaskConfig('/unsafe-step', {
            retryPolicy: {
              maxAttempts: 3,
              initialDelayMs: 5_000,
              maxDelayMs: 5_000,
              jitterRatio: 0,
              maxTotalRetryDurationMs: 20_000,
            },
          }),
        ),
      ]),
    );
    const rawKey = await issueKey(contextA, EXECUTION_SCOPES);
    const app = makeApp({ autoDriveRetries: false });

    await withServer(app, async (baseUrl) => {
      const started = await startExecution(baseUrl, rawKey, {
        workflowId: String(workflow._id),
      });
      assert.equal(started.json.data.status, 'WAITING');
      const executionId = started.json.data.executionId;
      assert.equal(calls.filter((call) => call.path === '/unsafe-step').length, 1);
      assert.equal(calls.filter((call) => call.path === '/safe-comp').length, 0);

      const retry = await models.RetryTask.findOne({
        tenantId: tenantA._id,
        executionId,
        nodeId: 'task-2',
      })
        .lean()
        .exec();
      const expiredAt = new Date(Date.now() - 100);
      await models.RetryTask.updateOne(
        { _id: retry._id },
        {
          $set: {
            status: 'CLAIMED',
            claimId: randomUUID(),
            claimedAt: new Date(Date.now() - 2_000),
            claimExpiresAt: expiredAt,
          },
        },
      );

      const service = makeService({ autoDriveRetries: false });
      const entries = await service.processDueRetries(contextA, {
        limit: 5,
        now: new Date(),
      });
      assert.equal(entries.length, 1);
      assert.equal(calls.filter((call) => call.path === '/unsafe-step').length, 1);
      assert.equal(calls.filter((call) => call.path === '/safe-comp').length, 1);

      const finalExecution = await executionRepository.findByExecutionId(contextA, executionId);
      assert.equal(finalExecution.status, 'COMPENSATED');
      assert.equal(finalExecution.error.code, 'EXTERNAL_OUTCOME_UNKNOWN');

      const finalRetry = await models.RetryTask.findOne({
        tenantId: tenantA._id,
        executionId,
        nodeId: 'task-2',
      })
        .lean()
        .exec();
      assert.equal(finalRetry.status, 'UNCERTAIN');
      assert.equal(finalRetry.attemptHistory.at(-1).status, 'UNCERTAIN');
      assert.equal(finalRetry.attemptHistory.at(-1).failureCategory, 'UNKNOWN');

      const dlq = await models.DeadLetterRecord.findOne({
        tenantId: tenantA._id,
        executionId,
        nodeId: 'task-2',
      })
        .lean()
        .exec();
      assert.equal(dlq.failureCategory, 'UNKNOWN');
      assert.equal(dlq.error.code, 'EXTERNAL_OUTCOME_UNKNOWN');
      assert.equal(dlq.attemptHistory.length, 2);
      assert.equal(dlq.attemptHistory[1].status, 'UNCERTAIN');

      const nodes = await models.NodeExecution.findOne({
        tenantId: tenantA._id,
        executionId,
        nodeId: 'task-2',
      })
        .lean()
        .exec();
      assert.equal(nodes.status, 'UNCERTAIN');

      const sagaResponse = await fetch(`${baseUrl}/executions/${executionId}/saga`, {
        headers: authHeaders(rawKey),
      });
      const saga = (await sagaResponse.json()).data;
      assert.equal(saga.status, 'COMPENSATED');
      const failedStep = saga.steps.find((step) => step.stepId === 'task-2');
      assert.equal(failedStep.status, 'UNCERTAIN');
    });
  });
});
