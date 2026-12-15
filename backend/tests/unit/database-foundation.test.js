import assert from 'node:assert/strict';
import { test } from 'node:test';
import { connectDatabase, getDatabase, isDatabaseConnected } from '../../src/db/connection.js';
import { createTenantScopedRepository } from '../../src/db/tenant-scoped-repository.js';
import { createVerifiedTenantContext, requireTenantContext } from '../../src/db/tenant-context.js';
import {
  DatabaseConfigurationError,
  DatabaseNotConnectedError,
  MissingTenantContextError,
  ValidationError,
} from '../../src/shared/errors/index.js';

const TENANT_ID = '64b7f0c2a1b2c3d4e5f60718';
const OTHER_TENANT_ID = '64b7f0c2a1b2c3d4e5f60719';

test('getDatabase fails when no database connection exists', () => {
  assert.equal(isDatabaseConnected(), false);
  assert.throws(
    () => getDatabase(),
    (error) => error instanceof DatabaseNotConnectedError && error.status === 503,
  );
});

test('connectDatabase rejects missing or invalid database configuration', async () => {
  const invalidOptions = [
    { uri: '', dbName: 'workflow_engine' },
    { uri: 'http://not-mongodb', dbName: 'workflow_engine' },
    { uri: 'mongodb://127.0.0.1:27017', dbName: 'bad/name' },
    { uri: 'mongodb://127.0.0.1:27017', dbName: '' },
  ];

  for (const options of invalidOptions) {
    await assert.rejects(
      () => connectDatabase(options),
      (error) => error instanceof DatabaseConfigurationError && error.status === 500,
    );
  }
});

test('plain objects, missing values, and forged values are not tenant contexts', () => {
  const forgedValues = [
    undefined,
    null,
    {},
    { tenantId: TENANT_ID },
    Object.freeze({ tenantId: TENANT_ID }),
    TENANT_ID,
  ];

  for (const value of forgedValues) {
    assert.throws(
      () => requireTenantContext(value),
      (error) => error instanceof MissingTenantContextError && error.status === 500,
    );
  }
});

test('a verified tenant context is frozen and returns only its verified tenant ID', () => {
  const context = createVerifiedTenantContext(TENANT_ID);
  const otherContext = createVerifiedTenantContext(OTHER_TENANT_ID);

  assert.equal(requireTenantContext(context), TENANT_ID);
  assert.equal(requireTenantContext(otherContext), OTHER_TENANT_ID);
  assert.notEqual(context, otherContext);

  assert.throws(() => {
    context.tenantId = OTHER_TENANT_ID;
  }, TypeError);
  assert.equal(requireTenantContext(context), TENANT_ID);
});

test('invalid tenant IDs are rejected by the trusted context factory', () => {
  for (const value of ['', 'abc', 'tenant-a', 'zzzzzzzzzzzzzzzzzzzzzzzz', null, undefined]) {
    assert.throws(
      () => createVerifiedTenantContext(value),
      (error) => error instanceof ValidationError && error.status === 422,
    );
  }
});

test('a scoped repository rejects missing context before calling the model', async () => {
  let modelWasTouched = false;

  const fakeModel = {
    create() {
      modelWasTouched = true;
    },
    findOne() {
      modelWasTouched = true;
    },
  };

  const repository = createTenantScopedRepository({
    model: fakeModel,
    resourceName: 'Widget',
    createFields: ['name'],
    updateFields: ['name'],
  });

  await assert.rejects(
    () => repository.create(undefined, { name: 'No owner' }),
    MissingTenantContextError,
  );
  await assert.rejects(
    () => repository.findById({ tenantId: TENANT_ID }, TENANT_ID),
    MissingTenantContextError,
  );
  await assert.rejects(
    () => repository.findMany(null),
    MissingTenantContextError,
  );

  assert.equal(modelWasTouched, false);
});
