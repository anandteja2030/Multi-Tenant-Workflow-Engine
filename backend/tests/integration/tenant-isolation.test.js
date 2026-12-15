import assert from 'node:assert/strict';
import { after, before, beforeEach, describe, it } from 'node:test';
import { MongoMemoryServer } from 'mongodb-memory-server';
import { connectDatabase, disconnectDatabase } from '../../src/db/connection.js';
import { createVerifiedTenantContext } from '../../src/db/tenant-context.js';
import { createTenantRepository } from '../../src/modules/tenants/tenant.repository.js';
import { createWorkflowRepository } from '../../src/modules/workflows/workflow.repository.js';
import {
  ConflictError,
  MissingTenantContextError,
  TenantIsolationError,
  ValidationError,
} from '../../src/shared/errors/index.js';

const DB_NAME = 'workflow_engine';

describe('tenant-isolated MongoDB foundation', () => {
  let mongoServer;
  let models;
  let tenants;
  let workflows;
  let tenantA;
  let tenantB;
  let contextA;
  let contextB;
  let workflowA;
  let workflowB;

  before(async () => {
    mongoServer = await MongoMemoryServer.create({ instance: { dbName: DB_NAME } });
    const connection = await connectDatabase({
      uri: mongoServer.getUri(DB_NAME),
      dbName: DB_NAME,
    });
    models = connection.models;
    tenants = createTenantRepository(models);
    workflows = createWorkflowRepository(models);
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

    workflowA = await workflows.create(contextA, {
      name: 'Tenant A workflow',
      slug: 'shared-slug',
    });
    workflowB = await workflows.create(contextB, {
      name: 'Tenant B workflow',
      slug: 'shared-slug',
    });
  });

  it('builds compound workflow indexes that begin with tenantId', async () => {
    const indexes = await models.Workflow.collection.indexes();
    const tenantIndexes = indexes.filter((index) => index.name !== '_id_');

    assert.ok(tenantIndexes.length >= 2);

    for (const index of tenantIndexes) {
      assert.equal(
        Object.keys(index.key)[0],
        'tenantId',
        `Index ${index.name} must begin with tenantId`,
      );
    }

    const uniqueSlugIndex = tenantIndexes.find(
      (index) => index.name === 'uniq_workflow_tenant_slug',
    );
    assert.deepEqual(uniqueSlugIndex.key, { tenantId: 1, slug: 1 });
    assert.equal(uniqueSlugIndex.unique, true);

    const updatedAtIndex = tenantIndexes.find(
      (index) => index.name === 'workflows_tenant_updated_at',
    );
    assert.deepEqual(updatedAtIndex.key, { tenantId: 1, updatedAt: -1 });
  });

  it('validates tenant fields and enforces a globally unique tenant slug', async () => {
    await assert.rejects(
      () => tenants.create({ name: 'Bad Slug Tenant', slug: 'Bad Slug' }),
      (error) => error instanceof ValidationError && error.status === 422,
    );

    await assert.rejects(
      () => tenants.create({ name: 'Duplicate Tenant', slug: 'tenant-a' }),
      (error) => error instanceof ConflictError && error.status === 409,
    );

    await assert.rejects(
      () => tenants.updateById(tenantA._id, { status: 'deleted' }),
      (error) => error instanceof ValidationError && error.status === 422,
    );
  });

  it('Tenant A can access and change its own records', async () => {
    const created = await workflows.create(contextA, {
      name: 'Onboarding',
      slug: 'onboarding',
    });

    assert.equal(String(created.tenantId), String(tenantA._id));
    assert.equal(created.draftRevision, 0);
    assert.equal(created.nextVersion, 0);
    assert.equal(created.latestVersion, null);
    assert.deepEqual(created.draft.nodes, []);
    assert.deepEqual(created.draft.edges, []);

    const found = await workflows.findById(contextA, created._id);
    assert.equal(found.name, 'Onboarding');
    assert.equal(String(found.tenantId), String(tenantA._id));

    const listed = await workflows.findMany(contextA);
    assert.deepEqual(
      listed.map((workflow) => workflow.slug).sort(),
      ['onboarding', 'shared-slug'],
    );
    assert.ok(listed.every((workflow) => String(workflow.tenantId) === String(tenantA._id)));

    const updated = await workflows.updateById(contextA, created._id, {
      name: 'Onboarding updated',
    });
    assert.equal(updated.name, 'Onboarding updated');

    const deleted = await workflows.deleteById(contextA, created._id);
    assert.equal(String(deleted._id), String(created._id));
    assert.equal(await workflows.findById(contextA, created._id), null);
  });

  it('Tenant B can access and change its own records', async () => {
    const found = await workflows.findById(contextB, workflowB._id);
    assert.equal(found.name, 'Tenant B workflow');
    assert.equal(String(found.tenantId), String(tenantB._id));

    const listed = await workflows.findMany(contextB);
    assert.equal(listed.length, 1);
    assert.equal(String(listed[0]._id), String(workflowB._id));

    const updated = await workflows.updateById(contextB, workflowB._id, {
      name: 'Tenant B updated',
    });
    assert.equal(updated.name, 'Tenant B updated');

    const deleted = await workflows.deleteById(contextB, workflowB._id);
    assert.equal(String(deleted._id), String(workflowB._id));
    assert.equal(await workflows.findById(contextB, workflowB._id), null);
  });

  it('Tenant A cannot read Tenant B records', async () => {
    assert.equal(await workflows.findById(contextA, workflowB._id), null);

    const listed = await workflows.findMany(contextA);
    assert.equal(listed.length, 1);
    assert.equal(String(listed[0]._id), String(workflowA._id));
    assert.equal(
      listed.some((workflow) => String(workflow._id) === String(workflowB._id)),
      false,
    );
  });

  it('Tenant A cannot update Tenant B records', async () => {
    const result = await workflows.updateById(contextA, workflowB._id, {
      name: 'Changed by Tenant A',
    });

    assert.equal(result, null);

    const stillOwnedByB = await workflows.findById(contextB, workflowB._id);
    assert.equal(stillOwnedByB.name, 'Tenant B workflow');
    assert.equal(String(stillOwnedByB.tenantId), String(tenantB._id));
  });

  it('Tenant A cannot delete Tenant B records', async () => {
    const result = await workflows.deleteById(contextA, workflowB._id);

    assert.equal(result, null);

    const stillOwnedByB = await workflows.findById(contextB, workflowB._id);
    assert.ok(stillOwnedByB);
    assert.equal(stillOwnedByB.name, 'Tenant B workflow');
  });

  it('rejects missing or forged tenant context before changing data', async () => {
    const forgedContext = { tenantId: String(tenantA._id) };

    const attempts = [
      ['create without context', () => workflows.create(undefined, { name: 'No owner', slug: 'no-owner' })],
      ['create with null context', () => workflows.create(null, { name: 'No owner', slug: 'no-owner' })],
      ['create with forged context', () => workflows.create(forgedContext, { name: 'No owner', slug: 'no-owner' })],
      ['read without context', () => workflows.findById(undefined, workflowA._id)],
      ['read with forged context', () => workflows.findById(forgedContext, workflowA._id)],
      ['list without context', () => workflows.findMany(undefined)],
      ['list with forged context', () => workflows.findMany(forgedContext)],
      ['update without context', () => workflows.updateById(null, workflowA._id, { name: 'Changed' })],
      ['delete without context', () => workflows.deleteById(undefined, workflowA._id)],
    ];

    for (const [label, attempt] of attempts) {
      await assert.rejects(
        attempt,
        (error) =>
          error instanceof MissingTenantContextError &&
          error.code === 'TENANT_CONTEXT_REQUIRED' &&
          error.status === 500,
        label,
      );
    }

    const remaining = await models.Workflow.find({}).lean().exec();
    assert.equal(remaining.length, 2);
    assert.equal(remaining.some((workflow) => workflow.slug === 'no-owner'), false);
    assert.equal(remaining.some((workflow) => workflow.name === 'Changed'), false);
  });

  it('rejects input that tries to override the verified tenant', async () => {
    await assert.rejects(
      () =>
        workflows.create(contextA, {
          name: 'Forged workflow',
          slug: 'forged-workflow',
          tenantId: String(tenantB._id),
        }),
      (error) => error instanceof TenantIsolationError && error.status === 403,
    );

    await assert.rejects(
      () =>
        workflows.updateById(contextA, workflowA._id, {
          name: 'Forged update',
          tenantId: String(tenantB._id),
        }),
      (error) => error instanceof TenantIsolationError && error.status === 403,
    );

    const stillOwnedByA = await workflows.findById(contextA, workflowA._id);
    assert.equal(stillOwnedByA.name, 'Tenant A workflow');
    assert.equal(String(stillOwnedByA.tenantId), String(tenantA._id));

    const allWorkflows = await models.Workflow.find({}).lean().exec();
    assert.equal(allWorkflows.length, 2);
  });

  it('enforces workflow slug uniqueness inside a tenant, not across tenants', async () => {
    assert.equal(workflowA.slug, 'shared-slug');
    assert.equal(workflowB.slug, 'shared-slug');

    await assert.rejects(
      () => workflows.create(contextA, { name: 'Duplicate A', slug: 'shared-slug' }),
      (error) => error instanceof ConflictError && error.status === 409,
    );

    const secondForB = await workflows.create(contextB, {
      name: 'Second Tenant B workflow',
      slug: 'second-workflow',
    });
    assert.equal(String(secondForB.tenantId), String(tenantB._id));
  });

  it('rejects invalid IDs with a validation error', async () => {
    await assert.rejects(
      () => workflows.findById(contextA, 'not-an-object-id'),
      (error) => error instanceof ValidationError && error.status === 422,
    );
  });
});
