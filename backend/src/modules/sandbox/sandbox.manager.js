import { Worker } from 'node:worker_threads';
import { fileURLToPath } from 'node:url';
import {
  noteSandboxConcurrencyRejected,
  noteSandboxWorkerStarted,
  noteSandboxWorkerStopped,
} from '../../observability/runtime-metrics.js';
import { resolveSandboxConfig } from './sandbox.constants.js';
import { SandboxError } from './sandbox.errors.js';
import { serializeJson, isJsonCompatible } from './sandbox.serializer.js';
import { validateScript } from './sandbox.validation.js';

const workerUrl = new URL('./sandbox.worker.js', import.meta.url);

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function normalizeManagerOptions(options = {}) {
  if (typeof options === 'function') {
    return {};
  }
  return options && typeof options === 'object' ? options : {};
}

export function createSandboxManager(options = {}) {
  const managerOptions = normalizeManagerOptions(options);
  const config = resolveSandboxConfig(managerOptions);
  const activeWorkers = new Set();
  let shuttingDown = false;

  async function terminateWorker(worker) {
    if (!worker) {
      return;
    }
    try {
      await Promise.race([
        worker.terminate(),
        sleep(config.workerShutdownTimeoutMs),
      ]);
    } catch {
      // Termination is best effort after a timeout.
    }
  }

  async function execute(request = {}) {
    if (shuttingDown) {
      throw new SandboxError('SANDBOX_SHUTTING_DOWN', 'The sandbox manager is shutting down.');
    }

    const data = request && typeof request === 'object' && !Array.isArray(request) ? request : {};
    const script = validateScript(data.script, config.maxScriptBytes);
    const input = serializeJson(
      data.input === undefined ? null : data.input,
      'Sandbox input',
      config.maxInputBytes,
      config,
    );

    const requestedTimeout = Number(data.timeoutMs ?? data.timeout ?? config.maxExecutionTimeMs);
    const timeoutMs = Number.isInteger(requestedTimeout)
      ? Math.min(config.maxExecutionTimeMs, Math.max(10, requestedTimeout))
      : config.maxExecutionTimeMs;

    if (activeWorkers.size >= config.maxConcurrentWorkers) {
      noteSandboxConcurrencyRejected();
      throw new SandboxError(
        'SANDBOX_CONCURRENCY_LIMIT',
        'The sandbox concurrency limit has been reached.',
      );
    }

    const worker = new Worker(workerUrl, {
      workerData: {
        script,
        input,
        limits: config,
      },
      resourceLimits: {
        maxOldGenerationSizeMb: config.maxWorkerMemoryMb,
        maxYoungGenerationSizeMb: Math.max(8, Math.floor(config.maxWorkerMemoryMb / 4)),
        maxCodeRangeSizeMb: Math.max(8, Math.floor(config.maxWorkerMemoryMb / 4)),
        stackSizeMb: 4,
      },
      env: {},
    });

    activeWorkers.add(worker);
    noteSandboxWorkerStarted();
    const startedAt = Date.now();

    return new Promise((resolve, reject) => {
      let settled = false;
      let started = false;
      let startupTimer = null;
      let executionTimer = null;

      const finish = async (callback) => {
        if (settled) {
          return;
        }
        settled = true;
        if (startupTimer) {
          clearTimeout(startupTimer);
        }
        if (executionTimer) {
          clearTimeout(executionTimer);
        }
        activeWorkers.delete(worker);
        noteSandboxWorkerStopped();
        await terminateWorker(worker);
        callback();
      };

      startupTimer = setTimeout(() => {
        finish(() => {
          reject(
            new SandboxError(
              'SANDBOX_WORKER_STARTUP_TIMEOUT',
              'The sandbox worker did not start in time.',
            ),
          );
        });
      }, config.workerStartupTimeoutMs);
      startupTimer.unref?.();

      executionTimer = setTimeout(() => {
        finish(() => {
          reject(
            new SandboxError('SANDBOX_TIMEOUT', 'The sandbox script timed out.'),
          );
        });
      }, timeoutMs);
      executionTimer.unref?.();

      worker.on('message', (message) => {
        if (settled) {
          return;
        }

        if (message?.type === 'ready') {
          started = true;
          if (startupTimer) {
            clearTimeout(startupTimer);
            startupTimer = null;
          }
          return;
        }

        if (message?.type === 'result') {
          const output = message.output;
          if (!isJsonCompatible(output, config)) {
            finish(() => {
              reject(
                new SandboxError(
                  'SANDBOX_INVALID_OUTPUT',
                  'The sandbox script returned a non-JSON-compatible value.',
                ),
              );
            });
            return;
          }

          let normalized;
          try {
            normalized = serializeJson(output, 'Sandbox output', config.maxOutputBytes, config);
          } catch (error) {
            finish(() => reject(error));
            return;
          }

          finish(() => {
            resolve({
              output: normalized,
              durationMs: Math.max(0, Date.now() - startedAt),
              workerTerminated: true,
            });
          });
          return;
        }

        if (message?.type === 'error') {
          const code = message.error?.code ?? 'SANDBOX_SCRIPT_ERROR';
          const messageText = message.error?.message ?? 'The sandbox script failed.';
          finish(() => {
            reject(new SandboxError(code, messageText));
          });
          return;
        }
      });

      worker.on('error', (error) => {
        finish(() => {
          reject(
            new SandboxError(
              'SANDBOX_WORKER_ERROR',
              error?.message ?? 'The sandbox worker failed.',
            ),
          );
        });
      });

      worker.on('exit', (code) => {
        if (settled) {
          return;
        }
        if (code === 0 && started) {
          return;
        }
        finish(() => {
          reject(
            new SandboxError(
              'SANDBOX_WORKER_CRASHED',
              `The sandbox worker exited unexpectedly with code ${code}.`,
            ),
          );
        });
      });
    });
  }

  async function run(script, input = null, options = {}) {
    return execute({ script, input, ...options });
  }

  async function executeScript(request) {
    return execute(request);
  }

  async function shutdown() {
    shuttingDown = true;
    const workers = [...activeWorkers];
    activeWorkers.clear();
    await Promise.all(workers.map((worker) => terminateWorker(worker)));
  }

  return Object.freeze({
    config,
    execute,
    run,
    executeScript,
    shutdown,
    getActiveWorkerCount: () => activeWorkers.size,
  });
}

export function createSandboxService(options = {}) {
  return createSandboxManager(options);
}

export default createSandboxManager;