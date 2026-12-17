import { Handle, Position } from '@xyflow/react';
import NodeShell from './NodeShell.jsx';
import { TASK_ACTION_LABELS } from '../validation/graphValidation.js';

export default function TaskNode({ data, selected }) {
  return (
    <NodeShell
      kind="task"
      label={data.label}
      meta={TASK_ACTION_LABELS[data.action] ?? 'Action not set'}
      selected={selected}
      hasIssue={data.hasIssue}
      executionStatus={data.executionStatus}
    >
      <Handle type="target" position={Position.Left} className="wf-handle wf-handle--in" />
      <Handle type="source" position={Position.Right} className="wf-handle wf-handle--out" />
    </NodeShell>
  );
}
