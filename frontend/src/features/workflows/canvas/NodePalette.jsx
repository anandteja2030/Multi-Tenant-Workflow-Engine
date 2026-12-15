import {
  GRAPH_LIMITS,
  NODE_DEFINITIONS,
} from '../validation/graphValidation.js';
import { useWorkflowStore } from './workflowStore.js';

export default function NodePalette() {
  const nodes = useWorkflowStore((state) => state.nodes);
  const edges = useWorkflowStore((state) => state.edges);
  const addNode = useWorkflowStore((state) => state.addNode);

  const handleDragStart = (event, type) => {
    event.dataTransfer.setData('application/reactflow', type);
    event.dataTransfer.effectAllowed = 'move';
  };

  const handleAddClick = (type) => {
    const index = nodes.length;
    addNode(type, {
      x: 60 + (index % 3) * 230,
      y: 90 + Math.floor(index / 3) * 150,
    });
  };

  const nodeLimitReached = nodes.length >= GRAPH_LIMITS.maxNodes;

  return (
    <div className="palette">
      <div className="palette__heading">
        <p className="panel-kicker">Node palette</p>
        <h2>Available nodes</h2>
        <p className="panel-help">Drag a node to the canvas, or click to add it.</p>
      </div>

      <ul className="palette__list">
        {NODE_DEFINITIONS.map((definition) => (
          <li key={definition.type}>
            <button
              type="button"
              className={`palette-card palette-card--${definition.type}`}
              draggable={!nodeLimitReached}
              onDragStart={(event) => handleDragStart(event, definition.type)}
              onClick={() => handleAddClick(definition.type)}
              disabled={nodeLimitReached}
              aria-label={`Add ${definition.title} node`}
            >
              <span className="palette-card__badge">{definition.title}</span>
              <span className="palette-card__description">{definition.description}</span>
              <span className="palette-card__grip" aria-hidden="true">
                Drag
              </span>
            </button>
          </li>
        ))}
      </ul>

      <div className="palette__limits">
        <div className="palette__limit-row">
          <span>Nodes</span>
          <strong>
            {nodes.length} / {GRAPH_LIMITS.maxNodes}
          </strong>
        </div>
        <div className="palette__bar" aria-hidden="true">
          <span
            style={{
              width: `${Math.min(100, (nodes.length / GRAPH_LIMITS.maxNodes) * 100)}%`,
            }}
          />
        </div>
        <div className="palette__limit-row">
          <span>Edges</span>
          <strong>
            {edges.length} / {GRAPH_LIMITS.maxEdges}
          </strong>
        </div>
        <div className="palette__bar" aria-hidden="true">
          <span
            style={{
              width: `${Math.min(100, (edges.length / GRAPH_LIMITS.maxEdges) * 100)}%`,
            }}
          />
        </div>
      </div>

      <div className="palette__legend">
        <p className="panel-kicker">Branch colors</p>
        <div className="legend-row">
          <span className="legend-swatch legend-swatch--true" aria-hidden="true" />
          <span>True branch</span>
        </div>
        <div className="legend-row">
          <span className="legend-swatch legend-swatch--false" aria-hidden="true" />
          <span>False branch</span>
        </div>
      </div>
    </div>
  );
}
