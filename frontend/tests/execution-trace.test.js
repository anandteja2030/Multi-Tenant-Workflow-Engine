import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  applyTraceEvent,
  createInitialTraceState,
  reconcileDurableState,
} from '../src/features/execution/traceState.js';

function event(id, type, extra = {}) {
  return {
    protocolVersion: 'v1',
    eventId: id,
    type,
    timestamp: '2026-12-17T10:00:00.000Z',
    executionId: 'exec-1',
    ...extra,
  };
}

describe('live execution trace state', () => {
  it('ignores duplicate events and invalid protocol versions', () => {
    let state = {
      ...createInitialTraceState(),
      executionId: 'exec-1',
      connectionStatus: 'connected',
    };
    const started = event('evt-1', 'NODE_STARTED', {
      nodeId: 'task-1',
      status: 'RUNNING',
      progress: { totalNodes: 3, completedNodes: 0, skippedNodes: 0, failedNodes: 0, percent: 0 },
    });

    state = applyTraceEvent(state, started);
    assert.equal(state.nodeStatuses['task-1'], 'RUNNING');
    assert.equal(state.events.length, 1);

    const afterDuplicate = applyTraceEvent(state, started);
    assert.equal(afterDuplicate, state);
    assert.equal(afterDuplicate.events.length, 1);

    const invalidProtocol = { ...started, eventId: 'evt-old', protocolVersion: 'v0' };
    assert.equal(applyTraceEvent(state, invalidProtocol), state);

    const next = applyTraceEvent(state, event('evt-2', 'NODE_COMPLETED', {
      nodeId: 'task-1',
      status: 'COMPLETED',
      progress: { totalNodes: 3, completedNodes: 1, skippedNodes: 0, failedNodes: 0, percent: 33 },
    }));
    assert.equal(next.nodeStatuses['task-1'], 'COMPLETED');
    assert.equal(next.progress.percent, 33);
    assert.equal(next.events.length, 2);
  });

  it('tracks pending, running, completed, failed, skipped, and compensating node states', () => {
    let state = { ...createInitialTraceState(), executionId: 'exec-1' };

    state = applyTraceEvent(state, event('accepted', 'SUBSCRIPTION_ACCEPTED', {
      status: 'RUNNING',
      data: {
        snapshot: {
          execution: {
            executionId: 'exec-1',
            status: 'RUNNING',
            progress: { totalNodes: 4, completedNodes: 0, skippedNodes: 0, failedNodes: 0, percent: 0 },
            error: null,
          },
          nodes: [
            { nodeId: 'trigger-1', status: 'COMPLETED' },
            { nodeId: 'task-1', status: 'RUNNING' },
            { nodeId: 'task-2', status: 'PENDING' },
            { nodeId: 'end-1', status: 'PENDING' },
          ],
          saga: {
            status: 'RUNNING',
            compensationSummary: { requiredSteps: 1, completedSteps: 0, failedSteps: 0, pendingSteps: 1 },
            steps: [
              {
                stepId: 'task-1',
                status: 'RUNNING',
                compensatable: true,
                compensationStatus: 'PENDING',
              },
            ],
          },
        },
      },
    }));
    assert.equal(state.nodeStatuses['trigger-1'], 'COMPLETED');
    assert.equal(state.nodeStatuses['task-1'], 'RUNNING');
    assert.equal(state.nodeStatuses['task-2'], 'PENDING');
    assert.equal(state.compensation.requiredSteps, 1);

    state = applyTraceEvent(state, event('task1-done', 'NODE_COMPLETED', {
      nodeId: 'task-1',
      status: 'COMPLETED',
      progress: { totalNodes: 4, completedNodes: 2, skippedNodes: 0, failedNodes: 0, percent: 50 },
    }));
    assert.equal(state.nodeStatuses['task-1'], 'COMPLETED');
    assert.equal(state.progress.percent, 50);

    state = applyTraceEvent(state, event('task2-failed', 'NODE_FAILED', {
      nodeId: 'task-2',
      status: 'FAILED',
      progress: { totalNodes: 4, completedNodes: 2, skippedNodes: 0, failedNodes: 1, percent: 75 },
      data: { error: { code: 'HTTP_TASK_FAILED', message: 'HTTP task failed with status 500.' } },
    }));
    assert.equal(state.nodeStatuses['task-2'], 'FAILED');
    assert.equal(state.error.code, 'HTTP_TASK_FAILED');

    state = applyTraceEvent(state, event('end-skipped', 'NODE_SKIPPED', {
      nodeId: 'end-1',
      status: 'SKIPPED',
      data: { skipReason: 'upstream_failed' },
    }));
    assert.equal(state.nodeStatuses['end-1'], 'SKIPPED');

    state = applyTraceEvent(state, event('comp-start', 'SAGA_COMPENSATION_STARTED', {
      status: 'COMPENSATING',
      data: { requiredSteps: 1, compensationStatus: 'RUNNING' },
    }));
    assert.equal(state.executionStatus, 'COMPENSATING');
    assert.equal(state.compensation.status, 'RUNNING');

    state = applyTraceEvent(state, event('step-comp-start', 'COMPENSATION_STARTED', {
      nodeId: 'task-1',
      status: 'COMPENSATING',
      data: { attempt: 1, maxRetries: 0, compensationStatus: 'RUNNING' },
    }));
    assert.equal(state.nodeStatuses['task-1'], 'COMPENSATING');
    assert.equal(state.compensation.stepStates['task-1'], 'RUNNING');

    state = applyTraceEvent(state, event('step-comp-done', 'COMPENSATION_COMPLETED', {
      nodeId: 'task-1',
      status: 'COMPENSATED',
      data: { completedSteps: 1 },
    }));
    assert.equal(state.nodeStatuses['task-1'], 'COMPLETED');
    assert.equal(state.compensation.completedSteps, 1);
    assert.equal(state.compensation.stepStates['task-1'], 'COMPLETED');

    state = applyTraceEvent(state, event('step-comp-fail', 'COMPENSATION_FAILED', {
      nodeId: 'task-1',
      status: 'FAILED',
      data: { compensationStatus: 'FAILED', error: { code: 'COMPENSATION_ERROR', message: 'failed' } },
    }));
    assert.equal(state.nodeStatuses['task-1'], 'FAILED');
    assert.equal(state.compensation.failedSteps, 1);

    state = applyTraceEvent(state, event('exec-done', 'EXECUTION_COMPLETED', {
      status: 'COMPENSATED',
      progress: { totalNodes: 4, completedNodes: 2, skippedNodes: 1, failedNodes: 1, percent: 100 },
      data: { compensationStatus: 'COMPLETED' },
    }));
    assert.equal(state.executionStatus, 'COMPENSATED');
    assert.equal(state.compensation.status, 'COMPLETED');
    assert.equal(state.progress.percent, 100);
  });

  it('reconciles durable history after reconnect without re-rendering old events', () => {
    let state = { ...createInitialTraceState(), executionId: 'exec-1' };
    const early = event('evt-early', 'NODE_STARTED', {
      nodeId: 'task-1',
      status: 'RUNNING',
    });
    state = applyTraceEvent(state, early);
    state = applyTraceEvent(state, event('evt-progress', 'NODE_PROGRESS_UPDATED', {
      nodeId: 'trigger-1',
      status: 'COMPLETED',
      progress: { totalNodes: 3, completedNodes: 1, skippedNodes: 0, failedNodes: 0, percent: 33 },
    }));

    const reconciled = reconcileDurableState(state, {
      execution: {
        status: 'COMPLETED',
        progress: { totalNodes: 3, completedNodes: 2, skippedNodes: 1, failedNodes: 0, percent: 100 },
        error: null,
      },
      nodes: [
        { nodeId: 'trigger-1', status: 'COMPLETED' },
        { nodeId: 'task-1', status: 'COMPLETED' },
        { nodeId: 'end-1', status: 'SKIPPED' },
      ],
      history: [
        { eventType: 'STATE_TRANSITION', fromState: 'PENDING', toState: 'RUNNING', nodeId: 'trigger-1' },
        { eventType: 'STATE_TRANSITION', fromState: 'RUNNING', toState: 'COMPLETED', nodeId: 'end-1' },
      ],
      saga: {
        status: 'COMPLETED',
        compensationSummary: { requiredSteps: 1, completedSteps: 0, failedSteps: 0, pendingSteps: 1 },
        steps: [
          {
            stepId: 'task-1',
            status: 'COMPLETED',
            compensatable: true,
            compensation: { status: 'PENDING', attempts: 0 },
          },
        ],
      },
    });

    assert.equal(reconciled.executionStatus, 'COMPLETED');
    assert.equal(reconciled.nodeStatuses['task-1'], 'COMPLETED');
    assert.equal(reconciled.nodeStatuses['end-1'], 'SKIPPED');
    assert.equal(reconciled.progress.percent, 100);
    assert.equal(reconciled.durableHistory.length, 2);
    assert.equal(reconciled.durableHistory[1].toState, 'COMPLETED');
    assert.equal(reconciled.seenEventIds['evt-early'], true);
    assert.equal(reconciled.seenEventIds['evt-progress'], true);

    // Replaying an event already seen before reconnect must not duplicate it.
    assert.equal(applyTraceEvent(reconciled, early), reconciled);
    assert.equal(reconciled.events.length, 2);
  });

  it('marks a node as compensating when durable saga state is mid-compensation', () => {
    const state = reconcileDurableState(createInitialTraceState(), {
      execution: { status: 'COMPENSATING', progress: null, error: { code: 'HTTP_TASK_FAILED', message: 'failed' } },
      nodes: [{ nodeId: 'task-1', status: 'COMPLETED' }],
      history: [{ fromState: 'RUNNING', toState: 'COMPENSATING' }],
      saga: {
        status: 'COMPENSATING',
        compensationSummary: { requiredSteps: 1, completedSteps: 0, failedSteps: 0, pendingSteps: 1 },
        steps: [
          {
            stepId: 'task-1',
            status: 'COMPLETED',
            compensatable: true,
            compensation: { status: 'RUNNING', attempts: 1 },
          },
        ],
      },
    });

    assert.equal(state.executionStatus, 'COMPENSATING');
    assert.equal(state.nodeStatuses['task-1'], 'COMPENSATING');
    assert.equal(state.compensation.status, 'COMPENSATING');
    assert.equal(state.compensation.stepStates['task-1'], 'RUNNING');
    assert.equal(state.error.code, 'HTTP_TASK_FAILED');
  });

  it('tracks retry status, uncertain nodes, and dead-letter events', () => {
    let state = { ...createInitialTraceState(), executionId: 'exec-1' };

    state = applyTraceEvent(state, event('retry-scheduled', 'RETRY_SCHEDULED', {
      nodeId: 'task-1',
      status: 'RETRY_SCHEDULED',
      data: {
        attempt: 2,
        maxAttempts: 4,
        delayMs: 250,
        failureCategory: 'RETRYABLE_HTTP_STATUS',
        retryStatus: 'PENDING',
      },
    }));
    assert.equal(state.nodeStatuses['task-1'], 'RETRY_SCHEDULED');
    assert.equal(state.executionStatus, 'WAITING');
    assert.equal(state.retry.status, 'PENDING');
    assert.equal(state.retry.attempt, 2);
    assert.equal(state.retry.maxAttempts, 4);
    assert.equal(state.retry.failureCategory, 'RETRYABLE_HTTP_STATUS');

    state = applyTraceEvent(state, event('retry-started', 'RETRY_STARTED', {
      nodeId: 'task-1',
      status: 'RUNNING',
      data: { attempt: 2, maxAttempts: 4, failureCategory: 'RETRYABLE_HTTP_STATUS' },
    }));
    assert.equal(state.nodeStatuses['task-1'], 'RUNNING');
    assert.equal(state.executionStatus, 'RUNNING');
    assert.equal(state.retry.status, 'RUNNING');

    state = applyTraceEvent(state, event('retry-exhausted', 'RETRY_EXHAUSTED', {
      nodeId: 'task-1',
      status: 'FAILED',
      data: {
        attempt: 4,
        maxAttempts: 4,
        failureCategory: 'RETRYABLE_HTTP_STATUS',
        retryStatus: 'EXHAUSTED',
      },
    }));
    assert.equal(state.retry.status, 'EXHAUSTED');

    state = applyTraceEvent(state, event('dlq-created', 'DLQ_ITEM_CREATED', {
      nodeId: 'task-1',
      status: 'FAILED',
      data: {
        dlqId: 'dlq-1',
        dlqStatus: 'OPEN',
        failureCategory: 'RETRYABLE_HTTP_STATUS',
        error: { code: 'HTTP_TASK_FAILED', message: 'HTTP task failed with status 503.' },
      },
    }));
    assert.equal(state.lastDeadLetter.dlqId, 'dlq-1');
    assert.equal(state.lastDeadLetter.status, 'OPEN');
    assert.equal(state.lastDeadLetter.failureCategory, 'RETRYABLE_HTTP_STATUS');
    assert.equal(state.lastDeadLetter.error.code, 'HTTP_TASK_FAILED');

    state = applyTraceEvent(state, event('dlq-replayed', 'DLQ_ITEM_REPLAYED', {
      nodeId: 'task-1',
      status: 'RESOLVED',
      data: {
        dlqId: 'dlq-1',
        dlqStatus: 'RESOLVED',
        replayExecutionId: 'exec-2',
        resolutionType: 'REPLAY',
      },
    }));
    assert.equal(state.lastDeadLetter.status, 'RESOLVED');
    assert.equal(state.lastDeadLetter.replayExecutionId, 'exec-2');
    assert.equal(state.lastDeadLetter.resolutionType, 'REPLAY');

    state = applyTraceEvent(state, event('uncertain-node', 'NODE_FAILED', {
      nodeId: 'task-2',
      status: 'UNCERTAIN',
      data: { error: { code: 'EXTERNAL_OUTCOME_UNKNOWN', message: 'Outcome unknown.' } },
    }));
    assert.equal(state.nodeStatuses['task-2'], 'UNCERTAIN');
    assert.equal(state.error.code, 'EXTERNAL_OUTCOME_UNKNOWN');
    assert.ok(state.events.some((item) => item.type === 'DLQ_ITEM_CREATED' && item.dlqId === 'dlq-1'));
  });
});
