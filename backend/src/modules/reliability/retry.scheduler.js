import { env } from '../../config/env.js';
import { createVerifiedTenantContext } from '../../db/tenant-context.js';
import { createTenantRepository } from '../tenants/tenant.repository.js';

/**
 * Bounded MongoDB-backed retry scheduler. One poll wakes due retry records,
 * resolves expired claims as UNCERTAIN, and resumes at most batchSize records
 * per tenant per poll. It is a single-instance scheduler for the zero-cost
 * deployment; atomic MongoDB claims keep multiple instances from running the
 * same retry at the same time.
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
  };

  let timer = null;
  let inFlight = null;
  let stopped = false;

  async function pollTenants() {
    const results = [];
    const tenants = await repository.list();

    for (const tenant of tenants) {
      if (tenant.status !== 'active') {
        continue;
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
    isRunning: () => Boolean(inFlight),
  });
}
