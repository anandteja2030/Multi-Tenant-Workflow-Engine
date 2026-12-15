import { useWorkflowStore } from './workflowStore.js';

function issueLabel(code) {
  const labels = {
    CYCLE_DETECTED: 'Loop',
    SELF_LOOP: 'Self-loop',
    INVALID_NODE_CONFIGURATION: 'Configuration',
    UNKNOWN_BRANCH_HANDLE: 'Branch handle',
    DUPLICATE_BRANCH: 'Duplicate branch',
    TOO_MANY_NODES: 'Node limit',
    TOO_MANY_EDGES: 'Edge limit',
    DUPLICATE_NODE_ID: 'Duplicate node',
    DUPLICATE_EDGE_ID: 'Duplicate edge',
    EDGE_ENDPOINT_MISSING: 'Missing node',
    UNSUPPORTED_NODE_TYPE: 'Node type',
  };

  return labels[code] ?? code;
}

export default function ValidationPanel() {
  const issues = useWorkflowStore((state) => state.issues);
  const validationState = useWorkflowStore((state) => state.validationState);

  let statusClass = 'validation-status validation-status--idle';
  let statusText = 'Not validated yet. Select Validate Workflow to check the graph.';

  if (validationState === 'valid') {
    statusClass = 'validation-status validation-status--valid';
    statusText = 'Workflow graph is valid and ready to save as a draft.';
  } else if (validationState === 'invalid') {
    statusClass = 'validation-status validation-status--invalid';
    statusText = `${issues.length} validation issue${issues.length === 1 ? '' : 's'} found. Fix them before saving.`;
  }

  return (
    <section className="validation-panel" aria-label="Workflow validation">
      <div className={statusClass} role="status" aria-live="polite">
        <span className="validation-status__dot" aria-hidden="true" />
        <span>{statusText}</span>
      </div>

      {issues.length > 0 ? (
        <ul className="validation-list">
          {issues.map((issue, index) => (
            <li key={`${issue.code}-${index}`} className="validation-item">
              <span className="validation-item__code">{issueLabel(issue.code)}</span>
              <span className="validation-item__message">{issue.message}</span>
              {issue.nodeIds?.length || issue.edgeIds?.length ? (
                <span className="validation-item__refs">
                  {issue.nodeIds?.length ? `Nodes: ${issue.nodeIds.join(', ')}` : ''}
                  {issue.nodeIds?.length && issue.edgeIds?.length ? ' · ' : ''}
                  {issue.edgeIds?.length ? `Edges: ${issue.edgeIds.join(', ')}` : ''}
                </span>
              ) : null}
            </li>
          ))}
        </ul>
      ) : null}
    </section>
  );
}
