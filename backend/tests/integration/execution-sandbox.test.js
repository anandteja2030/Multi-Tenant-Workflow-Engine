import assert from 'node:assert/strict';
import { after, before, beforeEach, describe, it } from 'node:test';
import { MongoMemoryServer } from 'mongodb-memory-server';
import { createApp } from '../../src/app.js';
import { connectDatabase, disconnectDatabase } from '../../src/db/connection.js';
import { createVerifiedTenantContext } from '../../src/db/tenant-context.js';
import { createApiKeyRepository } from '../../src/modules/identity/api-key.repository.js';
import { createApiKeyService } from '../../src/modules/identity/api-key.service.js';
import { createTenantRepository } from '../../src/modules/tenants/tenant.repository.js';
import { createWorkflowRepository } from '../../src/modules/workflows/workflow.repository.js';
import { createServer } from 'node:http';

const DB_NAME = 'workflow_engine';
const TEST_PEPPER = 'sandbox-integration-pepper-value-long-enough-1234567890';
const HIGH_RATE_LIMITS = Object.freeze({ ip: { windowMs: 60_000, limit: 5000 }, tenant: { windowMs: 60_000, limit: 5000 } });
const FULL_SCOPES = ['executions:read', 'executions:write', 'workflows:read', 'workflows:write'];

function sleep(ms) { return new Promise((resolve) => setTimeout(resolve, ms)); }
function trigger(id = 'trigger-1') { return { id, type: 'trigger', position: { x: 0, y: 0 }, data: { label: 'Start', triggerType: 'manual', config: '' } }; }
function task(id, action, config = '', label = id) { return { id, type: 'task', position: { x: 0, y: 0 }, data: { label, action, config } }; }
function end(id = 'end-1', label = 'Done') { return { id, type: 'end', position: { x: 0, y: 0 }, data: { label, summary: '' } }; }
function edge(source, target, id = `e-${source}-${target}`) { return { id, source, target, sourceHandle: null, targetHandle: null, label: null }; }
function linearDraft(taskNodes, endNode = end()) {
  const nodes = [trigger(), ...taskNodes, endNode];
  const edges = [];
  for (let index = 0; index < nodes.length - 1; index += 1) edges.push(edge(nodes[index].id, nodes[index + 1].id));
  return { nodes, edges, viewport: { x: 0, y: 0, zoom: 1 } };
}

describe('Week 3 sandbox integration', () => {
  let mongoServer;
  let models;
  let tenants;
  let workflows;
  let apiKeyService;
  let tenant;
  let context;
  let httpServer;
  let httpBase;

  before(async () => {
    mongoServer = await MongoMemoryServer.create({ instance: { dbName: DB_NAME } });
    const connection = await connectDatabase({ uri: mongoServer.getUri(DB_NAME), dbName: DB_NAME });
    models = connection.models;
    tenants = createTenantRepository(models);
    workflows = createWorkflowRepository(models);
    const apiKeyRepository = createApiKeyRepository(models);
    tenant = await tenants.create({ name: 'Sandbox tenant', slug: 'sandbox-tenant' });
    context = createVerifiedTenantContext(tenant._id);
    apiKeyService = createApiKeyService({ repository: apiKeyRepository, tenantRepository: tenants, pepper: TEST_PEPPER, pepperVersion: 1 });

    httpServer = await new Promise((resolve) => {
      const server = createServer((request, response) => {
        response.statusCode = 200;
        response.setHeader('content-type', 'application/json');
        response.end(JSON.stringify({ ok: true }));
      });
      server.listen(0, '127.0.0.1', () => resolve(server));
    });
    httpBase = `http://127.0.0.1:${httpServer.address().port}`;
  });

  after(async () => {
    httpServer?.closeAllConnections?.();
    if (httpServer) await new Promise((resolve) => httpServer.close(resolve));
    await disconnectDatabase();
    if (mongoServer) await mongoServer.stop();
  });

  beforeEach(async () => {
    await Promise.all([
      models.Workflow.deleteMany({}),
      models.WorkflowExecution.deleteMany({}),
      models.NodeExecution.deleteMany({}),
      models.ExecutionEvent.deleteMany({}),
      models.Saga.deleteMany({}),
    ]);
  });

  async function issueKey() {
    const result = await apiKeyService.createKey(context, { scopes: FULL_SCOPES });
    return result.rawKey;
  }

  async function withServer(run) {
    const app = createApp({ apiKeyConfig: { pepper: TEST_PEPPER, pepperVersion: 1 }, rateLimitConfig: HIGH_RATE_LIMITS });
    const server = await new Promise((resolve) => {
      const instance = app.listen(0, '127.0.0.1', () => resolve(instance));
    });
    const baseUrl = `http://127.0.0.1:${server.address().port}/api/v1`;
    try { await run(baseUrl); } finally {
      server.closeAllConnections?.();
      await new Promise((resolve) => server.close(resolve));
    }
  }

  it('executes a transform script and returns its result', async () => {
    const draft = linearDraft([task('task-1', 'transform_data', JSON.stringify({ script: 'return { total: input.amount + input.tax, label: input.label.toUpperCase() };' }))]);
    const workflow = await workflows.create(context, { name: 'script-flow', slug: 'script-flow', draft });
    const rawKey = await issueKey();
    await withServer(async (baseUrl) => {
      const response = await fetch(`${baseUrl}/executions`, {
        method: 'POST',
        headers: { authorization: `Bearer ${rawKey}`, 'content-type': 'application/json' },
        body: JSON.stringify({ workflowId: String(workflow._id), input: { amount: 10, tax: 2, label: 'order' } }),
      });
      const json = await response.json();
      assert.equal(response.status, 201);
      assert.equal(json.data.status, 'COMPLETED');
      const nodesResponse = await fetch(`${baseUrl}/executions/${json.data.executionId}/nodes`, { headers: { authorization: `Bearer ${rawKey}` } });
      const nodes = (await nodesResponse.json()).data;
      const transformNode = nodes.find((node) => node.nodeId === 'task-1');
      assert.deepEqual(transformNode.output, { transformed: true, result: { total: 12, label: 'ORDER' }, durationMs: transformNode.output.durationMs });
    });
  });

  it('fails a transform script and preserves Saga compensation for earlier steps', async () => {
    const draft = linearDraft([
      task('task-http', 'http_request', JSON.stringify({ url: `${httpBase}/step`, method: 'POST', compensation: { type: 'http_request', url: `${httpBase}/rollback`, method: 'POST' } })),
      task('task-script', 'transform_data', JSON.stringify({ script: 'throw new Error("boom");' })),
    ]);
    const workflow = await workflows.create(context, { name: 'script-fail', slug: 'script-fail', draft });
    const rawKey = await issueKey();
    await withServer(async (baseUrl) => {
      const response = await fetch(`${baseUrl}/executions`, {
        method: 'POST',
        headers: { authorization: `Bearer ${rawKey}`, 'content-type': 'application/json' },
        body: JSON.stringify({ workflowId: String(workflow._id) }),
      });
      const json = await response.json();
      assert.equal(response.status, 201);
      assert.equal(json.data.status, 'COMPENSATED');
      assert.equal(json.data.output.compensation.completedStepIds.includes('task-http'), true);
    });
  });
});