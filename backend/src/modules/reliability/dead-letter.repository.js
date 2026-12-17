import { requireTenantContext } from '../../db/tenant-context.js';
import {
  assertPlainObject,
  assertValidObjectId,
  runDatabaseOperation,
} from '../../db/repository-utils.js';
import { ConflictError, NotFoundError, ValidationError } from '../../shared/errors/index.js';
import { RETRY_FAILURE_CATEGORIES } from '../execution/retry.policy.js';
import { DEAD_LETTER_STATUSES } from './reliability.model.js';

const SORT_FIELDS = Object.freeze({
  createdAt: { createdAt: 1 },
  '-createdAt': { createdAt: -1 },
  updatedAt: { updatedAt: 1 },
  '-updatedAt': { updatedAt: -1 },
});

function requireIdentifier(value, label) {
  if (typeof value !== 'string' || value.trim().length === 0 || value.length > 128) {
    throw new ValidationError(`A valid ${label} is required.`);
  }
  return value.trim();
}

function requireCategory(value) {
  if (!RETRY_FAILURE_CATEGORIES.includes(value)) {
    throw new ValidationError('A valid DLQ failure category is required.');
  }
  return value;
}

function requireError(value) {
  if (!value || typeof value !== 'object' || typeof value.code !== 'string' || typeof value.message !== 'string') {
    throw new ValidationError('A sanitized DLQ error is required.');
  }
  return {
    code: value.code.slice(0, 80),
    message: value.message.slice(0, 500),
    ...(Number.isInteger(value.statusCode) ? { statusCode: value.statusCode } : {}),
  };
}

function normalizeResolution(resolution) {
  if (!resolution || typeof resolution !== 'object') {
    throw new ValidationError('A DLQ resolution is required.');
  }
  const safe = {
    type: resolution.type === 'REPLAY' ? 'REPLAY' : 'MANUAL',
    ...(typeof resolution.replayExecutionId === 'string'
      ? { replayExecutionId: resolution.replayExecutionId.slice(0, 128) }
      : {}),
    ...(typeof resolution.replayStatus === 'string'
      ? { replayStatus: resolution.replayStatus.slice(0, 40) }
      : {}),
    ...(typeof resolution.note === 'string' ? { note: resolution.note.slice(0, 500) } : {}),
    ...(resolution.startedAt instanceof Date ? { startedAt: resolution.startedAt } : {}),
    ...(resolution.resolvedAt instanceof Date ? { resolvedAt: resolution.resolvedAt } : {}),
    ...(typeof resolution.resolvedByKeyId === 'string'
      ? { resolvedByKeyId: resolution.resolvedByKeyId.slice(0, 64) }
      : {}),
  };
  return safe;
}

export function createDeadLetterRepository(models) {
  const { DeadLetterRecord } = models;
  if (!DeadLetterRecord) {
    throw new TypeError('The DeadLetterRecord model is required.');
  }

  return Object.freeze({
    async create(context, input) {
      const tenantId = requireTenantContext(context);
      const data = assertPlainObject(input, 'Dead-letter record');
      const safe = {
        dlqId: requireIdentifier(data.dlqId, 'DLQ ID'),
        executionId: requireIdentifier(data.executionId, 'execution ID'),
        workflowId: assertValidObjectId(data.workflowId, 'Workflow'),
        nodeId: requireIdentifier(data.nodeId, 'node ID'),
        failureCategory: requireCategory(data.failureCategory),
        error: requireError(data.error),
        attemptHistory: Array.isArray(data.attemptHistory) ? data.attemptHistory : [],
        retryPolicy: data.retryPolicy,
        lastAttemptAt: data.lastAttemptAt instanceof Date ? data.lastAttemptAt : new Date(),
      };

      return runDatabaseOperation(async () => {
        const document = await DeadLetterRecord.findOneAndUpdate(
          {
            tenantId,
            executionId: safe.executionId,
            nodeId: safe.nodeId,
          },
          {
            $setOnInsert: {
              ...safe,
              status: 'OPEN',
              resolution: null,
            },
          },
          { upsert: true, returnDocument: 'after', runValidators: true, setDefaultsOnInsert: true },
        )
          .lean()
          .exec();
        return document;
      }, 'DeadLetterRecord');
    },

    async findByDlqId(context, dlqId) {
      const tenantId = requireTenantContext(context);
      const normalizedId = requireIdentifier(dlqId, 'DLQ ID');
      return runDatabaseOperation(
        () => DeadLetterRecord.findOne({ tenantId, dlqId: normalizedId }).lean().exec(),
        'DeadLetterRecord',
      );
    },

    async listPage(context, options = {}) {
      const tenantId = requireTenantContext(context);
      const data = assertPlainObject(options, 'DLQ list options');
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
        throw new ValidationError('sort must use a supported DLQ field.');
      }

      const filter = { tenantId };
      if (data.status !== undefined) {
        if (!DEAD_LETTER_STATUSES.includes(data.status)) {
          throw new ValidationError('status must be a supported DLQ status.');
        }
        filter.status = data.status;
      }
      if (data.executionId !== undefined) {
        filter.executionId = requireIdentifier(data.executionId, 'execution ID');
      }
      if (data.failureCategory !== undefined) {
        filter.failureCategory = requireCategory(data.failureCategory);
      }

      return runDatabaseOperation(async () => {
        const [items, total] = await Promise.all([
          DeadLetterRecord.find(filter).sort(sort).skip(skip).limit(limit).lean().exec(),
          DeadLetterRecord.countDocuments(filter).exec(),
        ]);
        return { items, pagination: { limit, skip, total } };
      }, 'DeadLetterRecord');
    },

    async claimReplay(context, dlqId, { now: startedAt, keyId }) {
      const tenantId = requireTenantContext(context);
      const normalizedId = requireIdentifier(dlqId, 'DLQ ID');
      return runDatabaseOperation(
        () =>
          DeadLetterRecord.findOneAndUpdate(
            { tenantId, dlqId: normalizedId, status: 'OPEN' },
            {
              $set: {
                status: 'REPLAYING',
                resolution: {
                  type: 'REPLAY',
                  startedAt,
                  resolvedByKeyId: keyId ?? null,
                },
              },
            },
            { returnDocument: 'after', runValidators: true },
          )
            .lean()
            .exec(),
        'DeadLetterRecord',
      );
    },

    async finishReplay(context, dlqId, { replayExecutionId, replayStatus, resolvedAt, keyId }) {
      const tenantId = requireTenantContext(context);
      const normalizedId = requireIdentifier(dlqId, 'DLQ ID');
      return runDatabaseOperation(
        () =>
          DeadLetterRecord.findOneAndUpdate(
            { tenantId, dlqId: normalizedId, status: 'REPLAYING' },
            {
              $set: {
                status: 'RESOLVED',
                resolution: {
                  type: 'REPLAY',
                  replayExecutionId,
                  replayStatus,
                  resolvedAt,
                  resolvedByKeyId: keyId ?? null,
                },
              },
            },
            { returnDocument: 'after', runValidators: true },
          )
            .lean()
            .exec(),
        'DeadLetterRecord',
      );
    },

    async releaseReplay(context, dlqId, { keyId }) {
      const tenantId = requireTenantContext(context);
      const normalizedId = requireIdentifier(dlqId, 'DLQ ID');
      return runDatabaseOperation(
        () =>
          DeadLetterRecord.findOneAndUpdate(
            { tenantId, dlqId: normalizedId, status: 'REPLAYING' },
            { $set: { status: 'OPEN', resolution: null } },
            { returnDocument: 'after', runValidators: true },
          )
            .lean()
            .exec(),
        'DeadLetterRecord',
      );
    },

    async resolve(context, dlqId, { note, resolvedAt, keyId }) {
      const tenantId = requireTenantContext(context);
      const normalizedId = requireIdentifier(dlqId, 'DLQ ID');
      const resolution = normalizeResolution({
        type: 'MANUAL',
        note,
        resolvedAt,
        resolvedByKeyId: keyId,
      });

      return runDatabaseOperation(async () => {
        const updated = await DeadLetterRecord.findOneAndUpdate(
          { tenantId, dlqId: normalizedId, status: 'OPEN' },
          { $set: { status: 'RESOLVED', resolution } },
          { returnDocument: 'after', runValidators: true },
        )
          .lean()
          .exec();
        if (!updated) {
          const existing = await DeadLetterRecord.findOne({ tenantId, dlqId: normalizedId })
            .lean()
            .exec();
          if (!existing) {
            throw new NotFoundError('Dead-letter record not found.');
          }
          throw new ConflictError('Dead-letter record is not open for resolution.');
        }
        return updated;
      }, 'DeadLetterRecord');
    },
  });
}
