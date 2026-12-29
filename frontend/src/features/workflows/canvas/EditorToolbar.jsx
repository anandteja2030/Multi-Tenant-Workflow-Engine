import { useRef } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  buildWorkflowExport,
  downloadWorkflowJson,
  parseWorkflowImport,
} from '../validation/workflowTransfer.js';
import ApiKeyControl from './ApiKeyControl.jsx';
import { useWorkflowStore } from './workflowStore.js';

export default function EditorToolbar() {
  const fileInputRef = useRef(null);
  const workflowId = useWorkflowStore((state) => state.workflowId);
  const name = useWorkflowStore((state) => state.name);
  const slug = useWorkflowStore((state) => state.slug);
  const draftRevision = useWorkflowStore((state) => state.draftRevision);
  const isDirty = useWorkflowStore((state) => state.isDirty);
  const isSaving = useWorkflowStore((state) => state.isSaving);
  const isLoading = useWorkflowStore((state) => state.isLoading);
  const isConflict = useWorkflowStore((state) => state.isConflict);
  const latestVersion = useWorkflowStore((state) => state.latestVersion);
  const hasWebhookToken = useWorkflowStore((state) => state.hasWebhookToken);
  const isPublishing = useWorkflowStore((state) => state.isPublishing);
  const isDeleting = useWorkflowStore((state) => state.isDeleting);
  const isWebhookTrigger = useWorkflowStore(
    (state) =>
      state.nodes.find((node) => node.type === 'trigger')?.data?.triggerType === 'webhook',
  );
  const message = useWorkflowStore((state) => state.message);
  const canUndo = useWorkflowStore((state) => state.past.length > 0);
  const canRedo = useWorkflowStore((state) => state.future.length > 0);
  const hasSelection = useWorkflowStore(
    (state) =>
      state.nodes.some((node) => node.selected || node.id === state.selectedNodeId) ||
      state.edges.some((edge) => edge.selected || edge.id === state.selectedEdgeId),
  );
  const nodeCount = useWorkflowStore((state) => state.nodes.length);
  const setWorkflowMeta = useWorkflowStore((state) => state.setWorkflowMeta);
  const validate = useWorkflowStore((state) => state.validate);
  const saveDraft = useWorkflowStore((state) => state.saveDraft);
  const undo = useWorkflowStore((state) => state.undo);
  const redo = useWorkflowStore((state) => state.redo);
  const deleteSelection = useWorkflowStore((state) => state.deleteSelection);
  const autoLayout = useWorkflowStore((state) => state.autoLayout);
  const importDraft = useWorkflowStore((state) => state.importDraft);
  const reloadWorkflow = useWorkflowStore((state) => state.reloadWorkflow);
  const publishWorkflow = useWorkflowStore((state) => state.publishWorkflow);
  const rotateWebhookToken = useWorkflowStore((state) => state.rotateWebhookToken);
  const deleteWorkflow = useWorkflowStore((state) => state.deleteWorkflow);
  const setMessage = useWorkflowStore((state) => state.setMessage);
  const dismissMessage = useWorkflowStore((state) => state.dismissMessage);

  const isNewDraft = !workflowId;
  const navigate = useNavigate();

  const handleDeleteSelected = () => {
    if (!hasSelection) return;
    if (window.confirm('Delete the selected nodes and edges? You can undo this action.')) {
      deleteSelection();
    }
  };

  const handleExport = () => {
    const state = useWorkflowStore.getState();
    const payload = buildWorkflowExport({
      name: state.name,
      slug: state.slug,
      nodes: state.nodes,
      edges: state.edges,
      viewport: state.viewport,
    });
    const filename = state.slug ? `${state.slug}.workflow.json` : 'workflow-draft.json';
    downloadWorkflowJson(payload, filename);
    setMessage('success', `Exported workflow JSON as ${filename}.`);
  };

  const handleImportClick = () => {
    fileInputRef.current?.click();
  };

  const handleImportFile = async (event) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;

    let text;
    try {
      text = await file.text();
    } catch {
      setMessage('error', 'Could not read the selected file.');
      return;
    }

    const result = parseWorkflowImport(text);
    if (!result.valid) {
      const first = result.issues[0]?.message ?? 'Unknown validation error.';
      const extra = result.issues.length > 1 ? ` (${result.issues.length - 1} more issue(s))` : '';
      setMessage('error', `Import failed: ${first}${extra}`);
      return;
    }

    const state = useWorkflowStore.getState();
    if (
      (state.nodes.length > 0 || state.edges.length > 0) &&
      !window.confirm('Replace the current graph with the imported workflow? You can undo this action.')
    ) {
      return;
    }

    importDraft(result);
  };

  const handleReload = () => {
    if (
      window.confirm(
        'Reload the latest saved draft? Local unsaved changes will be discarded.',
      )
    ) {
      reloadWorkflow();
    }
  };

  const handleBrandClick = (event) => {
    if (isDirty && !window.confirm('Discard unsaved changes and leave the editor?')) {
      event.preventDefault();
    }
  };

  const handlePublish = async () => {
    await publishWorkflow();
  };

  const handleRotateWebhook = async () => {
    if (
      !window.confirm(
        'Create a new webhook token? The old webhook URL stops working immediately.',
      )
    ) {
      return;
    }
    await rotateWebhookToken();
  };

  const handleDeleteWorkflow = async () => {
    if (
      !window.confirm(
        `Delete workflow "${name}"? Its saved versions are removed too. Run history stays. This cannot be undone.`,
      )
    ) {
      return;
    }
    const deleted = await deleteWorkflow();
    if (deleted) navigate('/workflows/editor');
  };

  return (
    <header className="editor-toolbar">
      <div className="editor-toolbar__row">
        <div className="editor-toolbar__identity">
          <Link
            className="editor-toolbar__brand"
            to="/"
            aria-label="Back to home"
            onClick={handleBrandClick}
          >
            <span className="brand-mark" aria-hidden="true">
              W
            </span>
            <span>Workflow Engine</span>
          </Link>
          <nav className="editor-toolbar__nav" aria-label="Application pages">
            <Link to="/admin">Dashboard</Link>
            <Link to="/keys">API keys</Link>
          </nav>

          {isNewDraft ? (
            <div className="editor-toolbar__meta-editor">
              <label className="inline-field">
                <span>Name</span>
                <input
                  type="text"
                  value={name}
                  maxLength={120}
                  onChange={(event) => setWorkflowMeta({ name: event.target.value })}
                />
              </label>
              <label className="inline-field">
                <span>Slug</span>
                <input
                  type="text"
                  value={slug}
                  maxLength={80}
                  placeholder="order-approval"
                  onChange={(event) => setWorkflowMeta({ slug: event.target.value })}
                />
              </label>
            </div>
          ) : (
            <div className="editor-toolbar__workflow">
              <strong>{name}</strong>
              <span>{slug}</span>
            </div>
          )}
        </div>

        <div className="editor-toolbar__actions">
          <span
            className={`editor-toolbar__status${isDirty ? ' editor-toolbar__status--dirty' : ''}`}
            aria-live="polite"
          >
            {workflowId
              ? `Draft · revision ${draftRevision}${
                  latestVersion ? ` · Published v${latestVersion}` : ''
                }`
              : 'New draft'}
            {isDirty ? ' · Unsaved changes' : ' · Saved'}
          </span>
          {isConflict ? (
            <button type="button" className="button button--secondary" onClick={handleReload}>
              Reload latest
            </button>
          ) : null}
          <button
            type="button"
            className="button button--secondary"
            onClick={() => validate()}
            disabled={isLoading}
          >
            Validate Workflow
          </button>
          <button
            type="button"
            className="button button--primary"
            onClick={() => saveDraft()}
            disabled={isSaving || isLoading}
          >
            {isSaving ? 'Saving…' : 'Save Draft'}
          </button>
          <button
            type="button"
            className="button button--primary"
            onClick={handlePublish}
            disabled={!workflowId || isSaving || isPublishing || isLoading || isDirty}
            title={isDirty ? 'Save the draft before publishing' : 'Publish the saved draft as a new version'}
          >
            {isPublishing ? 'Publishing…' : 'Publish'}
          </button>
          {workflowId ? (
            <button
              type="button"
              className="button button--danger-ghost button--small"
              onClick={handleDeleteWorkflow}
              disabled={isDeleting || isLoading}
            >
              {isDeleting ? 'Deleting…' : 'Delete workflow'}
            </button>
          ) : null}
        </div>
      </div>

      <div className="editor-toolbar__row editor-toolbar__row--tools">
        <div className="editor-toolbar__tools" role="toolbar" aria-label="Editor tools">
          <button
            type="button"
            className="button button--secondary button--small"
            onClick={() => undo()}
            disabled={!canUndo || isLoading}
            title="Undo (Ctrl+Z)"
          >
            Undo
          </button>
          <button
            type="button"
            className="button button--secondary button--small"
            onClick={() => redo()}
            disabled={!canRedo || isLoading}
            title="Redo (Ctrl+Shift+Z or Ctrl+Y)"
          >
            Redo
          </button>
          <button
            type="button"
            className="button button--secondary button--small"
            onClick={handleDeleteSelected}
            disabled={!hasSelection || isLoading}
            title="Delete selected (Delete or Backspace)"
          >
            Delete selected
          </button>
          <button
            type="button"
            className="button button--secondary button--small"
            onClick={() => autoLayout()}
            disabled={nodeCount === 0 || isLoading}
            title="Auto layout nodes left to right"
          >
            Auto layout
          </button>
          <button
            type="button"
            className="button button--secondary button--small"
            onClick={handleExport}
            disabled={isLoading}
          >
            Export JSON
          </button>
          <button
            type="button"
            className="button button--secondary button--small"
            onClick={handleImportClick}
            disabled={isLoading}
          >
            Import JSON
          </button>
          {workflowId && isWebhookTrigger ? (
            <button
              type="button"
              className="button button--secondary button--small"
              onClick={handleRotateWebhook}
              disabled={isLoading}
              title="Create a new webhook URL. The old URL stops working."
            >
              {hasWebhookToken ? 'New webhook token' : 'Webhook token'}
            </button>
          ) : null}
          <input
            ref={fileInputRef}
            type="file"
            accept="application/json,.json"
            className="visually-hidden"
            onChange={handleImportFile}
            tabIndex={-1}
            aria-hidden="true"
          />
        </div>

        <ApiKeyControl />
      </div>

      <p className="editor-toolbar__shortcuts">
        Shortcuts: Ctrl+Z undo · Ctrl+Shift+Z / Ctrl+Y redo · Ctrl+S save · Ctrl+Enter
        validate · Delete remove selection · Esc clear selection
      </p>

      {message ? (
        <div className={`editor-notice editor-notice--${message.type}`} role="alert">
          <span>{message.text}</span>
          <button
            type="button"
            className="editor-notice__close"
            onClick={dismissMessage}
            aria-label="Dismiss message"
          >
            ×
          </button>
        </div>
      ) : null}
    </header>
  );
}
