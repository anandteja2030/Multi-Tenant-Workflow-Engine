import { requireTenantContext } from '../../db/tenant-context.js';
import {
  assertPlainObject,
  assertTenantIdMatches,
  assertValidObjectId,
  runDatabaseOperation,
} from '../../db/repository-utils.js';
import {
  InvalidStateTransitionError,
  NotFoundError,
  ValidationError,
} from '../../shared/errors/index.js';
import {
  ACTIVE_EXECUTION_STATUSES,
  EXECUTION_STATUSES,
  TERMINAL_EXECUTION_STATUSES,
} from './execution.constants.js';
import { assertExecutionTransition } from './execution-state-machine.js';

const CREATE_FIELDS = [
  'executionId',
  'workflowId',
  'workflowRevision',
  'workflowVersion',
  'workflowSnapshotHash',
  'workflowSnapshot',
  'status',
  'activeLock',
  'idempotencyKey',
  'idempotencyHash',
  'replayOfExecutionId',
  'input',
  'progress',
  'retry',
];
const UPDATE_FIELDS = [
  'currentNodeId',
  'input',
  'output',
  'error',
  'progress',
  'retry',
  'startedAt',
  'completedAt',
];
const SORT_FIELDS = Object.freeze({
  createdAt: { createdAt: 1 },
  '-createdAt': { createdAt: -1 },
  updatedAt: { updatedAt: 1 },
  '-updatedAt': { updatedAt: -1 },
});

function normalizeExecutionId(executionId) {
  if (typeof executionId !== 'string' || executionId.trim().length === 0) {
    throw new ValidationError('A valid execution ID is required.');
  }

  const value = executionId.trim();

  if (value.length > 128) {
    throw new ValidationError('A valid execution ID is required.');
  }

  return value;
}

function pickUpdateFields(input, allowedFields, tenantId) {
  const data = assertPlainObject(input, 'Execution updates');
  assertTenantIdMatches(data, tenantId);
  const picked = {};

  for (const field of allowedFields) {
    if (Object.prototype.hasOwnProperty.call(data, field) && data[field] !== undefined) {
      picked[field] = data[field];
    }
  }

  return picked;
}

export function createExecutionRepository(models) {
  const { WorkflowExecution } = models;

  if (!WorkflowExecution) {
    throw new TypeError('The WorkflowExecution model is required.');
  }

  return Object.freeze({
    async create(context, input) {
      const tenantId = requireTenantContext(context);
      const data = assertPlainObject(input, 'Execution data');
      assertTenantIdMatches(data, tenantId);

      const safeData = {};
      for (const field of CREATE_FIELDS) {
        if (Object.prototype.hasOwnProperty.call(data, field) && data[field] !== undefined) {
          safeData[field] = data[field];
        }
      }

      if (Object.keys(safeData).length === 0) {
        throw new ValidationError('No valid execution fields were provided.');
      }

      return runDatabaseOperation(async () => {
        const document = await WorkflowExecution.create({ ...safeData, tenantId });
        return document.toObject();
      }, 'WorkflowExecution');
    },

    async findByExecutionId(context, executionId) {
      const tenantId = requireTenantContext(context);
      const normalizedId = normalizeExecutionId(executionId);

      return runDatabaseOperation(
        () => WorkflowExecution.findOne({ tenantId, executionId: normalizedId }).lean().exec(),
        'WorkflowExecution',
      );
    },

    async findByIdempotencyKey(context, idempotencyKey) {
      const tenantId = requireTenantContext(context);

      if (typeof idempotencyKey !== 'string' || idempotencyKey.trim().length === 0) {
        throw new ValidationError('A valid idempotency key is required.');
      }

      return runDatabaseOperation(
        () =>
          WorkflowExecution.findOne({
            tenantId,
            idempotencyKey: idempotencyKey.trim(),
          })
            .lean()
            .exec(),
        'WorkflowExecution',
      );
    },

    async listPage(context, options = {}) {
      const tenantId = requireTenantContext(context);
      const data = assertPlainObject(options, 'Execution list options');
      const limit = data.limit ?? 50;
      const skip = data.skip ?? 0;
      const sort = SORT_FIELDS[data.sort ?? '-createdAt'];

      if (!Number.isInteger(limit) || limit < 1 || limit > 100) {
        throw new ValidationError('limit must be an integer between 1 and 100.');
      }
      if (!Number.isInteger(skip) || skip < 0) {
        throw new ValidationError('skip must be a non-negative integer.');
      }
      if (!sort) {
        throw new ValidationError('sort must use a supported execution field.');
      }

      const filter = { tenantId };

      if (data.status !== undefined) {
        if (!EXECUTION_STATUSES.includes(data.status)) {
          throw new ValidationError('status must be a supported execution status.');
        }
        filter.status = data.status;
      }

      if (data.workflowId !== undefined) {
        filter.workflowId = assertValidObjectId(data.workflowId, 'Workflow');
      }

      return runDatabaseOperation(async () => {
        const [items, total] = await Promise.all([
          WorkflowExecution.find(filter).sort(sort).skip(skip).limit(limit).lean().exec(),
          WorkflowExecution.countDocuments(filter).exec(),
        ]);
        return { items, pagination: { limit, skip, total } };
      }, 'WorkflowExecution');
    },

    /**
     * Atomically moves an execution to a new state. The filter includes both
     * the verified tenantId and the previously observed status, so concurrent
     * transitions cannot both succeed. Terminal states release activeLock.
     */
    async transition(context, executionId, toState, updates = {}) {
      const tenantId = requireTenantContext(context);
      const normalizedId = normalizeExecutionId(executionId);
      const safeUpdates = pickUpdateFields(updates, UPDATE_FIELDS, tenantId);

      return runDatabaseOperation(async () => {
        const current = await WorkflowExecution.findOne({
          tenantId,
          executionId: normalizedId,
        })
          .lean()
          .exec();

        if (!current) {
          throw new NotFoundError('Execution not found.');
        }

        assertExecutionTransition(current.status, toState);

        const set = { ...safeUpdates, status: toState };
        const update = { $set: set };

        if (TERMINAL_EXECUTION_STATUSES.includes(toState)) {
          update.$unset = { activeLock: 1 };
        }

        const updated = await WorkflowExecution.findOneAndUpdate(
          { tenantId, executionId: normalizedId, status: current.status },
          update,
          { returnDocument: 'after', runValidators: true },
        )
          .lean()
          .exec();

        if (!updated) {
          throw new InvalidStateTransitionError(
            `Execution state changed concurrently; transition from "${current.status}" to "${toState}" was not applied.`,
          );
        }

        return { previous: current, execution: updated };
      }, 'WorkflowExecution');
    },

    async updateFields(context, executionId, updates) {
      const tenantId = requireTenantContext(context);
      const normalizedId = normalizeExecutionId(executionId);
      const safeUpdates = pickUpdateFields(updates, UPDATE_FIELDS, tenantId);

      if (Object.keys(safeUpdates).length === 0) {
        throw new ValidationError('No valid execution fields were provided.');
      }

      return runDatabaseOperation(
        () =>
          WorkflowExecution.findOneAndUpdate(
            { tenantId, executionId: normalizedId },
            { $set: safeUpdates },
            { returnDocument: 'after', runValidators: true },
          )
            .lean()
            .exec(),
        'WorkflowExecution',
      );
    },

    /**
     * Atomically claims an active execution for recovery. Only one caller can
     * hold the claim while it is current. A claim whose expiry passed can be
     * taken over after a process stopped during recovery. The filter includes
     * the verified tenantId, so recovery cannot claim another tenant's record.
     */
    async claimForRecovery(context, executionId, { claimId, now: claimedAt, expiresAt }) {
      const tenantId = requireTenantContext(context);
      const normalizedId = normalizeExecutionId(executionId);

      if (
        typeof claimId !== 'string' ||
        claimId.trim().length === 0 ||
        !(claimedAt instanceof Date) ||
        !(expiresAt instanceof Date)
      ) {
        throw new ValidationError('A valid recovery claim is required.');
      }

      return runDatabaseOperation(
        () =>
          WorkflowExecution.findOneAndUpdate(
            {
              tenantId,
              executionId: normalizedId,
              status: { $in: ACTIVE_EXECUTION_STATUSES },
              $or: [
                { 'recovery.claimId': null },
                { 'recovery.claimExpiresAt': { $lte: claimedAt } },
              ],
            },
            {
              $set: {
                'recovery.claimId': claimId,
                'recovery.claimedAt': claimedAt,
                'recovery.claimExpiresAt': expiresAt,
                'recovery.lastError': null,
              },
              $inc: { 'recovery.attempts': 1 },
            },
            { returnDocument: 'after', runValidators: true },
          )
            .lean()
            .exec(),
        'WorkflowExecution',
      );
    },

    /**
     * Records a sanitized recovery error and releases the claim so a later
     * recovery attempt can retry the still-active execution.
     */
    async recordRecoveryFailure(context, executionId, { claimId, error, now: failedAt }) {
      const tenantId = requireTenantContext(context);
      const normalizedId = normalizeExecutionId(executionId);

      if (typeof claimId !== 'string' || claimId.trim().length === 0) {
        throw new ValidationError('A valid recovery claim is required.');
      }

      return runDatabaseOperation(
        () =>
          WorkflowExecution.findOneAndUpdate(
            {
              tenantId,
              executionId: normalizedId,
              'recovery.claimId': claimId,
              status: { $in: ACTIVE_EXECUTION_STATUSES },
            },
            {
              $set: {
                'recovery.lastError': error,
                'recovery.claimedAt': failedAt,
              },
              $unset: {
                'recovery.claimId': 1,
                'recovery.claimExpiresAt': 1,
              },
            },
            { returnDocument: 'after', runValidators: true },
          )
            .lean()
            .exec(),
        'WorkflowExecution',
      );
    },

    /**
     * Marks a completed recovery attempt. Only the claim owner can update it.
     */
    async finishRecovery(context, executionId, { claimId, now: completedAt, error = null }) {
      const tenantId = requireTenantContext(context);
      const normalizedId = normalizeExecutionId(executionId);

      if (typeof claimId !== 'string' || claimId.trim().length === 0) {
        throw new ValidationError('A valid recovery claim is required.');
      }

      return runDatabaseOperation(
        () =>
          WorkflowExecution.findOneAndUpdate(
            { tenantId, executionId: normalizedId, 'recovery.claimId': claimId },
            {
              $set: {
                'recovery.completedAt': completedAt,
                'recovery.lastError': error,
              },
              $unset: {
                'recovery.claimId': 1,
                'recovery.claimExpiresAt': 1,
              },
            },
            { returnDocument: 'after', runValidators: true },
          )
            .lean()
            .exec(),
        'WorkflowExecution',
      );
    },

    async listActive(context) {
      const tenantId = requireTenantContext(context);

      return runDatabaseOperation(
        () =>
          WorkflowExecution.find({
            tenantId,
            status: { $in: ACTIVE_EXECUTION_STATUSES },
          })
            .sort({ createdAt: 1 })
            .lean()
            .exec(),
        'WorkflowExecution',
      );
    },
  });
}
