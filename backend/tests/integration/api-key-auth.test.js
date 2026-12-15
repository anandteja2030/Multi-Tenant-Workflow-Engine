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
import { AuthenticationConfigurationError } from '../../src/shared/errors/index.js';

const DB_NAME = 'workflow_engine';
const TEST_PEPPER = 'integration-test-pepper-value-that-is-long-enough-1234567890';

const validDraft = () => ({
  nodes: [
    {
      id: 'trigger-1',
      type: 'trigger',
      position: { x: 40, y: 80 },
      data: { label: 'Start', triggerType: 'manual', config: '' },
    },
    {
      id: 'end-1',
      type: 'end',
      position: { x: 300, y: 80 },
      data: { label: 'Done', summary: '' },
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
});

const HIGH_RATE_LIMITS = Object.freeze({
  ip: { windowMs: 60_000, limit: 1000 },
  tenant: { windowMs: 60_000, limit: 1000 },
});

describe('secure tenant API middleware', () => {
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

  function makeApp(options = {}) {
    return createApp({
      apiKeyConfig: { pepper: TEST_PEPPER, pepperVersion: 1, ...options.apiKeyConfig },
      rateLimitConfig: options.rateLimitConfig ?? HIGH_RATE_LIMITS,
    });
  }

  function authHeaders(rawKey) {
    return { authorization: `Bearer ${rawKey}` };
  }

  async function issueKey(context, scopes) {
    const result = await apiKeyService.createKey(context, scopes ? { scopes } : {});
    return result.rawKey;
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

  it('generates keys, stores only a hash, and exposes metadata without secrets', async () => {
    const { key, rawKey } = await apiKeyService.createKey(contextA, {
      scopes: ['workflows:read', 'workflows:write'],
    });

    assert.match(rawKey, /^wfk_[a-f0-9]{24}_[A-Za-z0-9_-]{43}$/);
    assert.equal(key.keyId, rawKey.split('_')[1]);
    assert.equal(key.prefix, `wfk_${key.keyId.slice(0, 4)}`);
    assert.equal(key.status, 'active');
    assert.deepEqual(key.scopes, ['workflows:read', 'workflows:write']);
    assert.equal(Object.prototype.hasOwnProperty.call(key, 'rawKey'), false);
    assert.equal(Object.prototype.hasOwnProperty.call(key, 'secretHash'), false);

    // Inspect the raw collection document: no raw key anywhere, hash stored.
    const stored = await models.ApiKey.collection.findOne({ keyId: key.keyId });
    assert.ok(stored);
    assert.match(stored.secretHash, /^[a-f0-9]{64}$/);
    assert.notEqual(stored.secretHash, rawKey);
    assert.equal(
      Object.values(stored).some(
        (value) => typeof value === 'string' && value.includes(rawKey),
      ),
      false,
    );
    assert.equal(Object.prototype.hasOwnProperty.call(stored, 'rawKey'), false);
    assert.equal(Object.prototype.hasOwnProperty.call(stored, 'apiKey'), false);
    assert.equal(String(stored.tenantId), String(tenantA._id));

    // Normal queries hide secretHash.
    const normalRecord = await models.ApiKey.findOne({ keyId: key.keyId }).lean().exec();
    assert.equal(normalRecord.secretHash, undefined);

    // Lists, identification, and revocation hide secrets and stay tenant-scoped.
    await apiKeyService.createKey(contextB, { scopes: ['workflows:read'] });
    const listed = await apiKeyService.listKeys(contextA);
    assert.equal(listed.length, 1);
    assert.equal(listed[0].keyId, key.keyId);
    assert.equal(JSON.stringify(listed).includes(rawKey), false);
    assert.equal(JSON.stringify(listed).includes('secretHash'), false);

    const identified = await apiKeyService.identifyKey(contextA, key.keyId);
    assert.equal(identified.status, 'active');
    assert.equal(JSON.stringify(identified).includes(rawKey), false);
    assert.equal(JSON.stringify(identified).includes('secretHash'), false);

    const revoked = await apiKeyService.revokeKey(contextA, key.keyId);
    assert.equal(revoked.status, 'revoked');
    assert.ok(revoked.revokedAt);
    assert.equal(JSON.stringify(revoked).includes(rawKey), false);
  });

  it('validates key creation inputs and configuration', async () => {
    await assert.rejects(
      () => apiKeyService.createKey(contextA, { scopes: ['admin:all'] }),
      (error) => error.status === 422 && error.code === 'VALIDATION_ERROR',
    );
    await assert.rejects(
      () => apiKeyService.createKey(contextA, { expiresAt: '2000-01-01T00:00:00.000Z' }),
      (error) => error.status === 422,
    );
    await assert.rejects(
      () => apiKeyService.createKey(contextA, { tenantId: String(tenantB._id) }),
      (error) => error.status === 422,
    );
    await assert.rejects(
      () => apiKeyService.identifyKey(contextA, 'not-a-key-id'),
      (error) => error.status === 422,
    );
    await assert.rejects(
      () => apiKeyService.createKey({ tenantId: String(tenantA._id) }, {}),
      (error) => error.code === 'TENANT_CONTEXT_REQUIRED',
    );

    const unconfigured = createApiKeyService({
      repository: apiKeyRepository,
      tenantRepository: tenants,
      pepper: 'short',
    });

    await assert.rejects(
      () => unconfigured.createKey(contextA, {}),
      AuthenticationConfigurationError,
    );
    await assert.rejects(
      () => unconfigured.verifyBearerToken('wfk_missing_secret'),
      AuthenticationConfigurationError,
    );

    await tenants.updateById(tenantB._id, { status: 'suspended' });
    await assert.rejects(
      () => apiKeyService.createKey(contextB, {}),
      (error) => error.status === 409 && error.code === 'CONFLICT',
    );
  });

  it('authenticates a valid API key and keeps existing workflow draft routes working', async () => {
    const rawKeyA = await issueKey(contextA);
    const app = makeApp();

    await withServer(app, async (baseUrl) => {
      const createResponse = await fetch(`${baseUrl}/workflows`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', ...authHeaders(rawKeyA) },
        body: JSON.stringify({
          name: 'Authenticated draft',
          slug: 'authenticated-draft',
          draft: validDraft(),
        }),
      });
      assert.equal(createResponse.status, 201);
      const created = await createResponse.json();
      const workflowId = created.data.id;
      assert.equal(created.data.draftRevision, 0);

      const stored = await workflows.findById(contextA, workflowId);
      assert.ok(stored);
      assert.equal(String(stored.tenantId), String(tenantA._id));

      const listResponse = await fetch(`${baseUrl}/workflows`, {
        headers: authHeaders(rawKeyA),
      });
      assert.equal(listResponse.status, 200);
      const listed = await listResponse.json();
      assert.equal(listed.data.length, 1);
      assert.equal(listed.data[0].id, workflowId);

      const getResponse = await fetch(`${baseUrl}/workflows/${workflowId}`, {
        headers: authHeaders(rawKeyA),
      });
      assert.equal(getResponse.status, 200);
      assert.equal((await getResponse.json()).data.name, 'Authenticated draft');

      const saveResponse = await fetch(`${baseUrl}/workflows/${workflowId}/draft`, {
        method: 'PUT',
        headers: { 'content-type': 'application/json', ...authHeaders(rawKeyA) },
        body: JSON.stringify({ draftRevision: 0, draft: validDraft() }),
      });
      assert.equal(saveResponse.status, 200);
      const saved = await saveResponse.json();
      assert.equal(saved.data.draftRevision, 1);
      assert.deepEqual(saved.validation, { valid: true, issues: [] });

      const staleResponse = await fetch(`${baseUrl}/workflows/${workflowId}/draft`, {
        method: 'PUT',
        headers: { 'content-type': 'application/json', ...authHeaders(rawKeyA) },
        body: JSON.stringify({ draftRevision: 0, draft: validDraft() }),
      });
      assert.equal(staleResponse.status, 409);

      const invalidDraft = validDraft();
      invalidDraft.edges.push({
        id: 'e-loop',
        source: 'end-1',
        target: 'trigger-1',
        sourceHandle: null,
        targetHandle: null,
      });
      const invalidResponse = await fetch(`${baseUrl}/workflows/${workflowId}/draft`, {
        method: 'PUT',
        headers: { 'content-type': 'application/json', ...authHeaders(rawKeyA) },
        body: JSON.stringify({ draftRevision: 1, draft: invalidDraft }),
      });
      assert.equal(invalidResponse.status, 422);
      const invalidBody = await invalidResponse.json();
      assert.ok(invalidBody.error.details.some((issue) => issue.code === 'CYCLE_DETECTED'));

      // Verify the stored key record has a last-used timestamp after use.
      const storedKey = await models.ApiKey.findOne({
        tenantId: tenantA._id,
      })
        .lean()
        .exec();
      assert.ok(storedKey.lastUsedAt instanceof Date);
    });
  });

  it('rejects missing, malformed, invalid, revoked, expired, and suspended-tenant keys with one generic error', async () => {
    const validKey = await issueKey(contextA);
    const parsed = validKey.split('_');
    const wrongSecret = `wfk_${parsed[1]}_${'A'.repeat(43)}`;
    const unknownKeyId = 'f'.repeat(24);
    const unknownKey = `wfk_${unknownKeyId}_${'A'.repeat(43)}`;
    const revokedKey = await issueKey(contextA);
    const revokedRecord = await models.ApiKey.findOne({
      tenantId: tenantA._id,
      keyId: revokedKey.split('_')[1],
    })
      .lean()
      .exec();
    await apiKeyService.revokeKey(contextA, revokedRecord.keyId);
    const expiredKey = await issueKey(contextA);
    const expiredRecord = await models.ApiKey.findOne({
      tenantId: tenantA._id,
      keyId: expiredKey.split('_')[1],
    })
      .lean()
      .exec();
    await models.ApiKey.updateOne(
      { _id: expiredRecord._id },
      { $set: { expiresAt: new Date(Date.now() - 60_000) } },
    );
    const suspendedKey = await issueKey(contextB);
    await tenants.updateById(tenantB._id, { status: 'suspended' });

    const app = makeApp();

    await withServer(app, async (baseUrl) => {
      const attempts = [
        ['missing header', {}],
        ['empty bearer', { authorization: 'Bearer' }],
        ['basic scheme', { authorization: 'Basic dXNlcjpwYXNz' }],
        ['not a key', { authorization: 'Bearer not-a-key' }],
        ['wrong secret', authHeaders(wrongSecret)],
        ['unknown key id', authHeaders(unknownKey)],
        ['revoked key', authHeaders(revokedKey)],
        ['expired key', authHeaders(expiredKey)],
        ['suspended tenant', authHeaders(suspendedKey)],
      ];

      for (const [label, headers] of attempts) {
        const response = await fetch(`${baseUrl}/workflows`, { headers });
        assert.equal(response.status, 401, label);
        const body = await response.json();
        assert.equal(body.error.code, 'UNAUTHENTICATED', label);
        assert.equal(body.error.message, 'Authentication failed.', label);
        assert.equal(response.headers.get('x-request-id')?.length > 0, true, label);
      }
    });

    // The valid key still works after all failed attempts.
    await withServer(makeApp(), async (baseUrl) => {
      const response = await fetch(`${baseUrl}/workflows`, { headers: authHeaders(validKey) });
      assert.equal(response.status, 200);
    });
  });

  it('isolates tenants so tenant A cannot read or change tenant B data', async () => {
    const keyA = await issueKey(contextA);
    const keyB = await issueKey(contextB);
    const workflowB = await workflows.create(contextB, {
      name: 'Tenant B flow',
      slug: 'tenant-b-flow',
      draft: validDraft(),
    });

    const app = makeApp();

    await withServer(app, async (baseUrl) => {
      const getAsA = await fetch(`${baseUrl}/workflows/${workflowB._id}`, {
        headers: authHeaders(keyA),
      });
      assert.equal(getAsA.status, 404);

      const saveAsA = await fetch(`${baseUrl}/workflows/${workflowB._id}/draft`, {
        method: 'PUT',
        headers: { 'content-type': 'application/json', ...authHeaders(keyA) },
        body: JSON.stringify({ draftRevision: 0, draft: validDraft() }),
      });
      assert.equal(saveAsA.status, 404);

      const listAsA = await fetch(`${baseUrl}/workflows`, { headers: authHeaders(keyA) });
      assert.equal(listAsA.status, 200);
      assert.deepEqual((await listAsA.json()).data, []);

      const getAsB = await fetch(`${baseUrl}/workflows/${workflowB._id}`, {
        headers: authHeaders(keyB),
      });
      assert.equal(getAsB.status, 200);
      assert.equal((await getAsB.json()).data.name, 'Tenant B flow');
    });

    const unchangedB = await workflows.findById(contextB, workflowB._id);
    assert.equal(unchangedB.draftRevision, 0);
    assert.equal(unchangedB.name, 'Tenant B flow');
  });

  it('rejects X-Tenant-Id and client tenantId spoofing', async () => {
    const keyA = await issueKey(contextA);
    const app = makeApp();

    await withServer(app, async (baseUrl) => {
      const headerSpoof = await fetch(`${baseUrl}/workflows`, {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          ...authHeaders(keyA),
          'x-tenant-id': String(tenantB._id),
        },
        body: JSON.stringify({ name: 'Spoofed', slug: 'spoofed', draft: validDraft() }),
      });
      assert.equal(headerSpoof.status, 403);
      assert.equal((await headerSpoof.json()).error.code, 'TENANT_ISOLATION_VIOLATION');

      const querySpoof = await fetch(`${baseUrl}/workflows?tenantId=${tenantB._id}`, {
        headers: authHeaders(keyA),
      });
      assert.equal(querySpoof.status, 403);
      assert.equal((await querySpoof.json()).error.code, 'TENANT_ISOLATION_VIOLATION');

      const bodySpoof = await fetch(`${baseUrl}/workflows`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', ...authHeaders(keyA) },
        body: JSON.stringify({
          tenantId: String(tenantB._id),
          name: 'Body spoof',
          slug: 'body-spoof',
        }),
      });
      assert.equal(bodySpoof.status, 403);
      assert.equal((await bodySpoof.json()).error.code, 'TENANT_ISOLATION_VIOLATION');

      // No spoofed workflow was created for either tenant.
      assert.equal(await models.Workflow.countDocuments({}), 0);

      // A matching X-Tenant-Id header does not select the tenant, but it also
      // does not conflict with the verified tenant.
      const matchingHeader = await fetch(`${baseUrl}/workflows`, {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          ...authHeaders(keyA),
          'x-tenant-id': String(tenantA._id),
        },
        body: JSON.stringify({ name: 'Owned by A', slug: 'owned-by-a' }),
      });
      assert.equal(matchingHeader.status, 201);
      const createdId = (await matchingHeader.json()).data.id;
      const stored = await models.Workflow.findById(createdId).lean().exec();
      assert.equal(String(stored.tenantId), String(tenantA._id));

      // A matching body tenantId is still rejected by the strict input schema.
      const matchingBody = await fetch(`${baseUrl}/workflows`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', ...authHeaders(keyA) },
        body: JSON.stringify({
          tenantId: String(tenantA._id),
          name: 'Body tenant',
          slug: 'body-tenant',
        }),
      });
      assert.equal(matchingBody.status, 422);
    });
  });

  it('enforces API key scopes and supports key creation, listing, identification, and revocation', async () => {
    const readOnlyKey = await issueKey(contextA, ['workflows:read']);
    const managerKey = await issueKey(contextA, ['keys:read', 'keys:write']);
    const app = makeApp();

    await withServer(app, async (baseUrl) => {
      const readList = await fetch(`${baseUrl}/workflows`, {
        headers: authHeaders(readOnlyKey),
      });
      assert.equal(readList.status, 200);

      const readCreate = await fetch(`${baseUrl}/workflows`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', ...authHeaders(readOnlyKey) },
        body: JSON.stringify({ name: 'No scope', slug: 'no-scope' }),
      });
      assert.equal(readCreate.status, 403);
      assert.equal((await readCreate.json()).error.code, 'FORBIDDEN');

      const readKeys = await fetch(`${baseUrl}/api-keys`, {
        headers: authHeaders(readOnlyKey),
      });
      assert.equal(readKeys.status, 403);

      const createKeyResponse = await fetch(`${baseUrl}/api-keys`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', ...authHeaders(managerKey) },
        body: JSON.stringify({ scopes: ['workflows:read'] }),
      });
      assert.equal(createKeyResponse.status, 201);
      const createdBody = await createKeyResponse.json();
      const newRawKey = createdBody.data.apiKey;
      const newKeyId = createdBody.data.keyId;
      assert.match(newRawKey, /^wfk_/);
      assert.deepEqual(createdBody.data.scopes, ['workflows:read']);
      assert.equal(createdBody.data.status, 'active');

      const newKeyList = await fetch(`${baseUrl}/workflows`, {
        headers: authHeaders(newRawKey),
      });
      assert.equal(newKeyList.status, 200);

      const newKeyWrite = await fetch(`${baseUrl}/workflows`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', ...authHeaders(newRawKey) },
        body: JSON.stringify({ name: 'Read only', slug: 'read-only' }),
      });
      assert.equal(newKeyWrite.status, 403);

      const listKeysResponse = await fetch(`${baseUrl}/api-keys`, {
        headers: authHeaders(managerKey),
      });
      assert.equal(listKeysResponse.status, 200);
      const listKeysBody = await listKeysResponse.json();
      assert.equal(listKeysBody.data.length, 3);
      assert.equal(
        JSON.stringify(listKeysBody).includes(newRawKey),
        false,
      );
      assert.equal(JSON.stringify(listKeysBody).includes('secretHash'), false);
      assert.equal(JSON.stringify(listKeysBody).includes('apiKey'), false);

      const identifyResponse = await fetch(`${baseUrl}/api-keys/${newKeyId}`, {
        headers: authHeaders(managerKey),
      });
      assert.equal(identifyResponse.status, 200);
      const identifyBody = await identifyResponse.json();
      assert.equal(identifyBody.data.keyId, newKeyId);
      assert.equal(identifyBody.data.status, 'active');
      assert.equal(Object.prototype.hasOwnProperty.call(identifyBody.data, 'apiKey'), false);

      const unknownKeyResponse = await fetch(`${baseUrl}/api-keys/${'a'.repeat(24)}`, {
        headers: authHeaders(managerKey),
      });
      assert.equal(unknownKeyResponse.status, 404);

      const revokeResponse = await fetch(`${baseUrl}/api-keys/${newKeyId}/revoke`, {
        method: 'POST',
        headers: authHeaders(managerKey),
      });
      assert.equal(revokeResponse.status, 200);
      assert.equal((await revokeResponse.json()).data.status, 'revoked');

      const revokedUse = await fetch(`${baseUrl}/workflows`, {
        headers: authHeaders(newRawKey),
      });
      assert.equal(revokedUse.status, 401);
      assert.equal((await revokedUse.json()).error.message, 'Authentication failed.');

      // Revocation is idempotent and keeps the original revokedAt.
      const revokeAgain = await fetch(`${baseUrl}/api-keys/${newKeyId}/revoke`, {
        method: 'POST',
        headers: authHeaders(managerKey),
      });
      assert.equal(revokeAgain.status, 200);
      assert.equal((await revokeAgain.json()).data.status, 'revoked');
    });
  });

  it('enforces the IP rate limit before authentication with HTTP 429 and Retry-After', async () => {
    const app = makeApp({
      rateLimitConfig: {
        ip: { windowMs: 60_000, limit: 3 },
        tenant: { windowMs: 60_000, limit: 1000 },
      },
    });

    await withServer(app, async (baseUrl) => {
      for (let attempt = 0; attempt < 3; attempt += 1) {
        const response = await fetch(`${baseUrl}/workflows`);
        assert.equal(response.status, 401);
      }

      const limited = await fetch(`${baseUrl}/workflows`);
      assert.equal(limited.status, 429);
      const retryAfter = Number(limited.headers.get('retry-after'));
      assert.ok(Number.isInteger(retryAfter) && retryAfter >= 1);
      const body = await limited.json();
      assert.equal(body.error.code, 'RATE_LIMITED');
      assert.equal(typeof body.error.message, 'string');
      assert.equal(Array.isArray(body.error.details), false);
    });
  });

  it('enforces the tenant rate limit per verified tenant and key with HTTP 429', async () => {
    const keyA = await issueKey(contextA, ['workflows:read']);
    const keyA2 = await issueKey(contextA, ['workflows:read']);
    const keyB = await issueKey(contextB, ['workflows:read']);
    const app = makeApp({
      rateLimitConfig: {
        ip: { windowMs: 60_000, limit: 1000 },
        tenant: { windowMs: 60_000, limit: 2 },
      },
    });

    await withServer(app, async (baseUrl) => {
      for (let attempt = 0; attempt < 2; attempt += 1) {
        const response = await fetch(`${baseUrl}/workflows`, { headers: authHeaders(keyA) });
        assert.equal(response.status, 200);
      }

      const limited = await fetch(`${baseUrl}/workflows`, { headers: authHeaders(keyA) });
      assert.equal(limited.status, 429);
      assert.ok(Number(limited.headers.get('retry-after')) >= 1);
      const limitedBody = await limited.json();
      assert.equal(limitedBody.error.code, 'RATE_LIMITED');

      // Another verified tenant key has a separate allowance.
      const otherTenant = await fetch(`${baseUrl}/workflows`, { headers: authHeaders(keyB) });
      assert.equal(otherTenant.status, 200);

      // A second key in the same tenant also has its own key bucket.
      const otherKey = await fetch(`${baseUrl}/workflows`, { headers: authHeaders(keyA2) });
      assert.equal(otherKey.status, 200);
    });
  });
});
