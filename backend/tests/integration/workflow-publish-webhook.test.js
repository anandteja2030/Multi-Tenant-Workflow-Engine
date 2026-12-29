import assert from 'node:assert/strict';
import { after, before, beforeEach, describe, it } from 'node:test';
import { MongoMemoryServer } from 'mongodb-memory-server';
import { createApp } from '../../src/app.js';
import { connectDatabase, disconnectDatabase } from '../../src/db/connection.js';
import { createVerifiedTenantContext } from '../../src/db/tenant-context.js';
import { createApiKeyRepository } from '../../src/modules/identity/api-key.repository.js';
import { createApiKeyService } from '../../src/modules/identity/api-key.service.js';
import { createExecutionServiceForModels } from '../../src/modules/execution/execution.service.js';
import { createTenantRepository } from '../../src/modules/tenants/tenant.repository.js';
import { createScheduleScheduler } from '../../src/modules/workflows/schedule.scheduler.js';

const DB_NAME = 'workflow_engine';
const TEST_PEPPER = 'workflow-publish-http-test-pepper-value-0123456789abcdef';
const HIGH_RATE_LIMITS = Object.freeze({
  ip: { windowMs: 60_000, limit: 2000 },
  tenant: { windowMs: 60_000, limit: 2000 },
});
const ALL_SCOPES = [
  'workflows:read',
  'workflows:write',
  'keys:read',
  'keys:write',
  'executions:read',
  'executions:write',
  'dlq:read',
  'dlq:write',
];

function simpleDraft(triggerData = {}, endLabel = 'Done') {
  return {
    nodes: [
      {
        id: 'trigger-1',
        type: 'trigger',
        position: { x: 40, y: 80 },
        data: { label: 'Start', triggerType: 'manual', config: '', ...triggerData },
      },
      {
        id: 'end-1',
        type: 'end',
        position: { x: 320, y: 80 },
        data: { label: endLabel, summary: '' },
      },
    ],
    edges: [
      {
        id: 'e1',
        source: 'trigger-1',
        target: 'end-1',
        sourceHandle: null,
        targetHandle: null,
        label: null,
      },
    ],
    viewport: { x: 0, y: 0, zoom: 1 },
  };
}

describe('workflow publish, versions, webhooks, schedules, and delete', () => {
  let mongoServer;
  let models;
  let tenants;
  let apiKeyService;
  let executionService;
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
    apiKeyService = createApiKeyService({
      repository: createApiKeyRepository(models),
      tenantRepository: tenants,
      pepper: TEST_PEPPER,
      pepperVersion: 1,
    });
    executionService = createExecutionServiceForModels(models);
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
    await models.WorkflowVersion.deleteMany({});
    await models.WorkflowWebhook.deleteMany({});
    await models.WorkflowExecution.deleteMany({});
    await models.NodeExecution.deleteMany({});
    await models.ExecutionEvent.deleteMany({});
    await models.Saga.deleteMany({});
    await models.Tenant.deleteMany({});

    tenantA = await tenants.create({ name: 'Tenant A', slug: 'tenant-a' });
    tenantB = await tenants.create({ name: 'Tenant B', slug: 'tenant-b' });
    contextA = createVerifiedTenantContext(tenantA._id);
    contextB = createVerifiedTenantContext(tenantB._id);
    keyA = (await apiKeyService.createKey(contextA, { scopes: ALL_SCOPES })).rawKey;
    keyB = (await apiKeyService.createKey(contextB, { scopes: ALL_SCOPES })).rawKey;
  });

  function makeApp() {
    return createApp({
      apiKeyConfig: { pepper: TEST_PEPPER, pepperVersion: 1 },
      rateLimitConfig: HIGH_RATE_LIMITS,
    });
  }

  function authHeaders(rawKey) {
    return { authorization: `Bearer ${rawKey}`, 'content-type': 'application/json' };
  }

  async function withServer(run) {
    const app = makeApp();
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

  async function createWorkflow(baseUrl, key, { name, slug, draft }) {
    const response = await fetch(`${baseUrl}/workflows`, {
      method: 'POST',
      headers: authHeaders(key),
      body: JSON.stringify({ name, slug, draft }),
    });
    assert.equal(response.status, 201);
    return (await response.json()).data;
  }

  async function publish(baseUrl, key, workflowId) {
    return fetch(`${baseUrl}/workflows/${workflowId}/publish`, {
      method: 'POST',
      headers: authHeaders(key),
      body: '{}',
    });
  }

  it('publishes immutable versions and starts runs from a chosen version', async () => {
    await withServer(async (baseUrl) => {
      const workflow = await createWorkflow(baseUrl, keyA, {
        name: 'Versioned flow',
        slug: 'versioned-flow',
        draft: simpleDraft({}, 'First end'),
      });

      const publishV1 = await publish(baseUrl, keyA, workflow.id);
      assert.equal(publishV1.status, 201);
      const v1Body = await publishV1.json();
      assert.equal(v1Body.data.version.version, 1);
      assert.equal(v1Body.data.version.triggerType, 'manual');
      assert.equal(v1Body.data.workflow.latestVersion, 1);
      assert.equal(v1Body.data.webhook.token, null);

      const save = await fetch(`${baseUrl}/workflows/${workflow.id}/draft`, {
        method: 'PUT',
        headers: authHeaders(keyA),
        body: JSON.stringify({ draftRevision: 0, draft: simpleDraft({}, 'Second end') }),
      });
      assert.equal(save.status, 200);

      const publishV2 = await publish(baseUrl, keyA, workflow.id);
      assert.equal(publishV2.status, 201);
      const v2Body = await publishV2.json();
      assert.equal(v2Body.data.version.version, 2);
      assert.equal(v2Body.data.workflow.latestVersion, 2);

      const versionsResponse = await fetch(`${baseUrl}/workflows/${workflow.id}/versions`, {
        headers: { authorization: `Bearer ${keyA}` },
      });
      assert.equal(versionsResponse.status, 200);
      const versionsBody = await versionsResponse.json();
      assert.deepEqual(
        versionsBody.data.map((item) => item.version),
        [2, 1],
      );
      assert.equal(
        versionsBody.data.find((item) => item.version === 1).draft.nodes[1].data.label,
        'First end',
      );

      const versionOneResponse = await fetch(
        `${baseUrl}/workflows/${workflow.id}/versions/1`,
        { headers: { authorization: `Bearer ${keyA}` } },
      );
      assert.equal(versionOneResponse.status, 200);
      assert.equal((await versionOneResponse.json()).data.version, 1);

      // Version 1 keeps its original end label even after later draft edits.
      const runV1 = await fetch(`${baseUrl}/executions`, {
        method: 'POST',
        headers: authHeaders(keyA),
        body: JSON.stringify({ workflowId: workflow.id, workflowVersion: 1 }),
      });
      assert.equal(runV1.status, 201);
      const runV1Body = await runV1.json();
      assert.equal(runV1Body.data.workflowVersion, 'v1');
      assert.equal(runV1Body.data.status, 'COMPLETED');

      const runDraft = await fetch(`${baseUrl}/executions`, {
        method: 'POST',
        headers: authHeaders(keyA),
        body: JSON.stringify({ workflowId: workflow.id }),
      });
      assert.equal(runDraft.status, 201);
      assert.equal((await runDraft.json()).data.workflowVersion, 'draft:1');

      const missingVersion = await fetch(`${baseUrl}/executions`, {
        method: 'POST',
        headers: authHeaders(keyA),
        body: JSON.stringify({ workflowId: workflow.id, workflowVersion: 99 }),
      });
      assert.equal(missingVersion.status, 404);
    });
  });

  it('rejects incomplete drafts and invalid schedules on publish', async () => {
    await withServer(async (baseUrl) => {
      const incomplete = await createWorkflow(baseUrl, keyA, {
        name: 'Incomplete flow',
        slug: 'incomplete-flow',
      });

      const incompletePublish = await publish(baseUrl, keyA, incomplete.id);
      assert.equal(incompletePublish.status, 422);
      const incompleteBody = await incompletePublish.json();
      assert.equal(incompleteBody.error.code, 'VALIDATION_ERROR');
      assert.ok(incompleteBody.error.details.some((issue) => issue.code === 'INVALID_TRIGGER_COUNT'));

      const schedule = await createWorkflow(baseUrl, keyA, {
        name: 'Scheduled flow',
        slug: 'scheduled-flow',
        draft: simpleDraft({ triggerType: 'schedule', config: 'every 3s' }),
      });

      const badScheduleEvidence = await publish(baseUrl, keyA, schedule.id);
      assert.equal(badScheduleEvidence.status, 422);
      const badScheduleBody = await badScheduleEvidence.json();
      assert.ok(
        badScheduleBody.error.details.some((issue) => issue.code === 'INVALID_SCHEDULE_CONFIG'),
      );

      const save = await fetch(`${baseUrl}/workflows/${schedule.id}/draft`, {
        method: 'PUT',
        headers: authHeaders(keyA),
        body: JSON.stringify({
          draftRevision: 0,
          draft: simpleDraft({ triggerType: 'schedule', config: 'every 10s' }),
        }),
      });
      assert.equal(save.status, 200);

      const goodPublish = await publish(baseUrl, keyA, schedule.id);
      assert.equal(goodPublish.status, 201);
      const goodBody = await goodPublish.json();
      assert.equal(goodBody.data.version.scheduleConfig, 'every 10s');
      assert.equal(goodBody.data.version.scheduleIntervalMs, 10_000);
      assert.equal(goodBody.data.workflow.scheduleIntervalMs, 10_000);
      assert.ok(new Date(goodBody.data.workflow.nextRunAt).getTime() > Date.now());
    });
  });

  it('runs webhook workflows from a secret URL and rotates the token', async () => {
    await withServer(async (baseUrl) => {
      const workflow = await createWorkflow(baseUrl, keyA, {
        name: 'Webhook flow',
        slug: 'webhook-flow',
        draft: simpleDraft({ triggerType: 'webhook' }),
      });

      const firstPublish = await publish(baseUrl, keyA, workflow.id);
      assert.equal(firstPublish.status, 201);
      const firstBody = await firstPublish.json();
      const token = firstBody.data.webhook.token;
      assert.match(token, /^[a-f0-9]{64}$/);
      assert.equal(firstBody.data.webhook.created, true);
      assert.equal(firstBody.data.webhook.path, `/api/v1/webhooks/${token}`);

      // A second publish reuses the stored token and does not show it again.
      const secondPublish = await publish(baseUrl, keyA, workflow.id);
      const secondBody = await secondPublish.json();
      assert.equal(secondBody.data.webhook.token, null);
      assert.equal(secondBody.data.webhook.created, false);

      const stored = await models.Workflow.findById(workflow.id).lean().exec();
      assert.notEqual(stored.webhookTokenHash, token);
      assert.equal(stored.webhookTokenHash.length, 64);

      const dispatch = await fetch(`${baseUrl}/webhooks/${token}`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ orderId: 'A-100' }),
      });
      assert.equal(dispatch.status, 201);
      const dispatchBody = await dispatch.json();
      assert.equal(dispatchBody.data.workflowVersion, 'v2');
      assert.equal(dispatchBody.data.status, 'COMPLETED');
      assert.deepEqual(dispatchBody.data.input, { orderId: 'A-100' });

      const unknown = await fetch(`${baseUrl}/webhooks/${'0'.repeat(64)}`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: '{}',
      });
      assert.equal(unknown.status, 404);

      const badBody = await fetch(`${baseUrl}/webhooks/${token}`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: '[1,2]',
      });
      assert.equal(badBody.status, 422);

      const rotate = await fetch(`${baseUrl}/workflows/${workflow.id}/webhook-token/rotate`, {
        method: 'POST',
        headers: authHeaders(keyA),
        body: '{}',
      });
      assert.equal(rotate.status, 201);
      const newToken = (await rotate.json()).data.webhook.token;
      assert.notEqual(newToken, token);

      const oldTokenDispatch = await fetch(`${baseUrl}/webhooks/${token}`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: '{}',
      });
      assert.equal(oldTokenDispatch.status, 404);

      const newTokenDispatch = await fetch(`${baseUrl}/webhooks/${newToken}`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: '{}',
      });
      assert.equal(newTokenDispatch.status, 201);
    });
  });

  it('deletes a workflow with its versions and webhooks and keeps tenants isolated', async () => {
    await withServer(async (baseUrl) => {
      const workflow = await createWorkflow(baseUrl, keyA, {
        name: 'Delete me',
        slug: 'delete-me',
        draft: simpleDraft({ triggerType: 'webhook' }),
      });
      const publishResponse = await publish(baseUrl, keyA, workflow.id);
      const token = (await publishResponse.json()).data.webhook.token;

      const foreignPublish = await publish(baseUrl, keyB, workflow.id);
      assert.equal(foreignPublish.status, 404);
      const foreignDelete = await fetch(`${baseUrl}/workflows/${workflow.id}`, {
        method: 'DELETE',
        headers: authHeaders(keyB),
      });
      assert.equal(foreignDelete.status, 404);

      const deleted = await fetch(`${baseUrl}/workflows/${workflow.id}`, {
        method: 'DELETE',
        headers: authHeaders(keyA),
      });
      assert.equal(deleted.status, 200);
      assert.deepEqual((await deleted.json()).data, { id: workflow.id, deleted: true });

      const getAfterDelete = await fetch(`${baseUrl}/workflows/${workflow.id}`, {
        headers: { authorization: `Bearer ${keyA}` },
      });
      assert.equal(getAfterDelete.status, 404);

      assert.equal(await models.WorkflowVersion.countDocuments({ workflowId: workflow.id }), 0);
      assert.equal(await models.WorkflowWebhook.countDocuments({ workflowId: workflow.id }), 0);

      const webhookAfterDelete = await fetch(`${baseUrl}/webhooks/${token}`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: '{}',
      });
      assert.equal(webhookAfterDelete.status, 404);
    });
  });

  it('runs a due schedule once per slot through the schedule runner', async () => {
    await withServer(async (baseUrl) => {
      const workflow = await createWorkflow(baseUrl, keyA, {
        name: 'Interval flow',
        slug: 'interval-flow',
        draft: simpleDraft({ triggerType: 'schedule', config: 'every 10s' }),
      });
      const publishResponse = await publish(baseUrl, keyA, workflow.id);
      assert.equal(publishResponse.status, 201);

      await models.Workflow.updateOne(
        { _id: workflow.id },
        { $set: { nextRunAt: new Date(Date.now() - 1_000) } },
      ).exec();

      const scheduler = createScheduleScheduler({
        models,
        getExecutionService: () => executionService,
      });
      const firstTick = await scheduler.runOnce();
      assert.equal(firstTick.length, 1);
      assert.equal(firstTick[0].workflowId, workflow.id);
      assert.equal(firstTick[0].status, 'COMPLETED');

      const secondTick = await scheduler.runOnce();
      assert.deepEqual(secondTick, []);

      const executions = await models.WorkflowExecution.find({ workflowId: workflow.id })
        .lean()
        .exec();
      assert.equal(executions.length, 1);
      assert.equal(executions[0].workflowVersion, 'v1');
      assert.equal(executions[0].input.trigger.type, 'schedule');
    });
  });
});
