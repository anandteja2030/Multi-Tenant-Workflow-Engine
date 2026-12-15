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
import { createWorkflowService } from '../../src/modules/workflows/workflow.service.js';
import {
  ConflictError,
  NotFoundError,
  TenantIsolationError,
  ValidationError,
} from '../../src/shared/errors/index.js';

const DB_NAME = 'workflow_engine';

const validDraft = () => ({
  nodes: [
    {
      id: 'trigger-1',
      type: 'trigger',
      position: { x: 40, y: 80 },
      data: { label: 'Start', triggerType: 'manual', config: '' },
    },
    {
      id: 'condition-1',
      type: 'condition',
      position: { x: 300, y: 80 },
      data: { label: 'Big order?', expression: 'order.total > 100' },
    },
    {
      id: 'task-1',
      type: 'task',
      position: { x: 560, y: 20 },
      data: { label: 'Send email', action: 'send_email', config: '' },
    },
    {
      id: 'end-1',
      type: 'end',
      position: { x: 820, y: 80 },
      data: { label: 'Done', summary: '' },
    },
  ],
  edges: [
    { id: 'e1', source: 'trigger-1', target: 'condition-1', sourceHandle: null, targetHandle: null, label: null },
    { id: 'e2', source: 'condition-1', target: 'task-1', sourceHandle: 'true', targetHandle: null, label: 'True' },
    { id: 'e3', source: 'condition-1', target: 'end-1', sourceHandle: 'false', targetHandle: null, label: 'False' },
    { id: 'e4', source: 'task-1', target: 'end-1', sourceHandle: null, targetHandle: null, label: null },
  ],
  viewport: { x: 0, y: 0, zoom: 1 },
});

describe('tenant-isolated workflow draft saving', () => {
  let mongoServer;
  let models;
  let tenants;
  let workflows;
  let service;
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
    service = createWorkflowService({ repository: workflows });
  });

  after(async () => {
    await disconnectDatabase();
    if (mongoServer) {
      await mongoServer.stop();
    }
  });

  beforeEach(async () => {
    await models.Workflow.deleteMany({});
    await models.Tenant.deleteMany({});

    tenantA = await tenants.create({ name: 'Tenant A', slug: 'tenant-a' });
    tenantB = await tenants.create({ name: 'Tenant B', slug: 'tenant-b' });
    contextA = createVerifiedTenantContext(tenantA._id);
    contextB = createVerifiedTenantContext(tenantB._id);
  });

  it('creates and saves a valid draft with the verified tenant context', async () => {
    const created = await service.createWorkflow(contextA, {
      name: 'Order approval',
      slug: 'order-approval',
      draft: validDraft(),
    });

    assert.equal(String(created.tenantId), String(tenantA._id));
    assert.equal(created.draftRevision, 0);
    assert.equal(created.draft.nodes.length, 4);
    assert.equal(created.draft.edges.length, 4);

    const updated = await service.saveDraft(contextA, created._id, {
      draftRevision: 0,
      draft: {
        ...validDraft(),
        nodes: validDraft().nodes.map((node) =>
          node.id === 'end-1' ? { ...node, data: { ...node.data, label: 'Finished' } } : node,
        ),
      },
    });

    assert.equal(updated.workflow.draftRevision, 1);
    assert.equal(
      updated.workflow.draft.nodes.find((node) => node.id === 'end-1').data.label,
      'Finished',
    );
    assert.deepEqual(updated.validation, { valid: true, issues: [] });
  });

  it('rejects invalid drafts before any write and reports issues', async () => {
    const invalidDraft = validDraft();
    invalidDraft.edges.push({
      id: 'e-cycle',
      source: 'end-1',
      target: 'condition-1',
      sourceHandle: null,
      targetHandle: null,
      label: null,
    });

    await assert.rejects(
      () =>
        service.createWorkflow(contextA, {
          name: 'Invalid flow',
          slug: 'invalid-flow',
          draft: invalidDraft,
        }),
      (error) => {
        assert.ok(error instanceof ValidationError);
        assert.equal(error.status, 422);
        assert.ok(error.details.some((issue) => issue.code === 'CYCLE_DETECTED'));
        return true;
      },
    );

    assert.equal(await models.Workflow.countDocuments({}), 0);
  });

  it('rejects node configuration errors on save', async () => {
    const created = await service.createWorkflow(contextA, {
      name: 'Config check',
      slug: 'config-check',
    });

    const broken = validDraft();
    broken.nodes = broken.nodes.map((node) =>
      node.id === 'task-1' ? { ...node, data: { label: 'Send email', action: '', config: '' } } : node,
    );

    await assert.rejects(
      () =>
        service.saveDraft(contextA, created._id, {
          draftRevision: 0,
          draft: broken,
        }),
      (error) =>
        error instanceof ValidationError &&
        error.details.some(
          (issue) =>
            issue.code === 'INVALID_NODE_CONFIGURATION' && issue.nodeIds.includes('task-1'),
        ),
    );

    const unchanged = await workflows.findById(contextA, created._id);
    assert.equal(unchanged.draftRevision, 0);
    assert.deepEqual(unchanged.draft.nodes, []);
  });

  it('rejects a stale draft revision with a conflict error', async () => {
    const created = await service.createWorkflow(contextA, {
      name: 'Revision check',
      slug: 'revision-check',
      draft: validDraft(),
    });

    await service.saveDraft(contextA, created._id, {
      draftRevision: 0,
      draft: validDraft(),
    });

    await assert.rejects(
      () =>
        service.saveDraft(contextA, created._id, {
          draftRevision: 0,
          draft: validDraft(),
        }),
      (error) => error instanceof ConflictError && error.status === 409,
    );

    const current = await workflows.findById(contextA, created._id);
    assert.equal(current.draftRevision, 1);
  });

  it('keeps drafts tenant-isolated', async () => {
    const workflowA = await service.createWorkflow(contextA, {
      name: 'Tenant A flow',
      slug: 'tenant-a-flow',
      draft: validDraft(),
    });
    const workflowB = await service.createWorkflow(contextB, {
      name: 'Tenant B flow',
      slug: 'tenant-b-flow',
      draft: validDraft(),
    });

    await assert.rejects(
      () =>
        service.saveDraft(contextB, workflowA._id, {
          draftRevision: 0,
          draft: validDraft(),
        }),
      (error) => error instanceof NotFoundError && error.status === 404,
    );

    const untouchedA = await workflows.findById(contextA, workflowA._id);
    assert.equal(untouchedA.draftRevision, 0);
    assert.equal(untouchedA.name, 'Tenant A flow');

    const listedA = await service.listWorkflows(contextA);
    assert.deepEqual(listedA.map((workflow) => workflow.id ?? workflow._id.toString()), [
      String(workflowA._id),
    ]);

    await assert.rejects(
      () => service.getWorkflow(contextA, workflowB._id),
      (error) => error instanceof NotFoundError,
    );
  });

  it('rejects client-supplied tenantId and forged contexts', async () => {
    await assert.rejects(
      () =>
        service.createWorkflow(
          { tenantId: String(tenantA._id) },
          { name: 'Forged', slug: 'forged' },
        ),
      (error) => error.code === 'TENANT_CONTEXT_REQUIRED' && error.status === 500,
    );

    await assert.rejects(
      () =>
        service.createWorkflow(contextA, {
          tenantId: String(tenantB._id),
          name: 'Forged tenant',
          slug: 'forged-tenant',
        }),
      (error) => error instanceof ValidationError && error.status === 422,
    );

    const created = await service.createWorkflow(contextA, {
      name: 'Owned by A',
      slug: 'owned-by-a',
    });

    await assert.rejects(
      () =>
        service.saveDraft(contextA, created._id, {
          draftRevision: 0,
          draft: { ...validDraft(), tenantId: String(tenantB._id) },
        }),
      (error) => error instanceof ValidationError || error instanceof TenantIsolationError,
    );
  });
});

describe('workflow draft HTTP routes', () => {
  const TEST_PEPPER = 'workflow-draft-http-test-pepper-value-0123456789abcdef';
  const HIGH_RATE_LIMITS = Object.freeze({
    ip: { windowMs: 60_000, limit: 1000 },
    tenant: { windowMs: 60_000, limit: 1000 },
  });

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
  let keyA;
  let keyB;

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
    keyA = (await apiKeyService.createKey(contextA, {})).rawKey;
    keyB = (await apiKeyService.createKey(contextB, {})).rawKey;
  });

  function makeApp() {
    return createApp({
      apiKeyConfig: { pepper: TEST_PEPPER, pepperVersion: 1 },
      rateLimitConfig: HIGH_RATE_LIMITS,
    });
  }

  function authHeaders(rawKey, extra = {}) {
    return { authorization: `Bearer ${rawKey}`, ...extra };
  }

  async function withServer(app, run) {
    const server = await new Promise((resolve) => {
      const instance = app.listen(0, '127.0.0.1', () => resolve(instance));
    });
    const { port } = server.address();
    const baseUrl = `http://127.0.0.1:${port}/api/v1`;

    try {
      await run(baseUrl);
    } finally {
      await new Promise((resolve, reject) =>
        server.close((error) => (error ? reject(error) : resolve())),
      );
    }
  }

  it('rejects workflow routes when the API key is missing', async () => {
    const app = makeApp();

    await withServer(app, async (baseUrl) => {
      const response = await fetch(`${baseUrl}/workflows`);
      assert.equal(response.status, 401);
      const body = await response.json();
      assert.equal(body.error.code, 'UNAUTHENTICATED');
      assert.equal(body.error.message, 'Authentication failed.');
    });
  });

  it('creates and saves drafts only for the verified tenant and rejects X-Tenant-Id spoofing', async () => {
    const app = makeApp();

    await withServer(app, async (baseUrl) => {
      const createResponse = await fetch(`${baseUrl}/workflows`, {
        method: 'POST',
        headers: authHeaders(keyA, { 'content-type': 'application/json' }),
        body: JSON.stringify({
          name: 'HTTP draft',
          slug: 'http-draft',
          draft: validDraft(),
        }),
      });
      assert.equal(createResponse.status, 201);
      const createdBody = await createResponse.json();
      const workflowId = createdBody.data.id;
      assert.equal(createdBody.data.draftRevision, 0);

      const stored = await models.Workflow.findById(workflowId).lean().exec();
      assert.equal(String(stored.tenantId), String(tenantA._id));

      // A mismatched X-Tenant-Id header is rejected and creates nothing.
      const spoofCreate = await fetch(`${baseUrl}/workflows`, {
        method: 'POST',
        headers: authHeaders(keyA, {
          'content-type': 'application/json',
          'x-tenant-id': String(tenantB._id),
        }),
        body: JSON.stringify({ name: 'Spoofed', slug: 'spoofed', draft: validDraft() }),
      });
      assert.equal(spoofCreate.status, 403);
      assert.equal((await spoofCreate.json()).error.code, 'TENANT_ISOLATION_VIOLATION');
      assert.equal(await models.Workflow.countDocuments({}), 1);

      // A mismatched X-Tenant-Id header cannot save a draft either.
      const spoofSave = await fetch(`${baseUrl}/workflows/${workflowId}/draft`, {
        method: 'PUT',
        headers: authHeaders(keyA, {
          'content-type': 'application/json',
          'x-tenant-id': String(tenantB._id),
        }),
        body: JSON.stringify({ draftRevision: 0, draft: validDraft() }),
      });
      assert.equal(spoofSave.status, 403);
      const stillUnchanged = await workflows.findById(contextA, workflowId);
      assert.equal(stillUnchanged.draftRevision, 0);

      const saveResponse = await fetch(`${baseUrl}/workflows/${workflowId}/draft`, {
        method: 'PUT',
        headers: authHeaders(keyA, {
          'content-type': 'application/json',
          'x-tenant-id': String(tenantA._id),
        }),
        body: JSON.stringify({
          draftRevision: 0,
          draft: validDraft(),
        }),
      });
      assert.equal(saveResponse.status, 200);
      const savedBody = await saveResponse.json();
      assert.equal(savedBody.data.draftRevision, 1);
      assert.deepEqual(savedBody.validation, { valid: true, issues: [] });

      const staleResponse = await fetch(`${baseUrl}/workflows/${workflowId}/draft`, {
        method: 'PUT',
        headers: authHeaders(keyA, { 'content-type': 'application/json' }),
        body: JSON.stringify({ draftRevision: 0, draft: validDraft() }),
      });
      assert.equal(staleResponse.status, 409);

      const invalidResponse = await fetch(`${baseUrl}/workflows/${workflowId}/draft`, {
        method: 'PUT',
        headers: authHeaders(keyA, { 'content-type': 'application/json' }),
        body: JSON.stringify({
          draftRevision: 1,
          draft: {
            nodes: validDraft().nodes,
            edges: [
              ...validDraft().edges,
              {
                id: 'e-loop',
                source: 'end-1',
                target: 'condition-1',
                sourceHandle: null,
                targetHandle: null,
              },
            ],
          },
        }),
      });
      assert.equal(invalidResponse.status, 422);
      const invalidBody = await invalidResponse.json();
      assert.equal(invalidBody.error.code, 'VALIDATION_ERROR');
      assert.ok(invalidBody.error.details.some((issue) => issue.code === 'CYCLE_DETECTED'));
    });
  });

  it('returns 404 when tenant A requests tenant B draft', async () => {
    const workflowB = await workflows.create(contextB, {
      name: 'Tenant B flow',
      slug: 'tenant-b-flow',
      draft: validDraft(),
    });

    const app = makeApp();

    await withServer(app, async (baseUrl) => {
      const getResponse = await fetch(`${baseUrl}/workflows/${workflowB._id}`, {
        headers: authHeaders(keyA),
      });
      assert.equal(getResponse.status, 404);

      const saveResponse = await fetch(`${baseUrl}/workflows/${workflowB._id}/draft`, {
        method: 'PUT',
        headers: authHeaders(keyA, { 'content-type': 'application/json' }),
        body: JSON.stringify({ draftRevision: 0, draft: validDraft() }),
      });
      assert.equal(saveResponse.status, 404);

      const getAsB = await fetch(`${baseUrl}/workflows/${workflowB._id}`, {
        headers: authHeaders(keyB),
      });
      assert.equal(getAsB.status, 200);
    });

    const unchangedB = await workflows.findById(contextB, workflowB._id);
    assert.equal(unchangedB.draftRevision, 0);
  });
});
