import {
  GRAPH_LIMITS,
  NODE_TYPE_LABELS,
  TASK_ACTION_LABELS,
  TASK_ACTIONS,
  TRIGGER_EVENT_LABELS,
  TRIGGER_EVENTS,
  validateNodeData,
} from '../validation/graphValidation.js';
import { useWorkflowStore } from './workflowStore.js';

function Field({ label, htmlFor, error, hint, children }) {
  return (
    <div className={`config-field${error ? ' has-error' : ''}`}>
      <label htmlFor={htmlFor}>{label}</label>
      {children}
      {hint ? <p className="config-field__hint">{hint}</p> : null}
      {error ? (
        <p className="config-field__error" role="alert">
          {error}
        </p>
      ) : null}
    </div>
  );
}

export default function ConfigPanel() {
  const nodes = useWorkflowStore((state) => state.nodes);
  const edges = useWorkflowStore((state) => state.edges);
  const selectedNodeId = useWorkflowStore((state) => state.selectedNodeId);
  const selectedEdgeId = useWorkflowStore((state) => state.selectedEdgeId);
  const issues = useWorkflowStore((state) => state.issues);
  const updateNodeData = useWorkflowStore((state) => state.updateNodeData);
  const deleteNode = useWorkflowStore((state) => state.deleteNode);
  const deleteEdge = useWorkflowStore((state) => state.deleteEdge);
  const clearSelection = useWorkflowStore((state) => state.clearSelection);

  const selectedNode = nodes.find((node) => node.id === selectedNodeId);
  const selectedEdge = edges.find((edge) => edge.id === selectedEdgeId);

  if (!selectedNode && selectedEdge) {
    const source = nodes.find((node) => node.id === selectedEdge.source);
    const target = nodes.find((node) => node.id === selectedEdge.target);
    const branch = selectedEdge.data?.branch ?? selectedEdge.sourceHandle ?? null;

    return (
      <div className="config-panel">
        <div className="config-panel__heading">
          <p className="panel-kicker">Edge configuration</p>
          <h2>Selected connection</h2>
          <p className="config-node-id">ID: {selectedEdge.id}</p>
        </div>

        <dl className="config-edge-details">
          <div>
            <dt>From</dt>
            <dd>
              {source?.data?.label ?? selectedEdge.source} ({String(selectedEdge.source)})
            </dd>
          </div>
          <div>
            <dt>To</dt>
            <dd>
              {target?.data?.label ?? selectedEdge.target} ({String(selectedEdge.target)})
            </dd>
          </div>
          <div>
            <dt>Branch</dt>
            <dd>{branch ? (branch === 'true' ? 'True (green)' : 'False (red)') : 'Default'}</dd>
          </div>
        </dl>

        <button
          type="button"
          className="button button--danger-ghost"
          onClick={() => {
            if (window.confirm('Delete this connection? You can undo this action.')) {
              deleteEdge(selectedEdge.id);
            }
          }}
        >
          Delete edge
        </button>
        <button
          type="button"
          className="button button--secondary button--small"
          onClick={() => clearSelection()}
        >
          Clear selection
        </button>
      </div>
    );
  }

  if (!selectedNode) {
    return (
      <div className="config-panel config-panel--empty">
        <p className="panel-kicker">Node configuration</p>
        <h2>Select a node</h2>
        <p className="panel-help">
          Click a node on the canvas to edit its label and settings. Drag from a node handle to
          the next node to add a connection.
        </p>
        <ul className="config-tips">
          <li>Trigger nodes start the workflow and have no input handle.</li>
          <li>Condition nodes have two outputs: True and False.</li>
          <li>End nodes stop the workflow and have no output handle.</li>
          <li>Use Delete or Backspace to remove a selected node or edge.</li>
          <li>Use Ctrl+Z to undo and Ctrl+Shift+Z or Ctrl+Y to redo.</li>
        </ul>
      </div>
    );
  }

  const data = selectedNode.data ?? {};
  const fieldErrors = validateNodeData(selectedNode.type, data);
  const errorFor = (field) => fieldErrors.find((error) => error.field === field)?.message;
  const nodeIssues = issues.filter((issue) => (issue.nodeIds ?? []).includes(selectedNode.id));

  return (
    <div className="config-panel">
      <div className="config-panel__heading">
        <p className="panel-kicker">Node configuration</p>
        <h2>{NODE_TYPE_LABELS[selectedNode.type] ?? selectedNode.type} node</h2>
        <p className="config-node-id">ID: {selectedNode.id}</p>
      </div>

      <form className="config-form" onSubmit={(event) => event.preventDefault()}>
        <Field
          label="Label"
          htmlFor="node-label"
          error={errorFor('label')}
          hint={`${GRAPH_LIMITS.maxLabelLength} characters maximum.`}
        >
          <input
            id="node-label"
            type="text"
            value={data.label ?? ''}
            maxLength={GRAPH_LIMITS.maxLabelLength}
            onChange={(event) => updateNodeData(selectedNode.id, { label: event.target.value })}
          />
        </Field>

        {selectedNode.type === 'trigger' ? (
          <>
            <Field label="Trigger event" htmlFor="node-trigger-type" error={errorFor('triggerType')}>
              <select
                id="node-trigger-type"
                value={data.triggerType ?? ''}
                onChange={(event) =>
                  updateNodeData(selectedNode.id, { triggerType: event.target.value })
                }
              >
                <option value="">Select an event</option>
                {TRIGGER_EVENTS.map((eventType) => (
                  <option key={eventType} value={eventType}>
                    {TRIGGER_EVENT_LABELS[eventType]}
                  </option>
                ))}
              </select>
            </Field>
            <Field
              label="Configuration"
              htmlFor="node-config"
              error={errorFor('config')}
              hint={
                data.triggerType === 'schedule'
                  ? "Fixed interval only: 'every 30s', 'every 5m', or 'every 1h'. From 10 seconds to 24 hours."
                  : data.triggerType === 'webhook'
                    ? 'Optional. Publish the workflow to get a webhook URL and token.'
                    : 'Optional plain-text settings. No user code.'
              }
            >
              <textarea
                id="node-config"
                rows={3}
                value={data.config ?? ''}
                placeholder={data.triggerType === 'schedule' ? 'every 5m' : ''}
                maxLength={GRAPH_LIMITS.maxConfigLength}
                onChange={(event) => updateNodeData(selectedNode.id, { config: event.target.value })}
              />
            </Field>
          </>
        ) : null}

        {selectedNode.type === 'task' ? (
          <>
            <Field label="Action" htmlFor="node-task-action" error={errorFor('action')}>
              <select
                id="node-task-action"
                value={data.action ?? ''}
                onChange={(event) => updateNodeData(selectedNode.id, { action: event.target.value })}
              >
                <option value="">Select an action</option>
                {TASK_ACTIONS.map((action) => (
                  <option key={action} value={action}>
                    {TASK_ACTION_LABELS[action]}
                  </option>
                ))}
              </select>
            </Field>
            <Field
              label="Configuration"
              htmlFor="node-config"
              error={errorFor('config')}
              hint="Optional plain-text settings. No user code."
            >
              <textarea
                id="node-config"
                rows={3}
                value={data.config ?? ''}
                maxLength={GRAPH_LIMITS.maxConfigLength}
                onChange={(event) => updateNodeData(selectedNode.id, { config: event.target.value })}
              />
            </Field>
          </>
        ) : null}

        {selectedNode.type === 'condition' ? (
          <>
            <Field
              label="Expression"
              htmlFor="node-expression"
              error={errorFor('expression')}
              hint="Required. The condition sends each run to the True or False branch."
            >
              <textarea
                id="node-expression"
                rows={3}
                value={data.expression ?? ''}
                maxLength={GRAPH_LIMITS.maxConfigLength}
                placeholder="Example: order.total > 100"
                onChange={(event) =>
                  updateNodeData(selectedNode.id, { expression: event.target.value })
                }
              />
            </Field>
            <div className="config-branch-note">
              <p className="panel-kicker">Branch handles</p>
              <div className="legend-row">
                <span className="legend-swatch legend-swatch--true" aria-hidden="true" />
                <span>True output: green handle and edge</span>
              </div>
              <div className="legend-row">
                <span className="legend-swatch legend-swatch--false" aria-hidden="true" />
                <span>False output: red handle and edge</span>
              </div>
            </div>
          </>
        ) : null}

        {selectedNode.type === 'end' ? (
          <Field
            label="Summary"
            htmlFor="node-summary"
            error={errorFor('summary')}
            hint="Optional text shown on the end node."
          >
            <textarea
              id="node-summary"
              rows={3}
              value={data.summary ?? ''}
              maxLength={GRAPH_LIMITS.maxConfigLength}
              onChange={(event) => updateNodeData(selectedNode.id, { summary: event.target.value })}
            />
          </Field>
        ) : null}
      </form>

      {nodeIssues.length > 0 ? (
        <div className="config-issues" role="status">
          <p className="panel-kicker">Issues on this node</p>
          <ul>
            {nodeIssues.map((issue, index) => (
              <li key={`${issue.code}-${index}`}>{issue.message}</li>
            ))}
          </ul>
        </div>
      ) : null}

      <button
        type="button"
        className="button button--danger-ghost"
        onClick={() => {
          if (window.confirm('Delete this node and its connections? You can undo this action.')) {
            deleteNode(selectedNode.id);
          }
        }}
      >
        Delete node
      </button>
    </div>
  );
}
