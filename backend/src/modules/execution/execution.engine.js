import { randomUUID } from 'node:crypto';
import { requireTenantContext } from '../../db/tenant-context.js';
import { NodeExecutionError } from './execution.errors.js';
import { classifyFailure, computeRetryDelay } from './retry.policy.js';
import { getRequiredCompensationSteps } from './saga.service.js';

const NO_RETRY_POLICY = Object.freeze({
  maxAttempts: 1,
  initialDelayMs: 0,
  maxDelayMs: 0,
  backoffMultiplier: 2,
  jitterRatio: 0,
  maxTotalRetryDurationMs: 0,
  retryableStatusCodes: Object.freeze([]),
  retryableNetworkErrorCategories: Object.freeze([]),
  nonRetryableCategories: Object.freeze([
    'PERMANENT_CLIENT_ERROR',
    'INVALID_TASK_CONFIG',
    'AUTH_FAILURE',
    'SANDBOX_FAILURE',
    'COMPENSATION_FAILURE',
  ]),
});

function defaultSleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

class EngineFailure extends Error {
  constructor(nodeId, failure) {
    super(failure.message);
    this.name = 'EngineFailure';
    this.nodeId = nodeId;
    this.failure = failure;
  }
}

function buildProgress(nodeExecutions, totalNodes) {
  const completedNodes = nodeExecutions.filter((item) => item.status === 'COMPLETED').length;
  const skippedNodes = nodeExecutions.filter((item) => item.status === 'SKIPPED').length;
  const failedNodes = nodeExecutions.filter((item) => item.status === 'FAILED').length;
  const total = Math.max(totalNodes, nodeExecutions.length);
  const resolved = completedNodes + skippedNodes + failedNodes;

  return {
    totalNodes: total,
    completedNodes,
    skippedNodes,
    failedNodes,
    percent: total === 0 ? 100 : Math.round((resolved / total) * 100),
  };
}

function buildRetrySummary(nodeExecutions) {
  return {
    totalRetries: nodeExecutions.reduce(
      (sum, item) => sum + (Number.isInteger(item.retryCount) ? item.retryCount : 0),
      0,
    ),
  };
}

function attemptEntry({ attempt, status, failureCategory, error, startedAt, completedAt, retryAfterMs, durationMs }) {
  return {
    attempt,
    status,
    ...(failureCategory ? { failureCategory } : {}),
    ...(error ? { error } : {}),
    ...(Number.isFinite(retryAfterMs) ? { retryAfterMs } : {}),
    startedAt,
    completedAt,
    durationMs: Math.max(0, durationMs),
  };
}

export function createExecutionEngine({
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
  retryClaimTtlMs = 60_000,
  now = () => new Date(),
  nowMs = () => Date.now(),
  sleep = defaultSleep,
  random = Math.random,
}) {
  if (!retryRepository || !deadLetterRepository) {
    throw new TypeError('Retry and dead-letter repositories are required.');
  }

  async function progressFor(context, execution, totalNodes) {
    const nodeExecutions = await nodeExecutionRepository.listByExecution(
      context,
      execution.executionId,
    );
    return {
      progress: buildProgress(nodeExecutions, totalNodes),
      retry: buildRetrySummary(nodeExecutions),
    };
  }

  async function traceNode(context, execution, type, nodeId, status, data = {}) {
    if (!tracePublisher) return null;
    const tenantId = requireTenantContext(context);
    const totalNodes = execution.workflowSnapshot.nodes.length;
    const state = await progressFor(context, execution, totalNodes);
    tracePublisher.publish({
      tenantId,
      executionId: execution.executionId,
      type,
      nodeId,
      status,
      progress: state.progress,
      data: {
        ...data,
        retryCount: state.retry.totalRetries,
      },
    });
    return state;
  }

  async function traceProgress(context, execution, nodeId, status, state = null) {
    if (!tracePublisher) return;
    const tenantId = requireTenantContext(context);
    const current =
      state ??
      (await progressFor(context, execution, execution.workflowSnapshot.nodes.length));
    tracePublisher.publish({
      tenantId,
      executionId: execution.executionId,
      type: 'NODE_PROGRESS_UPDATED',
      nodeId: nodeId ?? null,
      status,
      progress: current.progress,
      data: { retryCount: current.retry.totalRetries },
    });
  }

  async function skipPendingWithTrace(context, execution, reason) {
    const nodeExecutions = await nodeExecutionRepository.listByExecution(
      context,
      execution.executionId,
    );
    const pendingIds = nodeExecutions
      .filter((item) => item.status === 'PENDING')
      .map((item) => item.nodeId);
    await nodeExecutionRepository.skipPending(context, execution.executionId, reason);

    for (const nodeId of pendingIds) {
      const state = await traceNode(context, execution, 'NODE_SKIPPED', nodeId, 'SKIPPED', {
        skipReason: reason,
      });
      await traceProgress(context, execution, nodeId, 'SKIPPED', state);
    }
  }

  async function createDeadLetterRecord({
    context,
    execution,
    nodeId,
    failureCategory,
    error,
    attemptHistory,
    retryPolicy,
    lastAttemptAt,
  }) {
    const dlqId = randomUUID();
    const record = await deadLetterRepository.create(context, {
      dlqId,
      executionId: execution.executionId,
      workflowId: execution.workflowId,
      nodeId,
      failureCategory,
      error,
      attemptHistory,
      retryPolicy,
      lastAttemptAt,
    });
    return record;
  }

  async function handleFailure(context, execution, failure, failedNodeId, prepared) {
    const tenantId = requireTenantContext(context);
    const executionId = execution.executionId;

    await skipPendingWithTrace(context, execution, 'upstream_failed');
    const saga = await sagaService.getSagaRecord(context, executionId);
    const requiredSteps = getRequiredCompensationSteps(saga);
    const { progress, retry } = await progressFor(
      context,
      execution,
      execution.workflowSnapshot.nodes.length,
    );

    if (!saga || saga.status !== 'RUNNING' || requiredSteps.length === 0) {
      if (saga && saga.status === 'RUNNING') {
        await sagaService.failSaga(context, executionId, failure);
      }

      const finalExecution = await executionTransitions.transition(context, executionId, 'FAILED', {
        updates: {
          completedAt: now(),
          currentNodeId: failedNodeId ?? null,
          error: failure,
          progress,
          retry,
          output: {
            compensation: {
              status: 'NOT_REQUIRED',
              requiredSteps: 0,
              completedStepIds: [],
              failedSteps: [],
            },
          },
        },
        nodeId: failedNodeId,
        reason: failure.code,
      });

      logger?.warn?.(
        {
          tenantId,
          executionId,
          workflowId: String(execution.workflowId),
          nodeId: failedNodeId,
          errorCode: failure.code,
        },
        'Execution failed',
      );

      return finalExecution;
    }

    await sagaService.beginCompensation(context, executionId, failure);
    const compensating = await executionTransitions.transition(
      context,
      executionId,
      'COMPENSATING',
      {
        updates: {
          currentNodeId: failedNodeId ?? null,
          error: failure,
          progress,
          retry,
        },
        nodeId: failedNodeId,
        reason: 'compensation started',
        metadata: { requiredCompensations: requiredSteps.length },
      },
    );

    logger?.info?.(
      {
        tenantId,
        executionId,
        workflowId: String(execution.workflowId),
        requiredCompensations: requiredSteps.length,
      },
      'Saga compensation started',
    );

    const summary = await sagaService.compensate(context, {
      executionId,
      prepared,
      currentNodeId: compensating.currentNodeId,
    });
    const finalState = await progressFor(
      context,
      execution,
      execution.workflowSnapshot.nodes.length,
    );

    if (summary.failedSteps.length === 0 && (summary.uncertainSteps?.length ?? 0) === 0) {
      await sagaService.completeCompensation(context, executionId, summary);
      const finalExecution = await executionTransitions.transition(
        context,
        executionId,
        'COMPENSATED',
        {
          updates: {
            completedAt: now(),
            currentNodeId: failedNodeId ?? null,
            output: { compensation: summary },
            progress: finalState.progress,
            retry: finalState.retry,
          },
          nodeId: failedNodeId,
          reason: 'all compensations completed',
        },
      );

      logger?.info?.(
        {
          tenantId,
          executionId,
          workflowId: String(execution.workflowId),
          completedCompensations: summary.completedStepIds.length,
        },
        'Saga compensated',
      );

      return finalExecution;
    }

    await sagaService.partialCompensation(context, executionId, summary);
    const finalExecution = await executionTransitions.transition(context, executionId, 'FAILED', {
      updates: {
        completedAt: now(),
        currentNodeId: failedNodeId ?? null,
        error: failure,
        output: { compensation: summary },
        progress: finalState.progress,
        retry: finalState.retry,
      },
      nodeId: failedNodeId,
      reason: 'compensation incomplete',
    });

    logger?.warn?.(
      {
        tenantId,
        executionId,
        workflowId: String(execution.workflowId),
        failedCompensations: summary.failedSteps.length,
      },
      'Saga compensation incomplete',
    );

    return finalExecution;
  }

  async function runExecution(context, initialExecution, prepared, options = {}) {
    const tenantId = requireTenantContext(context);
    let execution = initialExecution;
    const snapshot = execution.workflowSnapshot;
    const nodes = snapshot.nodes;
    const edges = snapshot.edges;
    const nodeById = new Map(nodes.map((node) => [node.id, node]));
    const outgoingBySource = new Map();

    for (const edge of edges) {
      if (!outgoingBySource.has(edge.source)) {
        outgoingBySource.set(edge.source, []);
      }
      outgoingBySource.get(edge.source).push(edge);
    }

    const trigger = nodes.find((node) => node.type === 'trigger');
    const deadlineAt = nowMs() + executionTimeoutMs;
    const executionId = execution.executionId;
    const resume = Boolean(options.startNodeId);
    let currentNodeId = options.startNodeId ?? trigger?.id ?? null;
    let activeNode = null;
    let stepStarted = false;
    const executed = new Set(options.executedNodeIds ?? []);
    let firstNode = true;

    if (!resume) {
      const startedAt = now();
      execution = await executionTransitions.transition(context, executionId, 'RUNNING', {
        updates: { startedAt, currentNodeId: trigger?.id ?? null },
        nodeId: trigger?.id ?? null,
        reason: 'execution started',
      });

      logger?.info?.(
        {
          tenantId,
          executionId,
          workflowId: String(execution.workflowId),
          workflowVersion: execution.workflowVersion,
        },
        'Execution started',
      );
    }

    try {
      while (currentNodeId) {
        if (executed.has(currentNodeId)) {
          throw new NodeExecutionError(
            'INVALID_EXECUTION_PATH',
            `Node "${currentNodeId}" was reached more than once.`,
          );
        }

        const node = nodeById.get(currentNodeId);
        if (!node) {
          throw new NodeExecutionError(
            'MISSING_DEPENDENCY',
            `Node "${currentNodeId}" is missing from the workflow snapshot.`,
          );
        }

        const descriptor = prepared.get(currentNodeId);
        if (!descriptor) {
          throw new NodeExecutionError(
            'INVALID_EXECUTION_PATH',
            `Node "${currentNodeId}" has no prepared handler.`,
          );
        }

        activeNode = node;
        stepStarted = false;
        const isResumeStart = resume && firstNode;
        firstNode = false;

        let attemptNumber = isResumeStart ? options.retryRecord.attemptNumber : 1;
        let activeRetry = isResumeStart ? options.retryRecord : null;
        let activeClaimId = isResumeStart ? options.claimId : null;

        if (!isResumeStart) {
          await executionRepository.updateFields(context, executionId, {
            currentNodeId: node.id,
          });
          await nodeExecutionRepository.updateNode(context, executionId, node.id, {
            status: 'RUNNING',
            startedAt: now(),
            completedAt: null,
            error: null,
          });
          await traceNode(context, execution, 'NODE_STARTED', node.id, 'RUNNING');

          if (node.type === 'task') {
            await sagaService.beginForwardStep(context, {
              executionId,
              nodeId: node.id,
              action: node.data.action,
              label: node.data.label ?? '',
              compensatable: Boolean(descriptor.compensation),
              compensationHandler: descriptor.compensation?.type ?? null,
            });
            stepStarted = true;
          }
        } else {
          stepStarted = node.type === 'task';
        }

        let outcome;
        let nextNodeId = null;
        let lastAttemptStartedAt = now();

        for (;;) {
          const attemptStartedAt = now();
          lastAttemptStartedAt = attemptStartedAt;
          try {
            if (nowMs() >= deadlineAt) {
              throw new NodeExecutionError('EXECUTION_TIMEOUT', 'Execution timeout reached.');
            }

            outcome = await registry.executeNode(descriptor, {
              executionId,
              nodeId: node.id,
              input: execution.input ?? {},
              deadlineAt,
              attemptNumber,
              idempotencyScope: execution.replayOfExecutionId ?? executionId,
            });

            if (nowMs() > deadlineAt) {
              throw new NodeExecutionError('EXECUTION_TIMEOUT', 'Execution timeout reached.');
            }

            if (node.type !== 'end') {
              const outgoing = outgoingBySource.get(node.id) ?? [];

              if (node.type === 'condition') {
                const branch = outcome.branch ? 'true' : 'false';
                const edge = outgoing.find((item) => item.sourceHandle === branch);
                if (!edge) {
                  throw new NodeExecutionError(
                    'INVALID_EXECUTION_PATH',
                    `Condition node "${node.id}" has no "${branch}" connection.`,
                  );
                }
                nextNodeId = edge.target;
              } else {
                if (outgoing.length !== 1) {
                  throw new NodeExecutionError(
                    'INVALID_EXECUTION_PATH',
                    `Node "${node.id}" must have exactly one outgoing connection.`,
                  );
                }
                nextNodeId = outgoing[0].target;
              }

              if (!nodeById.has(nextNodeId)) {
                throw new NodeExecutionError(
                  'MISSING_DEPENDENCY',
                  `Node "${node.id}" points to missing node "${nextNodeId}".`,
                );
              }
              if (executed.has(nextNodeId)) {
                throw new NodeExecutionError(
                  'INVALID_EXECUTION_PATH',
                  `Node "${nextNodeId}" has more than one active incoming path.`,
                );
              }
            }
            break;
          } catch (error) {
            const completedAt = now();
            const nodeError =
              error instanceof NodeExecutionError
                ? error
                : new NodeExecutionError('EXECUTION_ERROR', 'The node failed during execution.');
            const failure = {
              code: nodeError.code,
              message: nodeError.message,
              nodeId: node.id,
            };
            const policy =
              node.type === 'task' && descriptor.action === 'http_request'
                ? descriptor.config.retryPolicy
                : NO_RETRY_POLICY;
            const classification = classifyFailure(nodeError, policy);
            const retryCount = Math.max(0, attemptNumber - 1);
            const durationMs = Math.max(0, completedAt.getTime() - attemptStartedAt.getTime());
            const failedEntry = attemptEntry({
              attempt: attemptNumber,
              status: 'FAILED',
              failureCategory: classification.category,
              error: classification.error,
              startedAt: attemptStartedAt,
              completedAt,
              retryAfterMs: classification.retryAfterMs,
              durationMs,
            });

            if (node.type !== 'task') {
              await nodeExecutionRepository.updateNode(context, executionId, node.id, {
                status: 'FAILED',
                completedAt,
                error: { code: failure.code, message: failure.message },
                retryCount,
              });
              const failedState = await traceNode(
                context,
                execution,
                'NODE_FAILED',
                node.id,
                'FAILED',
                { error: failure, retryCount },
              );
              await traceProgress(context, execution, node.id, 'FAILED', failedState);
              throw new EngineFailure(node.id, failure);
            }

            const firstFailedAt = activeRetry?.firstFailedAt ?? completedAt;
            const delayMs =
              classification.retryable && policy.maxAttempts > attemptNumber
                ? computeRetryDelay(policy, {
                    failedAttempt: attemptNumber,
                    retryAfterMs: classification.retryAfterMs,
                    random: random(),
                    nowMs: completedAt.getTime(),
                    firstFailedAtMs: firstFailedAt.getTime(),
                  })
                : null;

            if (delayMs !== null) {
              const nextAttemptNumber = attemptNumber + 1;
              const nextAttemptAt = new Date(completedAt.getTime() + delayMs);
              let retryRecord;

              if (!activeRetry) {
                retryRecord = await retryRepository.create(context, {
                  retryId: randomUUID(),
                  executionId,
                  workflowId: execution.workflowId,
                  nodeId: node.id,
                  attemptNumber: nextAttemptNumber,
                  maxAttempts: policy.maxAttempts,
                  firstFailedAt: completedAt,
                  nextAttemptAt,
                  lastAttemptAt: completedAt,
                  retryPolicy: policy,
                  failureCategory: classification.category,
                  error: classification.error,
                  attemptHistory: [failedEntry],
                });
              } else {
                retryRecord = await retryRepository.recordFailedAttempt(
                  context,
                  activeRetry.retryId,
                  {
                    claimId: activeClaimId,
                    attemptEntry: failedEntry,
                    failureCategory: classification.category,
                    error: classification.error,
                    lastAttemptAt: completedAt,
                    nextAttemptNumber,
                    nextAttemptAt,
                    exhausted: false,
                  },
                );
              }

              await nodeExecutionRepository.updateNode(context, executionId, node.id, {
                status: 'RETRY_SCHEDULED',
                completedAt: null,
                error: { code: classification.error.code, message: classification.error.message },
                retryCount,
              });
              const waitingExecution = await executionTransitions.transition(
                context,
                executionId,
                'WAITING',
                {
                  updates: {
                    currentNodeId: node.id,
                    error: { code: failure.code, message: failure.message },
                  },
                  nodeId: node.id,
                  reason: 'retry scheduled',
                  metadata: {
                    retryId: retryRecord.retryId,
                    attempt: nextAttemptNumber,
                    failureCategory: classification.category,
                  },
                },
              );
              await traceNode(
                context,
                execution,
                'RETRY_SCHEDULED',
                node.id,
                'RETRY_SCHEDULED',
                {
                  attempt: nextAttemptNumber,
                  maxAttempts: policy.maxAttempts,
                  maxRetries: policy.maxAttempts - 1,
                  delayMs,
                  failureCategory: classification.category,
                  error: classification.error,
                  retryStatus: 'PENDING',
                },
              );

              if (!options.driveRetries) {
                return waitingExecution;
              }

              const currentTime = now();
              const waitMs = Math.max(0, nextAttemptAt.getTime() - currentTime.getTime());
              if (waitMs > 0) {
                await sleep(waitMs);
              }
              const claimId = randomUUID();
              const claimNow = new Date(Math.max(now().getTime(), nextAttemptAt.getTime()));
              const claimExpiresAt = new Date(
                Math.max(claimNow.getTime(), now().getTime()) + retryClaimTtlMs,
              );
              const claimed = await retryRepository.claimById(context, retryRecord.retryId, {
                now: claimNow,
                claimId,
                claimExpiresAt,
              });
              if (!claimed) {
                return (
                  (await executionRepository.findByExecutionId(context, executionId)) ??
                  waitingExecution
                );
              }

              execution = await executionTransitions.transition(
                context,
                executionId,
                'RUNNING',
                {
                  updates: { currentNodeId: node.id },
                  nodeId: node.id,
                  reason: 'retry started',
                },
              );
              activeRetry = claimed;
              activeClaimId = claimId;
              attemptNumber = claimed.attemptNumber;
              await nodeExecutionRepository.updateNode(context, executionId, node.id, {
                status: 'RUNNING',
                completedAt: null,
                error: null,
              });
              await traceNode(context, execution, 'RETRY_STARTED', node.id, 'RUNNING', {
                attempt: attemptNumber,
                maxAttempts: policy.maxAttempts,
                maxRetries: policy.maxAttempts - 1,
                failureCategory: classification.category,
                retryStatus: 'CLAIMED',
              });
              continue;
            }

            // Retries are exhausted or the failure is not retryable. Persist
            // retry exhaustion and the DLQ record before compensation starts.
            let attemptHistory = [failedEntry];
            if (activeRetry) {
              const exhaustedRetry = await retryRepository.recordFailedAttempt(
                context,
                activeRetry.retryId,
                {
                  claimId: activeClaimId,
                  attemptEntry: failedEntry,
                  failureCategory: classification.category,
                  error: classification.error,
                  lastAttemptAt: completedAt,
                  exhausted: true,
                },
              );
              attemptHistory = exhaustedRetry.attemptHistory ?? [failedEntry];
            }

            const deadLetter = await createDeadLetterRecord({
              context,
              execution,
              nodeId: node.id,
              failureCategory: classification.category,
              error: classification.error,
              attemptHistory,
              retryPolicy: policy,
              lastAttemptAt: completedAt,
            });

            await nodeExecutionRepository.updateNode(context, executionId, node.id, {
              status: 'FAILED',
              completedAt,
              error: { code: failure.code, message: failure.message },
              retryCount,
            });
            if (stepStarted) {
              await sagaService.failForwardStep(context, {
                executionId,
                nodeId: node.id,
                error: failure,
                retryCount,
              });
              stepStarted = false;
            }

            if (activeRetry || policy.maxAttempts > 1) {
              await traceNode(
                context,
                execution,
                'RETRY_EXHAUSTED',
                node.id,
                'FAILED',
                {
                  attempt: attemptNumber,
                  maxAttempts: policy.maxAttempts,
                  maxRetries: policy.maxAttempts - 1,
                  failureCategory: classification.category,
                  error: classification.error,
                  retryStatus: 'EXHAUSTED',
                },
              );
            }
            await traceNode(context, execution, 'DLQ_ITEM_CREATED', node.id, 'FAILED', {
              dlqId: deadLetter.dlqId,
              dlqStatus: 'OPEN',
              attempt: attemptNumber,
              maxAttempts: policy.maxAttempts,
              maxRetries: policy.maxAttempts - 1,
              failureCategory: classification.category,
              error: classification.error,
            });
            const failedState = await traceNode(
              context,
              execution,
              'NODE_FAILED',
              node.id,
              'FAILED',
              {
                error: failure,
                retryCount,
                failureCategory: classification.category,
                dlqId: deadLetter.dlqId,
              },
            );
            await traceProgress(context, execution, node.id, 'FAILED', failedState);

            throw new EngineFailure(node.id, failure);
          }
        }

        const retryCount = Math.max(0, attemptNumber - 1);
        if (activeRetry && activeClaimId) {
          const completedAt = now();
          await retryRepository.recordCompletedAttempt(context, activeRetry.retryId, {
            claimId: activeClaimId,
            completedAt,
            attemptEntry: attemptEntry({
              attempt: attemptNumber,
              status: 'SUCCEEDED',
              startedAt: lastAttemptStartedAt,
              completedAt,
              durationMs: Math.max(0, completedAt.getTime() - lastAttemptStartedAt.getTime()),
            }),
          });
          await traceNode(context, execution, 'RETRY_COMPLETED', node.id, 'RUNNING', {
            attempt: attemptNumber,
            maxAttempts: activeRetry.maxAttempts,
            maxRetries: activeRetry.maxAttempts - 1,
            retryStatus: 'COMPLETED',
          });
        }

        if (stepStarted) {
          await sagaService.completeForwardStep(context, {
            executionId,
            nodeId: node.id,
            forwardResult: outcome.output ?? null,
            retryCount,
          });
          stepStarted = false;
        }

        await nodeExecutionRepository.updateNode(context, executionId, node.id, {
          status: 'COMPLETED',
          completedAt: now(),
          output: outcome.output ?? null,
          retryCount,
        });
        const completedState = await traceNode(
          context,
          execution,
          'NODE_COMPLETED',
          node.id,
          'COMPLETED',
          { retryCount },
        );
        await traceProgress(context, execution, node.id, 'COMPLETED', completedState);
        executed.add(node.id);
        currentNodeId = nextNodeId;
      }

      await skipPendingWithTrace(context, execution, 'branch_not_taken');
      const saga = await sagaService.getSagaRecord(context, executionId);
      if (saga && saga.status === 'RUNNING') {
        await sagaService.completeSaga(context, executionId);
      }

      const { progress, retry } = await progressFor(
        context,
        execution,
        execution.workflowSnapshot.nodes.length,
      );
      const endNode = nodes.find((node) => node.type === 'end');

      const finalExecution = await executionTransitions.transition(
        context,
        executionId,
        'COMPLETED',
        {
          updates: {
            completedAt: now(),
            currentNodeId: null,
            output: {
              completedNodes: progress.completedNodes,
              skippedNodes: progress.skippedNodes,
              compensation: {
                status: 'NOT_REQUIRED',
                requiredSteps: 0,
                completedStepIds: [],
                failedSteps: [],
              },
            },
            progress,
            retry,
          },
          nodeId: endNode?.id ?? null,
          reason: 'workflow completed',
        },
      );

      logger?.info?.(
        {
          tenantId,
          executionId,
          workflowId: String(execution.workflowId),
          completedNodes: progress.completedNodes,
          skippedNodes: progress.skippedNodes,
        },
        'Execution completed',
      );

      return finalExecution;
    } catch (error) {
      if (error instanceof EngineFailure) {
        return handleFailure(context, execution, error.failure, error.nodeId, prepared);
      }

      const nodeError =
        error instanceof NodeExecutionError
          ? error
          : new NodeExecutionError('EXECUTION_ERROR', 'The execution could not be completed.');
      const failedNodeId = activeNode?.id ?? currentNodeId ?? null;
      const failure = {
        code: nodeError.code,
        message: nodeError.message,
        ...(failedNodeId === null ? {} : { nodeId: failedNodeId }),
      };

      if (activeNode && !executed.has(activeNode.id)) {
        const updated = await nodeExecutionRepository
          .updateNode(context, executionId, activeNode.id, {
            status: 'FAILED',
            completedAt: now(),
            error: { code: failure.code, message: failure.message },
            retryCount: 0,
          })
          .catch(() => null);
        if (updated) {
          const failedState = await traceNode(
            context,
            execution,
            'NODE_FAILED',
            activeNode.id,
            'FAILED',
            { error: failure, retryCount: 0 },
          );
          await traceProgress(context, execution, activeNode.id, 'FAILED', failedState);
        }
        if (stepStarted && activeNode.type === 'task') {
          await sagaService
            .failForwardStep(context, {
              executionId,
              nodeId: activeNode.id,
              error: failure,
              retryCount: 0,
            })
            .catch(() => {});
        }
      }

      return handleFailure(context, execution, failure, failedNodeId, prepared);
    }
  }

  return Object.freeze({
    async execute(context, execution, prepared, options = {}) {
      requireTenantContext(context);
      return runExecution(context, execution, prepared, {
        driveRetries: options.driveRetries ?? true,
      });
    },

    async resumeRetry(context, execution, prepared, retryRecord, { claimId } = {}) {
      const executionId = execution.executionId;
      let currentExecution = execution;
      if (currentExecution.status === 'WAITING') {
        currentExecution = await executionTransitions.transition(
          context,
          executionId,
          'RUNNING',
          {
            updates: { currentNodeId: retryRecord.nodeId },
            nodeId: retryRecord.nodeId,
            reason: 'retry started',
          },
        );
      } else if (currentExecution.status !== 'RUNNING') {
        return currentExecution;
      }

      const nodeExecutions = await nodeExecutionRepository.listByExecution(context, executionId);
      const executedNodeIds = nodeExecutions
        .filter((item) => item.status === 'COMPLETED')
        .map((item) => item.nodeId);
      await nodeExecutionRepository.updateNode(context, executionId, retryRecord.nodeId, {
        status: 'RUNNING',
        completedAt: null,
        error: null,
      });
      await traceNode(context, currentExecution, 'RETRY_STARTED', retryRecord.nodeId, 'RUNNING', {
        attempt: retryRecord.attemptNumber,
        maxAttempts: retryRecord.maxAttempts,
        maxRetries: retryRecord.maxAttempts - 1,
        failureCategory: retryRecord.failureCategory,
        retryStatus: 'CLAIMED',
      });

      return runExecution(context, currentExecution, prepared, {
        startNodeId: retryRecord.nodeId,
        retryRecord,
        claimId,
        executedNodeIds,
        driveRetries: false,
      });
    },

    async failExpiredRetryClaim(context, retryRecord) {
      const execution = await executionRepository.findByExecutionId(
        context,
        retryRecord.executionId,
      );
      if (!execution) return null;
      if (['COMPLETED', 'FAILED', 'COMPENSATED', 'CANCELLED'].includes(execution.status)) {
        await retryRepository.cancelForExecution(context, retryRecord.executionId);
        return { executionId: execution.executionId, status: execution.status };
      }

      const completedAt = now();
      const startedAt = retryRecord.claimedAt ?? completedAt;
      const error = {
        code: 'EXTERNAL_OUTCOME_UNKNOWN',
        message: 'The process stopped during a retry attempt. Its external outcome is unknown.',
      };
      const uncertainEntry = attemptEntry({
        attempt: retryRecord.attemptNumber,
        status: 'UNCERTAIN',
        failureCategory: 'UNKNOWN',
        error,
        startedAt,
        completedAt,
        durationMs: Math.max(0, completedAt.getTime() - startedAt.getTime()),
      });
      const updatedRetry = await retryRepository.recordUncertainClaim(
        context,
        retryRecord.retryId,
        {
          attemptEntry: uncertainEntry,
          failureCategory: 'UNKNOWN',
          error,
          lastAttemptAt: completedAt,
        },
      );
      if (!updatedRetry) {
        return null;
      }

      const deadLetter = await createDeadLetterRecord({
        context,
        execution,
        nodeId: retryRecord.nodeId,
        failureCategory: 'UNKNOWN',
        error,
        attemptHistory: updatedRetry.attemptHistory ?? [uncertainEntry],
        retryPolicy: retryRecord.retryPolicy,
        lastAttemptAt: completedAt,
      });

      await nodeExecutionRepository.updateNode(context, execution.executionId, retryRecord.nodeId, {
        status: 'UNCERTAIN',
        completedAt,
        error,
        retryCount: Math.max(0, retryRecord.attemptNumber - 1),
      });
      await sagaService
        .markForwardStepUncertain(context, {
          executionId: execution.executionId,
          nodeId: retryRecord.nodeId,
          error,
          retryCount: Math.max(0, retryRecord.attemptNumber - 1),
        })
        .catch(() => {});

      let currentExecution = execution;
      if (currentExecution.status === 'WAITING') {
        currentExecution = await executionTransitions.transition(
          context,
          execution.executionId,
          'RUNNING',
          {
            updates: { currentNodeId: retryRecord.nodeId },
            nodeId: retryRecord.nodeId,
            reason: 'retry claim expired',
          },
        );
      }
      if (currentExecution.status !== 'RUNNING') {
        return currentExecution;
      }

      await traceNode(context, currentExecution, 'RETRY_EXHAUSTED', retryRecord.nodeId, 'UNCERTAIN', {
        attempt: retryRecord.attemptNumber,
        maxAttempts: retryRecord.maxAttempts,
        maxRetries: retryRecord.maxAttempts - 1,
        failureCategory: 'UNKNOWN',
        error,
        retryStatus: 'UNCERTAIN',
      });
      await traceNode(context, currentExecution, 'DLQ_ITEM_CREATED', retryRecord.nodeId, 'UNCERTAIN', {
        dlqId: deadLetter.dlqId,
        dlqStatus: 'OPEN',
        attempt: retryRecord.attemptNumber,
        maxAttempts: retryRecord.maxAttempts,
        maxRetries: retryRecord.maxAttempts - 1,
        failureCategory: 'UNKNOWN',
        error,
      });
      await traceNode(context, currentExecution, 'NODE_FAILED', retryRecord.nodeId, 'UNCERTAIN', {
        error,
        retryCount: Math.max(0, retryRecord.attemptNumber - 1),
        failureCategory: 'UNKNOWN',
        dlqId: deadLetter.dlqId,
      });

      const prepared = registry.prepareWorkflow(currentExecution.workflowSnapshot.nodes);
      return handleFailure(
        context,
        currentExecution,
        { code: error.code, message: error.message, nodeId: retryRecord.nodeId },
        retryRecord.nodeId,
        prepared,
      );
    },
  });
}
