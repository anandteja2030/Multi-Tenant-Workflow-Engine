import { connectDatabase, disconnectDatabase } from '../../backend/src/db/connection.js';
import { computePeakOverlap, percentileStats, round } from './runtime.mjs';

function msBetween(start, end) {
  if (!start || !end) return null;
  const startMs = new Date(start).getTime();
  const endMs = new Date(end).getTime();
  if (!Number.isFinite(startMs) || !Number.isFinite(endMs) || endMs < startMs) return null;
  return endMs - startMs;
}

function countBy(items, selector) {
  const counts = {};
  for (const item of items) {
    const key = selector(item) ?? 'UNKNOWN';
    counts[key] = (counts[key] ?? 0) + 1;
  }
  return counts;
}

/**
 * Queries the isolated load-test database after a run and computes duration
 * percentiles, peak overlap, retry/scheduler lag, and DLQ counts from real
 * persisted records.
 */
export async function analyzePersistedRun({ uri, dbName, startMs, endMs }) {
  const connection = await connectDatabase({ uri, dbName });
  const { models } = connection;

  try {
    const from = new Date(startMs - 1000);
    const to = new Date(endMs + 1000);
    const createdAtFilter = { $gte: from, $lte: to };

    const [executions, nodes, retryTasks, dlqRecords, sagas] = await Promise.all([
      models.WorkflowExecution.find({ createdAt: createdAtFilter })
        .select('executionId status startedAt completedAt createdAt retry progress')
        .lean()
        .exec(),
      models.NodeExecution.find({
        createdAt: createdAtFilter,
        startedAt: { $ne: null },
        completedAt: { $ne: null },
        status: { $in: ['COMPLETED', 'FAILED', 'UNCERTAIN'] },
      })
        .select('status nodeType action startedAt completedAt')
        .lean()
        .exec(),
      models.RetryTask.find({ createdAt: createdAtFilter })
        .select('status nextAttemptAt lastAttemptAt attemptHistory firstFailedAt createdAt updatedAt')
        .lean()
        .exec(),
      models.DeadLetterRecord.find({ createdAt: createdAtFilter })
        .select('status failureCategory createdAt')
        .lean()
        .exec(),
      models.Saga.find({ createdAt: createdAtFilter }).select('status createdAt').lean().exec(),
    ]);

    const statusCounts = countBy(executions, (item) => item.status);
    const terminalStatuses = new Set(['COMPLETED', 'FAILED', 'COMPENSATED', 'CANCELLED']);
    const leftoverActive = executions.filter((item) => !terminalStatuses.has(item.status)).length;

    const executionDurations = executions
      .map((item) => msBetween(item.startedAt, item.completedAt))
      .filter((value) => value !== null);
    const nodeDurations = nodes
      .map((item) => msBetween(item.startedAt, item.completedAt))
      .filter((value) => value !== null);
    const nodeDurationsByType = {};
    const groupedNodes = {};
    for (const node of nodes) {
      const key = node.nodeType === 'task' ? `${node.nodeType}:${node.action ?? 'unknown'}` : node.nodeType;
      (groupedNodes[key] ??= []).push(node);
    }
    for (const [key, items] of Object.entries(groupedNodes)) {
      nodeDurationsByType[key] = percentileStats(
        items
          .map((item) => msBetween(item.startedAt, item.completedAt))
          .filter((value) => value !== null),
      );
    }

    const executingIntervals = executions
      .map((item) => ({
        startMs: item.startedAt ? new Date(item.startedAt).getTime() : null,
        endMs: item.completedAt ? new Date(item.completedAt).getTime() : null,
      }))
      .filter((item) => item.startMs && item.endMs);
    const activeIntervals = executions
      .map((item) => ({
        startMs: item.createdAt ? new Date(item.createdAt).getTime() : null,
        endMs: item.completedAt ? new Date(item.completedAt).getTime() : endMs,
      }))
      .filter((item) => item.startMs && item.endMs);

    const retryWaits = [];
    const schedulerLags = [];
    let retriedAttempts = 0;

    for (const retry of retryTasks) {
      const history = Array.isArray(retry.attemptHistory) ? retry.attemptHistory : [];
      for (let index = 1; index < history.length; index += 1) {
        retriedAttempts += 1;
        const previousCompletedAt = history[index - 1]?.completedAt
          ? new Date(history[index - 1].completedAt).getTime()
          : null;
        const startedAt = history[index]?.startedAt
          ? new Date(history[index].startedAt).getTime()
          : null;
        if (previousCompletedAt !== null && startedAt !== null) {
          retryWaits.push(Math.max(0, startedAt - previousCompletedAt));
        }
        if (index === 1 && retry.nextAttemptAt && startedAt !== null) {
          const dueAt = new Date(retry.nextAttemptAt).getTime();
          if (Number.isFinite(dueAt)) schedulerLags.push(startedAt - dueAt);
        }
      }
    }

    const legacyAttempts = executions.reduce(
      (total, item) => total + (Number.isInteger(item.retry?.totalRetries) ? item.retry.totalRetries : 0),
      0,
    );

    return {
      executions: {
        total: executions.length,
        terminal: executions.length - leftoverActive,
        leftoverActive,
        byStatus: statusCounts,
        peakConcurrentExecuting: computePeakOverlap(executingIntervals),
        peakConcurrentActive: computePeakOverlap(activeIntervals),
        reportedRetryAttempts: Math.max(legacyAttempts, retriedAttempts),
      },
      executionDurationMs: percentileStats(executionDurations),
      nodeDurationMs: percentileStats(nodeDurations),
      nodeDurationMsByType: nodeDurationsByType,
      nodes: {
        total: nodes.length,
        byStatus: countBy(nodes, (item) => item.status),
      },
      retries: {
        records: retryTasks.length,
        byStatus: countBy(retryTasks, (item) => item.status),
        retriedAttempts,
        retryWaitMs: percentileStats(retryWaits),
        schedulerLagMs: percentileStats(schedulerLags),
      },
      dlq: {
        createdInWindow: dlqRecords.length,
        byStatus: countBy(dlqRecords, (item) => item.status),
        byCategory: countBy(dlqRecords, (item) => item.failureCategory),
      },
      sagas: {
        total: sagas.length,
        byStatus: countBy(sagas, (item) => item.status),
        compensationRate:
          sagas.length === 0
            ? null
            : round(
                sagas.filter((item) => ['COMPENSATED', 'PARTIALLY_COMPENSATED'].includes(item.status)).length /
                  sagas.length,
                4,
              ),
      },
    };
  } finally {
    await disconnectDatabase();
  }
}
