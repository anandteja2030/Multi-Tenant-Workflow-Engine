import { env } from '../../config/env.js';
import { createVerifiedTenantContext } from '../../db/tenant-context.js';
import { createTenantRepository } from '../tenants/tenant.repository.js';

/**
 * Bounded MongoDB-backed retry scheduler. One poll wakes due retry records,
 * resolves expired claims as UNCERTAIN, and resumes at most batchSize records
 * per tenant per poll. Atomic tenant-scoped MongoDB claims and claim expiry
 * keep concurrent worker processes from running the same retry at the same
 * time. `concurrency` bounds how many tenants one worker processes in parallel;
 * each tenant still processes its due records sequentially.
 */
export function createRetryScheduler({
  models,
  tenantRepository,
  getExecutionService,
  logger,
  config = {},
  now = () => new Date(),
}) {
  if (typeof getExecutionService !== 'function') {
    throw new TypeError('A retry scheduler needs an execution service provider.');
  }

  const repository = tenantRepository ?? (models ? createTenantRepository(models) : null);
  if (!repository) {
    throw new TypeError('A retry scheduler needs a tenant repository.');
  }

  const settings = {
    pollIntervalMs:
      config.pollIntervalMs ?? env.RETRY_SCHEDULER_POLL_INTERVAL_MS,
    batchSize: config.batchSize ?? env.RETRY_SCHEDULER_BATCH_SIZE,
    claimTtlMs: config.claimTtlMs ?? env.RETRY_CLAIM_TTL_MS,
    concurrency: config.concurrency ?? env.WORKER_CONCURRENCY,
  };

  let timer = null;
  let inFlight = null;
  let stopped = false;

  async function processTenant(tenant, results) {
    if (tenant.status !== 'active') {
      return;
    }
    const tenantId = String(tenant._id);
    try {
      const context = createVerifiedTenantContext(tenant._id);
      const entries = await getExecutionService().processDueRetries(context, {
        limit: settings.batchSize,
        claimTtlMs: settings.claimTtlMs,
        now: now(),
      });
      for (const entry of entries) {
        results.push({ tenantId, ...entry });
      }
    } catch (error) {
      // One tenant failure does not block retries for other tenants.
      logger?.error?.(
        {
          tenantId,
          errorName: error?.name,
        },
        'Tenant retry scheduling failed',
      );
      results.push({
        tenantId,
        status: 'SCHEDULER_FAILED',
        error: { code: 'RETRY_SCHEDULER_ERROR', message: 'Retry scheduling failed.' },
      });
    }
  }

  async function pollTenants() {
    const results = [];
    const tenants = await repository.list();
    const activeTenants = tenants.filter((tenant) => tenant.status === 'active');
    const workerCount = Math.min(settings.concurrency, activeTenants.length);
    let nextIndex = 0;

    async function runWorker() {
      while (!stopped) {
        const index = nextIndex;
        nextIndex += 1;
        if (index >= activeTenants.length) {
          return;
        }
        await processTenant(activeTenants[index], results);
      }
    }

    await Promise.all(Array.from({ length: workerCount }, () => runWorker()));
    return results;
  }

  function runOnce() {
    if (inFlight) {
      return inFlight;
    }
    inFlight = pollTenants().finally(() => {
      inFlight = null;
    });
    return inFlight;
  }

  function start() {
    if (timer || stopped) return;
    timer = setInterval(() => {
      runOnce().catch((error) => {
        logger?.error?.({ errorName: error?.name }, 'Retry scheduler poll failed');
      });
    }, settings.pollIntervalMs);
    timer.unref?.();
    runOnce().catch((error) => {
      logger?.error?.({ errorName: error?.name }, 'Initial retry scheduler poll failed');
    });
  }

  async function stop() {
    stopped = true;
    if (timer) {
      clearInterval(timer);
      timer = null;
    }
    if (inFlight) {
      await inFlight.catch(() => {});
    }
  }

  return Object.freeze({
    start,
    stop,
    runOnce,
    settings: Object.freeze({ ...settings }),
    isStarted: () => Boolean(timer) && !stopped,
    isRunning: () => Boolean(inFlight),
  });
}
