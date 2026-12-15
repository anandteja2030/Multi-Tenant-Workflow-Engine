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
  const setViewport = useWorkflowStore((state) => state.setViewport);

  const displayNodes = useMemo(() => {
    const issueNodeIds = new Set(issues.flatMap((issue) => issue.nodeIds ?? []));
    const cycleNodeSet = new Set(cycleNodeIds);

    return nodes.map((node) => {
      const classNames = [node.className];
      if (cycleNodeSet.has(node.id)) classNames.push('wf-flow-node--cycle');
      else if (issueNodeIds.has(node.id)) classNames.push('wf-flow-node--issue');

      return {
        ...node,
        className: classNames.filter(Boolean).join(' '),
        data: {
          ...node.data,
          hasIssue: issueNodeIds.has(node.id),
        },
      };
    });
  }, [nodes, issues, cycleNodeIds]);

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

  const handlePaneClick = useCallback(() => {
    selectNode(null);
  }, [selectNode]);

  const handleMoveEnd = useCallback(
    (_event, viewport) => {
      setViewport(viewport);
    },
    [setViewport],
  );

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
        onPaneClick={handlePaneClick}
        onMoveEnd={handleMoveEnd}
        defaultEdgeOptions={DEFAULT_EDGE_OPTIONS}
        defaultViewport={{ x: 0, y: 0, zoom: 1 }}
        minZoom={0.25}
        maxZoom={1.75}
        deleteKeyCode={['Backspace', 'Delete']}
        connectionLineStyle={{ stroke: '#123d2f', strokeWidth: 2 }}
      >
        <Background variant={BackgroundVariant.Dots} gap={20} size={1.2} color="#b8c1ba" />
        <Controls showInteractive={false} />
        <MiniMap pannable zoomable nodeColor={minimapNodeColor} />
        <Panel position="top-left" className="wf-canvas-hint">
          Drag a node from the left panel onto the canvas. Connect handles to build a path.
        </Panel>
      </ReactFlow>
    </div>
  );
}
