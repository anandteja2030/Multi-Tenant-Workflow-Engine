import assert from 'node:assert/strict';
import { after, before, beforeEach, describe, it } from 'node:test';
import { MongoMemoryServer } from 'mongodb-memory-server';
import { createApp } from '../../src/app.js';
import { logger } from '../../src/config/logger.js';
import { connectDatabase, disconnectDatabase } from '../../src/db/connection.js';
import { createVerifiedTenantContext } from '../../src/db/tenant-context.js';
import { createApiKeyRepository } from '../../src/modules/identity/api-key.repository.js';
import { createApiKeyService } from '../../src/modules/identity/api-key.service.js';
import { createTenantRepository } from '../../src/modules/tenants/tenant.repository.js';
import { createWorkflowRepository } from '../../src/modules/workflows/workflow.repository.js';

const DB_NAME = 'workflow_engine';
const TEST_PEPPER = 'hardening-test-pepper-value-that-is-long-enough-1234567890';
const HIGH_RATE_LIMITS = Object.freeze({
  ip: { windowMs: 60_000, limit: 2000 },
  tenant: { windowMs: 60_000, limit: 2000 },
});

const validBranchingDraft = () => ({
  nodes: [
    {
      id: 'trigger-1',
      type: 'trigger',
      position: { x: 40, y: 80 },
      data: { label: 'Start', triggerType: 'manual', config: '' },
    },
    {
      id: 'task-1',
      type: 'task',
      position: { x: 280, y: 80 },
      data: { label: 'Send email', action: 'send_email', config: 'to=team' },
    },
    {
      id: 'condition-1',
      type: 'condition',
      position: { x: 520, y: 80 },
      data: { label: 'Big order?', expression: 'order.total > 100' },
    },
    {
      id: 'end-1',
      type: 'end',
      position: { x: 760, y: 20 },
      data: { label: 'Approve', summary: 'done' },
    },
    {
      id: 'end-2',
      type: 'end',
      position: { x: 760, y: 160 },
      data: { label: 'Reject', summary: '' },
    },
  ],
  edges: [
    { id: 'e1', source: 'trigger-1', target: 'task-1', sourceHandle: null, targetHandle: null, label: null },
    { id: 'e2', source: 'task-1', target: 'condition-1', sourceHandle: null, targetHandle: null, label: null },
    { id: 'e3', source: 'condition-1', target: 'end-1', sourceHandle: 'true', targetHandle: null, label: 'True' },
    { id: 'e4', source: 'condition-1', target: 'end-2', sourceHandle: 'false', targetHandle: null, label: 'False' },
  ],
  viewport: { x: 0, y: 0, zoom: 1 },
});

describe('Week 1 hardening integration', () => {
  let mongoServer;
  let models;
  let tenants;
  let workflows;
  let apiKeyRepository;
  let apiKeyService;
  let tenantA;
  let tenantB;
  let contextA;
  let contextB;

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
  });

  after(async () => {
    await disconnectDatabase();
    if (mongoServer) {
      await mongoServer.stop();
    }
  });

  beforeEach(async () => {
    await models.ApiKey.deleteMany({});
    await models.Workflow.deleteMany({});
    await models.Tenant.deleteMany({});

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

  async function issueKey(context, scopes) {
    const result = await apiKeyService.createKey(context, scopes ? { scopes } : {});
    return result.rawKey;
  }

  function authHeaders(rawKey, extra = {}) {
    return { authorization: `Bearer ${rawKey}`, ...extra };
  }

  async function withServer(app, run) {
    const server = await new Promise((resolve) => {
      const instance = app.listen(0, '127.0.0.1', () => resolve(instance));
    });
    const { port } = server.address();
    try {
      await run(`http://127.0.0.1:${port}/api/v1`);
    } finally {
      await new Promise((resolve, reject) =>
        server.close((error) => (error ? reject(error) : resolve())),
      );
    }
  }

  it('verifies all tenant and API-key indexes', async () => {
    const apiKeyIndexes = await models.ApiKey.collection.indexes();
    const uniqueKeyId = apiKeyIndexes.find((index) => index.name === 'uniq_apikey_key_id');
    const tenantListing = apiKeyIndexes.find((index) => index.name === 'apikeys_tenant_created_at');
    assert.deepEqual(uniqueKeyId.key, { keyId: 1 });
    assert.equal(uniqueKeyId.unique, true);
    assert.deepEqual(tenantListing.key, { tenantId: 1, createdAt: -1 });
    assert.equal(Object.keys(tenantListing.key)[0], 'tenantId');

    const tenantIndexes = await models.Tenant.collection.indexes();
    const uniqueSlug = tenantIndexes.find((index) => index.name === 'uniq_tenant_slug');
    assert.deepEqual(uniqueSlug.key, { slug: 1 });
    assert.equal(uniqueSlug.unique, true);

    const workflowIndexes = await models.Workflow.collection.indexes();
    for (const index of workflowIndexes.filter((item) => item.name !== '_id_')) {
      assert.equal(Object.keys(index.key)[0], 'tenantId');
    }
  });

  it('rotates an API key securely and revokes the old key', async () => {
    const managerKey = await issueKey(contextA, ['keys:read', 'keys:write', 'workflows:read']);
    const targetKey = await issueKey(contextA, ['workflows:read']);
    const targetId = targetKey.split('_')[1];
    const managerB = await issueKey(contextB, ['keys:write']);
    const app = makeApp();

    await withServer(app, async (baseUrl) => {
      const invalidBody = await fetch(`${baseUrl}/api-keys/${targetId}/rotate`, {
        method: 'POST',
        headers: authHeaders(managerKey, { 'content-type': 'application/json' }),
        body: JSON.stringify({ scopes: ['workflows:write'] }),
      });
      assert.equal(invalidBody.status, 422);

      const crossTenant = await fetch(`${baseUrl}/api-keys/${targetId}/rotate`, {
        method: 'POST',
        headers: authHeaders(managerB, { 'content-type': 'application/json' }),
        body: '{}',
      });
      assert.equal(crossTenant.status, 404);

      const rotateResponse = await fetch(`${baseUrl}/api-keys/${targetId}/rotate`, {
        method: 'POST',
        headers: authHeaders(managerKey, { 'content-type': 'application/json' }),
        body: '{}',
      });
      assert.equal(rotateResponse.status, 201);
      const rotated = (await rotateResponse.json()).data;
      assert.match(rotated.apiKey, /^wfk_/);
      assert.notEqual(rotated.keyId, targetId);
      assert.notEqual(rotated.apiKey, targetKey);
      assert.deepEqual(rotated.scopes, ['workflows:read']);
      assert.equal(rotated.status, 'active');
      assert.equal(rotated.replacedKey.keyId, targetId);
      assert.equal(rotated.replacedKey.status, 'revoked');
      assert.ok(rotated.replacedKey.revokedAt);

      const oldUse = await fetch(`${baseUrl}/workflows`, { headers: authHeaders(targetKey) });
      assert.equal(oldUse.status, 401);
      assert.equal((await oldUse.json()).error.message, 'Authentication failed.');

      const newUse = await fetch(`${baseUrl}/workflows`, {
        headers: authHeaders(rotated.apiKey),
      });
      assert.equal(newUse.status, 200);

      // Scope set is preserved: the replaced key still cannot write workflows.
      const newKeyWrite = await fetch(`${baseUrl}/workflows`, {
        method: 'POST',
        headers: authHeaders(rotated.apiKey, { 'content-type': 'application/json' }),
        body: JSON.stringify({ name: 'No write scope', slug: 'no-write-scope' }),
      });
      assert.equal(newKeyWrite.status, 403);

      const rotateAgain = await fetch(`${baseUrl}/api-keys/${targetId}/rotate`, {
        method: 'POST',
        headers: authHeaders(managerKey, { 'content-type': 'application/json' }),
        body: '{}',
      });
      assert.equal(rotateAgain.status, 409);
      assert.equal((await rotateAgain.json()).error.code, 'CONFLICT');

      const listResponse = await fetch(`${baseUrl}/api-keys?limit=10&skip=0`, {
        headers: authHeaders(managerKey),
      });
      assert.equal(listResponse.status, 200);
      const listBody = await listResponse.json();
      assert.equal(listBody.data.length, 3);
      assert.deepEqual(listBody.pagination, { limit: 10, skip: 0, total: 3 });
      const serialized = JSON.stringify(listBody);
      assert.equal(serialized.includes(targetKey), false);
      assert.equal(serialized.includes(rotated.apiKey), false);
      assert.equal(serialized.includes('secretHash'), false);

      const invalidListQuery = await fetch(`${baseUrl}/api-keys?limit=0`, {
        headers: authHeaders(managerKey),
      });
      assert.equal(invalidListQuery.status, 422);
    });
  });

  it('completes the Week 1 provision-to-isolation flow end to end', async () => {
    // 1. Provision two tenants and issue their API keys.
    const journeyTenant = await tenants.create({ name: 'Journey Tenant', slug: 'journey-tenant' });
    const otherTenant = await tenants.create({ name: 'Other Tenant', slug: 'other-tenant' });
    const journeyContext = createVerifiedTenantContext(journeyTenant._id);
    const otherContext = createVerifiedTenantContext(otherTenant._id);
    const journeyKey = await issueKey(journeyContext);
    const otherKey = await issueKey(otherContext);
    const app = makeApp();

    await withServer(app, async (baseUrl) => {
      // 2. Authenticate as the journey tenant.
      const createResponse = await fetch(`${baseUrl}/workflows`, {
        method: 'POST',
        headers: authHeaders(journeyKey, { 'content-type': 'application/json' }),
        body: JSON.stringify({
          name: 'Order approval',
          slug: 'order-approval',
          draft: { nodes: [], edges: [], viewport: null },
        }),
      });
      assert.equal(createResponse.status, 201);
      const workflow = (await createResponse.json()).data;
      assert.equal(workflow.draftRevision, 0);

      // 3. Add and configure nodes, connect them, validate, and save the draft.
      const saveResponse = await fetch(`${baseUrl}/workflows/${workflow.id}/draft`, {
        method: 'PUT',
        headers: authHeaders(journeyKey, { 'content-type': 'application/json' }),
        body: JSON.stringify({ draftRevision: 0, draft: validBranchingDraft() }),
      });
      assert.equal(saveResponse.status, 200);
      const saved = await saveResponse.json();
      assert.equal(saved.data.draftRevision, 1);
      assert.deepEqual(saved.validation, { valid: true, issues: [] });
      assert.equal(saved.data.draft.nodes.length, 5);
      assert.equal(saved.data.draft.edges.length, 4);

      // 4. Retrieve the saved draft.
      const getResponse = await fetch(`${baseUrl}/workflows/${workflow.id}`, {
        headers: authHeaders(journeyKey),
      });
      assert.equal(getResponse.status, 200);
      const retrieved = (await getResponse.json()).data;
      assert.equal(retrieved.draft.nodes.find((node) => node.id === 'task-1').data.label, 'Send email');
      assert.equal(retrieved.draftRevision, 1);

      // 5. Confirm another tenant cannot access it.
      const otherGet = await fetch(`${baseUrl}/workflows/${workflow.id}`, {
        headers: authHeaders(otherKey),
      });
      assert.equal(otherGet.status, 404);
      const otherList = await fetch(`${baseUrl}/workflows`, {
        headers: authHeaders(otherKey),
      });
      assert.equal(otherList.status, 200);
      assert.deepEqual((await otherList.json()).data, []);
    });
  });

  it('paginates, filters, and sorts tenant workflows safely', async () => {
    const keyA = await issueKey(contextA, ['workflows:read']);
    await workflows.create(contextA, { name: 'Alpha flow', slug: 'alpha-flow' });
    await workflows.create(contextA, { name: 'Beta flow', slug: 'beta-flow' });
    await workflows.create(contextA, { name: 'Gamma flow', slug: 'gamma-flow' });
    await workflows.create(contextB, { name: 'Beta flow', slug: 'beta-flow' });
    const app = makeApp();

    await withServer(app, async (baseUrl) => {
      const pageOne = await fetch(`${baseUrl}/workflows?limit=2&skip=0&sort=name`, {
        headers: authHeaders(keyA),
      });
      assert.equal(pageOne.status, 200);
      const pageBody = await pageOne.json();
      assert.deepEqual(pageBody.data.map((item) => item.name), ['Alpha flow', 'Beta flow']);
      assert.deepEqual(pageBody.pagination, { limit: 2, skip: 0, total: 3 });

      const pageTwo = await fetch(`${baseUrl}/workflows?limit=2&skip=2&sort=name`, {
        headers: authHeaders(keyA),
      });
      const pageTwoBody = await pageTwo.json();
      assert.deepEqual(pageTwoBody.data.map((item) => item.name), ['Gamma flow']);
      assert.deepEqual(pageTwoBody.pagination, { limit: 2, skip: 2, total: 3 });

      const filtered = await fetch(`${baseUrl}/workflows?q=gamma`, {
        headers: authHeaders(keyA),
      });
      const filteredBody = await filtered.json();
      assert.deepEqual(filteredBody.data.map((item) => item.name), ['Gamma flow']);
      assert.equal(filteredBody.pagination.total, 1);

      // Regex characters are treated as literal text, not a query injection.
      const literal = await fetch(`${baseUrl}/workflows?q=.%2A`, {
        headers: authHeaders(keyA),
      });
      assert.equal((await literal.json()).data.length, 0);

      const badSort = await fetch(`${baseUrl}/workflows?sort=tenantId`, {
        headers: authHeaders(keyA),
      });
      assert.equal(badSort.status, 422);
      const badLimit = await fetch(`${baseUrl}/workflows?limit=0`, {
        headers: authHeaders(keyA),
      });
      assert.equal(badLimit.status, 422);
      const spoofQuery = await fetch(`${baseUrl}/workflows?tenantId=${tenantB._id}`, {
        headers: authHeaders(keyA),
      });
      assert.equal(spoofQuery.status, 403);
      assert.equal((await spoofQuery.json()).error.code, 'TENANT_ISOLATION_VIOLATION');
    });
  });

  it('rejects invalid identifiers safely', async () => {
    const keyA = await issueKey(contextA, ['workflows:read', 'workflows:write', 'keys:read']);
    const app = makeApp();

    await withServer(app, async (baseUrl) => {
      const badWorkflowId = await fetch(`${baseUrl}/workflows/not-an-object-id`, {
        headers: authHeaders(keyA),
      });
      assert.equal(badWorkflowId.status, 422);
      assert.equal((await badWorkflowId.json()).error.code, 'VALIDATION_ERROR');

      const missingWorkflow = await fetch(`${baseUrl}/workflows/${'a'.repeat(24)}`, {
        headers: authHeaders(keyA),
      });
      assert.equal(missingWorkflow.status, 404);
      assert.equal((await missingWorkflow.json()).error.code, 'NOT_FOUND');

      const badKeyId = await fetch(`${baseUrl}/api-keys/not-a-key-id`, {
        headers: authHeaders(keyA),
      });
      assert.equal(badKeyId.status, 422);

      const badDraftId = await fetch(`${baseUrl}/workflows/not-an-id/draft`, {
        method: 'PUT',
        headers: authHeaders(keyA, { 'content-type': 'application/json' }),
        body: JSON.stringify({ draftRevision: 0, draft: validBranchingDraft() }),
      });
      assert.equal(badDraftId.status, 422);
    });
  });

  it('serves readiness, OpenAPI docs, CORS, security headers, and safe error bodies', async () => {
    const keyA = await issueKey(contextA, ['workflows:write']);
    const app = makeApp();

    await withServer(app, async (baseUrl) => {
      const health = await fetch(`${baseUrl}/health`, {
        headers: { origin: 'http://localhost:5173' },
      });
      assert.equal(health.status, 200);
      assert.equal(health.headers.get('access-control-allow-origin'), 'http://localhost:5173');
      assert.equal(health.headers.get('x-powered-by'), null);
      assert.equal(health.headers.get('x-content-type-options'), 'nosniff');
      assert.ok(health.headers.get('content-security-policy'));
      assert.ok(health.headers.get('x-request-id'));

      const ready = await fetch(`${baseUrl}/ready`);
      assert.equal(ready.status, 200);
      const readyBody = await ready.json();
      assert.equal(readyBody.status, 'ready');
      assert.equal(readyBody.database, 'connected');

      const spec = await fetch(`${baseUrl}/openapi.json`);
      assert.equal(spec.status, 200);
      const specBody = await spec.json();
      assert.ok(specBody.paths['/workflows/{workflowId}/draft']);
      assert.ok(specBody.paths['/api-keys/{keyId}/rotate']);
      assert.ok(specBody.components.responses.RateLimited);

      const malformed = await fetch(`${baseUrl}/workflows`, {
        method: 'POST',
        headers: authHeaders(keyA, { 'content-type': 'application/json' }),
        body: '{"name": "broken"',
      });
      assert.equal(malformed.status, 400);
      const malformedBody = await malformed.json();
      assert.equal(malformedBody.error.code, 'INVALID_REQUEST');
      assert.equal(malformedBody.error.message, 'Malformed JSON request body.');

      const oversize = await fetch(`${baseUrl}/workflows`, {
        method: 'POST',
        headers: authHeaders(keyA, { 'content-type': 'application/json' }),
        body: JSON.stringify({ name: 'x'.repeat(300_000) }),
      });
      assert.equal(oversize.status, 413);
      const oversizeBody = await oversize.json();
      assert.equal(oversizeBody.error.code, 'PAYLOAD_TOO_LARGE');

      const unknown = await fetch(`${baseUrl}/does-not-exist`);
      assert.equal(unknown.status, 404);
      const unknownBody = await unknown.json();
      assert.equal(unknownBody.error.code, 'NOT_FOUND');
    });
  });

  it('never logs raw API keys or authorization headers during requests', async () => {
    const rawKey = await issueKey(contextA, ['workflows:read']);
    const app = makeApp();
    const captured = [];
    const originalInfo = logger.info;
    const originalWarn = logger.warn;
    const originalError = logger.error;

    logger.info = (...args) => captured.push(args);
    logger.warn = (...args) => captured.push(args);
    logger.error = (...args) => captured.push(args);

    try {
      await withServer(app, async (baseUrl) => {
        const response = await fetch(`${baseUrl}/workflows`, {
          headers: authHeaders(rawKey),
        });
        assert.equal(response.status, 200);
        await new Promise((resolve) => setTimeout(resolve, 25));
      });
    } finally {
      logger.info = originalInfo;
      logger.warn = originalWarn;
      logger.error = originalError;
    }

    const serializedLogs = JSON.stringify(captured);
    assert.ok(captured.length > 0);
    assert.equal(serializedLogs.includes(rawKey), false);
    assert.equal(serializedLogs.includes('Bearer '), false);
    assert.equal(serializedLogs.includes('authorization'), false);
    assert.equal(serializedLogs.includes('secretHash'), false);
    assert.ok(serializedLogs.includes('/api/v1/workflows'));
    assert.ok(serializedLogs.includes('HTTP request completed'));
  });
});
