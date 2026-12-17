import { NODE_TRACE_LABELS } from '../../execution/traceState.js';
import { NODE_TYPE_LABELS } from '../validation/graphValidation.js';

export default function NodeShell({
  kind,
  label,
  meta,
  selected,
  hasIssue,
  executionStatus,
  children,
}) {
  const statusKey = executionStatus ? String(executionStatus).toLowerCase() : null;
  const className = [
    'wf-node',
    `wf-node--${kind}`,
    selected ? 'is-selected' : '',
    hasIssue ? 'has-issue' : '',
    statusKey ? `wf-node--exec-${statusKey}` : '',
  ]
    .filter(Boolean)
    .join(' ');

  return (
    <div className={className}>
      <div className="wf-node__header">
        <span className="wf-node__badge">{NODE_TYPE_LABELS[kind] ?? kind}</span>
        {executionStatus ? (
          <span className={`wf-node__exec-status wf-node__exec-status--${statusKey}`}>
            {NODE_TRACE_LABELS[executionStatus] ?? executionStatus}
          </span>
        ) : null}
      </div>
      <div className="wf-node__title">{label?.trim() ? label : 'Untitled'}</div>
      {meta ? <div className="wf-node__meta">{meta}</div> : null}
      {children}
    </div>
  );
}
