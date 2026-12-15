import { BaseEdge, EdgeLabelRenderer, getBezierPath } from '@xyflow/react';

const BRANCH_COLORS = Object.freeze({
  true: '#1a7f4b',
  false: '#c0392b',
  default: '#5b6b64',
});

export default function WorkflowEdge({
  id,
  sourceX,
  sourceY,
  targetX,
  targetY,
  sourcePosition,
  targetPosition,
  data,
  selected,
  markerEnd,
}) {
  const [edgePath, labelX, labelY] = getBezierPath({
    sourceX,
    sourceY,
    sourcePosition,
    targetX,
    targetY,
    targetPosition,
  });

  const branch = data?.branch ?? null;
  const isCycle = Boolean(data?.isCycle);
  const color = isCycle
    ? BRANCH_COLORS.false
    : branch === 'true'
      ? BRANCH_COLORS.true
      : branch === 'false'
        ? BRANCH_COLORS.false
        : BRANCH_COLORS.default;

  return (
    <>
      <BaseEdge
        id={id}
        path={edgePath}
        markerEnd={markerEnd}
        style={{
          stroke: color,
          strokeWidth: isCycle || selected ? 3 : 2.2,
          strokeDasharray: isCycle ? '6 4' : undefined,
        }}
      />
      {branch ? (
        <EdgeLabelRenderer>
          <div
            className={`wf-edge-label wf-edge-label--${branch}${isCycle ? ' is-cycle' : ''}`}
            style={{
              transform: `translate(-50%, -50%) translate(${labelX}px, ${labelY}px)`,
            }}
          >
            {branch === 'true' ? 'True' : 'False'}
          </div>
        </EdgeLabelRenderer>
      ) : null}
    </>
  );
}
