import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { createRetryScheduler } from '../../src/modules/reliability/retry.scheduler.js';

function tenantId(index) {
  return index.toString(16).padStart(24, '0');
}

function makeScheduler({ tenants, service, concurrency }) {
  return createRetryScheduler({
    tenantRepository: { async list() { return tenants; } },
    getExecutionService: () => service,
    logger: { error() {}, warn() {}, info() {} },
    config: {
      pollIntervalMs: 1_000,
      batchSize: 2,
      claimTtlMs: 30_000,
      concurrency,
    },
  });
}

describe('retry scheduler worker concurrency', () => {
  it('bounds concurrent tenant work and skips suspended tenants', async () => {
    const activeTenants = [1, 2, 3, 4, 5].map((value) => ({
      _id: tenantId(value),
      status: 'active',
    }));
    const suspended = { _id: tenantId(99), status: 'suspended' };
    const started = [];
    const pending = [];
    let active = 0;
    let maxActive = 0;
    const service = {
      async processDueRetries(context) {
        started.push(context.tenantId);
        active += 1;
        maxActive = Math.max(maxActive, active);
        await new Promise((resolve) => pending.push(resolve));
        active -= 1;
        return [{ executionId: `execution-${context.tenantId}`, status: 'COMPLETED' }];
      },
    };
    const scheduler = makeScheduler({
      tenants: [...activeTenants, suspended],
      service,
      concurrency: 2,
    });

    const poll = scheduler.runOnce();
    while (started.length < activeTenants.length || pending.length > 0) {
      await new Promise((resolve) => setImmediate(resolve));
      assert.ok(maxActive <= 2, 'worker concurrency must stay bounded');
      assert.ok(pending.length <= 2, 'no more than two tenants may be active');
      assert.ok(pending.length > 0, 'work must make progress');
      for (const resolve of pending.splice(0)) {
        resolve();
      }
      await new Promise((resolve) => setImmediate(resolve));
    }
    const results = await poll;

    assert.equal(started.length, activeTenants.length);
    assert.equal(new Set(started).size, activeTenants.length);
    assert.ok(!started.includes(suspended._id));
    assert.equal(maxActive, 2);
    assert.equal(results.length, activeTenants.length);
    assert.ok(results.every((entry) => entry.status === 'COMPLETED'));
    assert.equal(scheduler.settings.concurrency, 2);
  });

  it('does not claim new tenant work after stop and waits for in-flight work', async () => {
    const tenants = [1, 2, 3].map((value) => ({ _id: tenantId(value), status: 'active' }));
    const started = [];
    let release;
    const gate = new Promise((resolve) => {
      release = resolve;
    });
    const service = {
      async processDueRetries(context) {
        started.push(context.tenantId);
        await gate;
        return [{ executionId: `execution-${context.tenantId}`, status: 'COMPLETED' }];
      },
    };
    const scheduler = makeScheduler({ tenants, service, concurrency: 1 });

    const poll = scheduler.runOnce();
    await new Promise((resolve) => setImmediate(resolve));
    assert.equal(started.length, 1);

    const stop = scheduler.stop();
    release();
    const [, results] = await Promise.all([stop, poll]);

    assert.equal(started.length, 1);
    assert.equal(results.length, 1);
    assert.equal(scheduler.isStarted(), false);
    assert.equal(scheduler.isRunning(), false);
  });
});
