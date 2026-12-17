import { requireTenantContext } from '../../db/tenant-context.js';
import {
  assertPlainObject,
  assertValidObjectId,
  runDatabaseOperation,
} from '../../db/repository-utils.js';
import { NotFoundError, ValidationError } from '../../shared/errors/index.js';
import { RETRY_FAILURE_CATEGORIES } from '../execution/retry.policy.js';
import { RETRY_TASK_STATUSES } from './reliability.model.js';

const CREATE_FIELDS = Object.freeze([
  'retryId',
  'executionId',
  'workflowId',
  'nodeId',
  'attemptNumber',
  'maxAttempts',
  'firstFailedAt',
  'nextAttemptAt',
  'lastAttemptAt',
  'retryPolicy',
  'failureCategory',
  'error',
  'attemptHistory',
]);

function requireIdentifier(value, label) {
  if (typeof value !== 'string' || value.trim().length === 0 || value.length > 128) {
    throw new ValidationError(`A valid ${label} is required.`);
  }
  return value.trim();
}

function requireDate(value, label) {
  if (!(value instanceof Date) || Number.isNaN(value.getTime())) {
    throw new ValidationError(`A valid ${label} is required.`);
  }
  return value;
}

function requireCategory(value) {
  if (!RETRY_FAILURE_CATEGORIES.includes(value)) {
    throw new ValidationError('A valid retry failure category is required.');
  }
  return value;
}

function requireError(value) {
  if (!value || typeof value !== 'object' || typeof value.code !== 'string' || typeof value.message !== 'string') {
    throw new ValidationError('A sanitized retry error is required.');
  }
  return {
    code: value.code.slice(0, 80),
    message: value.message.slice(0, 500),
    ...(Number.isInteger(value.statusCode) ? { statusCode: value.statusCode } : {}),
  };
}

export function createRetryRepository(models) {
  const { RetryTask } = models;
  if (!RetryTask) {
    throw new TypeError('The RetryTask model is required.');
  }

  return Object.freeze({
    async create(context, input) {
      const tenantId = requireTenantContext(context);
      const data = assertPlainObject(input, 'Retry record');
      const safe = {};
      for (const field of CREATE_FIELDS) {
        if (Object.prototype.hasOwnProperty.call(data, field) && data[field] !== undefined) {
          safe[field] = data[field];
        }
      }
      safe.retryId = requireIdentifier(safe.retryId, 'retry ID');
      safe.executionId = requireIdentifier(safe.executionId, 'execution ID');
      safe.workflowId = assertValidObjectId(safe.workflowId, 'Workflow');
      safe.nodeId = requireIdentifier(safe.nodeId, 'node ID');
      safe.failureCategory = requireCategory(safe.failureCategory);
      safe.error = requireError(safe.error);
      requireDate(safe.firstFailedAt, 'first failure time');
      requireDate(safe.nextAttemptAt, 'next attempt time');
      requireDate(safe.lastAttemptAt, 'last attempt time');

      return runDatabaseOperation(async () => {
        const document = await RetryTask.create({
          ...safe,
          tenantId,
          status: 'PENDING',
          claimId: null,
          claimedAt: null,
          claimExpiresAt: null,
        });
        return document.toObject();
      }, 'RetryTask');
    },

    async findByExecutionNode(context, executionId, nodeId) {
      const tenantId = requireTenantContext(context);
      const normalizedExecutionId = requireIdentifier(executionId, 'execution ID');
      const normalizedNodeId = requireIdentifier(nodeId, 'node ID');
      return runDatabaseOperation(
        () =>
          RetryTask.findOne({
            tenantId,
            executionId: normalizedExecutionId,
            nodeId: normalizedNodeId,
          })
            .lean()
            .exec(),
        'RetryTask',
      );
    },

    async findByRetryId(context, retryId) {
      const tenantId = requireTenantContext(context);
      const normalizedRetryId = requireIdentifier(retryId, 'retry ID');
      return runDatabaseOperation(
        () => RetryTask.findOne({ tenantId, retryId: normalizedRetryId }).lean().exec(),
        'RetryTask',
      );
    },

    async listByExecution(context, executionId) {
      const tenantId = requireTenantContext(context);
      const normalizedExecutionId = requireIdentifier(executionId, 'execution ID');
      return runDatabaseOperation(
        () =>
          RetryTask.find({ tenantId, executionId: normalizedExecutionId })
            .sort({ createdAt: 1 })
            .lean()
            .exec(),
        'RetryTask',
      );
    },

    async findActiveForExecution(context, executionId) {
      const tenantId = requireTenantContext(context);
      const normalizedExecutionId = requireIdentifier(executionId, 'execution ID');
      return runDatabaseOperation(
        () =>
          RetryTask.find({
            tenantId,
            executionId: normalizedExecutionId,
            status: { $in: ['PENDING', 'CLAIMED'] },
          })
            .sort({ createdAt: 1 })
            .lean()
            .exec(),
        'RetryTask',
      );
    },

    async claimDue(context, { now: claimedAt, claimId, claimExpiresAt }) {
      const tenantId = requireTenantContext(context);
      const normalizedClaimId = requireIdentifier(claimId, 'claim ID');
      requireDate(claimedAt, 'claim time');
      requireDate(claimExpiresAt, 'claim expiry');

      return runDatabaseOperation(
        () =>
          RetryTask.findOneAndUpdate(
            {
              tenantId,
              status: 'PENDING',
              nextAttemptAt: { $lte: claimedAt },
            },
            {
              $set: {
                status: 'CLAIMED',
                claimId: normalizedClaimId,
                claimedAt,
                claimExpiresAt,
              },
            },
            { sort: { nextAttemptAt: 1 }, returnDocument: 'after', runValidators: true },
          )
            .lean()
            .exec(),
        'RetryTask',
      );
    },

    async claimById(context, retryId, { now: claimedAt, claimId, claimExpiresAt }) {
      const tenantId = requireTenantContext(context);
      const normalizedRetryId = requireIdentifier(retryId, 'retry ID');
      const normalizedClaimId = requireIdentifier(claimId, 'claim ID');
      requireDate(claimedAt, 'claim time');
      requireDate(claimExpiresAt, 'claim expiry');

      return runDatabaseOperation(
        () =>
          RetryTask.findOneAndUpdate(
            {
              tenantId,
              retryId: normalizedRetryId,
              status: 'PENDING',
              nextAttemptAt: { $lte: claimedAt },
            },
            {
              $set: {
                status: 'CLAIMED',
                claimId: normalizedClaimId,
                claimedAt,
                claimExpiresAt,
              },
            },
            { returnDocument: 'after', runValidators: true },
          )
            .lean()
            .exec(),
        'RetryTask',
      );
    },

    async recordFailedAttempt(
      context,
      retryId,
      {
        claimId,
        attemptEntry,
        failureCategory,
        error,
        lastAttemptAt,
        nextAttemptNumber = null,
        nextAttemptAt = null,
        exhausted = false,
      },
    ) {
      const tenantId = requireTenantContext(context);
      const normalizedRetryId = requireIdentifier(retryId, 'retry ID');
      const normalizedClaimId = requireIdentifier(claimId, 'claim ID');
      const safeEntry = assertPlainObject(attemptEntry, 'Attempt history entry');
      const safeCategory = requireCategory(failureCategory);
      const safeError = requireError(error);
      const completedAt = requireDate(lastAttemptAt, 'last attempt time');

      if (!exhausted) {
        requireDate(nextAttemptAt, 'next attempt time');
        if (!Number.isInteger(nextAttemptNumber) || nextAttemptNumber < 2) {
          throw new ValidationError('A valid next attempt number is required.');
        }
      }

      const update = {
        $set: {
          status: exhausted ? 'EXHAUSTED' : 'PENDING',
          failureCategory: safeCategory,
          error: safeError,
          lastAttemptAt: completedAt,
          claimId: null,
          claimedAt: null,
          claimExpiresAt: null,
          ...(exhausted
            ? {}
            : { attemptNumber: nextAttemptNumber, nextAttemptAt }),
        },
        $push: { attemptHistory: safeEntry },
      };

      return runDatabaseOperation(async () => {
        const updated = await RetryTask.findOneAndUpdate(
          {
            tenantId,
            retryId: normalizedRetryId,
            status: 'CLAIMED',
            claimId: normalizedClaimId,
          },
          update,
          { returnDocument: 'after', runValidators: true },
        )
          .lean()
          .exec();
        if (!updated) {
          throw new NotFoundError('Retry claim was not found.');
        }
        return updated;
      }, 'RetryTask');
    },

    async recordCompletedAttempt(
      context,
      retryId,
      { claimId, attemptEntry, completedAt },
    ) {
      const tenantId = requireTenantContext(context);
      const normalizedRetryId = requireIdentifier(retryId, 'retry ID');
      const normalizedClaimId = requireIdentifier(claimId, 'claim ID');
      const safeEntry = assertPlainObject(attemptEntry, 'Attempt history entry');
      const safeCompletedAt = requireDate(completedAt, 'completion time');

      return runDatabaseOperation(async () => {
        const updated = await RetryTask.findOneAndUpdate(
          {
            tenantId,
            retryId: normalizedRetryId,
            status: 'CLAIMED',
            claimId: normalizedClaimId,
          },
          {
            $set: {
              status: 'COMPLETED',
              claimId: null,
              claimedAt: null,
              claimExpiresAt: null,
              lastAttemptAt: safeCompletedAt,
            },
            $push: { attemptHistory: safeEntry },
          },
          { returnDocument: 'after', runValidators: true },
        )
          .lean()
          .exec();
        if (!updated) {
          throw new NotFoundError('Retry claim was not found.');
        }
        return updated;
      }, 'RetryTask');
    },

    async recordUncertainClaim(context, retryId, { attemptEntry, failureCategory, error, lastAttemptAt }) {
      const tenantId = requireTenantContext(context);
      const normalizedRetryId = requireIdentifier(retryId, 'retry ID');
      const safeEntry = assertPlainObject(attemptEntry, 'Attempt history entry');
      const safeCategory = requireCategory(failureCategory);
      const safeError = requireError(error);
      const safeCompletedAt = requireDate(lastAttemptAt, 'last attempt time');

      return runDatabaseOperation(
        () =>
          RetryTask.findOneAndUpdate(
            { tenantId, retryId: normalizedRetryId, status: 'CLAIMED' },
            {
              $set: {
                status: 'UNCERTAIN',
                failureCategory: safeCategory,
                error: safeError,
                lastAttemptAt: safeCompletedAt,
                claimId: null,
                claimedAt: null,
                claimExpiresAt: null,
              },
              $push: { attemptHistory: safeEntry },
            },
            { returnDocument: 'after', runValidators: true },
          )
            .lean()
            .exec(),
        'RetryTask',
      );
    },

    async findExpiredClaims(context, { now: currentTime, limit = 20 }) {
      const tenantId = requireTenantContext(context);
      requireDate(currentTime, 'current time');
      const safeLimit = Number.isInteger(limit) && limit > 0 && limit <= 100 ? limit : 20;

      return runDatabaseOperation(
        () =>
          RetryTask.find({
            tenantId,
            status: 'CLAIMED',
            claimExpiresAt: { $lte: currentTime },
          })
            .sort({ claimExpiresAt: 1 })
            .limit(safeLimit)
            .lean()
            .exec(),
        'RetryTask',
      );
    },

    async cancelForExecution(context, executionId) {
      const tenantId = requireTenantContext(context);
      const normalizedExecutionId = requireIdentifier(executionId, 'execution ID');
      return runDatabaseOperation(
        () =>
          RetryTask.updateMany(
            {
              tenantId,
              executionId: normalizedExecutionId,
              status: { $in: ['PENDING', 'CLAIMED'] },
            },
            {
              $set: {
                status: 'CANCELLED',
                claimId: null,
                claimedAt: null,
                claimExpiresAt: null,
              },
            },
          ).exec(),
        'RetryTask',
      );
    },

    async statusCounts(context) {
      const tenantId = requireTenantContext(context);
      return runDatabaseOperation(
        async () => {
          const counts = {};
          for (const status of RETRY_TASK_STATUSES) {
            counts[status] = await RetryTask.countDocuments({ tenantId, status }).exec();
          }
          return counts;
        },
        'RetryTask',
      );
    },
  });
}
