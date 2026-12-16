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
import { assertSagaTransition } from './execution-state-machine.js';

const CREATE_FIELDS = [
  'sagaId',
  'workflowExecutionId',
  'workflowId',
  'status',
  'failureReason',
  'compensationSummary',
  'steps',
  'startedAt',
  'completedAt',
];
const UPDATE_FIELDS = ['failureReason', 'compensationSummary', 'completedAt'];
const STEP_SET_FIELDS = new Set([
  'status',
  'forwardResult',
  'retryCount',
  'error',
  'startedAt',
  'completedAt',
  'compensation.handler',
  'compensation.status',
  'compensation.lastError',
  'compensation.startedAt',
  'compensation.compensatedAt',
  'compensation.attempts',
]);

function requireString(value, label) {
  if (typeof value !== 'string' || value.trim().length === 0 || value.length > 128) {
    throw new ValidationError(`A valid ${label} is required.`);
  }

  return value.trim();
}

function buildStepSetFields(fields, tenantId) {
  const data = assertPlainObject(fields, 'Saga step updates');
  assertTenantIdMatches(data, tenantId);
  const set = {};

  for (const [key, value] of Object.entries(data)) {
    if (!STEP_SET_FIELDS.has(key)) {
      throw new ValidationError(`Unsupported saga step field: ${key}.`);
    }
    if (value !== undefined) {
      set[`steps.$.${key}`] = value;
    }
  }

  return set;
}

export function createSagaRepository(models) {
  const { Saga } = models;

  if (!Saga) {
    throw new TypeError('The Saga model is required.');
  }

  return Object.freeze({
    async create(context, input) {
      const tenantId = requireTenantContext(context);
      const data = assertPlainObject(input, 'Saga data');
      assertTenantIdMatches(data, tenantId);
      const safeData = {};

      for (const field of CREATE_FIELDS) {
        if (Object.prototype.hasOwnProperty.call(data, field) && data[field] !== undefined) {
          safeData[field] = data[field];
        }
      }

      if (typeof safeData.sagaId !== 'string' || typeof safeData.workflowExecutionId !== 'string') {
        throw new ValidationError('A valid sagaId and workflowExecutionId are required.');
      }

      return runDatabaseOperation(async () => {
        const document = await Saga.create({
          ...safeData,
          workflowId: assertValidObjectId(safeData.workflowId, 'Workflow'),
          tenantId,
        });
        return document.toObject();
      }, 'Saga');
    },

    async findByExecutionId(context, workflowExecutionId) {
      const tenantId = requireTenantContext(context);
      const executionId = requireString(workflowExecutionId, 'execution ID');

      return runDatabaseOperation(
        () => Saga.findOne({ tenantId, workflowExecutionId: executionId }).lean().exec(),
        'Saga',
      );
    },

    async findBySagaId(context, sagaId) {
      const tenantId = requireTenantContext(context);
      const normalizedSagaId = requireString(sagaId, 'saga ID');

      return runDatabaseOperation(
        () => Saga.findOne({ tenantId, sagaId: normalizedSagaId }).lean().exec(),
        'Saga',
      );
    },

    async transitionStatus(context, workflowExecutionId, toStatus, updates = {}) {
      const tenantId = requireTenantContext(context);
      const executionId = requireString(workflowExecutionId, 'execution ID');
      const data = assertPlainObject(updates, 'Saga updates');
      assertTenantIdMatches(data, tenantId);
      const safeUpdates = {};

      for (const field of UPDATE_FIELDS) {
        if (Object.prototype.hasOwnProperty.call(data, field) && data[field] !== undefined) {
          safeUpdates[field] = data[field];
        }
      }

      return runDatabaseOperation(async () => {
        const current = await Saga.findOne({
          tenantId,
          workflowExecutionId: executionId,
        })
          .lean()
          .exec();

        if (!current) {
          throw new NotFoundError('Saga not found.');
        }

        assertSagaTransition(current.status, toStatus);

        const updated = await Saga.findOneAndUpdate(
          { tenantId, workflowExecutionId: executionId, status: current.status },
          { $set: { ...safeUpdates, status: toStatus } },
          { returnDocument: 'after', runValidators: true },
        )
          .lean()
          .exec();

        if (!updated) {
          throw new InvalidStateTransitionError(
            `Saga state changed concurrently; transition from "${current.status}" to "${toStatus}" was not applied.`,
          );
        }

        return { previous: current, saga: updated };
      }, 'Saga');
    },

    async addStep(context, workflowExecutionId, step) {
      const tenantId = requireTenantContext(context);
      const executionId = requireString(workflowExecutionId, 'execution ID');
      const data = assertPlainObject(step, 'Saga step');
      assertTenantIdMatches(data, tenantId);

      return runDatabaseOperation(async () => {
        const existing = await Saga.findOne({
          tenantId,
          workflowExecutionId: executionId,
        })
          .lean()
          .exec();

        if (!existing) {
          throw new NotFoundError('Saga not found.');
        }

        const alreadyRecorded = existing.steps.find((item) => item.stepId === data.stepId);
        if (alreadyRecorded) {
          return alreadyRecorded;
        }

        const updated = await Saga.findOneAndUpdate(
          {
            tenantId,
            workflowExecutionId: executionId,
            'steps.stepId': { $ne: data.stepId },
          },
          { $push: { steps: data } },
          { returnDocument: 'after', runValidators: true },
        )
          .lean()
          .exec();

        if (!updated) {
          const concurrent = await Saga.findOne({
            tenantId,
            workflowExecutionId: executionId,
          })
            .lean()
            .exec();
          const existingStep = concurrent?.steps.find((item) => item.stepId === data.stepId);
          if (existingStep) {
            return existingStep;
          }
          throw new ValidationError('The saga step could not be recorded.');
        }

        return updated.steps.find((item) => item.stepId === data.stepId);
      }, 'Saga');
    },

    async updateStep(context, workflowExecutionId, stepId, fields) {
      const tenantId = requireTenantContext(context);
      const executionId = requireString(workflowExecutionId, 'execution ID');
      const normalizedStepId = requireString(stepId, 'step ID');
      const set = buildStepSetFields(fields, tenantId);

      if (Object.keys(set).length === 0) {
        throw new ValidationError('No valid saga step fields were provided.');
      }

      return runDatabaseOperation(
        () =>
          Saga.findOneAndUpdate(
            {
              tenantId,
              workflowExecutionId: executionId,
              'steps.stepId': normalizedStepId,
            },
            { $set: set },
            { returnDocument: 'after', runValidators: true },
          )
            .lean()
            .exec(),
        'Saga',
      );
    },

    async recordCompensationAttempt(context, workflowExecutionId, stepId, attempt, extraFields = {}) {
      const tenantId = requireTenantContext(context);
      const executionId = requireString(workflowExecutionId, 'execution ID');
      const normalizedStepId = requireString(stepId, 'step ID');
      const data = assertPlainObject(attempt, 'Compensation attempt');
      const set = buildStepSetFields(extraFields, tenantId);

      return runDatabaseOperation(
        () =>
          Saga.findOneAndUpdate(
            {
              tenantId,
              workflowExecutionId: executionId,
              'steps.stepId': normalizedStepId,
            },
            {
              $push: { 'steps.$.compensation.attemptHistory': data },
              $inc: { 'steps.$.compensation.attempts': 1 },
              ...(Object.keys(set).length > 0 ? { $set: set } : {}),
            },
            { returnDocument: 'after', runValidators: true },
          )
            .lean()
            .exec(),
        'Saga',
      );
    },
  });
}
