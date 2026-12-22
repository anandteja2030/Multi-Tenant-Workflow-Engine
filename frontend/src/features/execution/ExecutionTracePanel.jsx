import { useEffect } from 'react';
import { hasApiKey, subscribeApiKey } from '../../services/apiClient.js';
import { useWorkflowStore } from '../workflows/canvas/workflowStore.js';
import { NODE_TRACE_LABELS } from './traceState.js';
import { useTraceStore } from './traceStore.js';

const CONNECTION_LABELS = {
  idle: 'Not connected',
  connecting: 'Connecting…',
  connected: 'Connected',
  reconnecting: 'Reconnecting…',
  disconnected: 'Disconnected',
};

function shortId(value) {
  if (!value) return '—';
  return value.length > 18 ? `${value.slice(0, 8)}…${value.slice(-6)}` : value;
}

function formatTime(value) {
  if (!value) return '';
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? '' : date.toLocaleTimeString();
}

function formatError(error) {
  if (!error) return null;
  if (error.code && error.message) return `${error.code}: ${error.message}`;
  return error.message || error.code || 'Unknown error.';
}

export default function ExecutionTracePanel() {
  const workflowId = useWorkflowStore((state) => state.workflowId);
  const {
    connectionStatus,
    executionId,
    executionStatus,
    nodeStatuses,
    progress,
    error,
    subscriptionError,
    connectionError,
    compensation,
    retry,
    lastDeadLetter,
    events,
    executions,
    isLoadingExecutions,
    isStarting,
    traceNotice,
    lastReconciledAt,
    refreshExecutions,
    selectExecution,
    startExecution,
    stopTracing,
    disconnect,
    dismissNotice,
  } = useTraceStore();

  useEffect(() => {
    if (!workflowId) {
      disconnect();
      return undefined;
    }
    disconnect();
    if (hasApiKey()) {
      useTraceStore.getState().refreshExecutions(workflowId);
    }
    const unsubscribe = subscribeApiKey((present) => {
      useTraceStore.getState().disconnect();
      if (present) {
        useTraceStore.getState().refreshExecutions(workflowId);
      }
    });
    return () => {
      unsubscribe();
      useTraceStore.getState().disconnect();
    };
  }, [workflowId, disconnect]);

  const percent = progress?.percent ?? 0;
  const compensationSteps = Object.entries(compensation.stepStates).filter(
    ([, status]) => status && status !== 'NOT_REQUIRED',
  );
  const visibleEvents = events.slice(-8).reverse();
  const nodeStatusEntries = Object.entries(nodeStatuses);
  const activeError = error;
  const connectionProblem = connectionError;
  const subscriptionProblem = subscriptionError;

  return (
    <section className="trace-panel" aria-labelledby="trace-panel-heading">
      <div className="trace-panel__heading">
        <div>
          <p className="panel-kicker">Week 3 · live execution tracing</p>
          <h2 id="trace-panel-heading">Execution trace</h2>
        </div>
        <span
          className={`trace-connection trace-connection--${connectionStatus}`}
          role="status"
          aria-live="polite"
        >
          <span className="trace-connection__dot" aria-hidden="true" />
          {CONNECTION_LABELS[connectionStatus] ?? connectionStatus}
        </span>
      </div>

      {!workflowId ? (
        <p className="trace-hint">Save the draft first to start an execution and see live tracing.</p>
      ) : (
        <>
          <div className="trace-actions">
            <button
              type="button"
              className="button button--primary button--small"
              onClick={() => startExecution(workflowId)}
              disabled={isStarting}
            >
              {isStarting ? 'Starting…' : 'Start run'}
            </button>
            <button
              type="button"
              className="button button--secondary button--small"
              onClick={() => refreshExecutions(workflowId)}
              disabled={isLoadingExecutions}
            >
              {isLoadingExecutions ? 'Refreshing…' : 'Refresh list'}
            </button>
            {executionId ? (
              <button
                type="button"
                className="button button--secondary button--small"
                onClick={() => stopTracing()}
              >
                Stop tracing
              </button>
            ) : null}
          </div>

          {traceNotice ? (
            <div className="trace-notice trace-notice--error" role="alert">
              <span>{traceNotice}</span>
              <button
                type="button"
                className="trace-notice__close"
                onClick={() => dismissNotice()}
                aria-label="Dismiss notice"
              >
                ×
              </button>
            </div>
          ) : null}

          <div className="trace-section">
            <p className="trace-section__label">Recent executions</p>
            {executions.length === 0 ? (
              <p className="trace-hint">No executions for this workflow yet.</p>
            ) : (
              <ul className="trace-execution-list">
                {executions.map((execution) => {
                  const selected = execution.executionId === executionId;
                  return (
                    <li key={execution.executionId}>
                      <button
                        type="button"
                        className={`trace-execution${selected ? ' is-selected' : ''}`}
                        onClick={() => selectExecution(execution.executionId)}
                        aria-pressed={selected}
                        title={execution.executionId}
                      >
                        <span className="trace-execution__id">
                          {shortId(execution.executionId)}
                        </span>
                        <span className={`trace-status trace-status--${String(execution.status).toLowerCase()}`}>
                          {execution.status}
                        </span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>

          {executionId ? (
            <div className="trace-section trace-section--active">
              <div className="trace-active-header">
                <div>
                  <p className="trace-section__label">Selected execution</p>
                  <p className="trace-execution-id" title={executionId}>
                    {shortId(executionId)}
                  </p>
                </div>
                <span
                  className={`trace-status trace-status--${String(executionStatus ?? 'pending').toLowerCase()}`}
                >
                  {executionStatus ?? 'PENDING'}
                </span>
              </div>

              {connectionStatus === 'reconnecting' ? (
                <p className="trace-reconnect-note" role="status">
                  Connection lost. Reconnecting with a new ticket. Durable history will reload after
                  reconnect.
                </p>
              ) : null}

              <div className="trace-progress-wrap">
                <div className="trace-progress-label">
                  <span>Progress</span>
                  <strong>{percent}%</strong>
                </div>
                <div
                  className="trace-progress"
                  role="progressbar"
                  aria-label="Execution progress"
                  aria-valuemin={0}
                  aria-valuemax={100}
                  aria-valuenow={percent}
                >
                  <span style={{ width: `${percent}%` }} />
                </div>
                <p className="trace-progress-detail">
                  {progress?.completedNodes ?? 0} completed · {progress?.failedNodes ?? 0} failed ·{' '}
                  {progress?.skippedNodes ?? 0} skipped · {progress?.totalNodes ?? 0} total
                </p>
              </div>

              {activeError ? (
                <p className="trace-error" role="alert">
                  {formatError(activeError)}
                </p>
              ) : null}
              {subscriptionProblem ? (
                <p className="trace-error" role="alert">
                  Subscription rejected: {formatError(subscriptionProblem)}
                </p>
              ) : null}
              {connectionProblem ? (
                <p className="trace-error" role="alert">
                  Connection error: {formatError(connectionProblem)}
                </p>
              ) : null}

              {(compensation.status || compensationSteps.length > 0) && (
                <div className="trace-compensation">
                  <p className="trace-section__label">Saga compensation</p>
                  <p className="trace-compensation__summary">
                    Status: <strong>{compensation.status ?? 'NOT_REQUIRED'}</strong> ·{' '}
                    {compensation.completedSteps}/{compensation.requiredSteps} completed
                    {compensation.failedSteps > 0
                      ? ` · ${compensation.failedSteps} failed`
                      : ''}
                  </p>
                  {compensationSteps.length > 0 ? (
                    <ul className="trace-compensation-list">
                      {compensationSteps.map(([stepId, status]) => (
                        <li key={stepId}>
                          <span>{stepId}</span>
                          <span className={`trace-comp-step trace-comp-step--${String(status).toLowerCase()}`}>
                            {status}
                          </span>
                        </li>
                      ))}
                    </ul>
                  ) : null}
                </div>
              )}

              {retry.status ? (
                <div className="trace-retry">
                  <p className="trace-section__label">Retry status</p>
                  <p className="trace-compensation__summary">
                    Node <strong>{retry.nodeId}</strong> · attempt {retry.attempt ?? '—'}
                    {retry.maxAttempts ? `/${retry.maxAttempts}` : ''} ·{' '}
                    <strong>{retry.status}</strong>
                    {retry.failureCategory ? ` · ${retry.failureCategory}` : ''}
                  </p>
                </div>
              ) : null}

              {lastDeadLetter ? (
                <div className="trace-dlq">
                  <p className="trace-section__label">Dead-letter status</p>
                  <p className="trace-compensation__summary">
                    Node <strong>{lastDeadLetter.nodeId ?? '—'}</strong> ·{' '}
                    <strong>{lastDeadLetter.status}</strong>
                    {lastDeadLetter.failureCategory ? ` · ${lastDeadLetter.failureCategory}` : ''}
                  </p>
                </div>
              ) : null}

              {nodeStatusEntries.length > 0 ? (
                <div className="trace-node-summary">
                  <p className="trace-section__label">Canvas node states</p>
                  <ul className="trace-node-list">
                    {nodeStatusEntries.map(([nodeId, status]) => (
                      <li key={nodeId}>
                        <span>{nodeId}</span>
                        <span className={`trace-node-state trace-node-state--${String(status).toLowerCase()}`}>
                          {NODE_TRACE_LABELS[status] ?? status}
                        </span>
                      </li>
                    ))}
                  </ul>
                </div>
              ) : null}

              <div className="trace-events">
                <p className="trace-section__label">Recent trace events</p>
                {visibleEvents.length === 0 ? (
                  <p className="trace-hint">Waiting for execution events…</p>
                ) : (
                  <ol className="trace-event-list" aria-live="polite">
                    {visibleEvents.map((event) => (
                      <li key={event.eventId}>
                        <span className="trace-event-type">{event.type}</span>
                        {event.nodeId ? (
                          <span className="trace-event-node">{event.nodeId}</span>
                        ) : null}
                        <time className="trace-event-time">{formatTime(event.timestamp)}</time>
                      </li>
                    ))}
                  </ol>
                )}
              </div>

              {lastReconciledAt ? (
                <p className="trace-reconciled">
                  Durable history checked at {formatTime(lastReconciledAt)}
                </p>
              ) : null}
            </div>
          ) : (
            <p className="trace-hint">
              Select an execution or start a run to watch node states live. Durable history stays in
              MongoDB and is re-fetched after reconnect.
            </p>
          )}
        </>
      )}
    </section>
  );
}
