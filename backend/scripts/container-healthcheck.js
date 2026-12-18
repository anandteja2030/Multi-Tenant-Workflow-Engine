#!/usr/bin/env node
/**
 * Container liveness check. Uses only Node.js built-ins so the runtime image
 * does not need curl or wget. API/all roles use the public health endpoint;
 * worker roles use their internal health listener.
 */
const role = process.env.PROCESS_ROLE || 'all';
const isWorker = role === 'worker';
const port = isWorker
  ? process.env.WORKER_HEALTH_PORT || '5100'
  : process.env.PORT || '5000';
const path = isWorker ? '/health' : '/api/v1/health';
const url = `http://127.0.0.1:${port}${path}`;

async function main() {
  try {
    const response = await fetch(url, { signal: AbortSignal.timeout(3000) });
    if (!response.ok) {
      process.stderr.write(`Health check failed with status ${response.status}.\n`);
      process.exit(1);
    }
    await response.json().catch(() => null);
    process.exit(0);
  } catch (error) {
    process.stderr.write(`Health check failed: ${error?.name ?? 'Error'}.\n`);
    process.exit(1);
  }
}

main();
