// Pure workflow graph checks. No React dependency, so the same module can run
// in the browser, in tests, and in other tooling. The server repeats these
// checks and is the authority for every saved draft.

export const GRAPH_LIMITS = Object.freeze({
  maxNodes: 100,
  maxEdges: 250,
  maxLabelLength: 120,
  maxConfigLength: 1000,
});

export const NODE_TYPES = Object.freeze(['trigger', 'task', 'condition', 'end']);

export const CONDITION_HANDLES = Object.freeze(['true', 'false']);

export const TRIGGER_EVENTS = Object.freeze(['manual', 'webhook', 'schedule']);

const SCHEDULE_CONFIG_PATTERN = /^every\s+(\d{1,4})\s*(s|m|h)$/i;
const SCHEDULE_UNIT_MS = Object.freeze({ s: 1_000, m: 60_000, h: 3_600_000 });
const MIN_SCHEDULE_INTERVAL_MS = 10_000;
const MAX_SCHEDULE_INTERVAL_MS = 86_400_000;

export const SCHEDULE_CONFIG_MESSAGE =
  "Schedule configuration must look like 'every 30s', 'every 5m', or 'every 1h', with an interval from 10 seconds to 24 hours.";

// Mirrors the API schedule parser so the editor reports the same rule.
export function parseScheduleConfig(config) {
  const match = typeof config === 'string' ? SCHEDULE_CONFIG_PATTERN.exec(config.trim()) : null;
  if (!match) return { valid: false, intervalMs: null };
  const amount = Number(match[1]);
  const intervalMs = amount * SCHEDULE_UNIT_MS[match[2].toLowerCase()];
  if (
    !Number.isInteger(amount) ||
    amount < 1 ||
    intervalMs < MIN_SCHEDULE_INTERVAL_MS ||
    intervalMs > MAX_SCHEDULE_INTERVAL_MS
  ) {
    return { valid: false, intervalMs: null };
  }
  return { valid: true, intervalMs };
}

export const TASK_ACTIONS = Object.freeze([
  'http_request',
  'send_email',
  'transform_data',
  'delay',
]);

export const NODE_DEFINITIONS = Object.freeze([
  {
    type: 'trigger',
    title: 'Trigger',
    description: 'Entry point. Starts the workflow from a manual run, webhook, or schedule.',
  },
  {
    type: 'task',
    title: 'Task',
    description: 'Work to run in a later step, such as an HTTP request or an email.',
  },
  {
    type: 'condition',
    title: 'Condition',
    description: 'Branch decision with one true path and one false path.',
  },
  {
    type: 'end',
    title: 'End',
    description: 'Terminal point. No outgoing connections.',
  },
]);

export const NODE_TYPE_LABELS = Object.freeze({
  trigger: 'Trigger',
  task: 'Task',
  condition: 'Condition',
  end: 'End',
});

export const TRIGGER_EVENT_LABELS = Object.freeze({
  manual: 'Manual',
  webhook: 'Webhook',
  schedule: 'Schedule',
});

export const TASK_ACTION_LABELS = Object.freeze({
  http_request: 'HTTP request',
  send_email: 'Send email',
  transform_data: 'Transform data',
  delay: 'Delay',
});

export function createDefaultNodeData(type) {
  switch (type) {
    case 'trigger':
      return { label: 'New trigger', triggerType: 'manual', config: '' };
    case 'task':
      return { label: 'New task', action: '', config: '' };
    case 'condition':
      return { label: 'New condition', expression: '' };
    case 'end':
      return { label: 'End', summary: '' };
    default:
      return { label: 'Node' };
  }
}

function readString(value) {
  return typeof value === 'string' ? value : '';
}

/**
 * Field-level checks for one node. Returns [{ field, message }].
 */
export function validateNodeData(type, data) {
  const errors = [];
  const safeData = data && typeof data === 'object' ? data : {};
  const label = readString(safeData.label).trim();

  if (!label) {
    errors.push({ field: 'label', message: 'Label is required.' });
  } else if (label.length > GRAPH_LIMITS.maxLabelLength) {
    errors.push({
      field: 'label',
      message: `Label must be at most ${GRAPH_LIMITS.maxLabelLength} characters.`,
    });
  }

  const checkOptionalConfig = () => {
    if (
      safeData.config !== undefined &&
      (typeof safeData.config !== 'string' || safeData.config.length > GRAPH_LIMITS.maxConfigLength)
    ) {
      errors.push({
        field: 'config',
        message: `Configuration must be text with at most ${GRAPH_LIMITS.maxConfigLength} characters.`,
      });
    }
  };

  switch (type) {
    case 'trigger':
      if (!TRIGGER_EVENTS.includes(safeData.triggerType)) {
        errors.push({
          field: 'triggerType',
          message: 'Choose a trigger event: manual, webhook, or schedule.',
        });
      }
      checkOptionalConfig();
      if (
        safeData.triggerType === 'schedule' &&
        !parseScheduleConfig(typeof safeData.config === 'string' ? safeData.config : '').valid
      ) {
        errors.push({ field: 'config', message: SCHEDULE_CONFIG_MESSAGE });
      }
      break;

    case 'task':
      if (typeof safeData.action !== 'string' || safeData.action.trim() === '') {
        errors.push({ field: 'action', message: 'An action is required.' });
      } else if (!TASK_ACTIONS.includes(safeData.action)) {
        errors.push({
          field: 'action',
          message: 'Choose a valid task action.',
        });
      }
      checkOptionalConfig();
      break;

    case 'condition': {
      const expression = readString(safeData.expression).trim();
      if (!expression) {
        errors.push({ field: 'expression', message: 'Condition expression is required.' });
      } else if (expression.length > GRAPH_LIMITS.maxConfigLength) {
        errors.push({
          field: 'expression',
          message: `Condition expression must be at most ${GRAPH_LIMITS.maxConfigLength} characters.`,
        });
      }
      break;
    }

    case 'end':
      if (
        safeData.summary !== undefined &&
        (typeof safeData.summary !== 'string' ||
          safeData.summary.length > GRAPH_LIMITS.maxConfigLength)
      ) {
        errors.push({
          field: 'summary',
          message: `Summary must be text with at most ${GRAPH_LIMITS.maxConfigLength} characters.`,
        });
      }
      break;

    default:
      errors.push({ field: 'type', message: `Unsupported node type "${String(type)}".` });
  }

  return errors;
}

/**
 * Depth-first search with unvisited, visiting, and visited states. A back edge
 * to a visiting node proves a cycle. The active recursion path gives the exact
 * cycle nodes and edges.
 */
export function findCycles(nodes, edges) {
  const adjacency = new Map(nodes.map((node) => [node.id, []]));

  for (const edge of edges) {
    if (adjacency.has(edge.source) && adjacency.has(edge.target)) {
      adjacency.get(edge.source).push(edge);
    }
  }

  const UNVISITED = 0;
  const VISITING = 1;
  const VISITED = 2;
  const state = new Map(nodes.map((node) => [node.id, UNVISITED]));
  const nodeStack = [];
  const incomingEdges = new Map();
  const cycles = [];
  const seenCycles = new Set();

  function recordCycle(targetId, closingEdge) {
    const startIndex = nodeStack.indexOf(targetId);
    const cycleNodeIds = nodeStack.slice(startIndex);
    const cycleEdgeIds = [];

    for (let index = startIndex; index < nodeStack.length - 1; index += 1) {
      cycleEdgeIds.push(incomingEdges.get(nodeStack[index + 1]).id);
    }

    cycleEdgeIds.push(closingEdge.id);

    const key = [...cycleNodeIds].sort().join('|');
    if (!seenCycles.has(key)) {
      seenCycles.add(key);
      cycles.push({ nodeIds: cycleNodeIds, edgeIds: cycleEdgeIds });
    }
  }

  function visit(nodeId) {
    state.set(nodeId, VISITING);
    nodeStack.push(nodeId);

    for (const edge of adjacency.get(nodeId)) {
      const targetState = state.get(edge.target);

      if (targetState === UNVISITED) {
        incomingEdges.set(edge.target, edge);
        visit(edge.target);
      } else if (targetState === VISITING) {
        recordCycle(edge.target, edge);
      }
    }

    nodeStack.pop();
    state.set(nodeId, VISITED);
  }

  for (const node of nodes) {
    if (state.get(node.id) === UNVISITED) {
      visit(node.id);
    }
  }

  return cycles;
}

/**
 * Validates the whole graph with the draft-save rules. Extra React Flow fields
 * on nodes and edges are ignored. Returns { valid, issues, cycleNodeIds,
 * cycleEdgeIds }.
 */
export function validateWorkflowGraph(nodes, edges, limits = GRAPH_LIMITS) {
  const safeNodes = Array.isArray(nodes) ? nodes : [];
  const safeEdges = Array.isArray(edges) ? edges : [];
  const issues = [];

  if (safeNodes.length > limits.maxNodes) {
    issues.push({
      code: 'TOO_MANY_NODES',
      message: `A workflow can contain at most ${limits.maxNodes} nodes.`,
      nodeIds: [],
      edgeIds: [],
    });
  }

  if (safeEdges.length > limits.maxEdges) {
    issues.push({
      code: 'TOO_MANY_EDGES',
      message: `A workflow can contain at most ${limits.maxEdges} edges.`,
      nodeIds: [],
      edgeIds: [],
    });
  }

  const nodeIds = new Set();
  const duplicateNodeIds = new Set();

  for (const node of safeNodes) {
    if (nodeIds.has(node.id)) {
      duplicateNodeIds.add(node.id);
    }
    nodeIds.add(node.id);
  }

  for (const id of duplicateNodeIds) {
    issues.push({
      code: 'DUPLICATE_NODE_ID',
      message: `Node id "${id}" is used more than once.`,
      nodeIds: [id],
      edgeIds: [],
    });
  }

  const edgeIds = new Set();
  const duplicateEdgeIds = new Set();

  for (const edge of safeEdges) {
    if (edgeIds.has(edge.id)) {
      duplicateEdgeIds.add(edge.id);
    }
    edgeIds.add(edge.id);
  }

  for (const id of duplicateEdgeIds) {
    issues.push({
      code: 'DUPLICATE_EDGE_ID',
      message: `Edge id "${id}" is used more than once.`,
      nodeIds: [],
      edgeIds: [id],
    });
  }

  const nodeById = new Map();

  for (const node of safeNodes) {
    nodeById.set(node.id, node);

    if (!NODE_TYPES.includes(node.type)) {
      issues.push({
        code: 'UNSUPPORTED_NODE_TYPE',
        message: `Node "${node.id}" has unsupported type "${String(node.type)}".`,
        nodeIds: [node.id],
        edgeIds: [],
      });
      continue;
    }

    for (const error of validateNodeData(node.type, node.data)) {
      issues.push({
        code: 'INVALID_NODE_CONFIGURATION',
        message: `Node "${node.id}" has an invalid configuration: ${error.message}`,
        field: error.field,
        nodeIds: [node.id],
        edgeIds: [],
      });
    }
  }

  const conditionBranchUsage = new Map();
  const seenConnections = new Map();

  for (const edge of safeEdges) {
    const sourceNode = nodeById.get(edge.source);
    const targetNode = nodeById.get(edge.target);
    const sourceHandle = edge.sourceHandle ?? null;
    const targetHandle = edge.targetHandle ?? null;

    if (!sourceNode || !targetNode) {
      const missing = [];
      if (!sourceNode) missing.push(edge.source);
      if (!targetNode) missing.push(edge.target);
      issues.push({
        code: 'EDGE_ENDPOINT_MISSING',
        message: `Edge "${edge.id}" points to a node that does not exist.`,
        nodeIds: missing,
        edgeIds: [edge.id],
      });
      continue;
    }

    if (edge.source === edge.target) {
      issues.push({
        code: 'SELF_LOOP',
        message: `Node "${edge.source}" cannot connect to itself.`,
        nodeIds: [edge.source],
        edgeIds: [edge.id],
      });
    }

    const connectionKey = `${edge.source}|${edge.target}|${sourceHandle ?? ''}|${targetHandle ?? ''}`;
    const existingConnection = seenConnections.get(connectionKey);
    if (existingConnection) {
      issues.push({
        code: 'DUPLICATE_EDGE',
        message: `Edge "${edge.id}" duplicates the connection from "${edge.source}" to "${edge.target}".`,
        nodeIds: [edge.source, edge.target],
        edgeIds: [existingConnection.id, edge.id],
      });
    } else {
      seenConnections.set(connectionKey, edge);
    }

    if (targetHandle !== null) {
      issues.push({
        code: 'UNKNOWN_BRANCH_HANDLE',
        message: `Edge "${edge.id}" uses an unknown target handle.`,
        nodeIds: [edge.source, edge.target],
        edgeIds: [edge.id],
      });
    }

    if (sourceNode.type === 'condition') {
      if (!CONDITION_HANDLES.includes(sourceHandle)) {
        issues.push({
          code: 'UNKNOWN_BRANCH_HANDLE',
          message: `Condition edge "${edge.id}" must use the "true" or "false" branch handle.`,
          nodeIds: [sourceNode.id],
          edgeIds: [edge.id],
        });
      } else {
        const branchKey = `${sourceNode.id}:${sourceHandle}`;
        const existingEdge = conditionBranchUsage.get(branchKey);

        if (existingEdge) {
          issues.push({
            code: 'DUPLICATE_BRANCH',
            message: `Condition node "${sourceNode.id}" has more than one "${sourceHandle}" branch.`,
            nodeIds: [sourceNode.id],
            edgeIds: [existingEdge.id, edge.id],
          });
        } else {
          conditionBranchUsage.set(branchKey, edge);
        }
      }
    } else if (sourceHandle !== null) {
      issues.push({
        code: 'UNKNOWN_BRANCH_HANDLE',
        message: `Edge "${edge.id}" uses a branch handle on a non-condition node.`,
        nodeIds: [edge.source],
        edgeIds: [edge.id],
      });
    }
  }

  const cycles = findCycles(safeNodes, safeEdges);
  const cycleNodeIds = [];
  const cycleEdgeIds = [];

  for (const cycle of cycles) {
    issues.push({
      code: 'CYCLE_DETECTED',
      message: 'The workflow contains a loop. Remove the connection that closes the cycle.',
      nodeIds: cycle.nodeIds,
      edgeIds: cycle.edgeIds,
    });

    for (const id of cycle.nodeIds) {
      if (!cycleNodeIds.includes(id)) cycleNodeIds.push(id);
    }
    for (const id of cycle.edgeIds) {
      if (!cycleEdgeIds.includes(id)) cycleEdgeIds.push(id);
    }
  }

  return {
    valid: issues.length === 0,
    issues,
    cycleNodeIds,
    cycleEdgeIds,
  };
}

/**
 * Checks one new connection before it is added to the canvas. Returns
 * { valid: true } or { valid: false, code, message }.
 */
export function canConnect({
  nodes,
  edges,
  source,
  target,
  sourceHandle = null,
  targetHandle = null,
  limits = GRAPH_LIMITS,
}) {
  const safeNodes = Array.isArray(nodes) ? nodes : [];
  const safeEdges = Array.isArray(edges) ? edges : [];
  const safeSourceHandle = sourceHandle ?? null;
  const safeTargetHandle = targetHandle ?? null;
  const sourceNode = safeNodes.find((node) => node.id === source);
  const targetNode = safeNodes.find((node) => node.id === target);

  if (!sourceNode || !targetNode) {
    return {
      valid: false,
      code: 'INVALID_CONNECTION',
      message: 'Connect two existing nodes.',
    };
  }

  if (source === target) {
    return {
      valid: false,
      code: 'SELF_LOOP',
      message: 'A node cannot connect to itself.',
    };
  }

  if (sourceNode.type === 'end') {
    return {
      valid: false,
      code: 'INVALID_CONNECTION',
      message: 'End nodes cannot have outgoing connections.',
    };
  }

  if (targetNode.type === 'trigger') {
    return {
      valid: false,
      code: 'INVALID_CONNECTION',
      message: 'Trigger nodes cannot have incoming connections.',
    };
  }

  if (safeTargetHandle !== null) {
    return {
      valid: false,
      code: 'UNKNOWN_BRANCH_HANDLE',
      message: 'This target does not accept a branch handle.',
    };
  }

  if (sourceNode.type === 'condition') {
    if (!CONDITION_HANDLES.includes(safeSourceHandle)) {
      return {
        valid: false,
        code: 'INVALID_BRANCH_HANDLE',
        message: 'Condition branches must start from the True or False handle.',
      };
    }

    const branchTaken = safeEdges.some(
      (edge) => edge.source === source && (edge.sourceHandle ?? null) === safeSourceHandle,
    );

    if (branchTaken) {
      return {
        valid: false,
        code: 'DUPLICATE_BRANCH',
        message: `The ${safeSourceHandle} branch is already connected.`,
      };
    }
  } else if (safeSourceHandle !== null) {
    return {
      valid: false,
      code: 'INVALID_BRANCH_HANDLE',
      message: 'Only condition nodes can use branch handles.',
    };
  }

  const duplicateConnection = safeEdges.some(
    (edge) =>
      edge.source === source &&
      edge.target === target &&
      (edge.sourceHandle ?? null) === safeSourceHandle &&
      (edge.targetHandle ?? null) === safeTargetHandle,
  );

  if (duplicateConnection) {
    return {
      valid: false,
      code: 'DUPLICATE_EDGE',
      message: 'This connection already exists.',
    };
  }

  if (safeEdges.length + 1 > limits.maxEdges) {
    return {
      valid: false,
      code: 'TOO_MANY_EDGES',
      message: `A workflow can contain at most ${limits.maxEdges} edges.`,
    };
  }

  const simulatedEdge = {
    id: '__new_connection__',
    source,
    target,
    sourceHandle: safeSourceHandle,
    targetHandle: safeTargetHandle,
  };
  const cycles = findCycles(safeNodes, [...safeEdges, simulatedEdge]);

  if (cycles.some((cycle) => cycle.edgeIds.includes(simulatedEdge.id))) {
    return {
      valid: false,
      code: 'CYCLE_DETECTED',
      message: 'This connection would create a loop. Workflows cannot contain cycles.',
    };
  }

  return { valid: true };
}

const STRUCTURE_NODE_CHECKS = Object.freeze({
  trigger: (data) => TRIGGER_EVENTS.includes(data.triggerType) && readString(data.label).trim().length > 0,
  task: (data) => TASK_ACTIONS.includes(data.action) && readString(data.label).trim().length > 0,
  condition: (data) => readString(data.expression).trim().length > 0 && readString(data.label).trim().length > 0,
  end: (data) => readString(data.label).trim().length > 0,
});

/**
 * Publish-readiness checks from the architecture. Draft saves may be incomplete,
 * so these checks describe workflow entry and termination structure without
 * blocking a valid draft save.
 */
export function validateWorkflowStructure(nodes, edges) {
  const safeNodes = Array.isArray(nodes) ? nodes : [];
  const safeEdges = Array.isArray(edges) ? edges : [];
  const issues = [];
  const nodeIds = new Set(safeNodes.map((node) => node.id));
  const outgoing = new Map(safeNodes.map((node) => [node.id, []]));
  const incoming = new Map(safeNodes.map((node) => [node.id, []]));

  for (const edge of safeEdges) {
    if (nodeIds.has(edge.source) && nodeIds.has(edge.target)) {
      outgoing.get(edge.source).push(edge);
      incoming.get(edge.target).push(edge);
    }
  }

  for (const node of safeNodes) {
    if (!NODE_TYPES.includes(node.type)) {
      issues.push({
        code: 'UNSUPPORTED_NODE_TYPE',
        message: `Node "${node.id}" has unsupported type "${String(node.type)}".`,
        nodeIds: [node.id],
        edgeIds: [],
      });
      continue;
    }

    const data = node.data && typeof node.data === 'object' ? node.data : {};
    if (!STRUCTURE_NODE_CHECKS[node.type](data)) {
      issues.push({
        code: 'INVALID_NODE_CONFIGURATION',
        message: `Node "${node.id}" needs a complete configuration before publishing.`,
        nodeIds: [node.id],
        edgeIds: [],
      });
    }
  }

  const triggers = safeNodes.filter((node) => node.type === 'trigger');
  const ends = safeNodes.filter((node) => node.type === 'end');

  if (triggers.length !== 1) {
    issues.push({
      code: 'INVALID_TRIGGER_COUNT',
      message: 'A publishable workflow must have exactly one trigger node.',
      nodeIds: triggers.map((node) => node.id),
      edgeIds: [],
    });
  }

  if (ends.length === 0) {
    issues.push({
      code: 'END_NODE_REQUIRED',
      message: 'A publishable workflow must have at least one end node.',
      nodeIds: [],
      edgeIds: [],
    });
  }

  for (const node of safeNodes) {
    if (!NODE_TYPES.includes(node.type)) continue;
    const inEdges = incoming.get(node.id) ?? [];
    const outEdges = outgoing.get(node.id) ?? [];

    if (node.type === 'trigger') {
      if (inEdges.length > 0) {
        issues.push({
          code: 'TRIGGER_HAS_INCOMING',
          message: `Trigger node "${node.id}" cannot have incoming connections.`,
          nodeIds: [node.id],
          edgeIds: inEdges.map((edge) => edge.id),
        });
      }
      if (outEdges.length !== 1) {
        issues.push({
          code: 'INVALID_OUTGOING_COUNT',
          message: `Trigger node "${node.id}" must have exactly one outgoing connection.`,
          nodeIds: [node.id],
          edgeIds: outEdges.map((edge) => edge.id),
        });
      }
      continue;
    }

    if (node.type === 'task') {
      if (inEdges.length === 0) {
        issues.push({
          code: 'MISSING_INCOMING',
          message: `Task node "${node.id}" needs at least one incoming connection.`,
          nodeIds: [node.id],
          edgeIds: [],
        });
      }
      if (outEdges.length !== 1) {
        issues.push({
          code: 'INVALID_OUTGOING_COUNT',
          message: `Task node "${node.id}" must have exactly one outgoing connection.`,
          nodeIds: [node.id],
          edgeIds: outEdges.map((edge) => edge.id),
        });
      }
      continue;
    }

    if (node.type === 'condition') {
      if (inEdges.length === 0) {
        issues.push({
          code: 'MISSING_INCOMING',
          message: `Condition node "${node.id}" needs at least one incoming connection.`,
          nodeIds: [node.id],
          edgeIds: [],
        });
      }
      for (const branch of CONDITION_HANDLES) {
        const branchEdges = outEdges.filter((edge) => (edge.sourceHandle ?? null) === branch);
        if (branchEdges.length !== 1) {
          issues.push({
            code: 'INCOMPLETE_CONDITION_BRANCH',
            message: `Condition node "${node.id}" must have exactly one "${branch}" branch.`,
            nodeIds: [node.id],
            edgeIds: branchEdges.map((edge) => edge.id),
          });
        }
      }
      continue;
    }

    if (node.type === 'end') {
      if (inEdges.length === 0) {
        issues.push({
          code: 'MISSING_INCOMING',
          message: `End node "${node.id}" needs at least one incoming connection.`,
          nodeIds: [node.id],
          edgeIds: [],
        });
      }
      if (outEdges.length > 0) {
        issues.push({
          code: 'END_HAS_OUTGOING',
          message: `End node "${node.id}" cannot have outgoing connections.`,
          nodeIds: [node.id],
          edgeIds: outEdges.map((edge) => edge.id),
        });
      }
    }
  }

  if (triggers.length === 1) {
    const reachable = new Set([triggers[0].id]);
    const queue = [triggers[0].id];
    while (queue.length > 0) {
      const current = queue.shift();
      for (const edge of outgoing.get(current) ?? []) {
        if (!reachable.has(edge.target)) {
          reachable.add(edge.target);
          queue.push(edge.target);
        }
      }
    }
    for (const node of safeNodes) {
      if (!reachable.has(node.id)) {
        issues.push({
          code: 'UNREACHABLE_NODE',
          message: `Node "${node.id}" is not reachable from the trigger.`,
          nodeIds: [node.id],
          edgeIds: [],
        });
      }
    }
  }

  return { valid: issues.length === 0, issues };
}

function normalizeNodeDataForType(type, data) {
  const safeData = data && typeof data === 'object' ? data : {};
  const label = readString(safeData.label).trim();

  switch (type) {
    case 'trigger':
      return {
        label,
        triggerType: safeData.triggerType,
        config: readString(safeData.config),
      };
    case 'task':
      return {
        label,
        action: readString(safeData.action).trim(),
        config: readString(safeData.config),
      };
    case 'condition':
      return {
        label,
        expression: readString(safeData.expression).trim(),
      };
    case 'end':
      return {
        label,
        summary: readString(safeData.summary),
      };
    default:
      return { ...safeData };
  }
}

/**
 * Converts editor nodes and edges to the draft payload the API accepts.
 * Only known fields are sent.
 */
export function toDraftPayload(nodes, edges, viewport = null) {
  return {
    nodes: (Array.isArray(nodes) ? nodes : []).map((node) => ({
      id: node.id,
      type: node.type,
      position: {
        x: Number(node.position?.x ?? 0),
        y: Number(node.position?.y ?? 0),
      },
      data: normalizeNodeDataForType(node.type, node.data),
    })),
    edges: (Array.isArray(edges) ? edges : []).map((edge) => ({
      id: edge.id,
      source: edge.source,
      target: edge.target,
      sourceHandle: edge.sourceHandle ?? null,
      targetHandle: edge.targetHandle ?? null,
      label: edge.label ?? null,
    })),
    viewport: viewport
      ? {
          x: Number(viewport.x ?? 0),
          y: Number(viewport.y ?? 0),
          zoom: Number(viewport.zoom ?? 1),
        }
      : null,
  };
}
