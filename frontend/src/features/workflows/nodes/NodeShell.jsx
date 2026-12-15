import { NODE_TYPE_LABELS } from '../validation/graphValidation.js';

export default function NodeShell({ kind, label, meta, selected, hasIssue, children }) {
  const className = [
    'wf-node',
    `wf-node--${kind}`,
    selected ? 'is-selected' : '',
    hasIssue ? 'has-issue' : '',
  ]
    .filter(Boolean)
    .join(' ');

  return (
    <div className={className}>
      <div className="wf-node__header">
        <span className="wf-node__badge">{NODE_TYPE_LABELS[kind] ?? kind}</span>
      </div>
      <div className="wf-node__title">{label?.trim() ? label : 'Untitled'}</div>
      {meta ? <div className="wf-node__meta">{meta}</div> : null}
      {children}
    </div>
  );
}
