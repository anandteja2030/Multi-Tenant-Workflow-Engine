import { useCallback, useMemo } from 'react';
import {
  Background,
  BackgroundVariant,
  Controls,
  MarkerType,
  MiniMap,
  Panel,
  ReactFlow,
  useReactFlow,
} from '@xyflow/react';
import '@xyflow/react/dist/style.css';
import { useTraceStore } from '../../execution/traceStore.js';
import { edgeTypes } from '../edges/index.js';
import { nodeTypes } from '../nodes/index.js';
import { NODE_TYPES } from '../validation/graphValidation.js';
import { useWorkflowStore } from './workflowStore.js';

const DEFAULT_EDGE_OPTIONS = {
  markerEnd: { type: MarkerType.ArrowClosed, width: 18, height: 18 },
};

function minimapNodeColor(node) {
  switch (node.type) {
    case 'trigger':
      return '#123d2f';
    case 'task':
      return '#3f6b8f';
    case 'condition':
      return '#9a6b1f';
    case 'end':
      return '#5b6b64';
    default:
      return '#94a3b8';
  }
}

export default function WorkflowCanvas() {
  const { screenToFlowPosition } = useReactFlow();
  const nodes = useWorkflowStore((state) => state.nodes);
  const edges = useWorkflowStore((state) => state.edges);
  const issues = useWorkflowStore((state) => state.issues);
  const cycleNodeIds = useWorkflowStore((state) => state.cycleNodeIds);
  const cycleEdgeIds = useWorkflowStore((state) => state.cycleEdgeIds);
  const onNodesChange = useWorkflowStore((state) => state.onNodesChange);
  const onEdgesChange = useWorkflowStore((state) => state.onEdgesChange);
  const onConnect = useWorkflowStore((state) => state.onConnect);
  const addNode = useWorkflowStore((state) => state.addNode);
  const selectNode = useWorkflowStore((state) => state.selectNode);
  const selectEdge = useWorkflowStore((state) => state.selectEdge);
  const clearSelection = useWorkflowStore((state) => state.clearSelection);
  const beginHistorySnapshot = useWorkflowStore((state) => state.beginHistorySnapshot);
  const setViewport = useWorkflowStore((state) => state.setViewport);
  const traceExecutionId = useTraceStore((state) => state.executionId);
  const traceNodeStatuses = useTraceStore((state) => state.nodeStatuses);

  const displayNodes = useMemo(() => {
    const issueNodeIds = new Set(issues.flatMap((issue) => issue.nodeIds ?? []));
    const cycleNodeSet = new Set(cycleNodeIds);

    return nodes.map((node) => {
      const classNames = [node.className];
      if (cycleNodeSet.has(node.id)) classNames.push('wf-flow-node--cycle');
      else if (issueNodeIds.has(node.id)) classNames.push('wf-flow-node--issue');
      const executionStatus = traceExecutionId
        ? traceNodeStatuses[node.id] ?? 'PENDING'
        : null;
      if (executionStatus) {
        classNames.push(`wf-flow-node--exec-${executionStatus.toLowerCase()}`);
      }

      return {
        ...node,
        className: classNames.filter(Boolean).join(' '),
        data: {
          ...node.data,
          hasIssue: issueNodeIds.has(node.id),
          executionStatus,
        },
      };
    });
  }, [nodes, issues, cycleNodeIds, traceExecutionId, traceNodeStatuses]);

  const displayEdges = useMemo(() => {
    const cycleEdgeSet = new Set(cycleEdgeIds);

    return edges.map((edge) => ({
      ...edge,
      data: {
        ...edge.data,
        branch: edge.sourceHandle ?? edge.data?.branch ?? null,
        isCycle: cycleEdgeSet.has(edge.id),
      },
    }));
  }, [edges, cycleEdgeIds]);

  const handleDragOver = useCallback((event) => {
    event.preventDefault();
    event.dataTransfer.dropEffect = 'copy';
  }, []);

  const handleDrop = useCallback(
    (event) => {
      event.preventDefault();
      const type = event.dataTransfer.getData('application/reactflow');

      if (!NODE_TYPES.includes(type)) return;

      const position = screenToFlowPosition({
        x: event.clientX,
        y: event.clientY,
      });
      addNode(type, position);
    },
    [addNode, screenToFlowPosition],
  );

  const handleNodeClick = useCallback(
    (_event, node) => {
      selectNode(node.id);
    },
    [selectNode],
  );

  const handleEdgeClick = useCallback(
    (_event, edge) => {
      selectEdge(edge.id);
    },
    [selectEdge],
  );

  const handlePaneClick = useCallback(() => {
    clearSelection();
  }, [clearSelection]);

  const handleMoveEnd = useCallback(
    (_event, viewport) => {
      setViewport(viewport);
    },
    [setViewport],
  );

  const handleNodeDragStart = useCallback(() => {
    beginHistorySnapshot();
  }, [beginHistorySnapshot]);

  return (
    <div className="workflow-canvas" onDragOver={handleDragOver} onDrop={handleDrop}>
      <ReactFlow
        nodes={displayNodes}
        edges={displayEdges}
        nodeTypes={nodeTypes}
        edgeTypes={edgeTypes}
        onNodesChange={onNodesChange}
        onEdgesChange={onEdgesChange}
        onConnect={onConnect}
        onNodeClick={handleNodeClick}
        onEdgeClick={handleEdgeClick}
        onNodeDragStart={handleNodeDragStart}
        onPaneClick={handlePaneClick}
        onMoveEnd={handleMoveEnd}
        defaultEdgeOptions={DEFAULT_EDGE_OPTIONS}
        defaultViewport={{ x: 0, y: 0, zoom: 1 }}
        minZoom={0.25}
        maxZoom={1.75}
        deleteKeyCode={null}
        connectionLineStyle={{ stroke: '#123d2f', strokeWidth: 2 }}
      >
        <Background variant={BackgroundVariant.Dots} gap={20} size={1.2} color="#b8c1ba" />
        <Controls showInteractive={false} />
        <MiniMap pannable zoomable nodeColor={minimapNodeColor} />
        <Panel position="top-left" className="wf-canvas-hint">
          Drag a node from the left panel onto the canvas. Connect handles to build a path.
        </Panel>
        {nodes.length === 0 ? (
          <Panel position="top-center" className="wf-empty-state">
            <p className="panel-kicker">Empty workflow</p>
            <h3>Start with a Trigger node</h3>
            <p>
              Drag <strong>Trigger</strong> from the left panel onto the canvas, then add tasks,
              conditions, and an End node. You can also import a workflow JSON file.
            </p>
            <p className="wf-empty-state__hint">
              Tip: a valid draft can be saved before the graph is complete. Use Validate Workflow
              to see what is missing for a publish-ready structure.
            </p>
          </Panel>
        ) : null}
      </ReactFlow>
    </div>
  );
}
