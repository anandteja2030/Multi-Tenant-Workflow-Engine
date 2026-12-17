import { Handle, Position } from '@xyflow/react';
import NodeShell from './NodeShell.jsx';
import { TRIGGER_EVENT_LABELS } from '../validation/graphValidation.js';

export default function TriggerNode({ data, selected }) {
  return (
    <NodeShell
      kind="trigger"
      label={data.label}
      meta={TRIGGER_EVENT_LABELS[data.triggerType] ?? 'Event not set'}
      selected={selected}
      hasIssue={data.hasIssue}
      executionStatus={data.executionStatus}
    >
      <Handle type="source" position={Position.Right} className="wf-handle wf-handle--out" />
    </NodeShell>
  );
}
