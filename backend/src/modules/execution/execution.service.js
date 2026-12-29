import { createHash, randomUUID } from 'node:crypto';
import { env } from '../../config/env.js';
import { requireTenantContext } from '../../db/tenant-context.js';
import {
  ActiveExecutionConflictError,
  ConflictError,
  InvalidStateTransitionError,
  NotFoundError,
  UnauthorizedError,
  ValidationError,
} from '../../shared/errors/index.js';
import { createExecutionEventRepository } from './execution-event.repository.js';
import { createExecutionEngine } from './execution.engine.js';
import { NodeExecutionError } from './execution.errors.js';
import { createExecutionRepository } from './execution.repository.js';
import {
  listExecutionsQuerySchema,
  parseExecutionInput,
  startExecutionSchema,
} from './execution.schema.js';
import { createExecutionTransitions } from './execution.transitions.js';
import { createNodeExecutionRepository } from './node-execution.repository.js';
import { createNodeExecutorRegistry } from './node-executor.registry.js';
import { createSagaRepository } from './saga.repository.js';
import { createSagaService, getRequiredCompensationSteps } from './saga.service.js';
import { createWorkflowRepository } from '../workflows/workflow.repository.js';
import { createWorkflowVersionRepository } from '../workflows/workflow-version.repository.js';
import { getConfiguredGraphLimits } from '../workflows/workflow.service.js';
import { validateDraftGraph, validateWorkflowStructure } from '../workflows/graph-validation.js';
import { createTenantRepository } from '../tenants/tenant.repository.js';
import {
  CANCELLABLE_EXECUTION_STATUSES,
  TERMINAL_EXECUTION_STATUSES,
} from './execution.constants.js';
import { createDeadLetterRepository } from '../reliability/dead-letter.repository.js';
import { createRetryRepository } from '../reliability/retry.repository.js';

function canonicalize(value) {
  if (Array.isArray(value)) {
    return value.map((item) => canonicalize(item));
  }
  if (value !== null && typeof value === 'object') {
    const result = {};
    for (const key of Object.keys(value).sort()) {
      result[key] = canonicalize(value[key]);
    }
    return result;
  }
  return value;
}

function sha256(value) {
  return createHash('sha256').update(JSON.stringify(canonicalize(value))).digest('hex');
}

function sanitizeRecoveryError(error) {
  if (error instanceof NodeExecutionError) {
    return { code: error.code, message: error.message };
  }
  if (error?.code === 'INVALID_STATE_TRANSITION') {
    return {
      code: 'RECOVERY_STATE_CONFLICT',
      message: 'Execution state changed during recovery.',
    };
  }
  return { code: 'RECOVERY_ERROR', message: 'Execution recovery failed.' };
}

function summarizePersistedCompensation(saga) {
  const steps = (saga?.steps ?? []).filter(
    (step) => step.status === 'COMPLETED' && step.compensatable,
  );
  const completedStepIds = steps
    .filter((step) => step.compensation?.status === 'COMPLETED')
    .map((step) => step.stepId);
  const failedSteps = steps
    .filter((step) => step.compensation?.status === 'FAILED')
    .map((step) => ({
      stepId: step.stepId,
      action: step.action,
      label: step.label ?? '',
      error: step.compensation?.lastError ?? {
        code: 'COMPENSATION_ERROR',
        message: 'Compensation action failed.',
      },
    }));
  const uncertainSteps = steps
    .filter((step) => step.compensation?.status === 'UNCERTAIN')
    .map((step) => ({
      stepId: step.stepId,
      action: step.action,
      label: step.label ?? '',
      error: step.compensation?.lastError ?? {
        code: 'EXTERNAL_OUTCOME_UNKNOWN',
        message: 'The external outcome is unknown.',
      },
    }));
  const pendingSteps = steps.filter((step) =>
    ['PENDING', 'RUNNING'].includes(step.compensation?.status ?? ''),
  );

  return {
    status: failedSteps.length === 0 && uncertainSteps.length === 0 ? 'COMPLETED' : 'PARTIAL',
    requiredSteps:
      completedStepIds.length + failedSteps.length + uncertainSteps.length + pendingSteps.length,
    completedStepIds,
    failedSteps,
    ...(uncertainSteps.length > 0 ? { uncertainSteps } : {}),
  };
}

function summarizeNodeState(nodeExecutions, totalNodes) {
  const completedNodes = nodeExecutions.filter((item) => item.status === 'COMPLETED').length;
  const skippedNodes = nodeExecutions.filter((item) => item.status === 'SKIPPED').length;
  const failedNodes = nodeExecutions.filter((item) => item.status === 'FAILED').length;
  const total = Math.max(totalNodes, nodeExecutions.length);
  const resolved = completedNodes + skippedNodes + failedNodes;

  return {
    progress: {
      totalNodes: total,
      completedNodes,
      skippedNodes,
      failedNodes,
      percent: total === 0 ? 100 : Math.round((resolved / total) * 100),
    },
    retry: {
      totalRetries: nodeExecutions.reduce(
        (sum, item) => sum + (Number.isInteger(item.retryCount) ? item.retryCount : 0),
        0,
      ),
    },
  };
}

export function createExecutionService({
  executionRepository,
  nodeExecutionRepository,
  executionEventRepository,
  sagaRepository,
  workflowRepository,
  workflowVersionRepository = null,
  tenantRepository,
  retryRepository,
  deadLetterRepository,
  registry,
  tracePublisher,
  envConfig = {},
  limits = getConfiguredGraphLimits(),
  logger,
  now = () => new Date(),
  nowMs = () => Date.now(),
  sleep,
  random = Math.random,
  idGenerator = randomUUID,
}) {
  if (
    !executionRepository ||
    !nodeExecutionRepository ||
    !executionEventRepository ||
    !sagaRepository ||
    !workflowRepository ||
    !tenantRepository ||
    !retryRepository ||
    !deadLetterRepository ||
    !registry
  ) {
    throw new TypeError('Execution service dependencies are required.');
  }

  const executionTimeoutMs = envConfig.executionTimeoutMs ?? env.EXECUTION_TIMEOUT_MS;
  const recoveryClaimTtlMs = envConfig.recoveryClaimTtlMs ?? env.RECOVERY_CLAIM_TTL_MS;
  const retryClaimTtlMs = envConfig.retryClaimTtlMs ?? env.RETRY_CLAIM_TTL_MS;
  const autoDriveRetries = envConfig.autoDriveRetries ?? true;
  const executionTransitions = createExecutionTransitions({
    executionRepository,
    executionEventRepository,
    logger,
    tracePublisher,
  });
  const sagaService = createSagaService({
    sagaRepository,
    compensationRegistry: registry.compensationRegistry,
    logger,
    tracePublisher,
    now,
    sleep,
  });
  const engine = createExecutionEngine({
    executionRepository,
    nodeExecutionRepository,
    executionTransitions,
    sagaService,
    registry,
    logger,
    tracePublisher,
    retryRepository,
    deadLetterRepository,
    executionTimeoutMs,
    retryClaimTtlMs,
    now,
    nowMs,
    sleep,
    random,
  });

  async function finalizeRecovery(context, executionId, claimId, error = null) {
    try {
      await executionRepository.finishRecovery(context, executionId, {
        claimId,
        now: now(),
        error,
      });
    } catch (settleError) {
      const sanitized = sanitizeRecoveryError(settleError);
      logger?.warn?.(
        {
          tenantId: requireTenantContext(context),
          executionId,
          errorCode: sanitized.code,
        },
        'Recovery metadata update failed',
      );
    }
  }

  async function recoverClaimedExecution(context, execution, claimId) {
    const tenantId = requireTenantContext(context);
    const executionId = execution.executionId;
    const totalNodes = execution.workflowSnapshot?.nodes?.length ?? 0;
    const recoveryAttempt = execution.recovery?.attempts ?? null;
    const saga = await sagaService.getSagaRecord(context, executionId);

    // Crash after the Saga finished compensation but before the execution
    // transition was stored. Finish the execution from the persisted Saga
    // state without calling any compensation again.
    if (
      execution.status === 'COMPENSATING' &&
      saga &&
      (saga.status === 'COMPENSATED' || saga.status === 'PARTIALLY_COMPENSATED')
    ) {
      await nodeExecutionRepository.skipUnfinished(
        context,
        executionId,
        'execution_interrupted',
      );
      const state = await readNodeState(context, execution, totalNodes);
      const persisted = summarizePersistedCompensation(saga);
      const targetState = saga.status === 'COMPENSATED' ? 'COMPENSATED' : 'FAILED';
      const final = await executionTransitions.transition(context, executionId, targetState, {
        updates: {
          completedAt: now(),
          currentNodeId: execution.currentNodeId ?? null,
          ...(targetState === 'FAILED'
            ? {
                error: execution.error ?? {
                  code: 'EXECUTION_INTERRUPTED',
                  message:
                    'The API process stopped before this execution finished. Start a new execution.',
                },
              }
            : {}),
          output: { compensation: persisted },
          ...state,
        },
        nodeId: execution.currentNodeId ?? null,
        reason: 'recovered compensation after restart',
        metadata: { recoveryAttempt },
      });
      await finalizeRecovery(context, executionId, claimId);
      return { executionId, status: final.status };
    }

    // Compensation was started in the Saga. Resume only safe steps from the
    // persisted Saga. RUNNING compensation steps become UNCERTAIN and are not
    // repeated automatically.
    if (
      saga &&
      saga.status === 'COMPENSATING' &&
      (execution.status === 'COMPENSATING' || execution.status === 'RUNNING')
    ) {
      await sagaService.markInterruptedForwardSteps(context, executionId);
      let currentExecution = execution;

      if (currentExecution.status !== 'COMPENSATING') {
        const failure = saga.failureReason ??
          currentExecution.error ?? {
            code: 'EXECUTION_INTERRUPTED',
            message:
              'The API process stopped before this execution finished. Start a new execution.',
          };
        currentExecution = await executionTransitions.transition(
          context,
          executionId,
          'COMPENSATING',
          {
            updates: {
              currentNodeId: currentExecution.currentNodeId ?? null,
              error: currentExecution.error ?? failure,
            },
            nodeId: currentExecution.currentNodeId ?? null,
            reason: 'compensation resumed after restart',
            metadata: { recoveryAttempt },
          },
        );
      }

      try {
        const prepared = registry.prepareWorkflow(currentExecution.workflowSnapshot.nodes);
        const summary = await sagaService.compensate(context, { executionId, prepared });
        await nodeExecutionRepository.skipUnfinished(
          context,
          executionId,
          'execution_interrupted',
        );
        const state = await readNodeState(context, currentExecution, totalNodes);
        const uncertainCount = summary.uncertainSteps?.length ?? 0;

        if (summary.failedSteps.length === 0 && uncertainCount === 0) {
          await sagaService.completeCompensation(context, executionId, summary);
          const final = await executionTransitions.transition(context, executionId, 'COMPENSATED', {
            updates: {
              completedAt: now(),
              currentNodeId: currentExecution.currentNodeId ?? null,
              output: { compensation: summary },
              ...state,
            },
            nodeId: currentExecution.currentNodeId ?? null,
            reason: 'recovered compensation after restart',
            metadata: { recoveryAttempt },
          });
          await finalizeRecovery(context, executionId, claimId);
          return { executionId, status: final.status };
        }

        await sagaService.partialCompensation(context, executionId, summary);
        const final = await executionTransitions.transition(context, executionId, 'FAILED', {
          updates: {
            completedAt: now(),
            currentNodeId: currentExecution.currentNodeId ?? null,
            error: currentExecution.error ?? {
              code: 'EXECUTION_INTERRUPTED',
              message:
                'The API process stopped before this execution finished. Start a new execution.',
            },
            output: { compensation: summary },
            ...state,
          },
          nodeId: currentExecution.currentNodeId ?? null,
          reason: 'recovered compensation after restart',
          metadata: { recoveryAttempt, uncertainSteps: uncertainCount },
        });
        await finalizeRecovery(context, executionId, claimId);
        return { executionId, status: final.status };
      } catch (error) {
        const sanitized = sanitizeRecoveryError(error);
        logger?.error?.(
          {
            tenantId,
            executionId,
            errorCode: sanitized.code,
            errorMessage: sanitized.message,
          },
          'Compensation recovery failed',
        );
        await nodeExecutionRepository.skipUnfinished(
          context,
          executionId,
          'execution_interrupted',
        );
        const latestSaga = await sagaService.getSagaRecord(context, executionId);
        const persisted = summarizePersistedCompensation(latestSaga);
        const persistedUncertain = persisted.uncertainSteps ?? [];
        const remaining = getRequiredCompensationSteps(latestSaga);
        const failure = {
          code: 'RECOVERY_ERROR',
          message: 'Compensation could not be resumed after restart.',
        };
        const summary = {
          status: 'PARTIAL',
          requiredSteps:
            persisted.completedStepIds.length +
            persisted.failedSteps.length +
            persistedUncertain.length +
            remaining.length,
          completedStepIds: persisted.completedStepIds,
          failedSteps: [
            ...persisted.failedSteps,
            ...remaining.map((step) => ({
              stepId: step.stepId,
              action: step.action,
              label: step.label ?? '',
              error: failure,
            })),
          ],
          ...(persistedUncertain.length > 0 ? { uncertainSteps: persistedUncertain } : {}),
        };
        const state = await readNodeState(context, currentExecution, totalNodes);
        await sagaService.partialCompensation(context, executionId, summary).catch(() => {});
        const final = await executionTransitions.transition(context, executionId, 'FAILED', {
          updates: {
            completedAt: now(),
            currentNodeId: currentExecution.currentNodeId ?? null,
            error: currentExecution.error ?? failure,
            output: { compensation: summary },
            ...state,
          },
          nodeId: currentExecution.currentNodeId ?? null,
          reason: 'compensation recovery failed',
          metadata: { recoveryAttempt },
        });
        await finalizeRecovery(context, executionId, claimId, sanitized);
        return { executionId, status: final.status };
      }
    }

    // Interrupted forward execution (or an inconsistent active record).
    // Forward side effects are never repeated. An interrupted external task is
    // marked UNCERTAIN; local-only interrupted steps are marked FAILED.
    const markedSteps = await sagaService.markInterruptedForwardSteps(context, executionId);

    for (const marked of markedSteps) {
      if (marked.status === 'UNCERTAIN') {
        await nodeExecutionRepository
          .updateNode(context, executionId, marked.stepId, {
            status: 'UNCERTAIN',
            completedAt: now(),
            error: {
              code: 'EXTERNAL_OUTCOME_UNKNOWN',
              message:
                'The process stopped during an external task. Its external outcome is unknown.',
            },
          })
          .catch(() => null);
      }
    }

    await nodeExecutionRepository.skipUnfinished(
      context,
      executionId,
      'execution_interrupted',
    );
    const state = await readNodeState(context, execution, totalNodes);
    const failure = {
      code: 'EXECUTION_INTERRUPTED',
      message:
        'The API process stopped before this execution finished. Start a new execution.',
    };
    let compensationSummary = {
      status: 'NOT_REQUIRED',
      requiredSteps: 0,
      completedStepIds: [],
      failedSteps: [],
    };

    if (saga && saga.status === 'COMPENSATING') {
      const persisted = summarizePersistedCompensation(saga);
      const persistedUncertain = persisted.uncertainSteps ?? [];
      const remaining = getRequiredCompensationSteps(saga);
      const recoveryFailure = {
        code: 'RECOVERY_ERROR',
        message: 'Compensation could not be resumed after restart.',
      };
      compensationSummary = {
        status: 'PARTIAL',
        requiredSteps:
          persisted.completedStepIds.length +
          persisted.failedSteps.length +
          persistedUncertain.length +
          remaining.length,
        completedStepIds: persisted.completedStepIds,
        failedSteps: [
          ...persisted.failedSteps,
          ...remaining.map((step) => ({
            stepId: step.stepId,
            action: step.action,
            label: step.label ?? '',
            error: recoveryFailure,
          })),
        ],
        ...(persistedUncertain.length > 0 ? { uncertainSteps: persistedUncertain } : {}),
      };
      await sagaService.partialCompensation(context, executionId, compensationSummary).catch(() => {});
    } else if (saga && saga.status === 'RUNNING') {
      await sagaService.failSaga(context, executionId, failure);
    }

    const final = await executionTransitions.transition(context, executionId, 'FAILED', {
      updates: {
        completedAt: now(),
        currentNodeId: execution.currentNodeId ?? null,
        error: execution.error ?? failure,
        output: { compensation: compensationSummary },
        ...state,
      },
      nodeId: execution.currentNodeId ?? null,
      reason: 'recovered after process restart',
      metadata: { recoveryAttempt },
    });
    await finalizeRecovery(context, executionId, claimId);
    return { executionId, status: final.status };
  }

  async function requireExecution(context, executionId) {
    const execution = await executionRepository.findByExecutionId(context, executionId);

    if (!execution) {
      throw new NotFoundError('Execution not found.');
    }

    return execution;
  }

  async function readNodeState(context, execution, totalNodes) {
    const nodeExecutions = await nodeExecutionRepository.listByExecution(
      context,
      execution.executionId,
    );
    return summarizeNodeState(nodeExecutions, totalNodes);
  }

  async function replayIdempotent(context, idempotencyKey, idempotencyHash) {
    const existing = await executionRepository.findByIdempotencyKey(context, idempotencyKey);

    if (!existing) {
      return null;
    }

    if (existing.idempotencyHash && existing.idempotencyHash !== idempotencyHash) {
      throw new ConflictError(
        'This idempotency key was already used for a different execution request.',
      );
    }

    return existing;
  }

  return Object.freeze({
    async startExecution(context, rawInput) {
      const tenantId = requireTenantContext(context);
      const data = parseExecutionInput(
        startExecutionSchema,
        rawInput ?? {},
        'Execution start validation failed.',
      );

      const tenant = await tenantRepository.findById(tenantId);
      if (!tenant || tenant.status !== 'active') {
        throw new UnauthorizedError('Authentication failed.');
      }

      const workflow = await workflowRepository.findById(context, data.workflowId);
      if (!workflow) {
        throw new NotFoundError('Workflow not found.');
      }

      const usingPublishedVersion = data.workflowVersion !== undefined;
      let draftSource;
      let workflowRevision;
      let workflowVersionLabel;

      if (usingPublishedVersion) {
        if (!workflowVersionRepository) {
          throw new ValidationError('Published workflow versions are not available.');
        }

        const published = await workflowVersionRepository.findByVersion(
          context,
          workflow._id,
          data.workflowVersion,
        );

        if (!published) {
          throw new NotFoundError('Workflow version not found.');
        }

        draftSource = published.draft;
        workflowRevision = published.draftRevision;
        workflowVersionLabel = `v${published.version}`;
      } else {
        draftSource = workflow.draft;
        workflowRevision = workflow.draftRevision;
        workflowVersionLabel = `draft:${workflow.draftRevision}`;
      }

      const normalizedResult = validateDraftGraph(draftSource, limits);
      if (!normalizedResult.valid) {
        throw new ValidationError(
          usingPublishedVersion
            ? 'Workflow version validation failed.'
            : 'Workflow draft validation failed.',
          normalizedResult.issues,
        );
      }

      const normalized = normalizedResult.normalized;
      const structure = validateWorkflowStructure(normalized.nodes, normalized.edges);
      if (!structure.valid) {
        throw new ValidationError('Workflow is not ready to execute.', structure.issues);
      }

      let prepared;
      try {
        prepared = registry.prepareWorkflow(normalized.nodes);
      } catch (error) {
        const message =
          error instanceof NodeExecutionError
            ? error.message
            : 'Workflow task configuration is invalid.';
        throw new ValidationError('Workflow task configuration is not executable.', [
          {
            code: error instanceof NodeExecutionError ? error.code : 'INVALID_NODE_CONFIGURATION',
            field: 'config',
            message,
          },
        ]);
      }

      const snapshot = {
        nodes: normalized.nodes.map((node) => ({
          id: node.id,
          type: node.type,
          data: node.data,
        })),
        edges: normalized.edges.map((edge) => ({
          id: edge.id,
          source: edge.source,
          target: edge.target,
          sourceHandle: edge.sourceHandle,
          targetHandle: edge.targetHandle,
          label: edge.label,
        })),
      };
      const workflowSnapshotHash = sha256(snapshot);
      const idempotencyHash = data.idempotencyKey
        ? sha256({ workflowId: String(workflow._id), input: data.input ?? null })
        : undefined;

      if (data.idempotencyKey) {
        const existing = await replayIdempotent(context, data.idempotencyKey, idempotencyHash);
        if (existing) {
          return { execution: existing, created: false };
        }
      }

      const executionId = idGenerator();
      let execution;

      try {
        execution = await executionRepository.create(context, {
          executionId,
          workflowId: workflow._id,
          workflowRevision,
          workflowVersion: workflowVersionLabel,
          workflowSnapshotHash,
          workflowSnapshot: snapshot,
          status: 'PENDING',
          activeLock: workflow._id,
          ...(data.idempotencyKey
            ? {
                idempotencyKey: data.idempotencyKey,
                idempotencyHash,
              }
            : {}),
          input: data.input ?? null,
          progress: {
            totalNodes: normalized.nodes.length,
            completedNodes: 0,
            skippedNodes: 0,
            failedNodes: 0,
            percent: 0,
          },
          retry: { totalRetries: 0 },
        });
      } catch (error) {
        if (error instanceof ConflictError) {
          if (data.idempotencyKey) {
            const existing = await replayIdempotent(
              context,
              data.idempotencyKey,
              idempotencyHash,
            );
            if (existing) {
              return { execution: existing, created: false };
            }
          }
          throw new ActiveExecutionConflictError();
        }
        throw error;
      }

      try {
        await nodeExecutionRepository.initializeForExecution(context, {
          executionId,
          workflowId: workflow._id,
          nodes: normalized.nodes,
        });
        await sagaService.createSaga(context, {
          executionId,
          workflowId: workflow._id,
          startedAt: now(),
        });
      } catch (error) {
        await executionTransitions
          .transition(context, executionId, 'FAILED', {
            updates: {
              completedAt: now(),
              error: {
                code: 'EXECUTION_BOOTSTRAP_FAILED',
                message: 'The execution could not be initialized.',
              },
            },
            reason: 'bootstrap failed',
          })
          .catch(() => {});
        throw error;
      }

      const finalExecution = await engine.execute(context, execution, prepared, {
        driveRetries: autoDriveRetries,
      });

      logger?.info?.(
        {
          tenantId,
          executionId,
          workflowId: String(workflow._id),
          status: finalExecution.status,
        },
        'Execution finished',
      );

      return { execution: finalExecution, created: true };
    },

    async getExecution(context, executionId) {
      requireTenantContext(context);
      return requireExecution(context, executionId);
    },

    async listExecutionsPage(context, query = {}) {
      requireTenantContext(context);
      const options = parseExecutionInput(
        listExecutionsQuerySchema,
        query ?? {},
        'Execution list query is invalid.',
      );
      return executionRepository.listPage(context, options);
    },

    async listExecutionNodes(context, executionId) {
      requireTenantContext(context);
      await requireExecution(context, executionId);
      return nodeExecutionRepository.listByExecution(context, executionId);
    },

    async listExecutionHistory(context, executionId) {
      requireTenantContext(context);
      await requireExecution(context, executionId);
      return executionEventRepository.listByExecution(context, executionId);
    },

    async getSagaForExecution(context, executionId) {
      requireTenantContext(context);
      await requireExecution(context, executionId);
      const saga = await sagaService.getSagaRecord(context, executionId);
      if (!saga) {
        throw new NotFoundError('Saga not found.');
      }
      return saga;
    },

    async cancelExecution(context, executionId) {
      const tenantId = requireTenantContext(context);
      const execution = await requireExecution(context, executionId);

      if (!CANCELLABLE_EXECUTION_STATUSES.includes(execution.status)) {
        throw new InvalidStateTransitionError(
          `Execution cannot be cancelled while it is "${execution.status}".`,
        );
      }

      const cancelled = await executionTransitions.transition(context, executionId, 'CANCELLED', {
        updates: {
          completedAt: now(),
          currentNodeId: null,
          output: {
            compensation: {
              status: 'CANCELLED',
              requiredSteps: 0,
              completedStepIds: [],
              failedSteps: [],
            },
          },
        },
        reason: 'execution cancelled',
      });

      await retryRepository.cancelForExecution(context, executionId);
      const unfinished = await nodeExecutionRepository.listByExecution(context, executionId);
      const unfinishedIds = unfinished
        .filter((node) => ['PENDING', 'RUNNING', 'RETRY_SCHEDULED'].includes(node.status))
        .map((node) => node.nodeId);
      await nodeExecutionRepository.skipUnfinished(context, executionId, 'execution_cancelled');
      await sagaService.cancelSaga(context, executionId);
      for (const nodeId of unfinishedIds) {
        tracePublisher?.publish({
          tenantId,
          executionId,
          type: 'NODE_SKIPPED',
          nodeId,
          status: 'SKIPPED',
          data: { skipReason: 'execution_cancelled' },
        });
      }
      const state = await readNodeState(context, execution, execution.workflowSnapshot.nodes.length);

      return executionRepository.updateFields(context, executionId, state);
    },

    /**
     * Processes due durable retry records for one verified tenant. Expired
     * claims become UNCERTAIN and move to the DLQ without repeating the
     * external attempt. Due pending retries are claimed atomically before a
     * single worker resumes the failed node.
     */
    async processDueRetries(context, options = {}) {
      requireTenantContext(context);
      const currentTime = options.now ?? now();
      const limit =
        Number.isInteger(options.limit) && options.limit > 0 && options.limit <= 100
          ? options.limit
          : 20;
      const claimTtlMs =
        Number.isInteger(options.claimTtlMs) && options.claimTtlMs >= 100
          ? options.claimTtlMs
          : retryClaimTtlMs;
      const entries = [];

      const expired = await retryRepository.findExpiredClaims(context, {
        now: currentTime,
        limit,
      });
      for (const retryRecord of expired) {
        try {
          const final = await engine.failExpiredRetryClaim(context, retryRecord);
          if (final) {
            entries.push({
              retryId: retryRecord.retryId,
              executionId: retryRecord.executionId,
              nodeId: retryRecord.nodeId,
              status: final.status ?? 'RETRY_UNCERTAIN',
            });
          }
        } catch (error) {
          const sanitized = sanitizeRecoveryError(error);
          logger?.warn?.(
            {
              tenantId: requireTenantContext(context),
              executionId: retryRecord.executionId,
              errorCode: sanitized.code,
            },
            'Expired retry claim handling failed',
          );
          entries.push({
            retryId: retryRecord.retryId,
            executionId: retryRecord.executionId,
            nodeId: retryRecord.nodeId,
            status: 'RETRY_RECOVERY_FAILED',
            error: sanitized,
          });
        }
      }

      for (let index = 0; index < limit; index += 1) {
        const claimId = randomUUID();
        const claimed = await retryRepository.claimDue(context, {
          now: currentTime,
          claimId,
          claimExpiresAt: new Date(currentTime.getTime() + claimTtlMs),
        });
        if (!claimed) {
          break;
        }

        try {
          const execution = await executionRepository.findByExecutionId(
            context,
            claimed.executionId,
          );
          if (!execution || TERMINAL_EXECUTION_STATUSES.includes(execution.status)) {
            await retryRepository.cancelForExecution(context, claimed.executionId);
            entries.push({
              retryId: claimed.retryId,
              executionId: claimed.executionId,
              nodeId: claimed.nodeId,
              status: execution?.status ?? 'MISSING_EXECUTION',
            });
            continue;
          }

          const prepared = registry.prepareWorkflow(execution.workflowSnapshot.nodes);
          const final = await engine.resumeRetry(context, execution, prepared, claimed, {
            claimId,
          });
          entries.push({
            retryId: claimed.retryId,
            executionId: claimed.executionId,
            nodeId: claimed.nodeId,
            status: final.status,
          });
        } catch (error) {
          const sanitized = sanitizeRecoveryError(error);
          logger?.warn?.(
            {
              tenantId: requireTenantContext(context),
              executionId: claimed.executionId,
              nodeId: claimed.nodeId,
              errorCode: sanitized.code,
            },
            'Scheduled retry execution failed',
          );
          entries.push({
            retryId: claimed.retryId,
            executionId: claimed.executionId,
            nodeId: claimed.nodeId,
            status: 'RETRY_FAILED',
            error: sanitized,
          });
        }
      }

      return entries;
    },

    /**
     * Replays an open dead-letter item as a new execution. The saved workflow
     * draft and the original snapshot are validated again, the normal
     * execution idempotency key is used, and HTTP task idempotency keys reuse
     * the original execution scope. The normal Saga path still runs.
     */
    async replayDeadLetter(context, dlqId, input = {}, actor = {}) {
      const tenantId = requireTenantContext(context);
      const record = await deadLetterRepository.findByDlqId(context, dlqId);
      if (!record) {
        throw new NotFoundError('Dead-letter record not found.');
      }

      if (
        record.status === 'RESOLVED' &&
        record.resolution?.type === 'REPLAY' &&
        record.resolution.replayExecutionId
      ) {
        const existing = await executionRepository.findByExecutionId(
          context,
          record.resolution.replayExecutionId,
        );
        if (existing) {
          return { execution: existing, deadLetter: record, created: false };
        }
        throw new ConflictError('The replay execution is not available.');
      }
      if (record.status !== 'OPEN') {
        throw new ConflictError('Dead-letter record is not open for replay.');
      }
      if (
        (record.failureCategory === 'UNKNOWN' ||
          record.error?.code === 'EXTERNAL_OUTCOME_UNKNOWN') &&
        input.confirmUncertain !== true
      ) {
        throw new ConflictError(
          'Replay of an uncertain external outcome requires confirmUncertain: true.',
        );
      }

      const original = await executionRepository.findByExecutionId(context, record.executionId);
      if (!original) {
        throw new NotFoundError('Original execution not found.');
      }
      if (!['FAILED', 'COMPENSATED'].includes(original.status)) {
        throw new ConflictError('Only terminal failed executions can be replayed.');
      }

      const tenant = await tenantRepository.findById(tenantId);
      if (!tenant || tenant.status !== 'active') {
        throw new UnauthorizedError('Authentication failed.');
      }
      // A deleted workflow must not block replay: the original execution kept
      // its immutable snapshot. When the workflow still exists, its saved draft
      // must also still be valid.
      const workflow = await workflowRepository.findById(context, original.workflowId);
      const workflowIdForReplay = workflow?._id ?? original.workflowId;
      const replayDraftSource = workflow ? workflow.draft : original.workflowSnapshot;
      const workflowValidation = validateDraftGraph(replayDraftSource, limits);
      if (!workflowValidation.valid) {
        throw new ValidationError(
          workflow ? 'Workflow draft validation failed.' : 'Workflow snapshot validation failed.',
          workflowValidation.issues,
        );
      }
      const structure = validateWorkflowStructure(
        original.workflowSnapshot.nodes,
        original.workflowSnapshot.edges,
      );
      if (!structure.valid) {
        throw new ValidationError('Workflow snapshot is not executable.', structure.issues);
      }

      let prepared;
      try {
        prepared = registry.prepareWorkflow(original.workflowSnapshot.nodes);
      } catch (error) {
        const message =
          error instanceof NodeExecutionError
            ? error.message
            : 'Workflow task configuration is invalid.';
        throw new ValidationError('Workflow task configuration is not executable.', [
          {
            code: error instanceof NodeExecutionError ? error.code : 'INVALID_NODE_CONFIGURATION',
            field: 'config',
            message,
          },
        ]);
      }

      const idempotencyKey = `dlq:${record.dlqId}`;
      const idempotencyHash = sha256({
        workflowId: String(workflowIdForReplay),
        input: original.input ?? null,
      });
      const existing = await replayIdempotent(context, idempotencyKey, idempotencyHash);
      if (existing) {
        const claimed = await deadLetterRepository.claimReplay(context, record.dlqId, {
          now: now(),
          keyId: actor.keyId ?? null,
        });
        if (!claimed) {
          const latest = await deadLetterRepository.findByDlqId(context, record.dlqId);
          return { execution: existing, deadLetter: latest ?? record, created: false };
        }
        const finished = await deadLetterRepository.finishReplay(context, record.dlqId, {
          replayExecutionId: existing.executionId,
          replayStatus: existing.status,
          resolvedAt: now(),
          keyId: actor.keyId ?? null,
        });
        return { execution: existing, deadLetter: finished ?? claimed, created: false };
      }

      const claimed = await deadLetterRepository.claimReplay(context, record.dlqId, {
        now: now(),
        keyId: actor.keyId ?? null,
      });
      if (!claimed) {
        throw new ConflictError('Dead-letter record is already being replayed.');
      }

      try {
        const executionId = idGenerator();
        let execution;
        try {
          execution = await executionRepository.create(context, {
            executionId,
            workflowId: workflowIdForReplay,
            workflowRevision: original.workflowRevision,
            workflowVersion: original.workflowVersion,
            workflowSnapshotHash: original.workflowSnapshotHash,
            workflowSnapshot: original.workflowSnapshot,
            status: 'PENDING',
            activeLock: workflow._id,
            idempotencyKey,
            idempotencyHash,
            replayOfExecutionId: original.executionId,
            input: original.input ?? null,
            progress: {
              totalNodes: original.workflowSnapshot.nodes.length,
              completedNodes: 0,
              skippedNodes: 0,
              failedNodes: 0,
              percent: 0,
            },
            retry: { totalRetries: 0 },
          });
        } catch (error) {
          if (error instanceof ConflictError) {
            throw new ActiveExecutionConflictError();
          }
          throw error;
        }

        try {
          await nodeExecutionRepository.initializeForExecution(context, {
            executionId,
            workflowId: workflowIdForReplay,
            nodes: original.workflowSnapshot.nodes,
          });
          await sagaService.createSaga(context, {
            executionId,
            workflowId: workflowIdForReplay,
            startedAt: now(),
          });
        } catch (error) {
          await executionTransitions
            .transition(context, executionId, 'FAILED', {
              updates: {
                completedAt: now(),
                error: {
                  code: 'EXECUTION_BOOTSTRAP_FAILED',
                  message: 'The execution could not be initialized.',
                },
              },
              reason: 'replay bootstrap failed',
            })
            .catch(() => {});
          throw error;
        }

        const finalExecution = await engine.execute(context, execution, prepared, {
          driveRetries: autoDriveRetries,
        });
        const finished = await deadLetterRepository.finishReplay(context, record.dlqId, {
          replayExecutionId: finalExecution.executionId,
          replayStatus: finalExecution.status,
          resolvedAt: now(),
          keyId: actor.keyId ?? null,
        });
        tracePublisher?.publish({
          tenantId,
          executionId: record.executionId,
          type: 'DLQ_ITEM_REPLAYED',
          nodeId: record.nodeId,
          status: finished?.status ?? 'RESOLVED',
          data: {
            dlqId: record.dlqId,
            dlqStatus: finished?.status ?? 'RESOLVED',
            failureCategory: record.failureCategory,
            replayExecutionId: finalExecution.executionId,
            replayExecutionStatus: finalExecution.status,
            resolutionType: 'REPLAY',
          },
        });
        return {
          execution: finalExecution,
          deadLetter: finished ?? claimed,
          created: true,
        };
      } catch (error) {
        await deadLetterRepository.releaseReplay(context, record.dlqId).catch(() => {});
        throw error;
      }
    },

    /**
     * Startup recovery for one tenant. Each active execution is claimed with an
     * atomic tenant-scoped update before work starts. Concurrent attempts skip
     * a record that is already claimed. Interrupted compensation resumes only
     * from persisted safe states; uncertain external outcomes are never
     * repeated automatically.
     */
    async recoverInterruptedExecutions(context) {
      const tenantId = requireTenantContext(context);
      const active = await executionRepository.listActive(context);
      const recovered = [];

      for (const candidate of active) {
        const executionId = candidate.executionId;
        // A pending or live claimed retry is durable work owned by the retry
        // scheduler. Do not mark that active execution as interrupted.
        const activeRetries = await retryRepository
          .findActiveForExecution(context, executionId)
          .catch(() => []);
        if (activeRetries.length > 0) {
          continue;
        }
        const claimId = randomUUID();
        const claimedAt = now();
        const expiresAt = new Date(claimedAt.getTime() + recoveryClaimTtlMs);
        let execution;

        try {
          execution = await executionRepository.claimForRecovery(context, executionId, {
            claimId,
            now: claimedAt,
            expiresAt,
          });
        } catch (error) {
          const sanitized = sanitizeRecoveryError(error);
          logger?.error?.(
            { tenantId, executionId, errorCode: sanitized.code },
            'Execution recovery claim failed',
          );
          recovered.push({ executionId, status: 'RECOVERY_FAILED', error: sanitized });
          continue;
        }

        if (!execution) {
          continue;
        }

        try {
          const entry = await recoverClaimedExecution(context, execution, claimId);
          if (entry) {
            recovered.push(entry);
          }
        } catch (error) {
          const sanitized = sanitizeRecoveryError(error);
          await executionRepository
            .recordRecoveryFailure(context, executionId, {
              claimId,
              error: sanitized,
              now: now(),
            })
            .catch(() => {});
          await nodeExecutionRepository
            .skipUnfinished(context, executionId, 'execution_interrupted')
            .catch(() => {});
          logger?.error?.(
            {
              tenantId,
              executionId,
              errorCode: sanitized.code,
              errorMessage: sanitized.message,
            },
            'Execution recovery failed',
          );
          recovered.push({ executionId, status: 'RECOVERY_FAILED', error: sanitized });
        }
      }

      if (recovered.length > 0) {
        logger?.warn?.(
          {
            tenantId,
            recoveredExecutions: recovered.length,
            failedRecoveries: recovered.filter((item) => item.status === 'RECOVERY_FAILED')
              .length,
          },
          'Recovered interrupted executions after startup',
        );
      }

      return recovered;
    },
  });
}

export function createExecutionServiceForModels(models, options = {}) {
  const now = options.now ?? (() => new Date());
  const nowMs = options.nowMs ?? (() => Date.now());
  const httpDefaults = {
    defaultTimeoutMs:
      options.envConfig?.httpDefaults?.defaultTimeoutMs ?? env.HTTP_TASK_TIMEOUT_MS,
    defaultMaxRetries:
      options.envConfig?.httpDefaults?.defaultMaxRetries ?? env.HTTP_TASK_MAX_RETRIES,
    defaultRetryBackoffMs:
      options.envConfig?.httpDefaults?.defaultRetryBackoffMs ?? env.HTTP_TASK_RETRY_BACKOFF_MS,
  };
  const registry =
    options.registry ??
    createNodeExecutorRegistry({
      httpDefaults,
      fetchImpl: options.fetchImpl,
      sleep: options.sleep,
      now: nowMs,
    });

  return createExecutionService({
    executionRepository: createExecutionRepository(models),
    nodeExecutionRepository: createNodeExecutionRepository(models),
    executionEventRepository: createExecutionEventRepository(models),
    sagaRepository: createSagaRepository(models),
    workflowRepository: options.workflowRepository ?? createWorkflowRepository(models),
    workflowVersionRepository:
      options.workflowVersionRepository ?? createWorkflowVersionRepository(models),
    tenantRepository: options.tenantRepository ?? createTenantRepository(models),
    retryRepository: createRetryRepository(models),
    deadLetterRepository: createDeadLetterRepository(models),
    registry,
    tracePublisher: options.tracePublisher,
    envConfig: {
      executionTimeoutMs: options.envConfig?.executionTimeoutMs ?? env.EXECUTION_TIMEOUT_MS,
      recoveryClaimTtlMs:
        options.envConfig?.recoveryClaimTtlMs ?? env.RECOVERY_CLAIM_TTL_MS,
      retryClaimTtlMs: options.envConfig?.retryClaimTtlMs ?? env.RETRY_CLAIM_TTL_MS,
      autoDriveRetries: options.envConfig?.autoDriveRetries ?? true,
    },
    limits: options.limits,
    logger: options.logger,
    now,
    nowMs,
    sleep: options.sleep,
    random: options.random,
    idGenerator: options.idGenerator,
  });
}
