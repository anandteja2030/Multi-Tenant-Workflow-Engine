import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { createSandboxManager } from '../../src/modules/sandbox/sandbox.manager.js';

describe('Week 3 isolated transformation sandbox', () => {
  it('runs a valid transformation and returns JSON-compatible output', async () => {
    const sandbox = createSandboxManager({ maxConcurrentWorkers: 2 });
    const result = await sandbox.execute({
      script: 'return { value: input.value * 2, items: [1, 2, 3] };',
      input: { value: 21 },
    });

    assert.deepEqual(result.output, { value: 42, items: [1, 2, 3] });
    assert.ok(result.durationMs >= 0);
    assert.equal(sandbox.getActiveWorkerCount(), 0);
    await sandbox.shutdown();
  });

  it('supports the run alias and repeated executions', async () => {
    const sandbox = createSandboxManager({ maxConcurrentWorkers: 2 });
    const first = await sandbox.run('return input.n + 1;', { n: 1 });
    const second = await sandbox.run('return input.n + 1;', { n: 2 });

    assert.equal(first.output, 2);
    assert.equal(second.output, 3);
    await sandbox.shutdown();
  });

  it('rejects invalid scripts before starting a worker', async () => {
    const sandbox = createSandboxManager({ maxConcurrentWorkers: 2 });
    await assert.rejects(
      () => sandbox.execute({ script: 'return process.env.SECRET;', input: {} }),
      (error) => error.code === 'SANDBOX_INVALID_SCRIPT',
    );
    assert.equal(sandbox.getActiveWorkerCount(), 0);
    await sandbox.shutdown();
  });

  it('rejects invalid input', async () => {
    const sandbox = createSandboxManager({ maxConcurrentWorkers: 2 });
    await assert.rejects(
      () => sandbox.execute({ script: 'return input;', input: { fn: () => 1 } }),
      (error) => error.code === 'SANDBOX_INVALID_JSON',
    );
    await sandbox.shutdown();
  });

  it('rejects malformed script output', async () => {
    const sandbox = createSandboxManager({ maxConcurrentWorkers: 2 });
    await assert.rejects(
      () => sandbox.execute({ script: 'return () => 1;', input: {} }),
      (error) => error.code === 'SANDBOX_INVALID_OUTPUT',
    );
    await sandbox.shutdown();
  });

  it('enforces the script timeout and terminates the worker', async () => {
    const sandbox = createSandboxManager({
      maxExecutionTimeMs: 50,
      maxConcurrentWorkers: 2,
    });
    const startedAt = Date.now();

    await assert.rejects(
      () => sandbox.execute({ script: 'while (true) {}', input: {} }),
      (error) => error.code === 'SANDBOX_TIMEOUT',
    );

    assert.ok(Date.now() - startedAt < 2000);
    assert.equal(sandbox.getActiveWorkerCount(), 0);
    await sandbox.shutdown();
  });

  it('rejects oversized scripts, input, and output', async () => {
    const sandbox = createSandboxManager({
      maxScriptBytes: 32,
      maxInputBytes: 8,
      maxOutputBytes: 8,
      maxConcurrentWorkers: 2,
    });

    await assert.rejects(
      () => sandbox.execute({ script: 'return "this script is too long for the configured limit";', input: {} }),
      (error) => error.code === 'SANDBOX_SCRIPT_TOO_LARGE',
    );

    await assert.rejects(
      () => sandbox.execute({ script: 'return 1;', input: { value: 'too-long-input' } }),
      (error) => error.code === 'SANDBOX_PAYLOAD_TOO_LARGE',
    );

    await assert.rejects(
      () => sandbox.execute({ script: 'return "0123456789";', input: {} }),
      (error) => error.code === 'SANDBOX_OUTPUT_TOO_LARGE',
    );

    await sandbox.shutdown();
  });

  it('enforces the concurrency limit', async () => {
    const sandbox = createSandboxManager({
      maxExecutionTimeMs: 100,
      maxConcurrentWorkers: 1,
    });

    const first = sandbox.execute({ script: 'while (true) {}', input: {} });
    await assert.rejects(
      () => sandbox.execute({ script: 'return 1;', input: {} }),
      (error) => error.code === 'SANDBOX_CONCURRENCY_LIMIT',
    );

    await assert.rejects(() => first, (error) => error.code === 'SANDBOX_TIMEOUT');
    assert.equal(sandbox.getActiveWorkerCount(), 0);
    await sandbox.shutdown();
  });

  it('does not expose environment variables or secrets to scripts', async () => {
    const sandbox = createSandboxManager({ maxConcurrentWorkers: 2 });
    await assert.rejects(
      () => sandbox.execute({ script: 'return process.env.API_KEY_PEPPER;', input: {} }),
      (error) => error.code === 'SANDBOX_INVALID_SCRIPT',
    );
    await sandbox.shutdown();
  });

  it('records a script runtime failure without exposing internals', async () => {
    const sandbox = createSandboxManager({ maxConcurrentWorkers: 2 });
    await assert.rejects(
      () => sandbox.execute({ script: 'throw new Error("boom");', input: {} }),
      (error) => error.code === 'SANDBOX_SCRIPT_ERROR' && !String(error.message).includes('secret'),
    );
    await sandbox.shutdown();
  });
});