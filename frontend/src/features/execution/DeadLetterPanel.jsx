import { useCallback, useEffect, useState } from 'react';
import {
  getApiErrorMessage,
  hasApiKey,
  subscribeApiKey,
} from '../../services/apiClient.js';
import { executionApi } from '../../services/executionApi.js';

function shortId(value) {
  if (!value) return '—';
  return value.length > 18 ? `${value.slice(0, 8)}…${value.slice(-6)}` : value;
}

function formatTime(value) {
  if (!value) return '';
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? '' : date.toLocaleString();
}

/**
 * Small dead-letter view for the existing editor. It lists tenant-scoped DLQ
 * records and supports attempt inspection, safe replay, and manual resolution.
 */
export default function DeadLetterPanel() {
  const [records, setRecords] = useState([]);
  const [selected, setSelected] = useState(null);
  const [loading, setLoading] = useState(false);
  const [busyId, setBusyId] = useState(null);
  const [notice, setNotice] = useState(null);
  const [keyPresent, setKeyPresent] = useState(() => hasApiKey());

  const loadRecords = useCallback(async () => {
    setLoading(true);
    setNotice(null);
    try {
      const result = await executionApi.listDeadLetters({ limit: 20, sort: '-createdAt' });
      setRecords(Array.isArray(result.data) ? result.data : []);
    } catch (error) {
      setNotice({ type: 'error', text: getApiErrorMessage(error) });
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => subscribeApiKey((present) => setKeyPresent(present)), []);

  useEffect(() => {
    if (!keyPresent) {
      setRecords([]);
      setSelected(null);
      setNotice(null);
      setLoading(false);
      return;
    }
    loadRecords();
  }, [keyPresent, loadRecords]);

  const inspect = async (dlqId) => {
    setBusyId(dlqId);
    setNotice(null);
    try {
      const result = await executionApi.getDeadLetterAttempts(dlqId);
      setSelected(result.data);
    } catch (error) {
      setNotice({ type: 'error', text: getApiErrorMessage(error) });
    } finally {
      setBusyId(null);
    }
  };

  const replay = async (record) => {
    setBusyId(record.dlqId);
    setNotice(null);
    try {
      const body = record.failureCategory === 'UNKNOWN' ? { confirmUncertain: true } : {};
      const result = await executionApi.replayDeadLetter(record.dlqId, body);
      setNotice({
        type: 'success',
        text: `Replay execution ${shortId(result.data.execution.executionId)} is ${result.data.execution.status}.`,
      });
      if (selected?.dlqId === record.dlqId) setSelected(null);
      await loadRecords();
    } catch (error) {
      setNotice({ type: 'error', text: getApiErrorMessage(error) });
    } finally {
      setBusyId(null);
    }
  };

  const resolve = async (record) => {
    setBusyId(record.dlqId);
    setNotice(null);
    try {
      await executionApi.resolveDeadLetter(record.dlqId, { note: 'Marked resolved from editor.' });
      setNotice({ type: 'success', text: 'Dead-letter record marked resolved.' });
      if (selected?.dlqId === record.dlqId) setSelected(null);
      await loadRecords();
    } catch (error) {
      setNotice({ type: 'error', text: getApiErrorMessage(error) });
    } finally {
      setBusyId(null);
    }
  };

  return (
    <section className="dlq-panel" aria-labelledby="dlq-panel-heading">
      <div className="trace-panel__heading">
        <div>
          <p className="panel-kicker">Week 3 · dead-letter queue</p>
          <h2 id="dlq-panel-heading">Failed tasks</h2>
        </div>
        <button
          type="button"
          className="button button--secondary button--small"
          onClick={loadRecords}
          disabled={loading || !keyPresent}
        >
          {loading ? 'Loading…' : 'Refresh'}
        </button>
      </div>

      {notice ? (
        <p className={notice.type === 'error' ? 'trace-error' : 'trace-hint'} role="status">
          {notice.text}
        </p>
      ) : null}

      {records.length === 0 ? (
        <p className="trace-hint">
          {keyPresent
            ? 'No dead-letter records are visible for this API key. DLQ access needs dlq:read or dlq:write scope.'
            : 'Set an API key to see dead-letter records.'}
        </p>
      ) : (
        <ul className="dlq-list">
          {records.map((record) => {
            const busy = busyId === record.dlqId;
            return (
              <li key={record.dlqId} className="dlq-item">
                <div className="dlq-item__top">
                  <span className="dlq-item__node" title={record.nodeId}>
                    {record.nodeId}
                  </span>
                  <span className={`dlq-status dlq-status--${String(record.status).toLowerCase()}`}>
                    {record.status}
                  </span>
                </div>
                <p className="dlq-item__meta">
                  {record.failureCategory} · attempts {(record.attemptHistory ?? []).length} ·{' '}
                  {formatTime(record.createdAt)}
                </p>
                <p className="dlq-item__error">
                  {record.error?.code}: {record.error?.message}
                </p>
                <div className="dlq-item__actions">
                  <button
                    type="button"
                    className="button button--secondary button--small"
                    onClick={() => inspect(record.dlqId)}
                    disabled={busy}
                  >
                    Attempts
                  </button>
                  {record.status === 'OPEN' ? (
                    <>
                      <button
                        type="button"
                        className="button button--primary button--small"
                        onClick={() => replay(record)}
                        disabled={busy}
                      >
                        Replay
                      </button>
                      <button
                        type="button"
                        className="button button--secondary button--small"
                        onClick={() => resolve(record)}
                        disabled={busy}
                      >
                        Mark resolved
                      </button>
                    </>
                  ) : null}
                </div>
                {selected?.dlqId === record.dlqId ? (
                  <ol className="dlq-attempts">
                    {(selected.attempts ?? []).map((attempt) => (
                      <li key={`${attempt.attempt}-${attempt.startedAt}`}>
                        Attempt {attempt.attempt}: {attempt.status}
                        {attempt.failureCategory ? ` · ${attempt.failureCategory}` : ''}
                        {attempt.error?.code ? ` · ${attempt.error.code}` : ''}
                      </li>
                    ))}
                  </ol>
                ) : null}
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
