import { useState } from 'react';
import { hasApiKey, setApiKey } from '../../../services/apiClient.js';
import { useWorkflowStore } from './workflowStore.js';

/**
 * In-memory API key control. The key is kept only in the Axios module memory
 * for this tab. It is never written to localStorage or sessionStorage.
 */
export default function ApiKeyControl() {
  const setMessage = useWorkflowStore((state) => state.setMessage);
  const [connected, setConnected] = useState(() => hasApiKey());
  const [open, setOpen] = useState(() => !hasApiKey());
  const [value, setValue] = useState('');

  const handleSubmit = (event) => {
    event.preventDefault();
    const key = value.trim();
    if (!key) {
      setMessage('error', 'Enter an API key before connecting.');
      return;
    }
    setApiKey(key);
    setValue('');
    setConnected(true);
    setOpen(false);
    setMessage('success', 'API key set in memory for this tab only.');
  };

  const handleClear = () => {
    setApiKey(null);
    setConnected(false);
    setOpen(true);
    setMessage('success', 'API key removed from memory.');
  };

  return (
    <div className="api-key-control">
      <div className="api-key-control__row">
        <span
          className={`api-key-control__badge${connected ? ' is-connected' : ''}`}
          aria-live="polite"
        >
          {connected ? 'API key set (memory only)' : 'No API key'}
        </span>
        <button
          type="button"
          className="button button--secondary button--small"
          onClick={() => setOpen((current) => !current)}
          aria-expanded={open}
        >
          {open ? 'Close key panel' : connected ? 'Change key' : 'Set API key'}
        </button>
        {connected ? (
          <button
            type="button"
            className="button button--secondary button--small"
            onClick={handleClear}
          >
            Clear key
          </button>
        ) : null}
      </div>

      {open ? (
        <form className="api-key-control__form" onSubmit={handleSubmit}>
          <label htmlFor="api-key-input" className="visually-hidden">
            API key
          </label>
          <input
            id="api-key-input"
            type="password"
            value={value}
            onChange={(event) => setValue(event.target.value)}
            placeholder="wfk_..."
            autoComplete="off"
            spellCheck="false"
            maxLength={512}
          />
          <button type="submit" className="button button--primary button--small">
            Use key
          </button>
        </form>
      ) : null}

      <p className="api-key-control__hint">
        The key stays in this tab&apos;s memory only. Do not use shared or production keys in a
        public demo.
      </p>
    </div>
  );
}
