import {
  GRAPH_LIMITS,
  NODE_TYPES,
  toDraftPayload,
  validateWorkflowGraph,
} from './graphValidation.js';

export const WORKFLOW_EXPORT_FORMAT = 'workflow-draft';
export const WORKFLOW_EXPORT_VERSION = 1;

const SLUG_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

const NODE_KEYS = new Set(['id', 'type', 'position', 'data']);
const EDGE_KEYS = new Set(['id', 'source', 'target', 'sourceHandle', 'targetHandle', 'label']);
const DATA_KEYS = Object.freeze({
  trigger: new Set(['label', 'triggerType', 'config']),
  task: new Set(['label', 'action', 'config']),
  condition: new Set(['label', 'expression']),
  end: new Set(['label', 'summary']),
});
const ENVELOPE_KEYS = new Set([
  'format',
  'version',
  'exportedAt',
  'name',
  'slug',
  'draft',
]);

function isPlainObject(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function importError(code, message, field) {
  return {
    code,
    message,
    nodeIds: [],
    edgeIds: [],
    ...(field ? { field } : {}),
  };
}

function checkKeys(object, allowedKeys, label, issues, code = 'INVALID_IMPORT') {
  for (const key of Object.keys(object)) {
    if (!allowedKeys.has(key)) {
      issues.push(importError(code, `${label} has an unknown field "${key}".`, key));
    }
  }
}

function validateShape(draft, limits) {
  const issues = [];

  if (!isPlainObject(draft)) {
    issues.push(importError('INVALID_IMPORT', 'The workflow JSON must contain a draft object.'));
    return issues;
  }

  checkKeys(draft, new Set(['nodes', 'edges', 'viewport']), 'draft', issues);

  if (!Array.isArray(draft.nodes)) {
    issues.push(importError('INVALID_IMPORT', 'draft.nodes must be an array.', 'nodes'));
    return issues;
  }
  if (!Array.isArray(draft.edges)) {
    issues.push(importError('INVALID_IMPORT', 'draft.edges must be an array.', 'edges'));
    return issues;
  }
  if (draft.nodes.length > limits.maxNodes) {
    issues.push(importError('TOO_MANY_NODES', `A workflow can contain at most ${limits.maxNodes} nodes.`));
  }
  if (draft.edges.length > limits.maxEdges) {
    issues.push(importError('TOO_MANY_EDGES', `A workflow can contain at most ${limits.maxEdges} edges.`));
  }

  draft.nodes.forEach((node, index) => {
    if (!isPlainObject(node)) {
      issues.push(importError('INVALID_IMPORT', `nodes[${index}] must be an object.`, `nodes.${index}`));
      return;
    }
    checkKeys(node, NODE_KEYS, `nodes[${index}]`, issues);
    if (typeof node.id !== 'string' || node.id.trim() === '' || node.id.length > 100) {
      issues.push(importError('INVALID_IMPORT', `nodes[${index}] needs a valid id.`, `nodes.${index}.id`));
    }
    if (typeof node.type !== 'string' || !NODE_TYPES.includes(node.type)) {
      issues.push(
        importError('UNSUPPORTED_NODE_TYPE', `nodes[${index}] has an unsupported type.`, `nodes.${index}.type`),
      );
      return;
    }
    if (
      !isPlainObject(node.position) ||
      !Number.isFinite(node.position.x) ||
      !Number.isFinite(node.position.y) ||
      Object.keys(node.position).some((key) => key !== 'x' && key !== 'y')
    ) {
      issues.push(
        importError('INVALID_IMPORT', `nodes[${index}].position needs finite x and y values.`, `nodes.${index}.position`),
      );
    }
    if (!isPlainObject(node.data)) {
      issues.push(importError('INVALID_IMPORT', `nodes[${index}].data must be an object.`, `nodes.${index}.data`));
      return;
    }
    checkKeys(node.data, DATA_KEYS[node.type], `nodes[${index}].data`, issues);
  });

  draft.edges.forEach((edge, index) => {
    if (!isPlainObject(edge)) {
      issues.push(importError('INVALID_IMPORT', `edges[${index}] must be an object.`, `edges.${index}`));
      return;
    }
    checkKeys(edge, EDGE_KEYS, `edges[${index}]`, issues);
    for (const field of ['id', 'source', 'target']) {
      if (typeof edge[field] !== 'string' || edge[field].trim() === '' || edge[field].length > 100) {
        issues.push(
          importError('INVALID_IMPORT', `edges[${index}].${field} must be a non-empty string.`, `edges.${index}.${field}`),
        );
      }
    }
    for (const field of ['sourceHandle', 'targetHandle', 'label']) {
      if (edge[field] !== undefined && edge[field] !== null && typeof edge[field] !== 'string') {
        issues.push(
          importError('INVALID_IMPORT', `edges[${index}].${field} must be a string or null.`, `edges.${index}.${field}`),
        );
      }
    }
    if (typeof edge.label === 'string' && edge.label.length > 120) {
      issues.push(importError('INVALID_IMPORT', `edges[${index}].label is too long.`, `edges[${index}].label`));
    }
  });

  if (draft.viewport !== undefined && draft.viewport !== null) {
    if (
      !isPlainObject(draft.viewport) ||
      !Number.isFinite(draft.viewport.x) ||
      !Number.isFinite(draft.viewport.y) ||
      !Number.isFinite(draft.viewport.zoom) ||
      draft.viewport.zoom <= 0 ||
      Object.keys(draft.viewport).some((key) => !['x', 'y', 'zoom'].includes(key))
    ) {
      issues.push(
        importError('INVALID_IMPORT', 'draft.viewport needs finite x, y, and a positive zoom.', 'viewport'),
      );
    }
  }

  return issues;
}

/**
 * Builds the JSON document exported from the editor. It contains only known
 * node and edge fields, plus the workflow metadata.
 */
export function buildWorkflowExport({ name, slug, nodes, edges, viewport = null }) {
  return {
    format: WORKFLOW_EXPORT_FORMAT,
    version: WORKFLOW_EXPORT_VERSION,
    exportedAt: new Date().toISOString(),
    name: typeof name === 'string' ? name : '',
    slug: typeof slug === 'string' ? slug : '',
    draft: toDraftPayload(nodes, edges, viewport),
  };
}

/**
 * Parses and fully validates imported workflow JSON. Accepts the export
 * envelope or a bare draft { nodes, edges, viewport }. Unknown fields, invalid
 * shapes, bad node data, duplicate edges, cycles, and limits are rejected.
 */
export function parseWorkflowImport(input, limits = GRAPH_LIMITS) {
  let raw = input;

  if (typeof input === 'string') {
    try {
      raw = JSON.parse(input);
    } catch {
      return {
        valid: false,
        issues: [importError('INVALID_JSON', 'The selected file is not valid JSON.')],
        name: null,
        slug: null,
        draft: null,
      };
    }
  }

  if (!isPlainObject(raw)) {
    return {
      valid: false,
      issues: [importError('INVALID_IMPORT', 'The workflow JSON must be an object.')],
      name: null,
      slug: null,
      draft: null,
    };
  }

  const issues = [];
  const isEnvelope = Object.prototype.hasOwnProperty.call(raw, 'format');
  let draftCandidate = raw;
  let importedName = null;
  let importedSlug = null;

  if (isEnvelope) {
    checkKeys(raw, ENVELOPE_KEYS, 'workflow export', issues);
    if (raw.format !== WORKFLOW_EXPORT_FORMAT || raw.version !== WORKFLOW_EXPORT_VERSION) {
      issues.push(
        importError(
          'UNSUPPORTED_FORMAT',
          `Only ${WORKFLOW_EXPORT_FORMAT} version ${WORKFLOW_EXPORT_VERSION} files are supported.`,
          'format',
        ),
      );
    }
    if (raw.name !== undefined) {
      if (typeof raw.name !== 'string' || raw.name.trim().length === 0 || raw.name.length > 120) {
        issues.push(importError('INVALID_IMPORT', 'The workflow name must be 1 to 120 characters.', 'name'));
      } else {
        importedName = raw.name.trim();
      }
    }
    if (raw.slug !== undefined && raw.slug !== null) {
      if (typeof raw.slug !== 'string') {
        issues.push(importError('INVALID_IMPORT', 'The workflow slug must be a string.', 'slug'));
      } else {
        const slug = raw.slug.trim().toLowerCase();
        if (slug.length > 80 || (slug.length > 0 && (slug.length < 2 || !SLUG_PATTERN.test(slug)))) {
          issues.push(
            importError(
              'INVALID_IMPORT',
              'The workflow slug must be empty or 2 to 80 lowercase letters, numbers, or single hyphens.',
              'slug',
            ),
          );
        } else {
          importedSlug = slug;
        }
      }
    }
    draftCandidate = raw.draft;
  }

  const shapeIssues = validateShape(draftCandidate, limits);
  issues.push(...shapeIssues);

  if (issues.length > 0) {
    return { valid: false, issues, name: importedName, slug: importedSlug, draft: null };
  }

  const graph = validateWorkflowGraph(draftCandidate.nodes, draftCandidate.edges, limits);
  if (!graph.valid) {
    return { valid: false, issues: graph.issues, name: importedName, slug: importedSlug, draft: null };
  }

  return {
    valid: true,
    issues: [],
    name: importedName,
    slug: importedSlug,
    draft: toDraftPayload(draftCandidate.nodes, draftCandidate.edges, draftCandidate.viewport ?? null),
  };
}

/**
 * Browser helper that triggers a JSON download. Kept here so export payload
 * creation stays testable in Node without a DOM.
 */
export function downloadWorkflowJson(payload, filename = 'workflow-draft.json') {
  if (typeof document === 'undefined' || typeof URL === 'undefined') {
    return false;
  }

  const blob = new Blob([`${JSON.stringify(payload, null, 2)}\n`], {
    type: 'application/json',
  });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
  return true;
}
