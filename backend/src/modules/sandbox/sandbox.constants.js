export const SANDBOX_DEFAULTS = Object.freeze({
  maxExecutionTimeMs: 1000,
  maxScriptBytes: 10000,
  maxInputBytes: 65536,
  maxOutputBytes: 65536,
  maxWorkerMemoryMb: 64,
  maxConcurrentWorkers: 2,
  workerStartupTimeoutMs: 2000,
  workerShutdownTimeoutMs: 2000,
  maxJsonDepth: 32,
  maxJsonKeys: 10000,
  maxJsonArrayLength: 100000,
});

export function resolveSandboxConfig(input = {}) {
  const source =
    input && typeof input === 'object' && (input.config ?? input.limits ?? input.sandboxConfig ?? input) === input.config
      ? input.config
      : input && typeof input === 'object' && (input.limits ?? input.sandboxConfig)
        ? (input.limits ?? input.sandboxConfig)
        : input;

  const merged = { ...SANDBOX_DEFAULTS, ...(source && typeof source === 'object' ? source : {}) };

  const maxExecutionTimeMs = clampInteger(merged.maxExecutionTimeMs, 10, 60000, SANDBOX_DEFAULTS.maxExecutionTimeMs);
  const maxScriptBytes = clampInteger(merged.maxScriptBytes, 16, 100000, SANDBOX_DEFAULTS.maxScriptBytes);
  const maxInputBytes = clampInteger(merged.maxInputBytes, 1, 262144, SANDBOX_DEFAULTS.maxInputBytes);
  const maxOutputBytes = clampInteger(merged.maxOutputBytes, 1, 262144, SANDBOX_DEFAULTS.maxOutputBytes);
  const maxWorkerMemoryMb = clampInteger(merged.maxWorkerMemoryMb, 16, 512, SANDBOX_DEFAULTS.maxWorkerMemoryMb);
  const maxConcurrentWorkers = clampInteger(merged.maxConcurrentWorkers, 1, 64, SANDBOX_DEFAULTS.maxConcurrentWorkers);
  const workerStartupTimeoutMs = clampInteger(
    merged.workerStartupTimeoutMs,
    10,
    30000,
    SANDBOX_DEFAULTS.workerStartupTimeoutMs,
  );
  const workerShutdownTimeoutMs = clampInteger(
    merged.workerShutdownTimeoutMs,
    10,
    30000,
    SANDBOX_DEFAULTS.workerShutdownTimeoutMs,
  );

  return Object.freeze({
    maxExecutionTimeMs,
    maxScriptBytes,
    maxInputBytes,
    maxOutputBytes,
    maxWorkerMemoryMb,
    maxConcurrentWorkers,
    workerStartupTimeoutMs,
    workerShutdownTimeoutMs,
    maxJsonDepth: clampInteger(merged.maxJsonDepth, 1, 128, SANDBOX_DEFAULTS.maxJsonDepth),
    maxJsonKeys: clampInteger(merged.maxJsonKeys, 1, 100000, SANDBOX_DEFAULTS.maxJsonKeys),
    maxJsonArrayLength: clampInteger(
      merged.maxJsonArrayLength,
      1,
      1000000,
      SANDBOX_DEFAULTS.maxJsonArrayLength,
    ),
  });
}

function clampInteger(value, min, max, fallback) {
  const numeric = Number(value);
  if (!Number.isInteger(numeric)) {
    return fallback;
  }
  return Math.min(max, Math.max(min, numeric));
}