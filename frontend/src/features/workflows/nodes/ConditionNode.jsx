import { Handle, Position } from '@xyflow/react';
import NodeShell from './NodeShell.jsx';

export default function ConditionNode({ data, selected }) {
  const hasExpression = Boolean(data.expression?.trim());

  return (
    <NodeShell
      kind="condition"
      label={data.label}
      meta={hasExpression ? data.expression : 'Expression not set'}
      selected={selected}
      hasIssue={data.hasIssue}
      executionStatus={data.executionStatus}
    >
      <Handle type="target" position={Position.Left} className="wf-handle wf-handle--in" />
      <Handle
        type="source"
        position={Position.Right}
        id="true"
        style={{ top: '42%' }}
        className="wf-handle wf-handle--true"
      />
      <Handle
        type="source"
        position={Position.Right}
        id="false"
        style={{ top: '78%' }}
        className="wf-handle wf-handle--false"
      />
      <span className="wf-branch-tag wf-branch-tag--true">True</span>
      <span className="wf-branch-tag wf-branch-tag--false">False</span>
    </NodeShell>
  );
}
