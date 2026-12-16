import { z } from 'zod';
import {
  CONDITION_HANDLES,
  DEFAULT_GRAPH_LIMITS,
  NODE_TYPES,
  TASK_ACTIONS,
  TRIGGER_EVENTS,
  resolveGraphLimits,
} from './graph.constants.js';

const positionSchema = z
  .object({
    x: z.number().finite('Node x position must be a finite number.'),
    y: z.number().finite('Node y position must be a finite number.'),
  })
  .strict();

const basicNodeSchema = z
  .object({
    id: z.string().trim().min(1, 'Node id is required.').max(100, 'Node id is too long.'),
    type: z.string().trim().min(1, 'Node type is required.'),
    position: positionSchema.default({ x: 0, y: 0 }),
    data: z.unknown().optional(),
  })
  .strict();

const basicEdgeSchema = z
  .object({
    id: z.string().trim().min(1, 'Edge id is required.').max(100, 'Edge id is too long.'),
    source: z.string().trim().min(1, 'Edge source is required.').max(100, 'Edge source is too long.'),
    target: z.string().trim().min(1, 'Edge target is required.').max(100, 'Edge target is too long.'),
    sourceHandle: z.string().max(100, 'Edge source handle is too long.').nullable().optional(),
    targetHandle: z.string().max(100, 'Edge target handle is too long.').nullable().optional(),
    label: z.string().max(120, 'Edge label must be at most 120 characters.').nullable().optional(),
  })
  .strict();

const viewportSchema = z
  .object({
    x: z.number().finite('Viewport x must be a finite number.'),
    y: z.number().finite('Viewport y must be a finite number.'),
    zoom: z.number().finite('Viewport zoom must be a finite number.').positive('Viewport zoom must be positive.'),
  })
  .strict();

const draftShapeSchema = z
  .object({
    nodes: z.array(basicNodeSchema),
    edges: z.array(basicEdgeSchema),
    viewport: viewportSchema.nullable().optional(),
  })
  .strict();

const labelSchema = z
  .string()
  .trim()
  .min(1, 'Label is required.')
  .max(DEFAULT_GRAPH_LIMITS.maxLabelLength, 'Label must be at most 120 characters.');

const optionalConfigSchema = z
  .string()
  .max(DEFAULT_GRAPH_LIMITS.maxConfigLength, 'Configuration must be at most 1000 characters.')
  .default('');

const nodeDataSchemas = Object.freeze({
  trigger: z
    .object({
      label: labelSchema,
      triggerType: z.enum(TRIGGER_EVENTS, {
        message: 'Trigger event must be manual, webhook, or schedule.',
      }),
      config: optionalConfigSchema,
    })
    .strict(),
  task: z
    .object({
      label: labelSchema,
      action: z.enum(TASK_ACTIONS, {
        message: 'Task action must be http_request, send_email, transform_data, or delay.',
      }),
      config: optionalConfigSchema,
    })
    .strict(),
  condition: z
    .object({
      label: labelSchema,
      expression: z
        .string()
        .trim()
        .min(1, 'Condition expression is required.')
        .max(DEFAULT_GRAPH_LIMITS.maxConfigLength, 'Condition expression must be at most 1000 characters.'),
    })
    .strict(),
  end: z
    .object({
      label: labelSchema,
      summary: z
        .string()
        .max(DEFAULT_GRAPH_LIMITS.maxConfigLength, 'Summary must be at most 1000 characters.')
        .default(''),
    })
    .strict(),
});

function toFieldIssues(zodError) {
  return zodError.issues.map((issue) => ({
    code: 'INVALID_REQUEST',
    message: issue.message,
    field: issue.path.length > 0 ? issue.path.join('.') : undefined,
    nodeIds: [],
    edgeIds: [],
  }));
}

/**
 * Finds every directed cycle with depth-first search and three node states
 * (unvisited, visiting, visited). A back edge to a visiting node proves a
 * cycle. The active recursion path gives the exact cycle nodes and edges.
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
      const nextNodeId = nodeStack[index + 1];
      cycleEdgeIds.push(incomingEdges.get(nextNodeId).id);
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
      const targetId = edge.target;
      const targetState = state.get(targetId);

      if (targetState === UNVISITED) {
        incomingEdges.set(targetId, edge);
        visit(targetId);
      } else if (targetState === VISITING) {
        recordCycle(targetId, edge);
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
 * Validates and normalizes a workflow draft. The result always uses the issue
 * shape from the architecture document. Unknown fields are rejected, and only
 * known typed node fields are returned in `normalized`.
 */
export function validateDraftGraph(input, limitOverrides = {}) {
  const limits = resolveGraphLimits(limitOverrides);
  const issues = [];

  if (input === null || typeof input !== 'object' || Array.isArray(input)) {
    return {
      valid: false,
      issues: [
        {
          code: 'INVALID_REQUEST',
          message: 'Draft must be an object with nodes, edges, and an optional viewport.',
          nodeIds: [],
          edgeIds: [],
        },
      ],
      normalized: null,
    };
  }

  const shapeResult = draftShapeSchema.safeParse(input);

  if (!shapeResult.success) {
    return {
      valid: false,
      issues: toFieldIssues(shapeResult.error),
      normalized: null,
    };
  }

  const parsed = shapeResult.data;
  const nodes = parsed.nodes.map((node) => ({
    id: node.id,
    type: node.type,
    position: node.position,
    data: node.data,
  }));
  const edges = parsed.edges.map((edge) => ({
    id: edge.id,
    source: edge.source,
    target: edge.target,
    sourceHandle: edge.sourceHandle ?? null,
    targetHandle: edge.targetHandle ?? null,
    label: edge.label ?? null,
  }));
  const viewport = parsed.viewport ?? null;

  if (nodes.length > limits.maxNodes) {
    issues.push({
      code: 'TOO_MANY_NODES',
      message: `A workflow can contain at most ${limits.maxNodes} nodes.`,
      nodeIds: [],
      edgeIds: [],
    });
  }

  if (edges.length > limits.maxEdges) {
    issues.push({
      code: 'TOO_MANY_EDGES',
      message: `A workflow can contain at most ${limits.maxEdges} edges.`,
      nodeIds: [],
      edgeIds: [],
    });
  }

  const nodeIds = new Set();
  const duplicateNodeIds = new Set();

  for (const node of nodes) {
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

  for (const edge of edges) {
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
  const normalizedNodes = [];
  const invalidNodeIds = new Set();

  for (const node of nodes) {
    if (!NODE_TYPES.includes(node.type)) {
      issues.push({
        code: 'UNSUPPORTED_NODE_TYPE',
        message: `Node "${node.id}" has unsupported type "${node.type}".`,
        nodeIds: [node.id],
        edgeIds: [],
      });
      invalidNodeIds.add(node.id);
      normalizedNodes.push({
        id: node.id,
        type: node.type,
        position: node.position,
        data: {},
      });
      nodeById.set(node.id, { ...node, data: {} });
      continue;
    }

    const dataResult = nodeDataSchemas[node.type].safeParse(node.data ?? {});

    if (!dataResult.success) {
      invalidNodeIds.add(node.id);
      for (const issue of dataResult.error.issues) {
        const field = issue.path.length > 0 ? issue.path.join('.') : 'data';
        issues.push({
          code: 'INVALID_NODE_CONFIGURATION',
          message: `Node "${node.id}" has an invalid configuration: ${issue.message}`,
          field,
          nodeIds: [node.id],
          edgeIds: [],
        });
      }
      normalizedNodes.push({
        id: node.id,
        type: node.type,
        position: node.position,
        data: {},
      });
      nodeById.set(node.id, { ...node, data: {} });
      continue;
    }

    const normalizedNode = {
      id: node.id,
      type: node.type,
      position: node.position,
      data: dataResult.data,
    };
    normalizedNodes.push(normalizedNode);
    nodeById.set(node.id, normalizedNode);
  }

  const conditionBranchUsage = new Map();
  const seenConnections = new Map();

  for (const edge of edges) {
    const sourceNode = nodeById.get(edge.source);
    const targetNode = nodeById.get(edge.target);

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

    const connectionKey = `${edge.source}|${edge.target}|${edge.sourceHandle ?? ''}|${edge.targetHandle ?? ''}`;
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

    if (edge.targetHandle !== null) {
      issues.push({
        code: 'UNKNOWN_BRANCH_HANDLE',
        message: `Edge "${edge.id}" uses an unknown target handle.`,
        nodeIds: [edge.source, edge.target],
        edgeIds: [edge.id],
      });
    }

    if (sourceNode.type === 'condition') {
      if (!CONDITION_HANDLES.includes(edge.sourceHandle)) {
        issues.push({
          code: 'UNKNOWN_BRANCH_HANDLE',
          message: `Condition edge "${edge.id}" must use the "true" or "false" branch handle.`,
          nodeIds: [sourceNode.id],
          edgeIds: [edge.id],
        });
      } else {
        const branchKey = `${sourceNode.id}:${edge.sourceHandle}`;
        const existingEdge = conditionBranchUsage.get(branchKey);

        if (existingEdge) {
          issues.push({
            code: 'DUPLICATE_BRANCH',
            message: `Condition node "${sourceNode.id}" has more than one "${edge.sourceHandle}" branch.`,
            nodeIds: [sourceNode.id],
            edgeIds: [existingEdge.id, edge.id],
          });
        } else {
          conditionBranchUsage.set(branchKey, edge);
        }
      }
    } else if (edge.sourceHandle !== null) {
      issues.push({
        code: 'UNKNOWN_BRANCH_HANDLE',
        message: `Edge "${edge.id}" uses a branch handle on a non-condition node.`,
        nodeIds: [edge.source],
        edgeIds: [edge.id],
      });
    }
  }

  for (const cycle of findCycles(normalizedNodes, edges)) {
    issues.push({
      code: 'CYCLE_DETECTED',
      message: 'The workflow contains a loop. Remove the connection that closes the cycle.',
      nodeIds: cycle.nodeIds,
      edgeIds: cycle.edgeIds,
    });
  }

  return {
    valid: issues.length === 0,
    issues,
    normalized: {
      nodes: normalizedNodes,
      edges,
      viewport,
    },
  };
}

/**
 * Publish-readiness checks from the architecture. Draft saves may be incomplete,
 * so these checks describe whether the workflow has one valid entry point and
 * a complete termination structure. They do not block saving a valid draft.
 */
export function validateWorkflowStructure(inputNodes, inputEdges) {
  const nodes = Array.isArray(inputNodes) ? inputNodes : [];
  const edges = Array.isArray(inputEdges) ? inputEdges : [];
  const issues = [];
  const nodeIds = new Set(nodes.map((node) => node.id));
  const outgoing = new Map(nodes.map((node) => [node.id, []]));
  const incoming = new Map(nodes.map((node) => [node.id, []]));

  for (const edge of edges) {
    if (nodeIds.has(edge.source) && nodeIds.has(edge.target)) {
      outgoing.get(edge.source).push(edge);
      incoming.get(edge.target).push(edge);
    }
  }

  for (const node of nodes) {
    if (!NODE_TYPES.includes(node.type)) {
      issues.push({
        code: 'UNSUPPORTED_NODE_TYPE',
        message: `Node "${node.id}" has unsupported type "${node.type}".`,
        nodeIds: [node.id],
        edgeIds: [],
      });
      continue;
    }

    const dataResult = nodeDataSchemas[node.type].safeParse(node.data ?? {});
    if (!dataResult.success) {
      issues.push({
        code: 'INVALID_NODE_CONFIGURATION',
        message: `Node "${node.id}" needs a complete configuration before publishing.`,
        nodeIds: [node.id],
        edgeIds: [],
      });
    }
  }

  const triggers = nodes.filter((node) => node.type === 'trigger');
  const ends = nodes.filter((node) => node.type === 'end');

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

  for (const node of nodes) {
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
        const branchEdges = outEdges.filter(
          (edge) => (edge.sourceHandle ?? null) === branch,
        );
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

    for (const node of nodes) {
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
