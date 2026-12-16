import { useWorkflowStore } from './workflowStore.js';

function issueLabel(code) {
  const labels = {
    CYCLE_DETECTED: 'Loop',
    SELF_LOOP: 'Self-loop',
    INVALID_NODE_CONFIGURATION: 'Configuration',
    UNKNOWN_BRANCH_HANDLE: 'Branch handle',
    INVALID_BRANCH_HANDLE: 'Branch handle',
    DUPLICATE_BRANCH: 'Duplicate branch',
    DUPLICATE_EDGE: 'Duplicate connection',
    TOO_MANY_NODES: 'Node limit',
    TOO_MANY_EDGES: 'Edge limit',
    DUPLICATE_NODE_ID: 'Duplicate node',
    DUPLICATE_EDGE_ID: 'Duplicate edge',
    EDGE_ENDPOINT_MISSING: 'Missing node',
    UNSUPPORTED_NODE_TYPE: 'Node type',
    INVALID_TRIGGER_COUNT: 'Trigger count',
    END_NODE_REQUIRED: 'End node',
    MISSING_INCOMING: 'Missing input',
    INVALID_OUTGOING_COUNT: 'Output count',
    INCOMPLETE_CONDITION_BRANCH: 'Condition branches',
    TRIGGER_HAS_INCOMING: 'Trigger input',
    END_HAS_OUTGOING: 'End output',
    UNREACHABLE_NODE: 'Unreachable node',
  };

  return labels[code] ?? code;
}

export default function ValidationPanel() {
  const issues = useWorkflowStore((state) => state.issues);
  const structureIssues = useWorkflowStore((state) => state.structureIssues);
  const validationState = useWorkflowStore((state) => state.validationState);
  const selectNode = useWorkflowStore((state) => state.selectNode);

  let statusClass = 'validation-status validation-status--idle';
  let statusText = 'Not validated yet. Select Validate Workflow to check the graph.';

  if (validationState === 'valid') {
    statusClass = 'validation-status validation-status--valid';
    statusText = 'Workflow draft is valid and ready to save.';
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
                  {issue.nodeIds?.length ? (
                    <>
                      Nodes:{' '}
                      {issue.nodeIds.map((nodeId) => (
                        <button
                          key={nodeId}
                          type="button"
                          className="validation-node-link"
                          onClick={() => selectNode(nodeId)}
                        >
                          {nodeId}
                        </button>
                      ))}
                    </>
                  ) : null}
                  {issue.nodeIds?.length && issue.edgeIds?.length ? ' · ' : ''}
                  {issue.edgeIds?.length ? `Edges: ${issue.edgeIds.join(', ')}` : ''}
                </span>
              ) : null}
            </li>
          ))}
        </ul>
      ) : null}

      {validationState === 'valid' ? (
        <div className="validation-structure" role="status">
          <p className="panel-kicker">Workflow structure</p>
          {structureIssues.length === 0 ? (
            <p className="validation-structure__ok">
              Entry, branch, and end-node structure checks passed. Publishing is not implemented
              in Week 1, so drafts remain editable.
            </p>
          ) : (
            <>
              <p className="validation-structure__note">
                The draft can be saved. These items must be fixed before a future publish:
              </p>
              <ul className="validation-list">
                {structureIssues.map((issue, index) => (
                  <li key={`${issue.code}-${index}`} className="validation-item validation-item--info">
                    <span className="validation-item__code">{issueLabel(issue.code)}</span>
                    <span className="validation-item__message">{issue.message}</span>
                    {issue.nodeIds?.length ? (
                      <span className="validation-item__refs">
                        Nodes:{' '}
                        {issue.nodeIds.map((nodeId) => (
                          <button
                            key={nodeId}
                            type="button"
                            className="validation-node-link"
                            onClick={() => selectNode(nodeId)}
                          >
                            {nodeId}
                          </button>
                        ))}
                      </span>
                    ) : null}
                  </li>
                ))}
              </ul>
            </>
          )}
        </div>
      ) : null}
    </section>
  );
}
