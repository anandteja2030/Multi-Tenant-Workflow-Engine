import { Handle, Position } from '@xyflow/react';
import NodeShell from './NodeShell.jsx';

export default function EndNode({ data, selected }) {
  return (
    <NodeShell
      kind="end"
      label={data.label}
      meta={data.summary?.trim() ? data.summary : 'Workflow ends'}
      selected={selected}
      hasIssue={data.hasIssue}
      executionStatus={data.executionStatus}
    >
      <Handle type="target" position={Position.Left} className="wf-handle wf-handle--in" />
    </NodeShell>
  );
}
