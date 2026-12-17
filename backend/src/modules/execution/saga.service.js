import { randomUUID } from 'node:crypto';
import { requireTenantContext } from '../../db/tenant-context.js';
import { NotFoundError } from '../../shared/errors/index.js';
import { NodeExecutionError } from './execution.errors.js';

function defaultSleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function sanitizeCompensationError(error) {
  if (error instanceof NodeExecutionError) {
    return { code: error.code, message: error.message };
  }

  return { code: 'COMPENSATION_ERROR', message: 'Compensation action failed.' };
}

function buildCompensationSummary(saga) {
  const completed = saga.steps.filter(
    (step) =>
      step.status === 'COMPLETED' &&
      step.compensatable &&
      step.compensation?.status === 'COMPLETED',
  ).length;
  const failed = saga.steps.filter(
    (step) =>
      step.status === 'COMPLETED' &&
      step.compensatable &&
      step.compensation?.status === 'FAILED',
  ).length;
  const pending = saga.steps.filter(
    (step) =>
      step.status === 'COMPLETED' &&
      step.compensatable &&
      ['PENDING', 'RUNNING'].includes(step.compensation?.status ?? ''),
  ).length;
  const uncertain = saga.steps.filter(
    (step) =>
      step.status === 'COMPLETED' &&
      step.compensatable &&
      step.compensation?.status === 'UNCERTAIN',
  ).length;

  return {
    requiredSteps: completed + failed + pending + uncertain,
    completedSteps: completed,
    failedSteps: failed,
    pendingSteps: pending,
    ...(uncertain > 0 ? { uncertainSteps: uncertain } : {}),
  };
}

export function getRequiredCompensationSteps(saga) {
  if (!saga) {
    return [];
  }

  // Only PENDING (never attempted) and FAILED (recorded failed outcome) steps
  // can be attempted safely. RUNNING and UNCERTAIN steps may have completed
  // their external side effect already, so they are never repeated from
  // recovery.
  return saga.steps.filter(
    (step) =>
      step.status === 'COMPLETED' &&
      step.compensatable &&
      ['PENDING', 'FAILED'].includes(step.compensation?.status ?? ''),
  );
}

/**
 * Saga orchestration service. Every method takes a verified tenant context.
 * Forward steps are persisted before the side effect and compensation state is
 * persisted after every attempt so recovery can inspect what happened.
 */
export function createSagaService({
  sagaRepository,
  compensationRegistry,
  logger,
  tracePublisher,
  now = () => new Date(),
  sleep = defaultSleep,
}) {
  function emitTrace(context, executionId, type, stepId, status, data = {}) {
    if (!tracePublisher) return;
    tracePublisher.publish({
      tenantId: requireTenantContext(context),
      executionId,
      type,
      nodeId: stepId,
      status,
      data,
    });
  }
  async function requireSaga(context, executionId) {
    const saga = await sagaRepository.findByExecutionId(context, executionId);

    if (!saga) {
      throw new NotFoundError('Saga not found.');
    }

    return saga;
  }

  async function refreshSummary(context, executionId) {
    const saga = await requireSaga(context, executionId);
    return buildCompensationSummary(saga);
  }

  async function recordCompensationFailure(context, executionId, stepId, error) {
    const completedAt = now();
    const attempt = Math.max(1, (await requireSaga(context, executionId)).steps
      .find((item) => item.stepId === stepId)?.compensation?.attempts ?? 0) + 1;

    await sagaRepository.recordCompensationAttempt(
      context,
      executionId,
      stepId,
      {
        attempt,
        status: 'FAILED',
        startedAt: completedAt,
        completedAt,
        durationMs: 0,
        error,
      },
      {
        'compensation.status': 'FAILED',
        'compensation.lastError': error,
      },
    );
  }

  return Object.freeze({
    async createSaga(context, { executionId, workflowId, startedAt = now() }) {
      requireTenantContext(context);
      return sagaRepository.create(context, {
        sagaId: randomUUID(),
        workflowExecutionId: executionId,
        workflowId,
        status: 'RUNNING',
        failureReason: null,
        compensationSummary: {
          requiredSteps: 0,
          completedSteps: 0,
          failedSteps: 0,
          pendingSteps: 0,
        },
        steps: [],
        startedAt,
        completedAt: null,
      });
    },

    async getSagaRecord(context, executionId) {
      requireTenantContext(context);
      return sagaRepository.findByExecutionId(context, executionId);
    },

    async requireSaga(context, executionId) {
      requireTenantContext(context);
      return requireSaga(context, executionId);
    },

    async beginForwardStep(
      context,
      { executionId, nodeId, action, label, compensatable, compensationHandler },
    ) {
      requireTenantContext(context);
      const step = {
        stepId: nodeId,
        action,
        label: label ?? '',
        status: 'RUNNING',
        compensatable: Boolean(compensatable),
        compensation: {
          handler: compensatable ? compensationHandler : null,
          status: compensatable ? 'PENDING' : 'NOT_REQUIRED',
          attempts: 0,
          attemptHistory: [],
          lastError: null,
          startedAt: null,
          compensatedAt: null,
        },
        forwardResult: null,
        retryCount: 0,
        error: null,
        startedAt: now(),
        completedAt: null,
      };

      return sagaRepository.addStep(context, executionId, step);
    },

    async completeForwardStep(
      context,
      { executionId, nodeId, forwardResult = null, retryCount = 0 },
    ) {
      requireTenantContext(context);
      const saga = await sagaRepository.updateStep(context, executionId, nodeId, {
        status: 'COMPLETED',
        forwardResult,
        retryCount,
        error: null,
        completedAt: now(),
      });

      if (!saga) {
        throw new NotFoundError('Saga step not found.');
      }

      return saga;
    },

    async failForwardStep(context, { executionId, nodeId, error, retryCount = 0 }) {
      requireTenantContext(context);
      const saga = await sagaRepository.updateStep(context, executionId, nodeId, {
        status: 'FAILED',
        error: { code: error.code, message: error.message },
        retryCount,
        completedAt: now(),
        'compensation.status': 'NOT_REQUIRED',
      });

      if (!saga) {
        throw new NotFoundError('Saga step not found.');
      }

      return saga;
    },

    async markForwardStepUncertain(context, { executionId, nodeId, error, retryCount = 0 }) {
      requireTenantContext(context);
      const saga = await sagaRepository.updateStep(context, executionId, nodeId, {
        status: 'UNCERTAIN',
        error: { code: error.code, message: error.message },
        retryCount,
        completedAt: now(),
        'compensation.status': 'NOT_REQUIRED',
      });

      if (!saga) {
        throw new NotFoundError('Saga step not found.');
      }

      return saga;
    },

    async completeSaga(context, executionId) {
      requireTenantContext(context);
      const summary = await refreshSummary(context, executionId);
      const { saga } = await sagaRepository.transitionStatus(context, executionId, 'COMPLETED', {
        compensationSummary: summary,
        completedAt: now(),
      });
      return saga;
    },

    async failSaga(context, executionId, failure) {
      requireTenantContext(context);
      const summary = await refreshSummary(context, executionId);
      const { saga } = await sagaRepository.transitionStatus(context, executionId, 'FAILED', {
        failureReason: {
          code: failure.code,
          message: failure.message,
          ...(failure.nodeId === undefined || failure.nodeId === null
            ? {}
            : { nodeId: failure.nodeId }),
        },
        compensationSummary: summary,
        completedAt: now(),
      });
      return saga;
    },

    async beginCompensation(context, executionId, failure) {
      requireTenantContext(context);
      const summary = await refreshSummary(context, executionId);
      const { saga } = await sagaRepository.transitionStatus(
        context,
        executionId,
        'COMPENSATING',
        {
          failureReason: {
            code: failure.code,
            message: failure.message,
            ...(failure.nodeId === undefined || failure.nodeId === null
              ? {}
              : { nodeId: failure.nodeId }),
          },
          compensationSummary: summary,
        },
      );
      return saga;
    },

    /**
     * Compensates completed compensatable steps in reverse completion order.
     * A failed compensation does not stop later steps. Each attempt is saved.
     */
    async markInterruptedForwardSteps(context, executionId) {
      requireTenantContext(context);
      const saga = await sagaRepository.findByExecutionId(context, executionId);

      if (!saga) {
        return [];
      }

      const marked = [];

      for (const step of saga.steps) {
        if (step.status !== 'RUNNING') {
          continue;
        }

        const isExternal = step.action === 'http_request';
        const error = isExternal
          ? {
              code: 'EXTERNAL_OUTCOME_UNKNOWN',
              message:
                'The process stopped during an external task. Its external outcome is unknown.',
            }
          : {
              code: 'EXECUTION_INTERRUPTED',
              message: 'The process stopped before this task finished.',
            };

        await sagaRepository.updateStep(context, executionId, step.stepId, {
          status: isExternal ? 'UNCERTAIN' : 'FAILED',
          error,
          completedAt: now(),
        });
        marked.push({
          stepId: step.stepId,
          action: step.action,
          status: isExternal ? 'UNCERTAIN' : 'FAILED',
        });
      }

      return marked;
    },

    /**
     * Compensates completed compensatable steps in reverse completion order.
     * A failed compensation does not stop later steps. Each attempt is saved.
     * A persisted RUNNING compensation from an interrupted process is marked
     * UNCERTAIN and is never repeated automatically.
     */
    async compensate(context, { executionId, prepared }) {
      requireTenantContext(context);
      const saga = await requireSaga(context, executionId);
      const uncertainSteps = [];

      for (const step of saga.steps) {
        if (
          step.status === 'COMPLETED' &&
          step.compensatable &&
          step.compensation?.status === 'RUNNING'
        ) {
          const error = {
            code: 'EXTERNAL_OUTCOME_UNKNOWN',
            message:
              'The process stopped during this compensation. Its external outcome is unknown.',
          };
          const completedAt = now();
          const startedAt =
            step.compensation?.startedAt instanceof Date
              ? step.compensation.startedAt
              : completedAt;
          const attemptNumber = (step.compensation?.attempts ?? 0) + 1;

          await sagaRepository.recordCompensationAttempt(
            context,
            executionId,
            step.stepId,
            {
              attempt: attemptNumber,
              status: 'UNCERTAIN',
              startedAt,
              completedAt,
              durationMs: Math.max(0, completedAt.getTime() - startedAt.getTime()),
              error,
            },
            {
              'compensation.status': 'UNCERTAIN',
              'compensation.lastError': error,
            },
          );
          uncertainSteps.push({
            stepId: step.stepId,
            action: step.action,
            label: step.label,
            error,
          });
          emitTrace(context, executionId, 'COMPENSATION_FAILED', step.stepId, 'FAILED', {
            attempt: attemptNumber,
            error,
            compensationStatus: 'UNCERTAIN',
          });
          logger?.warn?.(
            {
              tenantId: requireTenantContext(context),
              executionId,
              stepId: step.stepId,
              errorCode: error.code,
            },
            'Compensation outcome is uncertain after interruption',
          );
        }
      }

      const refreshedSaga =
        uncertainSteps.length > 0 ? await requireSaga(context, executionId) : saga;
      const candidates = getRequiredCompensationSteps(refreshedSaga).reverse();
      const completedStepIds = [];
      const failedSteps = [];

      for (const step of candidates) {
        const descriptor = prepared?.get(step.stepId);
        const compensationConfig = descriptor?.compensation;

        if (!compensationConfig) {
          const error = {
            code: 'INVALID_COMPENSATION_CONFIG',
            message: 'Compensation configuration is not available for this step.',
          };
          await recordCompensationFailure(context, executionId, step.stepId, error);
          emitTrace(context, executionId, 'COMPENSATION_FAILED', step.stepId, 'FAILED', {
            error,
            compensationStatus: 'FAILED',
          });
          failedSteps.push({
            stepId: step.stepId,
            action: step.action,
            label: step.label,
            error,
          });
          continue;
        }

        await sagaRepository.updateStep(context, executionId, step.stepId, {
          'compensation.status': 'RUNNING',
          'compensation.startedAt': now(),
          'compensation.lastError': null,
        });

        const startingAttempts = step.compensation?.attempts ?? 0;
        const maxRetries = compensationConfig.maxRetries ?? 0;
        emitTrace(context, executionId, 'COMPENSATION_STARTED', step.stepId, 'COMPENSATING', {
          attempt: startingAttempts + 1,
          maxRetries,
          compensationStatus: 'RUNNING',
        });
        let succeeded = false;
        let lastError = null;

        for (let retryIndex = 0; retryIndex <= maxRetries; retryIndex += 1) {
          const attemptNumber = startingAttempts + retryIndex + 1;
          const startedAt = now();

          try {
            await compensationRegistry.execute(compensationConfig, {
              executionId,
              nodeId: step.stepId,
            });
            const completedAt = now();
            await sagaRepository.recordCompensationAttempt(
              context,
              executionId,
              step.stepId,
              {
                attempt: attemptNumber,
                status: 'SUCCEEDED',
                startedAt,
                completedAt,
                durationMs: Math.max(0, completedAt.getTime() - startedAt.getTime()),
                error: null,
              },
              {
                'compensation.status': 'COMPLETED',
                'compensation.compensatedAt': completedAt,
                'compensation.lastError': null,
              },
            );
            succeeded = true;
            completedStepIds.push(step.stepId);
            emitTrace(context, executionId, 'COMPENSATION_COMPLETED', step.stepId, 'COMPENSATED', {
              attempt: attemptNumber,
              maxRetries,
              durationMs: Math.max(0, completedAt.getTime() - startedAt.getTime()),
              completedSteps: completedStepIds.length,
            });
            logger?.info?.(
              {
                tenantId: requireTenantContext(context),
                executionId,
                stepId: step.stepId,
                attempt: attemptNumber,
              },
              'Compensation step completed',
            );
            break;
          } catch (error) {
            const sanitized = sanitizeCompensationError(error);
            lastError = sanitized;
            const completedAt = now();
            const isLastAttempt = retryIndex >= maxRetries;

            await sagaRepository.recordCompensationAttempt(
              context,
              executionId,
              step.stepId,
              {
                attempt: attemptNumber,
                status: 'FAILED',
                startedAt,
                completedAt,
                durationMs: Math.max(0, completedAt.getTime() - startedAt.getTime()),
                error: sanitized,
              },
              {
                'compensation.status': isLastAttempt ? 'FAILED' : 'RUNNING',
                'compensation.lastError': sanitized,
              },
            );
            emitTrace(
              context,
              executionId,
              'COMPENSATION_FAILED',
              step.stepId,
              isLastAttempt ? 'FAILED' : 'COMPENSATING',
              {
                attempt: attemptNumber,
                maxRetries,
                durationMs: Math.max(0, completedAt.getTime() - startedAt.getTime()),
                error: sanitized,
                compensationStatus: isLastAttempt ? 'FAILED' : 'RUNNING',
              },
            );

            logger?.warn?.(
              {
                tenantId: requireTenantContext(context),
                executionId,
                stepId: step.stepId,
                attempt: attemptNumber,
                errorCode: sanitized.code,
              },
              'Compensation step attempt failed',
            );

            if (!isLastAttempt) {
              const backoffMs = Math.min(
                (compensationConfig.retryBackoffMs ?? 50) * 2 ** retryIndex,
                5000,
              );
              if (backoffMs > 0) {
                await sleep(backoffMs);
              }
            }
          }
        }

        if (!succeeded) {
          failedSteps.push({
            stepId: step.stepId,
            action: step.action,
            label: step.label,
            error: lastError ?? {
              code: 'COMPENSATION_ERROR',
              message: 'Compensation action failed.',
            },
          });
        }
      }

      return {
        status: failedSteps.length === 0 && uncertainSteps.length === 0 ? 'COMPLETED' : 'PARTIAL',
        requiredSteps: completedStepIds.length + failedSteps.length + uncertainSteps.length,
        completedStepIds,
        failedSteps,
        ...(uncertainSteps.length > 0 ? { uncertainSteps } : {}),
      };
    },

    async completeCompensation(context, executionId, summary) {
      requireTenantContext(context);
      const { saga } = await sagaRepository.transitionStatus(
        context,
        executionId,
        'COMPENSATED',
        {
          compensationSummary: {
            requiredSteps: summary.requiredSteps,
            completedSteps: summary.completedStepIds.length,
            failedSteps: 0,
            pendingSteps: 0,
          },
          completedAt: now(),
        },
      );
      return saga;
    },

    async partialCompensation(context, executionId, summary) {
      requireTenantContext(context);
      const uncertainCount = summary.uncertainSteps?.length ?? 0;
      const { saga } = await sagaRepository.transitionStatus(
        context,
        executionId,
        'PARTIALLY_COMPENSATED',
        {
          compensationSummary: {
            requiredSteps: summary.requiredSteps,
            completedSteps: summary.completedStepIds.length,
            failedSteps: summary.failedSteps.length,
            pendingSteps: 0,
            ...(uncertainCount > 0 ? { uncertainSteps: uncertainCount } : {}),
          },
          completedAt: now(),
        },
      );
      return saga;
    },

    async cancelSaga(context, executionId) {
      requireTenantContext(context);
      const saga = await sagaRepository.findByExecutionId(context, executionId);

      if (!saga || saga.status !== 'RUNNING') {
        return saga;
      }

      const { saga: updated } = await sagaRepository.transitionStatus(
        context,
        executionId,
        'CANCELLED',
        {
          compensationSummary: buildCompensationSummary(saga),
          completedAt: now(),
        },
      );
      return updated;
    },
  });
}
