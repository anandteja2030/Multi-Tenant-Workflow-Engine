import { Link } from 'react-router-dom';
import { useWorkflowStore } from './workflowStore.js';

export default function EditorToolbar() {
  const workflowId = useWorkflowStore((state) => state.workflowId);
  const name = useWorkflowStore((state) => state.name);
  const slug = useWorkflowStore((state) => state.slug);
  const draftRevision = useWorkflowStore((state) => state.draftRevision);
  const isDirty = useWorkflowStore((state) => state.isDirty);
  const isSaving = useWorkflowStore((state) => state.isSaving);
  const message = useWorkflowStore((state) => state.message);
  const setWorkflowMeta = useWorkflowStore((state) => state.setWorkflowMeta);
  const validate = useWorkflowStore((state) => state.validate);
  const saveDraft = useWorkflowStore((state) => state.saveDraft);
  const dismissMessage = useWorkflowStore((state) => state.dismissMessage);

  const isNewDraft = !workflowId;

  return (
    <header className="editor-toolbar">
      <div className="editor-toolbar__row">
        <div className="editor-toolbar__identity">
          <Link className="editor-toolbar__brand" to="/" aria-label="Back to home">
            <span className="brand-mark" aria-hidden="true">
              W
            </span>
            <span>Workflow Engine</span>
          </Link>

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
          <span className="editor-toolbar__status">
            {workflowId ? `Draft · revision ${draftRevision}` : 'New draft'}
            {isDirty ? ' · unsaved changes' : ''}
          </span>
          <button type="button" className="button button--secondary" onClick={() => validate()}>
            Validate Workflow
          </button>
          <button
            type="button"
            className="button button--primary"
            onClick={() => saveDraft()}
            disabled={isSaving}
          >
            {isSaving ? 'Saving…' : 'Save Draft'}
          </button>
        </div>
      </div>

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
