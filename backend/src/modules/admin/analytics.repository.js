import mongoose from 'mongoose';
import { requireTenantContext } from '../../db/tenant-context.js';
import { runDatabaseOperation } from '../../db/repository-utils.js';
import { ACTIVE_EXECUTION_STATUSES } from '../execution/execution.constants.js';
import { ForbiddenError } from '../../shared/errors/index.js';
import { isPlatformAdmin } from './rbac.js';

const { ObjectId } = mongoose.Types;

function toObjectId(value) {
  return new ObjectId(String(value));
}

function tenantScope(tenantId) {
  return tenantId ? { tenantId: toObjectId(tenantId) } : {};
}

function rangeMatch(field, range) {
  return { [field]: { $gte: range.from, $lte: range.to } };
}

function assertPlatformAuth(auth) {
  if (!isPlatformAdmin(auth)) {
    throw new ForbiddenError();
  }
}

function percentileInput(field, p) {
  return { input: field, p: [p], method: 'approximate' };
}

function firstPercentile(value) {
  if (Array.isArray(value)) {
    return value.length > 0 ? value[0] : null;
  }
  return value ?? null;
}

function roundMetric(value) {
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    return null;
  }
  return Math.round(value * 100) / 100;
}

function emptyStats() {
  return {
    averageMs: null,
    medianMs: null,
    p95Ms: null,
    maxMs: null,
    sampleCount: 0,
  };
}

/**
 * Computes exact interpolated median and p95 with two bounded aggregations:
 * one grouped summary and one sorted rank lookup. No duration rows are loaded
 * into application memory.
 */
async function computePercentileStats(model, basePipeline) {
  const summaryRows = await model
    .aggregate([
      ...basePipeline,
      {
        $group: {
          _id: null,
          averageMs: { $avg: '$durationMs' },
          maxMs: { $max: '$durationMs' },
          sampleCount: { $sum: 1 },
        },
      },
    ])
    .exec();
  const summary = summaryRows[0];

  if (!summary || summary.sampleCount === 0) {
    return emptyStats();
  }

  const n = summary.sampleCount;
  const positionFor = (p) => {
    const zeroBased = (n - 1) * p;
    const low = Math.floor(zeroBased) + 1;
    const high = Math.ceil(zeroBased) + 1;
    return { low, high, fraction: zeroBased - Math.floor(zeroBased) };
  };
  const medianPos = positionFor(0.5);
  const p95Pos = positionFor(0.95);
  const ranks = [
    ...new Set([medianPos.low, medianPos.high, p95Pos.low, p95Pos.high]),
  ];

  const rankRows = await model
    .aggregate([
      ...basePipeline,
      {
        $setWindowFields: {
          sortBy: { durationMs: 1 },
          output: { rank: { $documentNumber: {} } },
        },
      },
      { $match: { rank: { $in: ranks } } },
      { $project: { _id: 0, rank: 1, durationMs: 1 } },
    ])
    .exec();
  const rankMap = new Map(rankRows.map((row) => [row.rank, row.durationMs]));
  const valueAt = (position) => {
    const low = rankMap.get(position.low);
    const high = rankMap.get(position.high);
    if (low === undefined || high === undefined) return null;
    return low + (high - low) * position.fraction;
  };

  return {
    averageMs: roundMetric(summary.averageMs),
    medianMs: roundMetric(valueAt(medianPos)),
    p95Ms: roundMetric(valueAt(p95Pos)),
    maxMs: roundMetric(summary.maxMs),
    sampleCount: n,
  };
}

function bucketExpression(dateExpression, bucket) {
  return {
    $dateTrunc: {
      date: dateExpression,
      unit: bucket,
      timezone: 'UTC',
    },
  };
}

function buildModelHelpers(models) {
  const {
    Tenant,
    Workflow,
    WorkflowExecution,
    NodeExecution,
    RetryTask,
    DeadLetterRecord,
    Saga,
  } = models;

  if (!Tenant || !Workflow || !WorkflowExecution || !NodeExecution || !RetryTask || !DeadLetterRecord || !Saga) {
    throw new TypeError('Analytics models are required.');
  }

  return { Tenant, Workflow, WorkflowExecution, NodeExecution, RetryTask, DeadLetterRecord, Saga };
}

export function createAnalyticsRepository(models) {
  const {
    Tenant,
    Workflow,
    WorkflowExecution,
    NodeExecution,
    RetryTask,
    DeadLetterRecord,
    Saga,
  } = buildModelHelpers(models);

  // Platform queries still use tenant-leading indexes: resolve tenant IDs and
  // pass them as an $in filter instead of scanning cross-tenant collections.
  async function resolvePlatformScope() {
    const tenants = await Tenant.find({}).select('_id').lean().exec();
    return { tenantId: { $in: tenants.map((tenant) => tenant._id) } };
  }

  async function computeSummary(tenantId, range, dayStart, scopeOverride = null) {
    const scope = scopeOverride ?? tenantScope(tenantId);

    const [
      executionRows,
      activeExecutions,
      executionsToday,
      retryRows,
      retryTodayRows,
      retryExhausted,
      dlqCreatedInRange,
      openDlqItems,
      compensationFailures,
      workflowsTotal,
    ] = await Promise.all([
      WorkflowExecution.aggregate([
        { $match: { ...scope, ...rangeMatch('createdAt', range) } },
        {
          $group: {
            _id: null,
            total: { $sum: 1 },
            completed: { $sum: { $cond: [{ $eq: ['$status', 'COMPLETED'] }, 1, 0] } },
            failed: { $sum: { $cond: [{ $eq: ['$status', 'FAILED'] }, 1, 0] } },
            compensated: { $sum: { $cond: [{ $eq: ['$status', 'COMPENSATED'] }, 1, 0] } },
            cancelled: { $sum: { $cond: [{ $eq: ['$status', 'CANCELLED'] }, 1, 0] } },
          },
        },
      ]).exec(),
      WorkflowExecution.countDocuments({
        ...scope,
        status: { $in: ACTIVE_EXECUTION_STATUSES },
      }).exec(),
      WorkflowExecution.countDocuments({
        ...scope,
        createdAt: { $gte: dayStart },
      }).exec(),
      NodeExecution.aggregate([
        { $match: { ...scope, ...rangeMatch('createdAt', range) } },
        {
          $group: {
            _id: null,
            retryAttempts: { $sum: { $ifNull: ['$retryCount', 0] } },
          },
        },
      ]).exec(),
      NodeExecution.aggregate([
        { $match: { ...scope, createdAt: { $gte: dayStart } } },
        {
          $group: {
            _id: null,
            retryAttempts: { $sum: { $ifNull: ['$retryCount', 0] } },
          },
        },
      ]).exec(),
      RetryTask.countDocuments({
        ...scope,
        status: 'EXHAUSTED',
        ...rangeMatch('lastAttemptAt', range),
      }).exec(),
      DeadLetterRecord.countDocuments({
        ...scope,
        ...rangeMatch('createdAt', range),
      }).exec(),
      DeadLetterRecord.countDocuments({ ...scope, status: 'OPEN' }).exec(),
      countCompensationFailuresWithModel(Saga, scope, range),
      tenantId ? Workflow.countDocuments({ tenantId: toObjectId(tenantId) }).exec() : Promise.resolve(null),
    ]);

    const execution = executionRows[0] ?? {};

    return {
      workflowsTotal: workflowsTotal ?? null,
      executionsInRange: execution.total ?? 0,
      completedExecutions: execution.completed ?? 0,
      failedExecutions: execution.failed ?? 0,
      compensatedExecutions: execution.compensated ?? 0,
      cancelledExecutions: execution.cancelled ?? 0,
      activeExecutions,
      executionsToday,
      retryAttempts: retryRows[0]?.retryAttempts ?? 0,
      retryAttemptsToday: retryTodayRows[0]?.retryAttempts ?? 0,
      retryExhausted,
      compensationFailures,
      dlqCreatedInRange,
      openDlqItems,
    };
  }

  async function countCompensationFailuresWithModel(SagaModel, scope, range) {
    const rows = await SagaModel.aggregate([
      {
        $match: {
          ...scope,
          updatedAt: { $gte: range.from, $lte: range.to },
        },
      },
      { $unwind: '$steps' },
      {
        $unwind: {
          path: '$steps.compensation.attemptHistory',
          preserveNullAndEmptyArrays: false,
        },
      },
      {
        $match: {
          'steps.compensation.attemptHistory.status': { $in: ['FAILED', 'UNCERTAIN'] },
          'steps.compensation.attemptHistory.completedAt': {
            $gte: range.from,
            $lte: range.to,
          },
        },
      },
      { $count: 'count' },
    ]).exec();

    return rows[0]?.count ?? 0;
  }

  async function computeTimeSeries(tenantId, range, bucket, scopeOverride = null) {
    const scope = scopeOverride ?? tenantScope(tenantId);
    const bucketGroup = (field) => ({
      _id: bucketExpression(field, bucket),
    });

    const [executionRows, retryRows, dlqRows, compensationRows, latencyRows] = await Promise.all([
      WorkflowExecution.aggregate([
        { $match: { ...scope, ...rangeMatch('createdAt', range) } },
        {
          $group: {
            ...bucketGroup('$createdAt'),
            totalExecutions: { $sum: 1 },
            completedExecutions: { $sum: { $cond: [{ $eq: ['$status', 'COMPLETED'] }, 1, 0] } },
            failedExecutions: { $sum: { $cond: [{ $eq: ['$status', 'FAILED'] }, 1, 0] } },
            compensatedExecutions: { $sum: { $cond: [{ $eq: ['$status', 'COMPENSATED'] }, 1, 0] } },
          },
        },
        { $sort: { _id: 1 } },
      ]).exec(),
      RetryTask.aggregate([
        {
          $match: {
            ...scope,
            status: 'EXHAUSTED',
            ...rangeMatch('lastAttemptAt', range),
          },
        },
        {
          $group: {
            ...bucketGroup('$lastAttemptAt'),
            retryExhausted: { $sum: 1 },
          },
        },
        { $sort: { _id: 1 } },
      ]).exec(),
      DeadLetterRecord.aggregate([
        { $match: { ...scope, ...rangeMatch('createdAt', range) } },
        {
          $group: {
            ...bucketGroup('$createdAt'),
            dlqCreated: { $sum: 1 },
          },
        },
        { $sort: { _id: 1 } },
      ]).exec(),
      Saga.aggregate([
        { $match: { ...scope, ...rangeMatch('updatedAt', range) } },
        { $unwind: '$steps' },
        {
          $unwind: {
            path: '$steps.compensation.attemptHistory',
            preserveNullAndEmptyArrays: false,
          },
        },
        {
          $match: {
            'steps.compensation.attemptHistory.status': { $in: ['FAILED', 'UNCERTAIN'] },
            'steps.compensation.attemptHistory.completedAt': {
              $gte: range.from,
              $lte: range.to,
            },
          },
        },
        {
          $group: {
            ...bucketGroup('$steps.compensation.attemptHistory.completedAt'),
            compensationFailures: { $sum: 1 },
          },
        },
        { $sort: { _id: 1 } },
      ]).exec(),
      WorkflowExecution.aggregate([
        {
          $match: {
            ...scope,
            ...rangeMatch('createdAt', range),
            startedAt: { $ne: null },
            completedAt: { $ne: null },
          },
        },
        {
          $project: {
            createdAt: 1,
            durationMs: { $subtract: ['$completedAt', '$startedAt'] },
          },
        },
        { $match: { durationMs: { $gte: 0 } } },
        {
          $group: {
            ...bucketGroup('$createdAt'),
            sampleCount: { $sum: 1 },
            averageMs: { $avg: '$durationMs' },
            medianMs: { $percentile: percentileInput('$durationMs', 0.5) },
            p95Ms: { $percentile: percentileInput('$durationMs', 0.95) },
          },
        },
        { $sort: { _id: 1 } },
      ]).exec(),
    ]);

    return {
      executionBuckets: executionRows.map((row) => ({
        bucketStart: row._id,
        totalExecutions: row.totalExecutions,
        completedExecutions: row.completedExecutions,
        failedExecutions: row.failedExecutions,
        compensatedExecutions: row.compensatedExecutions,
      })),
      retryBuckets: retryRows.map((row) => ({
        bucketStart: row._id,
        retryExhausted: row.retryExhausted,
      })),
      dlqBuckets: dlqRows.map((row) => ({
        bucketStart: row._id,
        dlqCreated: row.dlqCreated,
      })),
      compensationBuckets: compensationRows.map((row) => ({
        bucketStart: row._id,
        compensationFailures: row.compensationFailures,
      })),
      latencyBuckets: latencyRows.map((row) => ({
        bucketStart: row._id,
        sampleCount: row.sampleCount,
        averageMs: roundMetric(row.averageMs),
        medianMs: roundMetric(firstPercentile(row.medianMs)),
        p95Ms: roundMetric(firstPercentile(row.p95Ms)),
      })),
    };
  }

  async function computeLatency(tenantId, range, scopeOverride = null) {
    const scope = scopeOverride ?? tenantScope(tenantId);

    const executionBase = [
      {
        $match: {
          ...scope,
          ...rangeMatch('createdAt', range),
          startedAt: { $ne: null },
          completedAt: { $ne: null },
        },
      },
      { $project: { durationMs: { $subtract: ['$completedAt', '$startedAt'] } } },
      { $match: { durationMs: { $gte: 0 } } },
    ];
    const nodeBase = [
      {
        $match: {
          ...scope,
          ...rangeMatch('createdAt', range),
          status: { $in: ['COMPLETED', 'FAILED', 'UNCERTAIN'] },
          startedAt: { $ne: null },
          completedAt: { $ne: null },
        },
      },
      { $project: { durationMs: { $subtract: ['$completedAt', '$startedAt'] } } },
      { $match: { durationMs: { $gte: 0 } } },
    ];
    const retryWaitBase = [
      { $match: { ...scope, ...rangeMatch('createdAt', range) } },
      {
        $unwind: {
          path: '$attemptHistory',
          includeArrayIndex: 'attemptIndex',
          preserveNullAndEmptyArrays: false,
        },
      },
      {
        $setWindowFields: {
          partitionBy: '$_id',
          sortBy: { attemptIndex: 1 },
          output: {
            previousCompletedAt: {
              $shift: {
                output: '$attemptHistory.completedAt',
                by: -1,
                default: null,
              },
            },
          },
        },
      },
      {
        $match: {
          attemptIndex: { $gt: 0 },
          previousCompletedAt: { $ne: null },
          'attemptHistory.startedAt': { $ne: null },
        },
      },
      {
        $project: {
          waitMs: { $subtract: ['$attemptHistory.startedAt', '$previousCompletedAt'] },
        },
      },
      { $match: { waitMs: { $gte: 0 } } },
      { $project: { durationMs: '$waitMs' } },
    ];
    const scheduledDelayBase = [
      { $match: { ...scope, ...rangeMatch('createdAt', range) } },
      {
        $project: {
          durationMs: {
            $cond: [
              { $gt: ['$nextAttemptAt', '$lastAttemptAt'] },
              { $subtract: ['$nextAttemptAt', '$lastAttemptAt'] },
              0,
            ],
          },
        },
      },
    ];

    const [
      execution,
      node,
      retryWait,
      scheduledRetryDelay,
      pendingRetries,
    ] = await Promise.all([
      computePercentileStats(WorkflowExecution, executionBase),
      computePercentileStats(NodeExecution, nodeBase),
      computePercentileStats(RetryTask, retryWaitBase),
      computePercentileStats(RetryTask, scheduledDelayBase),
      RetryTask.countDocuments({ ...scope, status: 'PENDING' }).exec(),
    ]);

    return {
      execution,
      node,
      retryWait,
      scheduledRetryDelay,
      pendingRetries,
      workerUtilization: {
        available: false,
        activeWorkerCount: null,
        reason:
          'The current architecture is one API process with no separate worker pool. Metrics show execution-processing latency.',
      },
    };
  }

  async function computeFailureBreakdown(scope, range) {
    const [categoryRows, errorCodeRows, workflowRows, nodeRows] = await Promise.all([
      DeadLetterRecord.aggregate([
        { $match: { ...scope, ...rangeMatch('createdAt', range) } },
        {
          $group: {
            _id: { $ifNull: ['$failureCategory', 'UNKNOWN'] },
            count: { $sum: 1 },
          },
        },
        { $sort: { count: -1, _id: 1 } },
        { $limit: 20 },
        { $project: { _id: 0, category: '$_id', count: 1 } },
      ]).exec(),
      WorkflowExecution.aggregate([
        {
          $match: {
            ...scope,
            ...rangeMatch('createdAt', range),
            status: { $in: ['FAILED', 'COMPENSATED'] },
          },
        },
        {
          $group: {
            _id: { $ifNull: ['$error.code', 'UNKNOWN'] },
            count: { $sum: 1 },
          },
        },
        { $sort: { count: -1, _id: 1 } },
        { $limit: 20 },
        { $project: { _id: 0, code: '$_id', count: 1 } },
      ]).exec(),
      WorkflowExecution.aggregate([
        {
          $match: {
            ...scope,
            ...rangeMatch('createdAt', range),
            status: 'FAILED',
          },
        },
        {
          $group: {
            _id: '$workflowId',
            tenantId: { $first: '$tenantId' },
            failedExecutions: { $sum: 1 },
          },
        },
        { $sort: { failedExecutions: -1, _id: 1 } },
        { $limit: 10 },
        {
          $lookup: {
            from: 'workflows',
            let: { workflowId: '$_id', tenantId: '$tenantId' },
            pipeline: [
              {
                $match: {
                  $expr: {
                    $and: [
                      { $eq: ['$_id', '$$workflowId'] },
                      { $eq: ['$tenantId', '$$tenantId'] },
                    ],
                  },
                },
              },
              { $project: { name: 1, slug: 1, _id: 0 } },
            ],
            as: 'workflow',
          },
        },
        {
          $project: {
            _id: 0,
            workflowId: { $toString: '$_id' },
            workflowName: {
              $ifNull: [{ $arrayElemAt: ['$workflow.name', 0] }, 'Unknown workflow'],
            },
            workflowSlug: {
              $ifNull: [{ $arrayElemAt: ['$workflow.slug', 0] }, null],
            },
            failedExecutions: 1,
          },
        },
      ]).exec(),
      NodeExecution.aggregate([
        {
          $match: {
            ...scope,
            ...rangeMatch('createdAt', range),
            status: { $in: ['FAILED', 'UNCERTAIN'] },
          },
        },
        { $sort: { completedAt: 1 } },
        {
          $group: {
            _id: {
              nodeId: '$nodeId',
              action: { $ifNull: ['$action', 'unknown'] },
            },
            failureCount: { $sum: 1 },
            lastFailureAt: { $max: '$completedAt' },
          },
        },
        { $sort: { failureCount: -1, '_id.nodeId': 1 } },
        { $limit: 10 },
        {
          $project: {
            _id: 0,
            nodeId: '$_id.nodeId',
            action: '$_id.action',
            failureCount: 1,
            lastFailureAt: 1,
          },
        },
      ]).exec(),
    ]);

    return {
      categories: categoryRows,
      errorCodes: errorCodeRows,
      workflows: workflowRows,
      nodes: nodeRows,
    };
  }

  async function computeRecentDlq(scope, range, limit, includeTenant) {
    const pipeline = [
      { $match: { ...scope, ...rangeMatch('createdAt', range) } },
      { $sort: { createdAt: -1, _id: -1 } },
      { $limit: limit },
    ];

    if (includeTenant) {
      pipeline.push({
        $lookup: {
          from: 'tenants',
          let: { tenantId: '$tenantId' },
          pipeline: [
            { $match: { $expr: { $eq: ['$_id', '$$tenantId'] } } },
            { $project: { slug: 1, _id: 0 } },
          ],
          as: 'tenant',
        },
      });
    }

    pipeline.push({
      $project: {
        _id: 0,
        dlqId: 1,
        executionId: 1,
        workflowId: { $toString: '$workflowId' },
        nodeId: 1,
        failureCategory: 1,
        status: 1,
        attemptCount: { $size: { $ifNull: ['$attemptHistory', []] } },
        error: {
          code: { $ifNull: ['$error.code', 'UNKNOWN'] },
          message: { $ifNull: ['$error.message', 'The task failed.'] },
          statusCode: { $ifNull: ['$error.statusCode', null] },
        },
        createdAt: 1,
        lastAttemptAt: 1,
        ...(includeTenant
          ? {
              tenantSlug: {
                $ifNull: [{ $arrayElemAt: ['$tenant.slug', 0] }, null],
              },
            }
          : {}),
      },
    });

    return DeadLetterRecord.aggregate(pipeline).exec();
  }

  async function computeRecentFailures(scope, range, { limit, skip }, includeTenant) {
    const itemPipeline = [{ $skip: skip }, { $limit: limit }];

    if (includeTenant) {
      itemPipeline.push({
        $lookup: {
          from: 'tenants',
          let: { tenantId: '$tenantId' },
          pipeline: [
            { $match: { $expr: { $eq: ['$_id', '$$tenantId'] } } },
            { $project: { slug: 1, _id: 0 } },
          ],
          as: 'tenant',
        },
      });
    }

    itemPipeline.push({
      $project: {
        _id: 0,
        executionId: 1,
        workflowId: { $toString: '$workflowId' },
        status: 1,
        error: {
          code: { $ifNull: ['$error.code', 'EXECUTION_ERROR'] },
          message: { $ifNull: ['$error.message', 'The execution failed.'] },
          nodeId: { $ifNull: ['$error.nodeId', null] },
        },
        createdAt: 1,
        startedAt: 1,
        completedAt: 1,
        ...(includeTenant
          ? {
              tenantSlug: {
                $ifNull: [{ $arrayElemAt: ['$tenant.slug', 0] }, null],
              },
            }
          : {}),
      },
    });

    const rows = await WorkflowExecution.aggregate([
      {
        $match: {
          ...scope,
          ...rangeMatch('createdAt', range),
          status: { $in: ['FAILED', 'COMPENSATED'] },
        },
      },
      { $sort: { createdAt: -1, _id: -1 } },
      {
        $facet: {
          items: itemPipeline,
          total: [{ $count: 'count' }],
        },
      },
    ]).exec();

    const result = rows[0] ?? { items: [], total: [] };
    return {
      items: result.items ?? [],
      total: result.total?.[0]?.count ?? 0,
    };
  }

  async function computeTenantUsageMap(tenantIds, range, dayStart) {
    const map = new Map();

    if (tenantIds.length === 0) {
      return map;
    }

    const ids = tenantIds.map(toObjectId);
    const tenantFilter = { tenantId: { $in: ids } };

    for (const id of tenantIds) {
      map.set(id, {
        workflowsTotal: 0,
        executionsInRange: 0,
        completedExecutionsInRange: 0,
        failedExecutionsInRange: 0,
        activeExecutions: 0,
        executionsToday: 0,
        retryAttemptsToday: 0,
        retryExhaustedInRange: 0,
        openDlqItems: 0,
        dlqCreatedInRange: 0,
      });
    }

    const [
      workflowRows,
      executionRangeRows,
      executionTodayRows,
      activeRows,
      retryTodayRows,
      retryExhaustedRows,
      openDlqRows,
      dlqCreatedRows,
    ] = await Promise.all([
      Workflow.aggregate([
        { $match: tenantFilter },
        { $group: { _id: '$tenantId', count: { $sum: 1 } } },
      ]).exec(),
      WorkflowExecution.aggregate([
        { $match: { ...tenantFilter, ...rangeMatch('createdAt', range) } },
        {
          $group: {
            _id: '$tenantId',
            total: { $sum: 1 },
            completed: { $sum: { $cond: [{ $eq: ['$status', 'COMPLETED'] }, 1, 0] } },
            failed: { $sum: { $cond: [{ $eq: ['$status', 'FAILED'] }, 1, 0] } },
          },
        },
      ]).exec(),
      WorkflowExecution.aggregate([
        { $match: { ...tenantFilter, createdAt: { $gte: dayStart } } },
        { $group: { _id: '$tenantId', count: { $sum: 1 } } },
      ]).exec(),
      WorkflowExecution.aggregate([
        { $match: { ...tenantFilter, status: { $in: ACTIVE_EXECUTION_STATUSES } } },
        { $group: { _id: '$tenantId', count: { $sum: 1 } } },
      ]).exec(),
      NodeExecution.aggregate([
        { $match: { ...tenantFilter, createdAt: { $gte: dayStart } } },
        {
          $group: {
            _id: '$tenantId',
            retryAttempts: { $sum: { $ifNull: ['$retryCount', 0] } },
          },
        },
      ]).exec(),
      RetryTask.aggregate([
        {
          $match: {
            ...tenantFilter,
            status: 'EXHAUSTED',
            ...rangeMatch('lastAttemptAt', range),
          },
        },
        { $group: { _id: '$tenantId', count: { $sum: 1 } } },
      ]).exec(),
      DeadLetterRecord.aggregate([
        { $match: { ...tenantFilter, status: 'OPEN' } },
        { $group: { _id: '$tenantId', count: { $sum: 1 } } },
      ]).exec(),
      DeadLetterRecord.aggregate([
        { $match: { ...tenantFilter, ...rangeMatch('createdAt', range) } },
        { $group: { _id: '$tenantId', count: { $sum: 1 } } },
      ]).exec(),
    ]);

    for (const row of workflowRows) {
      const entry = map.get(String(row._id));
      if (entry) entry.workflowsTotal = row.count;
    }
    for (const row of executionRangeRows) {
      const entry = map.get(String(row._id));
      if (entry) {
        entry.executionsInRange = row.total;
        entry.completedExecutionsInRange = row.completed;
        entry.failedExecutionsInRange = row.failed;
      }
    }
    for (const row of executionTodayRows) {
      const entry = map.get(String(row._id));
      if (entry) entry.executionsToday = row.count;
    }
    for (const row of activeRows) {
      const entry = map.get(String(row._id));
      if (entry) entry.activeExecutions = row.count;
    }
    for (const row of retryTodayRows) {
      const entry = map.get(String(row._id));
      if (entry) entry.retryAttemptsToday = row.retryAttempts;
    }
    for (const row of retryExhaustedRows) {
      const entry = map.get(String(row._id));
      if (entry) entry.retryExhaustedInRange = row.count;
    }
    for (const row of openDlqRows) {
      const entry = map.get(String(row._id));
      if (entry) entry.openDlqItems = row.count;
    }
    for (const row of dlqCreatedRows) {
      const entry = map.get(String(row._id));
      if (entry) entry.dlqCreatedInRange = row.count;
    }

    return map;
  }

  return Object.freeze({
    async getTenantSummary(context, range, dayStart) {
      const tenantId = requireTenantContext(context);
      return runDatabaseOperation(
        () => computeSummary(tenantId, range, dayStart),
        'Analytics',
      );
    },

    async getPlatformSummary(auth, range, dayStart) {
      assertPlatformAuth(auth);
      return runDatabaseOperation(async () => {
        const scope = await resolvePlatformScope();
        return computeSummary(null, range, dayStart, scope);
      }, 'Analytics');
    },

    async getTenantTimeSeries(context, range, bucket) {
      const tenantId = requireTenantContext(context);
      return runDatabaseOperation(
        () => computeTimeSeries(tenantId, range, bucket),
        'Analytics',
      );
    },

    async getPlatformTimeSeries(auth, range, bucket) {
      assertPlatformAuth(auth);
      return runDatabaseOperation(async () => {
        const scope = await resolvePlatformScope();
        return computeTimeSeries(null, range, bucket, scope);
      }, 'Analytics');
    },

    async getTenantLatency(context, range) {
      const tenantId = requireTenantContext(context);
      return runDatabaseOperation(
        () => computeLatency(tenantId, range),
        'Analytics',
      );
    },

    async getPlatformLatency(auth, range) {
      assertPlatformAuth(auth);
      return runDatabaseOperation(async () => {
        const scope = await resolvePlatformScope();
        return computeLatency(null, range, scope);
      }, 'Analytics');
    },

    async getTenantFailureBreakdown(context, range) {
      const tenantId = requireTenantContext(context);
      return runDatabaseOperation(
        () => computeFailureBreakdown(tenantScope(tenantId), range),
        'Analytics',
      );
    },

    async getPlatformFailureBreakdown(auth, range) {
      assertPlatformAuth(auth);
      return runDatabaseOperation(async () => {
        const scope = await resolvePlatformScope();
        return computeFailureBreakdown(scope, range);
      }, 'Analytics');
    },

    async getTenantRecentDlq(context, range, limit = 5) {
      const tenantId = requireTenantContext(context);
      return runDatabaseOperation(
        () => computeRecentDlq(tenantScope(tenantId), range, limit, false),
        'Analytics',
      );
    },

    async getPlatformRecentDlq(auth, range, limit = 5) {
      assertPlatformAuth(auth);
      return runDatabaseOperation(async () => {
        const scope = await resolvePlatformScope();
        return computeRecentDlq(scope, range, limit, true);
      }, 'Analytics');
    },

    async getTenantRecentFailures(context, range, pagination) {
      const tenantId = requireTenantContext(context);
      return runDatabaseOperation(
        () => computeRecentFailures(tenantScope(tenantId), range, pagination, false),
        'Analytics',
      );
    },

    async getPlatformRecentFailures(auth, range, pagination) {
      assertPlatformAuth(auth);
      return runDatabaseOperation(async () => {
        const scope = await resolvePlatformScope();
        return computeRecentFailures(scope, range, pagination, true);
      }, 'Analytics');
    },

    async getPlatformTenantUsage(auth, tenantIds, range, dayStart) {
      assertPlatformAuth(auth);
      return runDatabaseOperation(
        () => computeTenantUsageMap(tenantIds, range, dayStart),
        'Analytics',
      );
    },
  });
}
