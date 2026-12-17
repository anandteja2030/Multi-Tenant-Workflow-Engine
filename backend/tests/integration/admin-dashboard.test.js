import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { after, before, beforeEach, describe, it } from 'node:test';
import { MongoMemoryServer } from 'mongodb-memory-server';
import { ObjectId } from 'mongoose';
import { createApp } from '../../src/app.js';
import { connectDatabase, disconnectDatabase } from '../../src/db/connection.js';
import { createVerifiedTenantContext } from '../../src/db/tenant-context.js';
import { createApiKeyRepository } from '../../src/modules/identity/api-key.repository.js';
import { createApiKeyService } from '../../src/modules/identity/api-key.service.js';
import { createTenantRepository } from '../../src/modules/tenants/tenant.repository.js';
import { createWorkflowRepository } from '../../src/modules/workflows/workflow.repository.js';
import { startOfUtcDay } from '../../src/modules/admin/admin.schema.js';
import { ROLES } from '../../src/modules/admin/rbac.js';
import { DEFAULT_TENANT_QUOTA } from '../../src/modules/tenants/tenant.quota.js';

const DB_NAME = 'workflow_engine';
const TEST_PEPPER = 'admin-dashboard-integration-pepper-value-long-enough-1234567890';
const HIGH_RATE_LIMITS = Object.freeze({
  ip: { windowMs: 60_000, limit: 5000 },
  tenant: { windowMs: 60_000, limit: 5000 },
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
const DAY_MS = 24 * 60 * 60 * 1000;
const SNAPSHOT_HASH = 'a'.repeat(64);

function emptyDraft() {
  return { nodes: [], edges: [], viewport: null };
}

function retryPolicySnapshot() {
  return {
    maxAttempts: 3,
    initialDelayMs: 10,
    maxDelayMs: 100,
    backoffMultiplier: 2,
    jitterRatio: 0,
    maxTotalRetryDurationMs: 5000,
    retryableStatusCodes: [408, 425, 429, 500, 502, 503, 504],
    retryableNetworkErrorCategories: ['CONNECTION_RESET'],
    nonRetryableCategories: ['PERMANENT_CLIENT_ERROR'],
  };
}

function attempt(overrides = {}) {
  return {
    attempt: 1,
    status: 'FAILED',
    failureCategory: 'RETRYABLE_HTTP_STATUS',
    error: { code: 'HTTP_TASK_FAILED', message: 'HTTP task failed with status 503.', statusCode: 503 },
    startedAt: new Date(),
    completedAt: new Date(),
    durationMs: 10,
    ...overrides,
  };
}

describe('Week 4 administrative dashboard analytics integration', () => {
  let mongoServer;
  let models;
  let tenants;
  let workflows;
  let apiKeyService;
  let tenantA;
  let tenantB;
  let contextA;
  let contextB;
  let workflowA1;
  let workflowA2;
  let workflowB1;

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
  });

  after(async () => {
    await disconnectDatabase();
    if (mongoServer) await mongoServer.stop();
  });

  beforeEach(async () => {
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

    tenantA = await tenants.create({ name: 'Tenant A', slug: 'tenant-a' });
    tenantB = await tenants.create({ name: 'Tenant B', slug: 'tenant-b' });
    contextA = createVerifiedTenantContext(tenantA._id);
    contextB = createVerifiedTenantContext(tenantB._id);
    workflowA1 = await workflows.create(contextA, {
      name: 'Alpha flow',
      slug: 'alpha-flow',
      draft: emptyDraft(),
    });
    workflowA2 = await workflows.create(contextA, {
      name: 'Beta flow',
      slug: 'beta-flow',
      draft: emptyDraft(),
    });
    workflowB1 = await workflows.create(contextB, {
      name: 'Gamma flow',
      slug: 'gamma-flow',
      draft: emptyDraft(),
    });
  });

  function makeApp() {
    return createApp({
      apiKeyConfig: { pepper: TEST_PEPPER, pepperVersion: 1 },
      rateLimitConfig: HIGH_RATE_LIMITS,
      executionConfig: { autoDriveRetries: true },
    });
  }

  async function issueKey(context, role, scopes = ALL_SCOPES) {
    const result = await apiKeyService.createKey(
      context,
      { scopes },
      role ? { role } : {},
    );
    return result;
  }

  function authHeaders(rawKey, extra = {}) {
    return { authorization: `Bearer ${rawKey}`, ...extra };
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

  async function seedExecution({
    tenantId,
    executionId = randomUUID(),
    workflowId,
    status,
    createdAt,
    startedAt,
    completedAt,
    error = null,
    input = null,
    output = null,
  }) {
    const created = new Date(createdAt);
    const active = ['PENDING', 'RUNNING', 'WAITING', 'COMPENSATING'].includes(status);
    const doc = {
      tenantId,
      executionId,
      workflowId,
      workflowRevision: 0,
      workflowVersion: 'draft:0',
      workflowSnapshotHash: SNAPSHOT_HASH,
      workflowSnapshot: { nodes: [], edges: [] },
      status,
      input,
      output,
      error,
      progress: { totalNodes: 0, completedNodes: 0, skippedNodes: 0, failedNodes: 0, percent: 0 },
      retry: { totalRetries: 0 },
      startedAt: startedAt ? new Date(startedAt) : null,
      completedAt: completedAt ? new Date(completedAt) : null,
      createdAt: created,
      updatedAt: completedAt ? new Date(completedAt) : created,
      ...(active ? { activeLock: new ObjectId() } : {}),
    };
    await models.WorkflowExecution.collection.insertOne(doc);
    return executionId;
  }

  async function seedNode({
    tenantId,
    executionId,
    workflowId,
    nodeId = 'task-1',
    action = 'http_request',
    status = 'FAILED',
    startedAt,
    completedAt,
    retryCount = 0,
    createdAt = startedAt,
    error = null,
  }) {
    await models.NodeExecution.collection.insertOne({
      tenantId,
      executionId,
      workflowId,
      nodeId,
      nodeType: 'task',
      action,
      label: nodeId,
      order: 0,
      status,
      startedAt: startedAt ? new Date(startedAt) : null,
      completedAt: completedAt ? new Date(completedAt) : null,
      output: null,
      error,
      retryCount,
      skipReason: null,
      createdAt: new Date(createdAt),
      updatedAt: new Date(completedAt ?? createdAt),
    });
  }

  async function seedRetryTask({
    tenantId,
    executionId = randomUUID(),
    workflowId,
    nodeId = 'task-1',
    status = 'EXHAUSTED',
    createdAt,
    lastAttemptAt,
    nextAttemptAt,
    attemptHistory,
  }) {
    const created = new Date(createdAt ?? lastAttemptAt);
    const last = new Date(lastAttemptAt ?? created);
    const next = new Date(nextAttemptAt ?? last.getTime() + 500);
    await models.RetryTask.collection.insertOne({
      tenantId,
      retryId: randomUUID(),
      executionId,
      workflowId,
      nodeId,
      attemptNumber: 3,
      maxAttempts: 3,
      firstFailedAt: created,
      nextAttemptAt: next,
      lastAttemptAt: last,
      retryPolicy: retryPolicySnapshot(),
      failureCategory: 'RETRYABLE_HTTP_STATUS',
      error: { code: 'HTTP_TASK_FAILED', message: 'HTTP task failed with status 503.', statusCode: 503 },
      status,
      attemptHistory: attemptHistory ?? [attempt({ startedAt: created, completedAt: last })],
      claimId: null,
      claimedAt: null,
      claimExpiresAt: null,
      createdAt: created,
      updatedAt: last,
    });
  }

  async function seedDlq({
    tenantId,
    executionId = randomUUID(),
    workflowId,
    nodeId = 'task-1',
    failureCategory = 'RETRYABLE_HTTP_STATUS',
    status = 'OPEN',
    createdAt,
    error = { code: 'HTTP_TASK_FAILED', message: 'HTTP task failed with status 503.', statusCode: 503 },
    attemptHistory = [],
  }) {
    const created = new Date(createdAt);
    await models.DeadLetterRecord.collection.insertOne({
      tenantId,
      dlqId: randomUUID(),
      executionId,
      workflowId,
      nodeId,
      failureCategory,
      error,
      attemptHistory,
      retryPolicy: retryPolicySnapshot(),
      status,
      lastAttemptAt: created,
      resolution: status === 'RESOLVED' ? { type: 'MANUAL', resolvedAt: created } : null,
      createdAt: created,
      updatedAt: created,
    });
  }

  async function seedSaga({
    tenantId,
    workflowExecutionId,
    workflowId,
    status = 'PARTIALLY_COMPENSATED',
    updatedAt,
    compensationStatus = 'FAILED',
  }) {
    const date = new Date(updatedAt);
    await models.Saga.collection.insertOne({
      tenantId,
      sagaId: randomUUID(),
      workflowExecutionId,
      workflowId,
      status,
      failureReason: { code: 'HTTP_TASK_FAILED', message: 'HTTP task failed.' },
      compensationSummary: { requiredSteps: 1, completedSteps: 0, failedSteps: 1 },
      steps: [
        {
          stepId: 'task-1',
          action: 'http_request',
          label: 'Task one',
          status: 'COMPLETED',
          compensatable: true,
          compensation: {
            handler: 'http_request',
            status: compensationStatus,
            attempts: 1,
            attemptHistory: [
              {
                attempt: 1,
                status: compensationStatus,
                startedAt: date,
                completedAt: date,
                durationMs: 10,
                error: { code: 'HTTP_TASK_FAILED', message: 'Compensation failed.' },
              },
            ],
            lastError: { code: 'HTTP_TASK_FAILED', message: 'Compensation failed.' },
            startedAt: date,
            compensatedAt: date,
          },
          forwardResult: null,
          retryCount: 0,
          error: null,
          startedAt: date,
          completedAt: date,
        },
      ],
      startedAt: date,
      completedAt: date,
      createdAt: date,
      updatedAt: date,
    });
  }

  function rangeForToday() {
    const startToday = startOfUtcDay(new Date());
    const day1 = new Date(startToday.getTime() - 2 * DAY_MS);
    const day2 = new Date(startToday.getTime() - 1 * DAY_MS);
    const endToday = new Date(startToday.getTime() + DAY_MS - 1);
    return { startToday, day1, day2, endToday };
  }

  it('enforces admin RBAC, tenant isolation, and rejects public role escalation', async () => {
    const member = await issueKey(contextA);
    const tenantAdminA = await issueKey(contextA, ROLES.TENANT_ADMIN);
    const tenantAdminB = await issueKey(contextB, ROLES.TENANT_ADMIN);
    const platformAdmin = await issueKey(contextA, ROLES.PLATFORM_ADMIN);
    const now = new Date();
    const execA = await seedExecution({
      tenantId: tenantA._id,
      workflowId: workflowA1._id,
      status: 'FAILED',
      createdAt: now,
      startedAt: now,
      completedAt: new Date(now.getTime() + 100),
      error: { code: 'HTTP_TASK_FAILED', message: 'Failed A.' },
    });
    const execB = await seedExecution({
      tenantId: tenantB._id,
      workflowId: workflowB1._id,
      status: 'FAILED',
      createdAt: now,
      startedAt: now,
      completedAt: new Date(now.getTime() + 100),
      error: { code: 'HTTP_TASK_FAILED', message: 'Failed B.' },
    });

    const app = makeApp();
    await withServer(app, async (baseUrl) => {
      const unauthenticated = await fetch(`${baseUrl}/admin/dashboard/overview`);
      assert.equal(unauthenticated.status, 401);
      assert.equal((await unauthenticated.json()).error.code, 'UNAUTHENTICATED');

      const memberContext = await fetch(`${baseUrl}/admin/me`, {
        headers: authHeaders(member.rawKey),
      });
      assert.equal(memberContext.status, 200);
      const memberContextBody = await memberContext.json();
      assert.equal(memberContextBody.data.role, 'tenant_user');
      assert.deepEqual(memberContextBody.data.permissions, []);
      assert.equal(memberContextBody.data.canAccess.tenantDashboard, false);
      assert.equal(memberContextBody.data.canAccess.platformDashboard, false);

      const memberOverview = await fetch(`${baseUrl}/admin/dashboard/overview`, {
        headers: authHeaders(member.rawKey, {
          'x-role': 'platform_admin',
          'x-permissions': 'analytics:platform:read,analytics:tenant:read',
        }),
      });
      assert.equal(memberOverview.status, 403);
      assert.equal((await memberOverview.json()).error.code, 'FORBIDDEN');

      const memberPlatform = await fetch(`${baseUrl}/admin/platform/overview`, {
        headers: authHeaders(member.rawKey),
      });
      assert.equal(memberPlatform.status, 403);

      const adminMe = await fetch(`${baseUrl}/admin/me`, {
        headers: authHeaders(tenantAdminA.rawKey),
      });
      assert.equal((await adminMe.json()).data.role, 'tenant_admin');
      assert.deepEqual((await (await fetch(`${baseUrl}/admin/me`, {
        headers: authHeaders(tenantAdminA.rawKey),
      })).json()).data.permissions, ['analytics:tenant:read']);

      const tenantOverview = await fetch(`${baseUrl}/admin/dashboard/overview`, {
        headers: authHeaders(tenantAdminA.rawKey),
      });
      assert.equal(tenantOverview.status, 200);
      const tenantOverviewBody = await tenantOverview.json();
      assert.equal(tenantOverviewBody.data.scope, 'tenant');
      assert.equal(tenantOverviewBody.data.tenant.tenantId, String(tenantA._id));
      assert.equal(tenantOverviewBody.data.summary.failedExecutions, 1);
      assert.equal(tenantOverviewBody.data.tenant.tenantId, String(tenantA._id));
      assert.equal(
        JSON.stringify(tenantOverviewBody.data).includes(execB),
        false,
      );
      assert.equal(JSON.stringify(tenantOverviewBody.data).includes(execA), true);

      const crossTenantQuery = await fetch(
        `${baseUrl}/admin/dashboard/overview?tenantId=${tenantB._id}`,
        { headers: authHeaders(tenantAdminA.rawKey) },
      );
      assert.equal(crossTenantQuery.status, 403);
      assert.equal((await crossTenantQuery.json()).error.code, 'TENANT_ISOLATION_VIOLATION');

      const adminBOverview = await fetch(`${baseUrl}/admin/dashboard/overview`, {
        headers: authHeaders(tenantAdminB.rawKey),
      });
      const adminBData = await adminBOverview.json();
      assert.equal(adminBData.data.summary.failedExecutions, 1);
      assert.equal(JSON.stringify(adminBData.data).includes(execA), false);
      assert.equal(JSON.stringify(adminBData.data).includes(execB), true);

      const tenantAdminPlatform = await fetch(`${baseUrl}/admin/platform/overview`, {
        headers: authHeaders(tenantAdminA.rawKey),
      });
      assert.equal(tenantAdminPlatform.status, 403);
      const tenantAdminTenants = await fetch(`${baseUrl}/admin/platform/tenants`, {
        headers: authHeaders(tenantAdminA.rawKey),
      });
      assert.equal(tenantAdminTenants.status, 403);

      const platformContext = await fetch(`${baseUrl}/admin/me`, {
        headers: authHeaders(platformAdmin.rawKey),
      });
      const platformContextBody = await platformContext.json();
      assert.equal(platformContextBody.data.role, 'platform_admin');
      assert.equal(platformContextBody.data.canAccess.platformDashboard, true);

      const platformOverview = await fetch(`${baseUrl}/admin/platform/overview`, {
        headers: authHeaders(platformAdmin.rawKey),
      });
      assert.equal(platformOverview.status, 200);
      const platformBody = await platformOverview.json();
      assert.equal(platformBody.data.scope, 'platform');
      assert.equal(platformBody.data.summary.failedExecutions, 2);

      const platformTenants = await fetch(`${baseUrl}/admin/platform/tenants`, {
        headers: authHeaders(platformAdmin.rawKey),
      });
      assert.equal(platformTenants.status, 200);
      const platformTenantsBody = await platformTenants.json();
      assert.equal(platformTenantsBody.data.length, 2);
      assert.deepEqual(
        platformTenantsBody.data.map((row) => row.slug).sort(),
        ['tenant-a', 'tenant-b'],
      );
      assert.equal(platformTenantsBody.data[0].tenantId, String(tenantA._id));
      assert.equal(platformTenantsBody.data[0].quota.maxWorkflows, DEFAULT_TENANT_QUOTA.maxWorkflows);

      // Public key management accepts no role and cannot issue platform admins.
      const escalated = await fetch(`${baseUrl}/api-keys`, {
        method: 'POST',
        headers: authHeaders(tenantAdminA.rawKey, { 'content-type': 'application/json' }),
        body: JSON.stringify({ role: 'platform_admin', scopes: ['executions:read'] }),
      });
      assert.equal(escalated.status, 422);

      const created = await fetch(`${baseUrl}/api-keys`, {
        method: 'POST',
        headers: authHeaders(tenantAdminA.rawKey, { 'content-type': 'application/json' }),
        body: JSON.stringify({ scopes: ['executions:read'] }),
      });
      assert.equal(created.status, 201);
      const createdBody = await created.json();
      assert.equal(createdBody.data.role, 'tenant_user');

      const newKeyOverview = await fetch(`${baseUrl}/admin/dashboard/overview`, {
        headers: authHeaders(createdBody.data.apiKey),
      });
      assert.equal(newKeyOverview.status, 403);

      const rotatedWithRole = await fetch(`${baseUrl}/api-keys/${createdBody.data.keyId}/rotate`, {
        method: 'POST',
        headers: authHeaders(tenantAdminA.rawKey, { 'content-type': 'application/json' }),
        body: JSON.stringify({ role: 'platform_admin' }),
      });
      assert.equal(rotatedWithRole.status, 422);
    });
  });

  it('returns accurate configured quotas and current usage', async () => {
    await tenants.updateById(tenantA._id, {
      quota: {
        maxWorkflows: 5,
        maxExecutionsPerDay: 4,
        maxActiveExecutions: 2,
        maxRetriesPerDay: 10,
        maxDlqItems: 3,
      },
    });
    const tenantAdminA = await issueKey(contextA, ROLES.TENANT_ADMIN);
    const platformAdmin = await issueKey(contextA, ROLES.PLATFORM_ADMIN);
    const now = new Date();
    const startToday = startOfUtcDay(now);
    const t1 = new Date(startToday.getTime() + 60 * 60 * 1000);
    const t2 = new Date(startToday.getTime() + 2 * 60 * 60 * 1000);

    const runningExec = await seedExecution({
      tenantId: tenantA._id,
      workflowId: workflowA1._id,
      status: 'RUNNING',
      createdAt: t1,
      startedAt: t1,
    });
    const completedExec = await seedExecution({
      tenantId: tenantA._id,
      workflowId: workflowA1._id,
      status: 'COMPLETED',
      createdAt: t1,
      startedAt: t1,
      completedAt: new Date(t1.getTime() + 100),
    });
    const failedExec = await seedExecution({
      tenantId: tenantA._id,
      workflowId: workflowA2._id,
      status: 'FAILED',
      createdAt: t2,
      startedAt: t2,
      completedAt: new Date(t2.getTime() + 100),
      error: { code: 'HTTP_TASK_FAILED', message: 'Failed.' },
    });
    await seedNode({
      tenantId: tenantA._id,
      executionId: runningExec,
      workflowId: workflowA1._id,
      status: 'RUNNING',
      startedAt: t1,
      retryCount: 4,
    });
    await seedNode({
      tenantId: tenantA._id,
      executionId: completedExec,
      workflowId: workflowA1._id,
      status: 'COMPLETED',
      startedAt: t1,
      completedAt: new Date(t1.getTime() + 100),
      retryCount: 1,
    });
    await seedDlq({
      tenantId: tenantA._id,
      workflowId: workflowA1._id,
      status: 'OPEN',
      createdAt: t1,
    });
    await seedDlq({
      tenantId: tenantA._id,
      workflowId: workflowA2._id,
      status: 'OPEN',
      createdAt: t2,
    });
    await seedDlq({
      tenantId: tenantA._id,
      workflowId: workflowA2._id,
      status: 'RESOLVED',
      createdAt: t2,
    });

    const app = makeApp();
    await withServer(app, async (baseUrl) => {
      const overview = await fetch(`${baseUrl}/admin/dashboard/overview`, {
        headers: authHeaders(tenantAdminA.rawKey),
      });
      assert.equal(overview.status, 200);
      const data = (await overview.json()).data;
      assert.deepEqual(data.quota.configured, {
        maxWorkflows: 5,
        maxExecutionsPerDay: 4,
        maxActiveExecutions: 2,
        maxRetriesPerDay: 10,
        maxDlqItems: 3,
      });
      assert.deepEqual(data.quota.usage, {
        workflowsTotal: 2,
        executionsToday: 3,
        activeExecutions: 1,
        retryAttemptsToday: 5,
        openDlqItems: 2,
      });
      assert.equal(data.summary.executionsToday, 3);
      assert.equal(data.summary.retryAttemptsToday, 5);
      assert.equal(data.summary.openDlqItems, 2);
      assert.equal(data.summary.failedExecutions, 1);

      const tenantsPage = await fetch(`${baseUrl}/admin/platform/tenants`, {
        headers: authHeaders(platformAdmin.rawKey),
      });
      const rows = (await tenantsPage.json()).data;
      const rowB = rows.find((row) => row.slug === 'tenant-b');
      assert.deepEqual(rowB.quota, { ...DEFAULT_TENANT_QUOTA });
      assert.equal(rowB.usage.workflowsTotal, 1);
      assert.equal(rowB.usage.executionsToday, 0);
      assert.equal(rowB.usage.activeExecutions, 0);
      assert.equal(rowB.usage.retryAttemptsToday, 0);
      assert.equal(rowB.usage.openDlqItems, 0);
    });
  });

  it('aggregates failures, heatmap buckets, latency, and paginated failures within bounded ranges', async () => {
    const tenantAdminA = await issueKey(contextA, ROLES.TENANT_ADMIN);
    const { day1, day2, endToday } = rangeForToday();
    const day1Start = day1.getTime();
    const day2Start = day2.getTime();
    const hour = 60 * 60 * 1000;
    const outStart = day1Start - 3 * DAY_MS;

    const at = (base, offset) => new Date(base + offset);

    const e1 = await seedExecution({
      tenantId: tenantA._id,
      workflowId: workflowA1._id,
      status: 'COMPLETED',
      createdAt: at(day1Start, 1 * hour),
      startedAt: at(day1Start, 1 * hour),
      completedAt: at(day1Start, 1 * hour + 100),
    });
    const e2 = await seedExecution({
      tenantId: tenantA._id,
      workflowId: workflowA1._id,
      status: 'FAILED',
      createdAt: at(day1Start, 2 * hour),
      startedAt: at(day1Start, 2 * hour),
      completedAt: at(day1Start, 2 * hour + 300),
      error: {
        code: 'HTTP_TASK_FAILED',
        message: 'HTTP task failed with status 503. Bearer secret-token-value',
        nodeId: 'task-1',
      },
      input: { card: '4111-secret' },
      output: { token: 'output-secret' },
    });
    const e3 = await seedExecution({
      tenantId: tenantA._id,
      workflowId: workflowA1._id,
      status: 'FAILED',
      createdAt: at(day2Start, 1 * hour),
      startedAt: at(day2Start, 1 * hour),
      completedAt: at(day2Start, 1 * hour + 500),
      error: { code: 'PERMANENT_CLIENT_ERROR', message: 'Client error.', nodeId: 'task-1' },
    });
    const e4 = await seedExecution({
      tenantId: tenantA._id,
      workflowId: workflowA1._id,
      status: 'COMPENSATED',
      createdAt: at(day2Start, 2 * hour),
      startedAt: at(day2Start, 2 * hour),
      completedAt: at(day2Start, 2 * hour + 700),
      error: { code: 'HTTP_TASK_FAILED', message: 'HTTP task failed with status 500.', nodeId: 'task-2' },
    });
    const e5 = await seedExecution({
      tenantId: tenantA._id,
      workflowId: workflowA2._id,
      status: 'RUNNING',
      createdAt: at(day2Start, 3 * hour),
      startedAt: at(day2Start, 3 * hour),
    });
    await seedExecution({
      tenantId: tenantA._id,
      workflowId: workflowA1._id,
      status: 'FAILED',
      createdAt: at(outStart, 1 * hour),
      startedAt: at(outStart, 1 * hour),
      completedAt: at(outStart, 1 * hour + 1000),
      error: { code: 'HTTP_TASK_FAILED', message: 'Out of range.' },
    });

    await seedNode({
      tenantId: tenantA._id,
      executionId: e2,
      workflowId: workflowA1._id,
      nodeId: 'task-1',
      action: 'http_request',
      status: 'FAILED',
      startedAt: at(day1Start, 2 * hour),
      completedAt: at(day1Start, 2 * hour + 200),
      retryCount: 2,
    });
    await seedNode({
      tenantId: tenantA._id,
      executionId: e3,
      workflowId: workflowA1._id,
      nodeId: 'task-1',
      action: 'http_request',
      status: 'FAILED',
      startedAt: at(day2Start, 1 * hour),
      completedAt: at(day2Start, 1 * hour + 400),
      retryCount: 1,
    });
    await seedNode({
      tenantId: tenantA._id,
      executionId: e4,
      workflowId: workflowA1._id,
      nodeId: 'task-2',
      action: 'send_email',
      status: 'UNCERTAIN',
      startedAt: at(day2Start, 2 * hour),
      completedAt: at(day2Start, 2 * hour + 600),
    });
    await seedNode({
      tenantId: tenantA._id,
      executionId: e1,
      workflowId: workflowA1._id,
      nodeId: 'trigger-1',
      action: null,
      status: 'COMPLETED',
      startedAt: at(day1Start, 1 * hour),
      completedAt: at(day1Start, 1 * hour + 10),
    });

    const retryCreated = at(day1Start, 2 * hour);
    await seedRetryTask({
      tenantId: tenantA._id,
      executionId: e2,
      workflowId: workflowA1._id,
      nodeId: 'task-1',
      status: 'EXHAUSTED',
      createdAt: retryCreated,
      lastAttemptAt: retryCreated,
      nextAttemptAt: at(day1Start, 2 * hour + 500),
      attemptHistory: [
        attempt({
          attempt: 1,
          startedAt: at(day1Start, 2 * hour),
          completedAt: at(day1Start, 2 * hour + 100),
        }),
        attempt({
          attempt: 2,
          startedAt: at(day1Start, 2 * hour + 300),
          completedAt: at(day1Start, 2 * hour + 400),
        }),
      ],
    });

    await seedDlq({
      tenantId: tenantA._id,
      executionId: e2,
      workflowId: workflowA1._id,
      nodeId: 'task-1',
      failureCategory: 'RETRYABLE_HTTP_STATUS',
      createdAt: retryCreated,
      attemptHistory: [
        attempt({
          attempt: 1,
          startedAt: at(day1Start, 2 * hour),
          completedAt: at(day1Start, 2 * hour + 100),
        }),
        attempt({
          attempt: 2,
          startedAt: at(day1Start, 2 * hour + 300),
          completedAt: at(day1Start, 2 * hour + 400),
        }),
      ],
      error: {
        code: 'HTTP_TASK_FAILED',
        message: 'HTTP task failed with status 503. Bearer secret-token-value',
        statusCode: 503,
      },
    });
    await seedDlq({
      tenantId: tenantA._id,
      executionId: e3,
      workflowId: workflowA1._id,
      nodeId: 'task-1',
      failureCategory: 'PERMANENT_CLIENT_ERROR',
      createdAt: at(day2Start, 1 * hour),
      error: { code: 'HTTP_TASK_FAILED', message: 'Client error.', statusCode: 400 },
    });
    await seedDlq({
      tenantId: tenantA._id,
      executionId: 'out-of-range-dlq',
      workflowId: workflowA1._id,
      nodeId: 'task-1',
      failureCategory: 'UNKNOWN',
      createdAt: at(outStart, 1 * hour),
    });

    await seedSaga({
      tenantId: tenantA._id,
      workflowExecutionId: e4,
      workflowId: workflowA1._id,
      updatedAt: at(day2Start, 2 * hour),
    });

    const app = makeApp();
    const from = day1.toISOString();
    const to = endToday.toISOString();

    await withServer(app, async (baseUrl) => {
      const response = await fetch(
        `${baseUrl}/admin/dashboard/overview?from=${encodeURIComponent(from)}&to=${encodeURIComponent(to)}&bucket=day`,
        { headers: authHeaders(tenantAdminA.rawKey) },
      );
      assert.equal(response.status, 200);
      const text = await response.text();
      assert.equal(text.includes('secret-token-value'), false);
      assert.equal(text.includes('4111-secret'), false);
      assert.equal(text.includes('output-secret'), false);
      assert.equal(text.includes('workflowSnapshot'), false);

      const data = JSON.parse(text).data;
      assert.equal(data.timeZone, 'UTC');
      assert.equal(data.range.bucket, 'day');
      assert.equal(data.summary.executionsInRange, 5);
      assert.equal(data.summary.completedExecutions, 1);
      assert.equal(data.summary.failedExecutions, 2);
      assert.equal(data.summary.compensatedExecutions, 1);
      assert.equal(data.summary.activeExecutions, 1);
      assert.equal(data.summary.retryAttempts, 3);
      assert.equal(data.summary.retryExhausted, 1);
      assert.equal(data.summary.compensationFailures, 1);
      assert.equal(data.summary.dlqCreatedInRange, 2);
      assert.equal(data.summary.openDlqItems, 3);
      assert.equal(data.summary.workflowsTotal, 2);

      assert.deepEqual(data.failureBreakdown.categories, [
        { category: 'PERMANENT_CLIENT_ERROR', count: 1 },
        { category: 'RETRYABLE_HTTP_STATUS', count: 1 },
      ]);
      assert.deepEqual(
        data.failureBreakdown.errorCodes.sort((a, b) => a.code.localeCompare(b.code)),
        [
          { code: 'HTTP_TASK_FAILED', count: 2 },
          { code: 'PERMANENT_CLIENT_ERROR', count: 1 },
        ],
      );
      assert.equal(data.failureBreakdown.workflows.length, 1);
      assert.equal(data.failureBreakdown.workflows[0].workflowName, 'Alpha flow');
      assert.equal(data.failureBreakdown.workflows[0].failedExecutions, 2);
      assert.deepEqual(
        data.failureBreakdown.nodes.map((node) => ({
          nodeId: node.nodeId,
          action: node.action,
          failureCount: node.failureCount,
        })),
        [
          { nodeId: 'task-1', action: 'http_request', failureCount: 2 },
          { nodeId: 'task-2', action: 'send_email', failureCount: 1 },
        ],
      );

      assert.equal(data.timeSeries.length, 3);
      assert.equal(data.timeSeries[0].bucketStart, day1.toISOString());
      assert.equal(data.timeSeries[0].totalExecutions, 2);
      assert.equal(data.timeSeries[0].completedExecutions, 1);
      assert.equal(data.timeSeries[0].failedExecutions, 1);
      assert.equal(data.timeSeries[0].retryExhausted, 1);
      assert.equal(data.timeSeries[0].compensationFailures, 0);
      assert.equal(data.timeSeries[0].dlqCreated, 1);
      assert.equal(data.timeSeries[0].averageDurationMs, 200);
      assert.equal(data.timeSeries[0].latencySampleCount, 2);
      assert.equal(data.timeSeries[1].bucketStart, day2.toISOString());
      assert.equal(data.timeSeries[1].totalExecutions, 3);
      assert.equal(data.timeSeries[1].failedExecutions, 1);
      assert.equal(data.timeSeries[1].compensatedExecutions, 1);
      assert.equal(data.timeSeries[1].compensationFailures, 1);
      assert.equal(data.timeSeries[1].dlqCreated, 1);
      assert.equal(data.timeSeries[1].averageDurationMs, 600);
      assert.equal(data.timeSeries[1].latencySampleCount, 2);
      assert.equal(data.timeSeries[2].totalExecutions, 0);
      assert.equal(data.timeSeries[2].averageDurationMs, null);

      assert.equal(data.latency.execution.sampleCount, 4);
      assert.equal(data.latency.execution.averageMs, 400);
      assert.equal(data.latency.execution.medianMs, 400);
      assert.ok(data.latency.execution.p95Ms >= 650 && data.latency.execution.p95Ms <= 700);
      assert.equal(data.latency.node.sampleCount, 4);
      assert.equal(data.latency.node.averageMs, 302.5);
      assert.equal(data.latency.node.medianMs, 300);
      assert.equal(data.latency.retryWait.sampleCount, 1);
      assert.equal(data.latency.retryWait.averageMs, 200);
      assert.equal(data.latency.scheduledRetryDelay.sampleCount, 1);
      assert.equal(data.latency.scheduledRetryDelay.averageMs, 500);
      assert.equal(data.latency.pendingRetries, 0);
      assert.equal(data.latency.workerUtilization.available, false);
      assert.equal(data.latency.workerUtilization.activeWorkerCount, null);
      assert.match(data.latency.workerUtilization.reason, /no separate worker pool/i);

      assert.equal(data.recentFailuresTotal, 3);
      assert.equal(data.recentFailures.length, 3);
      assert.deepEqual(
        data.recentFailures.map((item) => item.executionId),
        [e4, e3, e2],
      );
      assert.match(data.recentFailures[2].error.message, /\[REDACTED\]/);
      assert.equal(data.recentFailures[2].error.nodeId, 'task-1');
      assert.equal(data.recentFailures[0].error.nodeId, 'task-2');
      assert.equal(data.recentDlq.length, 2);
      assert.equal(data.recentDlq[0].failureCategory, 'PERMANENT_CLIENT_ERROR');
      assert.equal(data.recentDlq[1].attemptCount, 2);
      assert.equal(data.metricSources.timeZone, 'All date filters and buckets use UTC.');

      const failuresPage = await fetch(
        `${baseUrl}/admin/dashboard/failures?from=${encodeURIComponent(from)}&to=${encodeURIComponent(to)}&limit=1&skip=1`,
        { headers: authHeaders(tenantAdminA.rawKey) },
      );
      assert.equal(failuresPage.status, 200);
      const pageBody = await failuresPage.json();
      assert.deepEqual(pageBody.pagination, { limit: 1, skip: 1, total: 3 });
      assert.equal(pageBody.data.length, 1);
      assert.equal(pageBody.data[0].executionId, e3);
      assert.equal(pageBody.data[0].tenantSlug, undefined);

      const day2From = day2.toISOString();
      const day2To = new Date(day2.getTime() + DAY_MS - 1).toISOString();
      const day2Response = await fetch(
        `${baseUrl}/admin/dashboard/overview?from=${encodeURIComponent(day2From)}&to=${encodeURIComponent(day2To)}&bucket=day`,
        { headers: authHeaders(tenantAdminA.rawKey) },
      );
      assert.equal(day2Response.status, 200);
      const day2Data = (await day2Response.json()).data;
      assert.equal(day2Data.summary.executionsInRange, 3);
      assert.equal(day2Data.summary.failedExecutions, 1);
      assert.equal(day2Data.summary.compensatedExecutions, 1);
      assert.equal(day2Data.summary.retryExhausted, 0);
      assert.equal(day2Data.summary.compensationFailures, 1);
      assert.equal(day2Data.summary.dlqCreatedInRange, 1);
      assert.equal(day2Data.timeSeries.length, 1);
      assert.equal(day2Data.timeSeries[0].failedExecutions, 1);
      assert.equal(day2Data.timeSeries[0].compensationFailures, 1);

      const reversedRange = await fetch(
        `${baseUrl}/admin/dashboard/failures?from=${encodeURIComponent(day2.toISOString())}&to=${encodeURIComponent(day1.toISOString())}`,
        { headers: authHeaders(tenantAdminA.rawKey) },
      );
      assert.equal(reversedRange.status, 422);

      const tooLong = new Date(day1.getTime() - 40 * DAY_MS).toISOString();
      const tooLongResponse = await fetch(
        `${baseUrl}/admin/dashboard/overview?from=${encodeURIComponent(tooLong)}&to=${encodeURIComponent(to)}`,
        { headers: authHeaders(tenantAdminA.rawKey) },
      );
      assert.equal(tooLongResponse.status, 422);

      const hourlyTooLong = await fetch(
        `${baseUrl}/admin/dashboard/overview?from=${encodeURIComponent(tooLong)}&to=${encodeURIComponent(to)}&bucket=hour`,
        { headers: authHeaders(tenantAdminA.rawKey) },
      );
      assert.equal(hourlyTooLong.status, 422);

      const badBucket = await fetch(
        `${baseUrl}/admin/dashboard/overview?bucket=minute`,
        { headers: authHeaders(tenantAdminA.rawKey) },
      );
      assert.equal(badBucket.status, 422);

      const unknownQuery = await fetch(
        `${baseUrl}/admin/dashboard/overview?foo=bar`,
        { headers: authHeaders(tenantAdminA.rawKey) },
      );
      assert.equal(unknownQuery.status, 422);

      const badLimit = await fetch(
        `${baseUrl}/admin/dashboard/failures?limit=101`,
        { headers: authHeaders(tenantAdminA.rawKey) },
      );
      assert.equal(badLimit.status, 422);
    });
  });

  it('handles empty tenants and platform pagination with explicit tenant labels', async () => {
    const tenantC = await tenants.create({ name: 'Empty tenant', slug: 'empty-tenant' });
    const contextC = createVerifiedTenantContext(tenantC._id);
    const platformAdmin = await issueKey(contextA, ROLES.PLATFORM_ADMIN);
    const adminC = await issueKey(contextC, ROLES.TENANT_ADMIN);
    const now = new Date();

    const execA = await seedExecution({
      tenantId: tenantA._id,
      workflowId: workflowA1._id,
      status: 'FAILED',
      createdAt: now,
      startedAt: now,
      completedAt: new Date(now.getTime() + 100),
      error: { code: 'HTTP_TASK_FAILED', message: 'Failed A.' },
    });
    const execB = await seedExecution({
      tenantId: tenantB._id,
      workflowId: workflowB1._id,
      status: 'FAILED',
      createdAt: now,
      startedAt: now,
      completedAt: new Date(now.getTime() + 300),
      error: { code: 'HTTP_TASK_FAILED', message: 'Failed B.' },
    });
    await seedDlq({
      tenantId: tenantA._id,
      executionId: execA,
      workflowId: workflowA1._id,
      createdAt: now,
    });
    await seedDlq({
      tenantId: tenantB._id,
      executionId: execB,
      workflowId: workflowB1._id,
      createdAt: now,
    });

    const app = makeApp();
    await withServer(app, async (baseUrl) => {
      const emptyOverview = await fetch(`${baseUrl}/admin/dashboard/overview`, {
        headers: authHeaders(adminC.rawKey),
      });
      assert.equal(emptyOverview.status, 200);
      const emptyData = (await emptyOverview.json()).data;
      assert.equal(emptyData.summary.workflowsTotal, 0);
      assert.equal(emptyData.summary.executionsInRange, 0);
      assert.equal(emptyData.summary.failedExecutions, 0);
      assert.equal(emptyData.summary.activeExecutions, 0);
      assert.equal(emptyData.summary.openDlqItems, 0);
      assert.equal(emptyData.latency.execution.sampleCount, 0);
      assert.equal(emptyData.latency.execution.averageMs, null);
      assert.equal(emptyData.latency.node.sampleCount, 0);
      assert.equal(emptyData.latency.retryWait.sampleCount, 0);
      assert.equal(emptyData.latency.scheduledRetryDelay.sampleCount, 0);
      assert.equal(emptyData.latency.pendingRetries, 0);
      assert.ok(emptyData.timeSeries.length >= 7);
      assert.equal(emptyData.timeSeries.every((bucket) => bucket.totalExecutions === 0), true);
      assert.equal(emptyData.timeSeries.every((bucket) => bucket.averageDurationMs === null), true);
      assert.deepEqual(emptyData.failureBreakdown.categories, []);
      assert.deepEqual(emptyData.failureBreakdown.workflows, []);
      assert.deepEqual(emptyData.failureBreakdown.nodes, []);
      assert.deepEqual(emptyData.recentFailures, []);
      assert.deepEqual(emptyData.recentDlq, []);
      assert.equal(emptyData.quota.usage.workflowsTotal, 0);

      const emptyFailures = await fetch(`${baseUrl}/admin/dashboard/failures`, {
        headers: authHeaders(adminC.rawKey),
      });
      assert.equal(emptyFailures.status, 200);
      const emptyFailuresBody = await emptyFailures.json();
      assert.deepEqual(emptyFailuresBody.data, []);
      assert.deepEqual(emptyFailuresBody.pagination, { limit: 20, skip: 0, total: 0 });

      const platformOverview = await fetch(`${baseUrl}/admin/platform/overview`, {
        headers: authHeaders(platformAdmin.rawKey),
      });
      assert.equal(platformOverview.status, 200);
      const platformData = (await platformOverview.json()).data;
      assert.equal(platformData.summary.failedExecutions, 2);
      assert.equal(platformData.summary.workflowsTotal, null);
      assert.equal(platformData.latency.execution.sampleCount, 2);
      assert.equal(platformData.latency.execution.averageMs, 200);
      assert.equal(platformData.recentFailures.length, 2);
      assert.deepEqual(
        platformData.recentFailures.map((item) => item.tenantSlug).sort(),
        ['tenant-a', 'tenant-b'],
      );
      assert.deepEqual(
        platformData.recentDlq.map((item) => item.tenantSlug).sort(),
        ['tenant-a', 'tenant-b'],
      );

      const pageOne = await fetch(`${baseUrl}/admin/platform/tenants?limit=1&skip=1`, {
        headers: authHeaders(platformAdmin.rawKey),
      });
      assert.equal(pageOne.status, 200);
      const pageOneBody = await pageOne.json();
      assert.deepEqual(pageOneBody.pagination, { limit: 1, skip: 1, total: 3 });
      assert.equal(pageOneBody.data.length, 1);
      assert.equal(pageOneBody.data[0].slug, 'tenant-b');

      const allTenants = await fetch(`${baseUrl}/admin/platform/tenants?limit=100&skip=0`, {
        headers: authHeaders(platformAdmin.rawKey),
      });
      const allRows = (await allTenants.json()).data;
      const rowC = allRows.find((row) => row.slug === 'empty-tenant');
      assert.deepEqual(rowC.quota, { ...DEFAULT_TENANT_QUOTA });
      assert.equal(rowC.usage.workflowsTotal, 0);
      assert.equal(rowC.usage.executionsToday, 0);
      assert.equal(rowC.usage.openDlqItems, 0);

      const badLimit = await fetch(`${baseUrl}/admin/platform/tenants?limit=101`, {
        headers: authHeaders(platformAdmin.rawKey),
      });
      assert.equal(badLimit.status, 422);
    });
  });
});
