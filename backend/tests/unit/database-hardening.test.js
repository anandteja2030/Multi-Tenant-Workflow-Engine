import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { createApp } from '../../src/app.js';
import {
  connectDatabase,
  disconnectDatabase,
  getDatabase,
  isDatabaseConnected,
} from '../../src/db/connection.js';
import {
  DatabaseConfigurationError,
  DatabaseConnectionError,
  DatabaseNotConnectedError,
} from '../../src/shared/errors/index.js';

async function withServer(app, run) {
  const server = await new Promise((resolve) => {
    const instance = app.listen(0, '127.0.0.1', () => resolve(instance));
  });
  const { port } = server.address();
  try {
    await run(`http://127.0.0.1:${port}`);
  } finally {
    await new Promise((resolve, reject) =>
      server.close((error) => (error ? reject(error) : resolve())),
    );
  }
}

describe('API quality and database failure handling', () => {
  it('serves liveness, readiness 503, docs, and safe 404s without a database', async () => {
    const app = createApp();

    await withServer(app, async (baseUrl) => {
      const health = await fetch(`${baseUrl}/api/v1/health`);
      assert.equal(health.status, 200);
      assert.equal((await health.json()).status, 'ok');

      const ready = await fetch(`${baseUrl}/api/v1/ready`);
      assert.equal(ready.status, 503);
      const readyBody = await ready.json();
      assert.equal(readyBody.status, 'not_ready');
      assert.equal(readyBody.database, 'disconnected');

      const specResponse = await fetch(`${baseUrl}/api/v1/openapi.json`);
      assert.equal(specResponse.status, 200);
      const spec = await specResponse.json();
      assert.equal(spec.openapi, '3.0.3');
      assert.ok(spec.paths['/workflows']);
      assert.ok(spec.paths['/api-keys/{keyId}/rotate']);

      const docs = await fetch(`${baseUrl}/api/v1/docs`);
      assert.equal(docs.status, 200);
      assert.match(docs.headers.get('content-type') ?? '', /text\/html/);
      assert.match(await docs.text(), /swagger-ui/);

      const missing = await fetch(`${baseUrl}/api/v1/does-not-exist`);
      assert.equal(missing.status, 404);
      const missingBody = await missing.json();
      assert.equal(missingBody.error.code, 'NOT_FOUND');

      assert.equal(missing.headers.get('x-powered-by'), null);
      assert.equal(missing.headers.get('x-content-type-options'), 'nosniff');
      assert.ok(missing.headers.get('x-request-id'));
      assert.match(missing.headers.get('content-security-policy') ?? '', /default-src 'self'/);
    });
  });

  it('wraps unreachable MongoDB failures and stays disconnected', async () => {
    await assert.rejects(
      () =>
        connectDatabase({
          uri: 'mongodb://127.0.0.1:1',
          dbName: 'workflow_engine',
          serverSelectionTimeoutMS: 250,
        }),
      (error) => error instanceof DatabaseConnectionError && error.status === 503,
    );

    assert.equal(isDatabaseConnected(), false);
    assert.throws(
      () => getDatabase(),
      (error) => error instanceof DatabaseNotConnectedError && error.status === 503,
    );
    // Disconnect is idempotent when no connection exists.
    assert.equal(await disconnectDatabase(), undefined);
  });

  it('rejects invalid server selection timeout configuration before connecting', async () => {
    await assert.rejects(
      () =>
        connectDatabase({
          uri: 'mongodb://127.0.0.1:27017',
          dbName: 'workflow_engine',
          serverSelectionTimeoutMS: 10,
        }),
      (error) => error instanceof DatabaseConfigurationError && error.status === 500,
    );
  });
});
