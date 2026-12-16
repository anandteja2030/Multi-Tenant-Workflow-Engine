const COLUMN_GAP = 280;
const ROW_GAP = 150;
const START_X = 60;
const START_Y = 80;

/**
 * Deterministic left-to-right auto-layout. Roots sit in the first column, then
 * each connected node moves one column right per level. Disconnected or cyclic
 * nodes still get a finite position so layout never loses a node.
 */
export function autoLayoutNodes(nodes, edges) {
  const safeNodes = Array.isArray(nodes) ? nodes : [];
  const safeEdges = Array.isArray(edges) ? edges : [];

  if (safeNodes.length === 0) {
    return [];
  }

  const indexById = new Map(safeNodes.map((node, index) => [node.id, index]));
  const outgoing = new Map(safeNodes.map((node) => [node.id, []]));
  const incomingCount = new Map(safeNodes.map((node) => [node.id, 0]));

  for (const edge of safeEdges) {
    if (!indexById.has(edge.source) || !indexById.has(edge.target)) continue;
    outgoing.get(edge.source).push(edge.target);
    incomingCount.set(edge.target, (incomingCount.get(edge.target) ?? 0) + 1);
  }

  const levels = new Map();
  const queue = [];

  for (const node of safeNodes) {
    if ((incomingCount.get(node.id) ?? 0) === 0) {
      levels.set(node.id, 0);
      queue.push(node.id);
    }
  }

  // If every node has an incoming edge (a cycle), start from the first node.
  if (queue.length === 0) {
    levels.set(safeNodes[0].id, 0);
    queue.push(safeNodes[0].id);
  }

  while (queue.length > 0) {
    const current = queue.shift();
    const currentLevel = levels.get(current) ?? 0;

    for (const target of outgoing.get(current) ?? []) {
      if (!levels.has(target)) {
        levels.set(target, currentLevel + 1);
        queue.push(target);
      }
    }
  }

  // Place any still-unvisited nodes (for example separate cycles) on level 0.
  for (const node of safeNodes) {
    if (!levels.has(node.id)) {
      levels.set(node.id, 0);
      const componentQueue = [node.id];
      while (componentQueue.length > 0) {
        const current = componentQueue.shift();
        for (const target of outgoing.get(current) ?? []) {
          if (!levels.has(target)) {
            levels.set(target, (levels.get(current) ?? 0) + 1);
            componentQueue.push(target);
          }
        }
      }
    }
  }

  const levelGroups = new Map();
  for (const node of safeNodes) {
    const level = levels.get(node.id) ?? 0;
    if (!levelGroups.has(level)) levelGroups.set(level, []);
    levelGroups.get(level).push(node.id);
  }

  const positions = new Map();
  for (const [level, ids] of levelGroups) {
    ids.forEach((id, row) => {
      positions.set(id, {
        x: START_X + level * COLUMN_GAP,
        y: START_Y + row * ROW_GAP,
      });
    });
  }

  return safeNodes.map((node) => ({
    ...node,
    position: { ...(positions.get(node.id) ?? { x: START_X, y: START_Y }) },
  }));
}
