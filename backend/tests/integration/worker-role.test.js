import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { createServer } from 'node:http';
import net from 'node:net';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { after, before, beforeEach, describe, it } from 'node:test';
import { MongoMemoryServer } from 'mongodb-memory-server';
import { connectDatabase, disconnectDatabase } from '../../src/db/connection.js';
import { createVerifiedTenantContext } from '../../src/db/tenant-context.js';
import { createExecutionServiceForModels } from '../../src/modules/execution/execution.service.js';
import { createTenantRepository } from '../../src/modules/tenants/tenant.repository.js';
import { createWorkflowRepository } from '../../src/modules/workflows/workflow.repository.js';

const DB_NAME = 'workflow_engine_worker_role';
const TEST_PEPPER = 'worker-role-integration-pepper-value-long-enough-1234567890';
const BACKEND_DIR = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const SILENT_LOGGER = { error() {}, warn() {}, info() {} };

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

function edge(source, target) {
  return {
    id: `e-${source}-${target}`,
    source,
    target,
    sourceHandle: null,
    targetHandle: null,
    label: null,
  };
}

function linearDraft(taskNodes) {
  const nodes = [trigger(), ...taskNodes, end()];
  const edges = [];
  for (let index = 0; index < nodes.length - 1; index += 1) {
    edges.push(edge(nodes[index].id, nodes[index + 1].id));
  }
  return { nodes, edges, viewport: { x: 0, y: 0, zoom: 1 } };
}

async function getFreePort() {
  return new Promise((resolve, reject) => {
    const server = net.createServer();
    server.once('error', reject);
    server.listen(0, '127.0.0.1', () => {
      const { port } = server.address();
      server.close((error) => (error ? reject(error) : resolve(port)));
    });
  });
}

function startChild(envOverrides) {
  const env = { ...process.env, ...envOverrides };
  delete env.API_KEY_PEPPER;
  delete env.PROCESS_ROLE;
  Object.assign(env, envOverrides);
  const child = spawn(process.execPath, ['src/server.js'], {
    cwd: BACKEND_DIR,
    env,
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  let output = '';
  child.stdout.on('data', (chunk) => {
    output += chunk.toString();
  });
  child.stderr.on('data', (chunk) => {
    output += chunk.toString();
  });
  return { child, output: () => output };
}

async function waitForHttp(url, predicate, timeoutMs = 10_000) {
  const startedAt = Date.now();
  let lastError = null;
  while (Date.now() - startedAt < timeoutMs) {
    try {
      const response = await fetch(url);
      if (predicate(response.status, response)) {
        return response;
      }
      lastError = new Error(`Unexpected HTTP status ${response.status}`);
    } catch (error) {
      lastError = error;
    }
    await sleep(50);
  }
  throw lastError ?? new Error(`Timed out waiting for ${url}`);
}

async function waitForExit(child, timeoutMs = 5_000) {
  if (child.exitCode !== null) {
    return child.exitCode;
  }
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      reject(new Error('Timed out waiting for child process exit.'));
    }, timeoutMs);
    child.once('exit', (code, signal) => {
      clearTimeout(timer);
      resolve({ code, signal });
    });
  });
}

async function waitUntil(predicate, timeoutMs = 10_000) {
  const startedAt = Date.now();
  while (Date.now() - startedAt < timeoutMs) {
    if (await predicate()) {
      return;
    }
    await sleep(50);
  }
  throw new Error('Timed out waiting for condition.');
}

async function stopChild(handle) {
  if (handle.child.exitCode !== null) {
    return;
  }
  handle.child.kill('SIGTERM');
  try {
    await waitForExit(handle.child, 5_000);
  } catch {
    handle.child.kill('SIGKILL');
    await waitForExit(handle.child, 2_000).catch(() => {});
  }
}

describe('Week 4 Task 3 process roles and worker group', () => {
  let mongoServer;
  let models;
  let tenants;
  let workflows;
  let httpServer;
  let httpPort;
  let calls;
  let failFirst;
  let tenantA;
  let contextA;

  before(async () => {
    mongoServer = await MongoMemoryServer.create({ instance: { dbName: DB_NAME } });
    const connection = await connectDatabase({
      uri: mongoServer.getUri(DB_NAME),
      dbName: DB_NAME,
    });
    models = connection.models;
    tenants = createTenantRepository(models);
    workflows = createWorkflowRepository(models);

    calls = [];
    failFirst = true;
    httpServer = createServer(async (request, response) => {
      const path = new URL(request.url, 'http://localhost').pathname;
      calls.push({ path, method: request.method });
      if (path === '/retry-once' && failFirst) {
        failFirst = false;
        response.statusCode = 503;
        response.setHeader('content-type', 'application/json');
        response.end(JSON.stringify({ error: 'temporary failure' }));
        return;
      }
      response.statusCode = 200;
      response.setHeader('content-type', 'application/json');
      response.end(JSON.stringify({ ok: true }));
    });
    await new Promise((resolve) => httpServer.listen(0, '127.0.0.1', resolve));
    httpPort = httpServer.address().port;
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
    calls.length = 0;
    failFirst = true;
    await Promise.all([
      models.DeadLetterRecord.deleteMany({}),
      models.ExecutionEvent.deleteMany({}),
      models.NodeExecution.deleteMany({}),
      models.RetryTask.deleteMany({}),
      models.Saga.deleteMany({}),
      models.Workflow.deleteMany({}),
      models.WorkflowExecution.deleteMany({}),
      models.Tenant.deleteMany({}),
      models.ApiKey.deleteMany({}),
    ]);
    tenantA = await tenants.create({ name: 'Worker tenant', slug: 'worker-tenant' });
    contextA = createVerifiedTenantContext(tenantA._id);
  });

  async function seedWaitingRetry() {
    const draft = linearDraft([
      task(
        'task-1',
        'http_request',
        JSON.stringify({
          url: `http://127.0.0.1:${httpPort}/retry-once`,
          method: 'POST',
          retryPolicy: {
            maxAttempts: 2,
            initialDelayMs: 5_000,
            maxDelayMs: 5_000,
            backoffMultiplier: 1,
            jitterRatio: 0,
            maxTotalRetryDurationMs: 20_000,
          },
        }),
      ),
    ]);
    const workflow = await workflows.create(contextA, {
      name: 'Worker retry workflow',
      slug: 'worker-retry-workflow',
      draft,
    });
    const service = createExecutionServiceForModels(models, {
      logger: SILENT_LOGGER,
      envConfig: { autoDriveRetries: false, retryClaimTtlMs: 30_000 },
    });
    const started = await service.startExecution(contextA, {
      workflowId: String(workflow._id),
    });
    assert.equal(started.execution.status, 'WAITING');
    assert.equal(calls.filter((call) => call.path === '/retry-once').length, 1);

    const retry = await models.RetryTask.findOne({
      tenantId: tenantA._id,
      executionId: started.execution.executionId,
    })
      .lean()
      .exec();
    assert.ok(retry);
    assert.equal(retry.status, 'PENDING');
    await models.RetryTask.updateOne(
      { _id: retry._id },
      { $set: { nextAttemptAt: new Date(Date.now() - 100) } },
    );
    return started.execution.executionId;
  }

  it('runs a retry worker that reports health and readiness, claims due work, and stops cleanly', async () => {
    const executionId = await seedWaitingRetry();
    const healthPort = await getFreePort();
    const worker = startChild({
      NODE_ENV: 'production',
      PROCESS_ROLE: 'worker',
      MONGODB_URI: mongoServer.getUri(DB_NAME),
      MONGODB_DB_NAME: DB_NAME,
      WORKER_CONCURRENCY: '2',
      WORKER_HEALTH_PORT: String(healthPort),
      WORKER_HEALTH_HOST: '127.0.0.1',
      RETRY_SCHEDULER_POLL_INTERVAL_MS: '100',
      RETRY_SCHEDULER_BATCH_SIZE: '5',
      // This test uses a local mock HTTP server as the external task target.
      HTTP_TASK_ALLOW_PRIVATE_NETWORK: 'true',
    });

    try {
      const ready = await waitForHttp(
        `http://127.0.0.1:${healthPort}/ready`,
        (status) => status === 200,
      );
      const readyBody = await ready.json();
      assert.equal(readyBody.status, 'ready');
      assert.equal(readyBody.role, 'worker');
      assert.equal(readyBody.database, 'connected');
      assert.equal(readyBody.concurrency, 2);

      const health = await fetch(`http://127.0.0.1:${healthPort}/health`);
      assert.equal(health.status, 200);
      const healthBody = await health.json();
      assert.equal(healthBody.status, 'ok');
      assert.equal(healthBody.role, 'worker');
      assert.ok(healthBody.workerId);

      await waitUntil(async () => {
        const execution = await models.WorkflowExecution.findOne({
          tenantId: tenantA._id,
          executionId,
        })
          .lean()
          .exec();
        return execution?.status === 'COMPLETED';
      });
      assert.equal(calls.filter((call) => call.path === '/retry-once').length, 2);

      const retry = await models.RetryTask.findOne({
        tenantId: tenantA._id,
        executionId,
      })
        .lean()
        .exec();
      assert.equal(retry.status, 'COMPLETED');
      assert.equal(retry.attemptHistory.length, 2);
      assert.equal(
        await models.DeadLetterRecord.countDocuments({ tenantId: tenantA._id, executionId }),
        0,
      );

      worker.child.kill('SIGTERM');
      const exit = await waitForExit(worker.child, 5_000);
      assert.equal(exit.code, 0);
    } catch (error) {
      error.message = `${error.message}\nWorker output:\n${worker.output()}`;
      throw error;
    } finally {
      await stopChild(worker);
    }
  });

  it('runs the API role without starting the retry scheduler', async () => {
    const executionId = await seedWaitingRetry();
    const apiPort = await getFreePort();
    const api = startChild({
      NODE_ENV: 'production',
      PROCESS_ROLE: 'api',
      PORT: String(apiPort),
      API_KEY_PEPPER: TEST_PEPPER,
      EXECUTION_AUTO_DRIVE_RETRIES: 'false',
      MONGODB_URI: mongoServer.getUri(DB_NAME),
      MONGODB_DB_NAME: DB_NAME,
      RETRY_SCHEDULER_POLL_INTERVAL_MS: '100',
      CLIENT_ORIGIN: 'http://localhost:5173',
      TRUST_PROXY_HOPS: '0',
    });

    try {
      const ready = await waitForHttp(
        `http://127.0.0.1:${apiPort}/api/v1/ready`,
        (status) => status === 200,
      );
      assert.equal((await ready.json()).status, 'ready');

      const health = await fetch(`http://127.0.0.1:${apiPort}/api/v1/health`);
      assert.equal(health.status, 200);
      assert.equal((await health.json()).status, 'ok');

      await sleep(400);
      const retry = await models.RetryTask.findOne({
        tenantId: tenantA._id,
        executionId,
      })
        .lean()
        .exec();
      assert.equal(retry.status, 'PENDING');
      assert.equal(calls.filter((call) => call.path === '/retry-once').length, 1);

      api.child.kill('SIGTERM');
      const exit = await waitForExit(api.child, 5_000);
      assert.equal(exit.code, 0);
    } catch (error) {
      error.message = `${error.message}\nAPI output:\n${api.output()}`;
      throw error;
    } finally {
      await stopChild(api);
    }
  });
});
