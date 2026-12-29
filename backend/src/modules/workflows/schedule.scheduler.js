import { env } from '../../config/env.js';
import { createVerifiedTenantContext } from '../../db/tenant-context.js';

const BATCH_LIMIT = 20;

/**
 * Bounded MongoDB-backed schedule runner. Each poll finds workflows whose
 * nextRunAt is due, advances nextRunAt atomically, and starts the latest
 * published version for the workflow. An atomic advance keeps two workers from
 * running the same scheduled slot. A workflow that is still busy is skipped
 * until the next slot.
 */
export function createScheduleScheduler({
  models,
  getExecutionService,
  logger,
  config = {},
  now = () => new Date(),
}) {
  if (!models?.Workflow) {
    throw new TypeError('A schedule scheduler needs the Workflow model.');
  }
  if (typeof getExecutionService !== 'function') {
    throw new TypeError('A schedule scheduler needs an execution service provider.');
  }

  const settings = {
    pollIntervalMs: config.pollIntervalMs ?? env.SCHEDULE_SCHEDULER_POLL_INTERVAL_MS,
  };

  let timer = null;
  let inFlight = null;
  let stopped = false;

  async function runOnce() {
    const current = now();
    const tenants = await models.Tenant.find({ status: 'active' })
      .select('_id')
      .lean()
      .exec();
    const due = [];

    // Query one tenant at a time so the tenant-first index is used and every
    // read carries a tenant scope.
    for (const tenant of tenants) {
      const items = await models.Workflow.find({
        tenantId: tenant._id,
        scheduleIntervalMs: { $gt: 0 },
        nextRunAt: { $lte: current },
      })
        .limit(BATCH_LIMIT)
        .lean()
        .exec();
      due.push(...items);
    }

    const results = [];

    for (const workflow of due) {
      const nextRunAt = new Date(current.getTime() + workflow.scheduleIntervalMs);
      const claimed = await models.Workflow.findOneAndUpdate(
        { _id: workflow._id, tenantId: workflow.tenantId, nextRunAt: workflow.nextRunAt },
        { $set: { nextRunAt } },
        { returnDocument: 'after' },
      )
        .lean()
        .exec();

      if (!claimed || !Number.isInteger(claimed.latestVersion) || claimed.latestVersion < 1) {
        continue;
      }

      const workflowId = String(claimed._id);
      const tenantId = String(claimed.tenantId);

      try {
        const context = createVerifiedTenantContext(claimed.tenantId);
        const result = await getExecutionService().startExecution(context, {
          workflowId,
          workflowVersion: claimed.latestVersion,
          input: {
            trigger: {
              type: 'schedule',
              scheduledAt: current.toISOString(),
            },
          },
        });
        results.push({
          workflowId,
          tenantId,
          executionId: result.execution.executionId,
          status: result.execution.status,
        });
      } catch (error) {
        if (error?.code === 'ACTIVE_EXECUTION_EXISTS') {
          results.push({ workflowId, tenantId, status: 'SKIPPED_ACTIVE_EXECUTION' });
          continue;
        }
        logger?.warn?.(
          {
            workflowId,
            tenantId,
            errorName: error?.name,
            errorCode: error?.code,
          },
          'Scheduled workflow run failed',
        );
        results.push({ workflowId, tenantId, status: 'SCHEDULER_FAILED' });
      }
    }

    return results;
  }

  function run() {
    if (inFlight) {
      return inFlight;
    }
    inFlight = runOnce().finally(() => {
      inFlight = null;
    });
    return inFlight;
  }

  function start() {
    if (timer || stopped) return;
    timer = setInterval(() => {
      run().catch((error) => {
        logger?.error?.({ errorName: error?.name }, 'Schedule scheduler poll failed');
      });
    }, settings.pollIntervalMs);
    timer.unref?.();
    run().catch((error) => {
      logger?.error?.({ errorName: error?.name }, 'Initial schedule scheduler poll failed');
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
    runOnce: run,
    settings: Object.freeze({ ...settings }),
    isStarted: () => Boolean(timer) && !stopped,
    isRunning: () => Boolean(inFlight),
  });
}
