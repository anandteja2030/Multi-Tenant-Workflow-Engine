export const DEFAULT_GRAPH_LIMITS = Object.freeze({
  maxNodes: 100,
  maxEdges: 250,
  maxLabelLength: 120,
  maxConfigLength: 1000,
});

export const NODE_TYPES = Object.freeze(['trigger', 'task', 'condition', 'end']);

export const CONDITION_HANDLES = Object.freeze(['true', 'false']);

export const TRIGGER_EVENTS = Object.freeze(['manual', 'webhook', 'schedule']);

export const TASK_ACTIONS = Object.freeze([
  'http_request',
  'send_email',
  'transform_data',
  'delay',
]);

export function resolveGraphLimits(overrides = {}) {
  const limits = {
    ...DEFAULT_GRAPH_LIMITS,
    ...overrides,
  };

  for (const key of ['maxNodes', 'maxEdges', 'maxLabelLength', 'maxConfigLength']) {
    if (!Number.isInteger(limits[key]) || limits[key] < 1) {
      throw new TypeError(`Graph limit ${key} must be a positive integer.`);
    }
  }

  return Object.freeze(limits);
}
