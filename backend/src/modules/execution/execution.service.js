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
import { getConfiguredGraphLimits } from '../workflows/workflow.service.js';
import { validateDraftGraph, validateWorkflowStructure } from '../workflows/graph-validation.js';
import { createTenantRepository } from '../tenants/tenant.repository.js';
import {
  CANCELLABLE_EXECUTION_STATUSES,
} from './execution.constants.js';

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
  tenantRepository,
  registry,
  envConfig = {},
  limits = getConfiguredGraphLimits(),
  logger,
  now = () => new Date(),
  nowMs = () => Date.now(),
  sleep,
  idGenerator = randomUUID,
}) {
  if (
    !executionRepository ||
    !nodeExecutionRepository ||
    !executionEventRepository ||
    !sagaRepository ||
    !workflowRepository ||
    !tenantRepository ||
    !registry
  ) {
    throw new TypeError('Execution service dependencies are required.');
  }

  const executionTimeoutMs = envConfig.executionTimeoutMs ?? env.EXECUTION_TIMEOUT_MS;
  const executionTransitions = createExecutionTransitions({
    executionRepository,
    executionEventRepository,
    logger,
  });
  const sagaService = createSagaService({
    sagaRepository,
    compensationRegistry: registry.compensationRegistry,
    logger,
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
    executionTimeoutMs,
    now,
    nowMs,
  });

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

      const normalizedResult = validateDraftGraph(workflow.draft, limits);
      if (!normalizedResult.valid) {
        throw new ValidationError('Workflow draft validation failed.', normalizedResult.issues);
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
          workflowRevision: workflow.draftRevision,
          workflowVersion: `draft:${workflow.draftRevision}`,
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

      const finalExecution = await engine.execute(context, execution, prepared);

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
      requireTenantContext(context);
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

      await nodeExecutionRepository.skipUnfinished(context, executionId, 'execution_cancelled');
      await sagaService.cancelSaga(context, executionId);
      const state = await readNodeState(context, execution, execution.workflowSnapshot.nodes.length);

      return executionRepository.updateFields(context, executionId, state);
    },

    /**
     * Startup recovery for one tenant. Interrupted active executions are made
     * terminal so workflow locks are released. Interrupted compensation is
     * resumed from persisted saga state where possible.
     */
    async recoverInterruptedExecutions(context) {
      requireTenantContext(context);
      const active = await executionRepository.listActive(context);
      const recovered = [];

      for (const execution of active) {
        const executionId = execution.executionId;
        const saga = await sagaService.getSagaRecord(context, executionId);

        if (execution.status === 'COMPENSATING' && saga?.status === 'COMPENSATING') {
          try {
            const prepared = registry.prepareWorkflow(execution.workflowSnapshot.nodes);
            const summary = await sagaService.compensate(context, { executionId, prepared });
            await nodeExecutionRepository.skipUnfinished(
              context,
              executionId,
              'execution_interrupted',
            );
            const state = await readNodeState(
              context,
              execution,
              execution.workflowSnapshot.nodes.length,
            );

            if (summary.failedSteps.length === 0) {
              await sagaService.completeCompensation(context, executionId, summary);
              const final = await executionTransitions.transition(
                context,
                executionId,
                'COMPENSATED',
                {
                  updates: {
                    completedAt: now(),
                    currentNodeId: execution.currentNodeId ?? null,
                    output: { compensation: summary },
                    ...state,
                  },
                  nodeId: execution.currentNodeId,
                  reason: 'recovered compensation after restart',
                },
              );
              recovered.push({ executionId, status: final.status });
            } else {
              await sagaService.partialCompensation(context, executionId, summary);
              const final = await executionTransitions.transition(
                context,
                executionId,
                'FAILED',
                {
                  updates: {
                    completedAt: now(),
                    currentNodeId: execution.currentNodeId ?? null,
                    error: execution.error ?? {
                      code: 'EXECUTION_INTERRUPTED',
                      message:
                        'The API process stopped before this execution finished. Start a new execution.',
                    },
                    output: { compensation: summary },
                    ...state,
                  },
                  nodeId: execution.currentNodeId,
                  reason: 'recovered compensation after restart',
                },
              );
              recovered.push({ executionId, status: final.status });
            }
          } catch (error) {
            logger?.error?.(
              {
                tenantId: requireTenantContext(context),
                executionId,
                errorCode: error instanceof NodeExecutionError ? error.code : 'RECOVERY_ERROR',
              },
              'Compensation recovery failed',
            );
            await nodeExecutionRepository.skipUnfinished(
              context,
              executionId,
              'execution_interrupted',
            );
            const remaining = getRequiredCompensationSteps(saga);
            const completedSteps = saga.steps
              .filter((step) => step.compensation?.status === 'COMPLETED')
              .map((step) => step.stepId);
            const failure = {
              code: 'RECOVERY_ERROR',
              message: 'Compensation could not be resumed after restart.',
            };
            const summary = {
              status: 'PARTIAL',
              requiredSteps: completedSteps.length + remaining.length,
              completedStepIds: completedSteps,
              failedSteps: remaining.map((step) => ({
                stepId: step.stepId,
                action: step.action,
                label: step.label,
                error: failure,
              })),
            };
            const state = await readNodeState(
              context,
              execution,
              execution.workflowSnapshot.nodes.length,
            );
            await sagaService.partialCompensation(context, executionId, summary).catch(() => {});
            const final = await executionTransitions
              .transition(context, executionId, 'FAILED', {
                updates: {
                  completedAt: now(),
                  currentNodeId: execution.currentNodeId ?? null,
                  error: execution.error ?? failure,
                  output: { compensation: summary },
                  ...state,
                },
                nodeId: execution.currentNodeId,
                reason: 'compensation recovery failed',
              })
              .catch(() => null);
            if (final) {
              recovered.push({ executionId, status: final.status });
            }
          }
          continue;
        }

        await nodeExecutionRepository.skipUnfinished(
          context,
          executionId,
          'execution_interrupted',
        );
        const state = await readNodeState(
          context,
          execution,
          execution.workflowSnapshot.nodes.length,
        );
        const failure = {
          code: 'EXECUTION_INTERRUPTED',
          message:
            'The API process stopped before this execution finished. Start a new execution.',
        };

        if (saga && saga.status === 'RUNNING') {
          await sagaService.failSaga(context, executionId, failure);
        }

        const final = await executionTransitions.transition(context, executionId, 'FAILED', {
          updates: {
            completedAt: now(),
            currentNodeId: execution.currentNodeId ?? null,
            error: failure,
            output: {
              compensation: {
                status: 'NOT_REQUIRED',
                requiredSteps: 0,
                completedStepIds: [],
                failedSteps: [],
              },
            },
            ...state,
          },
          nodeId: execution.currentNodeId,
          reason: 'recovered after process restart',
        });
        recovered.push({ executionId, status: final.status });
      }

      if (recovered.length > 0) {
        logger?.warn?.(
          {
            tenantId: requireTenantContext(context),
            recoveredExecutions: recovered.length,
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
    tenantRepository: options.tenantRepository ?? createTenantRepository(models),
    registry,
    envConfig: {
      executionTimeoutMs: options.envConfig?.executionTimeoutMs ?? env.EXECUTION_TIMEOUT_MS,
    },
    limits: options.limits,
    logger: options.logger,
    now,
    nowMs,
    sleep: options.sleep,
    idGenerator: options.idGenerator,
  });
}
