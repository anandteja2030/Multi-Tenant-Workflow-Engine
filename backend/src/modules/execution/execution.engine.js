import { requireTenantContext } from '../../db/tenant-context.js';
import { NodeExecutionError } from './execution.errors.js';
import { getRequiredCompensationSteps } from './saga.service.js';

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

export function createExecutionEngine({
  executionRepository,
  nodeExecutionRepository,
  executionTransitions,
  sagaService,
  registry,
  logger,
  tracePublisher,
  executionTimeoutMs,
  now = () => new Date(),
  nowMs = () => Date.now(),
}) {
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

  return Object.freeze({
    async execute(context, execution, prepared) {
      const tenantId = requireTenantContext(context);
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
      const startedAt = now();
      const deadlineAt = nowMs() + executionTimeoutMs;
      const executionId = execution.executionId;

      await executionTransitions.transition(context, executionId, 'RUNNING', {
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

      let currentNodeId = trigger?.id ?? null;
      let activeNode = null;
      let stepStarted = false;
      const executed = new Set();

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

          await executionRepository.updateFields(context, executionId, {
            currentNodeId: node.id,
          });
          await nodeExecutionRepository.updateNode(context, executionId, node.id, {
            status: 'RUNNING',
            startedAt: now(),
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

          let outcome;
          let nextNodeId = null;

          try {
            if (nowMs() >= deadlineAt) {
              throw new NodeExecutionError('EXECUTION_TIMEOUT', 'Execution timeout reached.');
            }

            outcome = await registry.executeNode(descriptor, {
              executionId,
              nodeId: node.id,
              input: execution.input ?? {},
              deadlineAt,
              onTrace: (traceEvent) => {
                tracePublisher?.publish({
                  tenantId,
                  executionId,
                  type: traceEvent.type,
                  nodeId: traceEvent.nodeId ?? node.id,
                  status: 'RUNNING',
                  data: traceEvent.data,
                });
              },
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
          } catch (error) {
            const nodeError =
              error instanceof NodeExecutionError
                ? error
                : new NodeExecutionError('EXECUTION_ERROR', 'The node failed during execution.');
            const retryCount = Number.isInteger(error?.retryCount)
              ? Math.max(0, error.retryCount)
              : 0;
            const failure = {
              code: nodeError.code,
              message: nodeError.message,
              nodeId: node.id,
            };

            await nodeExecutionRepository.updateNode(context, executionId, node.id, {
              status: 'FAILED',
              completedAt: now(),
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

            if (stepStarted) {
              await sagaService.failForwardStep(context, {
                executionId,
                nodeId: node.id,
                error: failure,
                retryCount,
              });
              stepStarted = false;
            }

            throw new EngineFailure(node.id, failure);
          }

          if (stepStarted) {
            await sagaService.completeForwardStep(context, {
              executionId,
              nodeId: node.id,
              forwardResult: outcome.output ?? null,
              retryCount: outcome.retryCount ?? 0,
            });
            stepStarted = false;
          }

          await nodeExecutionRepository.updateNode(context, executionId, node.id, {
            status: 'COMPLETED',
            completedAt: now(),
            output: outcome.output ?? null,
            retryCount: outcome.retryCount ?? 0,
          });
          const completedState = await traceNode(
            context,
            execution,
            'NODE_COMPLETED',
            node.id,
            'COMPLETED',
            { retryCount: outcome.retryCount ?? 0 },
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
    },
  });
}
