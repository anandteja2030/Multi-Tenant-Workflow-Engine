import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { apiKeyApi } from '../../services/apiKeyApi.js';
import {
  getApiErrorMessage,
  hasApiKey,
  setApiKey,
  subscribeApiKey,
} from '../../services/apiClient.js';
import '../../styles/admin-dashboard.css';
import '../../styles/api-keys.css';

const ALL_SCOPES = Object.freeze([
  'workflows:read',
  'workflows:write',
  'keys:read',
  'keys:write',
  'executions:read',
  'executions:write',
  'dlq:read',
  'dlq:write',
]);

const DEFAULT_SCOPES = Object.freeze(['workflows:read', 'workflows:write']);

const ROLE_LABELS = Object.freeze({
  tenant_user: 'Tenant user',
  tenant_admin: 'Tenant admin',
  platform_admin: 'Platform admin',
});

function formatDateTime(value) {
  if (!value) return '—';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '—';
  return `${date.toISOString().replace('T', ' ').slice(0, 19)} UTC`;
}

function parseExpiry(value) {
  if (!value) return undefined;
  const date = new Date(value);
  if (Number.isNaN(date.getTime()) || date.getTime() <= Date.now()) {
    throw new Error('Expiry must be a future date and time.');
  }
  return date.toISOString();
}

export default function ApiKeysPage() {
  const [connected, setConnected] = useState(() => hasApiKey());
  const [keyValue, setKeyValue] = useState('');
  const [keyOpen, setKeyOpen] = useState(() => !hasApiKey());
  const [keyMessage, setKeyMessage] = useState(null);
  const [keys, setKeys] = useState([]);
  const [listState, setListState] = useState('idle');
  const [loadError, setLoadError] = useState(null);
  const [notice, setNotice] = useState(null);
  const [busy, setBusy] = useState(null);
  const [selectedScopes, setSelectedScopes] = useState([...DEFAULT_SCOPES]);
  const [expiresAt, setExpiresAt] = useState('');
  const [secret, setSecret] = useState(null);

  const loadKeys = useCallback(async () => {
    if (!hasApiKey()) {
      setKeys([]);
      setListState('idle');
      setLoadError(null);
      return;
    }
    setListState('loading');
    setLoadError(null);
    try {
      const response = await apiKeyApi.listKeys({ limit: 100 });
      setKeys(Array.isArray(response.data) ? response.data : []);
      setListState('ready');
    } catch (error) {
      setKeys([]);
      setListState('error');
      setLoadError(getApiErrorMessage(error));
    }
  }, []);

  useEffect(() => {
    if (connected) {
      loadKeys();
    } else {
      setKeys([]);
      setListState('idle');
      setLoadError(null);
    }
  }, [connected, loadKeys]);

  useEffect(() => subscribeApiKey((present) => setConnected(present)), []);

  const handleKeySubmit = (event) => {
    event.preventDefault();
    const key = keyValue.trim();
    if (!key) {
      setKeyMessage('Enter an API key before loading keys.');
      return;
    }
    setApiKey(key);
    setKeyValue('');
    setKeyOpen(false);
    setKeyMessage('API key set in memory for this tab only.');
    setConnected(true);
  };

  const handleClearKey = () => {
    setApiKey(null);
    setConnected(false);
    setKeyOpen(true);
    setKeyMessage('API key removed from memory.');
    setSecret(null);
    setNotice(null);
  };

  const toggleScope = (scope) => {
    setSelectedScopes((current) =>
      current.includes(scope) ? current.filter((item) => item !== scope) : [...current, scope],
    );
  };

  const runAction = async (actionKey, action, successText) => {
    setBusy(actionKey);
    setNotice(null);
    try {
      const result = await action();
      if (result) setSecret(result);
      setNotice({ type: 'success', text: successText });
      await loadKeys();
      return true;
    } catch (error) {
      setNotice({ type: 'error', text: getApiErrorMessage(error) });
      return false;
    } finally {
      setBusy(null);
    }
  };

  const handleCreate = async (event) => {
    event.preventDefault();
    let normalizedExpiry;

    try {
      normalizedExpiry = parseExpiry(expiresAt);
    } catch (error) {
      setNotice({ type: 'error', text: error.message });
      return;
    }

    if (selectedScopes.length === 0) {
      setNotice({ type: 'error', text: 'Choose at least one scope.' });
      return;
    }

    const created = await runAction(
      'create',
      async () => {
        const response = await apiKeyApi.createKey({
          scopes: selectedScopes,
          expiresAt: normalizedExpiry,
        });
        return { apiKey: response.data.apiKey, keyId: response.data.keyId, action: 'created' };
      },
      'API key created.',
    );

    if (created) setExpiresAt('');
  };

  const handleRotate = async (keyId) => {
    if (!window.confirm(`Rotate key ${keyId}? The old key stops working immediately.`)) {
      return;
    }
    await runAction(
      keyId,
      async () => {
        const response = await apiKeyApi.rotateKey(keyId);
        return { apiKey: response.data.apiKey, keyId: response.data.keyId, action: 'rotated' };
      },
      `Key ${keyId} was replaced. The old key is revoked.`,
    );
  };

  const handleRevoke = async (keyId) => {
    if (!window.confirm(`Revoke key ${keyId}? This cannot be undone.`)) return;
    await runAction(
      keyId,
      async () => {
        await apiKeyApi.revokeKey(keyId);
        return null;
      },
      `Key ${keyId} revoked.`,
    );
  };

  const handleUseSecret = () => {
    if (!secret?.apiKey) return;
    setApiKey(secret.apiKey);
    setConnected(true);
    setSecret(null);
    setKeyMessage('New key set in memory for this tab only.');
    setNotice({ type: 'success', text: 'The new key is now used by this tab.' });
    loadKeys();
  };

  const handleCopySecret = async () => {
    if (!secret?.apiKey) return;
    try {
      await navigator.clipboard.writeText(secret.apiKey);
      setNotice({ type: 'success', text: 'Key copied to the clipboard.' });
    } catch {
      setNotice({
        type: 'error',
        text: 'Could not copy. Select the key text and copy it manually.',
      });
    }
  };

  return (
    <div className="admin-page">
      <header className="admin-header">
        <div className="admin-header__top">
          <Link className="brand" to="/" aria-label="Workflow Engine home">
            <span className="brand-mark" aria-hidden="true">W</span>
            <span>Workflow Engine</span>
          </Link>
          <nav className="admin-nav" aria-label="Application navigation">
            <Link to="/">Home</Link>
            <Link to="/workflows/editor">Workflow editor</Link>
            <Link to="/admin">Admin dashboard</Link>
            <Link to="/keys" aria-current="page">API keys</Link>
          </nav>
        </div>

        <div className="admin-keybar">
          <div className="admin-keybar__row">
            <span className={`admin-key-badge${connected ? ' is-connected' : ''}`} aria-live="polite">
              {connected ? 'API key set (memory only)' : 'No API key'}
            </span>
            <button
              type="button"
              className="button button--secondary button--small"
              onClick={() => setKeyOpen((current) => !current)}
              aria-expanded={keyOpen}
            >
              {keyOpen ? 'Close key panel' : connected ? 'Change key' : 'Set API key'}
            </button>
            {connected ? (
              <button
                type="button"
                className="button button--secondary button--small"
                onClick={handleClearKey}
              >
                Clear key
              </button>
            ) : null}
          </div>
          {keyOpen ? (
            <form className="admin-keybar__form" onSubmit={handleKeySubmit}>
              <label htmlFor="keys-api-key" className="visually-hidden">Tenant API key</label>
              <input
                id="keys-api-key"
                type="password"
                value={keyValue}
                onChange={(event) => setKeyValue(event.target.value)}
                placeholder="wfk_..."
                autoComplete="off"
                spellCheck="false"
                maxLength={512}
              />
              <button type="submit" className="button button--primary button--small">Use key</button>
            </form>
          ) : null}
          {keyMessage ? <p className="admin-keybar__message" role="status">{keyMessage}</p> : null}
          <p className="admin-keybar__hint">
            Keys stay in this tab&apos;s memory only. Every key action applies to the verified
            tenant of the key you entered.
          </p>
        </div>
      </header>

      <main className="admin-main">
        <section className="admin-hero" aria-labelledby="keys-title">
          <p className="eyebrow">Tenant access</p>
          <h1 id="keys-title">API keys for your tenant.</h1>
          <p className="admin-hero__copy">
            Create a key for a script, rotate a leaked key, or revoke access. A raw key is shown
            only once. To manage keys from this page, the key you enter needs the keys:read and
            keys:write scopes.
          </p>
        </section>

        {notice ? (
          <div className={`keys-notice keys-notice--${notice.type}`} role="status">
            {notice.text}
          </div>
        ) : null}

        {!connected ? (
          <section className="admin-panel" aria-labelledby="keys-need-key">
            <h2 id="keys-need-key">Enter an API key to start</h2>
            <p>Open the key panel above and paste a tenant key with the keys:read scope.</p>
          </section>
        ) : (
          <>
            {secret ? (
              <section className="admin-section" aria-labelledby="new-secret-heading">
                <div className="admin-section__head">
                  <div>
                    <p className="section-kicker">Shown once</p>
                    <h2 id="new-secret-heading">
                      {secret.action === 'rotated' ? 'Replacement key' : 'New API key'}
                    </h2>
                  </div>
                </div>
                <div className="keys-secret">
                  <p>
                    Copy this key now. It cannot be shown again. Key ID: <strong>{secret.keyId}</strong>
                  </p>
                  <input
                    type="text"
                    readOnly
                    value={secret.apiKey}
                    aria-label="Raw API key"
                    onFocus={(event) => event.target.select()}
                  />
                  <div className="keys-actions">
                    <button
                      type="button"
                      className="button button--primary button--small"
                      onClick={handleUseSecret}
                    >
                      Use this key in this tab
                    </button>
                    <button
                      type="button"
                      className="button button--secondary button--small"
                      onClick={handleCopySecret}
                    >
                      Copy key
                    </button>
                    <button
                      type="button"
                      className="button button--secondary button--small"
                      onClick={() => setSecret(null)}
                    >
                      Hide key
                    </button>
                  </div>
                </div>
              </section>
            ) : null}

            <section className="admin-section" aria-labelledby="create-key-heading">
              <div className="admin-section__head">
                <div>
                  <p className="section-kicker">New key</p>
                  <h2 id="create-key-heading">Create an API key</h2>
                </div>
                <p className="admin-note">
                  New keys use the tenant_user role and the scopes you choose.
                </p>
              </div>
              <form className="keys-form" onSubmit={handleCreate}>
                <div>
                  <p className="panel-kicker">Scopes</p>
                  <div className="keys-scope-grid">
                    {ALL_SCOPES.map((scope) => (
                      <label className="keys-scope-option" key={scope}>
                        <input
                          type="checkbox"
                          checked={selectedScopes.includes(scope)}
                          onChange={() => toggleScope(scope)}
                        />
                        <span>{scope}</span>
                      </label>
                    ))}
                  </div>
                </div>
                <div className="keys-expiry">
                  <label htmlFor="keys-expires-at">Expires (optional)</label>
                  <input
                    id="keys-expires-at"
                    type="datetime-local"
                    value={expiresAt}
                    onChange={(event) => setExpiresAt(event.target.value)}
                  />
                  <button
                    type="submit"
                    className="button button--primary button--small"
                    disabled={busy === 'create'}
                  >
                    {busy === 'create' ? 'Creating…' : 'Create key'}
                  </button>
                </div>
              </form>
            </section>

            <section className="admin-section" aria-labelledby="keys-list-heading">
              <div className="admin-section__head">
                <div>
                  <p className="section-kicker">Tenant keys</p>
                  <h2 id="keys-list-heading">Existing keys</h2>
                </div>
                <button
                  type="button"
                  className="button button--secondary button--small"
                  onClick={loadKeys}
                  disabled={listState === 'loading'}
                >
                  Refresh
                </button>
              </div>

              {listState === 'loading' ? (
                <p className="admin-note" role="status">Loading keys…</p>
              ) : null}

              {listState === 'error' ? (
                <div className="admin-panel admin-panel--error" role="alert">
                  <h2>Could not load keys</h2>
                  <p>{loadError}</p>
                  <p>A key needs the keys:read scope to list keys.</p>
                </div>
              ) : null}

              {listState === 'ready' && keys.length === 0 ? (
                <p className="admin-empty-banner" role="status">
                  No API keys found for this tenant.
                </p>
              ) : null}

              {listState === 'ready' && keys.length > 0 ? (
                <div className="admin-table-wrap">
                  <table className="admin-table">
                    <thead>
                      <tr>
                        <th scope="col">Prefix</th>
                        <th scope="col">Key ID</th>
                        <th scope="col">Role</th>
                        <th scope="col">Scopes</th>
                        <th scope="col">Status</th>
                        <th scope="col">Expires</th>
                        <th scope="col">Last used</th>
                        <th scope="col">Actions</th>
                      </tr>
                    </thead>
                    <tbody>
                      {keys.map((key) => (
                        <tr key={key.keyId}>
                          <td>{key.prefix}</td>
                          <td><code>{key.keyId}</code></td>
                          <td>{ROLE_LABELS[key.role] ?? key.role}</td>
                          <td>{(key.scopes ?? []).join(', ')}</td>
                          <td>{key.status}</td>
                          <td>{key.expiresAt ? formatDateTime(key.expiresAt) : 'Never'}</td>
                          <td>{formatDateTime(key.lastUsedAt)}</td>
                          <td>
                            {key.status === 'active' ? (
                              <div className="keys-actions">
                                <button
                                  type="button"
                                  className="button button--secondary button--small"
                                  onClick={() => handleRotate(key.keyId)}
                                  disabled={busy === key.keyId}
                                >
                                  Rotate
                                </button>
                                <button
                                  type="button"
                                  className="button button--danger-ghost button--small"
                                  onClick={() => handleRevoke(key.keyId)}
                                  disabled={busy === key.keyId}
                                >
                                  Revoke
                                </button>
                              </div>
                            ) : (
                              '—'
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : null}

              <p className="admin-note">
                Rotate replaces a key at once. Revoke stops a key at once. The API key in this tab
                stays in memory until you clear it or close the page.
              </p>
            </section>
          </>
        )}
      </main>
    </div>
  );
}
