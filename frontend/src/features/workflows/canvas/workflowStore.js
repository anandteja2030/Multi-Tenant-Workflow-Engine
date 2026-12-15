import { create } from 'zustand';
import { workflowApi } from '../../../services/workflowApi.js';
import { getApiErrorMessage } from '../../../services/apiClient.js';
import {
  GRAPH_LIMITS,
  NODE_TYPES,
  canConnect,
  createDefaultNodeData,
  toDraftPayload,
  validateWorkflowGraph,
} from '../validation/graphValidation.js';

const SLUG_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

// React Flow v13 passes a changeset object to onNodesChange / onEdgesChange.
function changeList(changes) {
  if (!changes) return [];
  if (typeof changes.toArray === 'function') return changes.toArray();
  return Array.isArray(changes) ? changes : [];
}

function applyChanges(changes, items) {
  if (changes && typeof changes.applyTo === 'function') {
    return changes.applyTo(items);
  }
  return items;
}

function createId(prefix, existingIds) {
  let id;
  do {
    id = `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
  } while (existingIds.has(id));
  return id;
}

function initialState() {
  return {
    workflowId: null,
    name: 'Untitled workflow',
    slug: '',
    draftRevision: null,
    nodes: [],
    edges: [],
    viewport: null,
    selectedNodeId: null,
    issues: [],
    validationState: 'idle',
    cycleNodeIds: [],
    cycleEdgeIds: [],
    message: null,
    isSaving: false,
    isDirty: false,
  };
}

export const useWorkflowStore = create((set, get) => {
  function refreshValidationIfActive() {
    if (get().validationState !== 'idle') {
      get().validate();
    }
  }

  return {
    ...initialState(),

    dismissMessage() {
      set({ message: null });
    },

    setMessage(type, text) {
      set({ message: { type, text } });
    },

    resetEditor() {
      set(initialState());
    },

    setWorkflowMeta(patch) {
      set((state) => ({
        ...state,
        name: patch.name ?? state.name,
        slug: patch.slug ?? state.slug,
        isDirty: state.isDirty || patch.name !== undefined || patch.slug !== undefined,
      }));
    },

    loadWorkflow(workflow) {
      const nodes = Array.isArray(workflow?.draft?.nodes) ? workflow.draft.nodes : [];
      const edges = Array.isArray(workflow?.draft?.edges) ? workflow.draft.edges : [];

      set({
        workflowId: workflow.id,
        name: workflow.name ?? 'Untitled workflow',
        slug: workflow.slug ?? '',
        draftRevision: workflow.draftRevision ?? 0,
        nodes: nodes.map((node) => ({
          ...node,
          data: { ...createDefaultNodeData(node.type), ...(node.data ?? {}) },
        })),
        edges: edges.map((edge) => ({
          ...edge,
          type: 'workflow',
          data: { branch: edge.sourceHandle ?? null },
        })),
        viewport: workflow?.draft?.viewport ?? null,
        selectedNodeId: null,
        issues: [],
        validationState: 'idle',
        cycleNodeIds: [],
        cycleEdgeIds: [],
        message: null,
        isSaving: false,
        isDirty: false,
      });
    },

    onNodesChange(changes) {
      const list = changeList(changes);
      if (list.length === 0) return;

      const current = get();
      const nodes = applyChanges(changes, current.nodes);
      const nodeIds = new Set(nodes.map((node) => node.id));
      const edges = current.edges.filter(
        (edge) => nodeIds.has(edge.source) && nodeIds.has(edge.target),
      );
      const selectedNodeId =
        current.selectedNodeId && nodeIds.has(current.selectedNodeId)
          ? current.selectedNodeId
          : null;
      const structuralChange = list.some(
        (change) => change.type === 'position' || change.type === 'remove' || change.type === 'add',
      );

      set({
        nodes,
        edges,
        selectedNodeId,
        isDirty: current.isDirty || structuralChange,
      });

      if (structuralChange) {
        refreshValidationIfActive();
      }
    },

    onEdgesChange(changes) {
      const list = changeList(changes);
      if (list.length === 0) return;

      const current = get();
      const edges = applyChanges(changes, current.edges);
      const structuralChange = list.some(
        (change) => change.type === 'remove' || change.type === 'add',
      );

      set({
        edges,
        isDirty: current.isDirty || structuralChange,
      });

      if (structuralChange) {
        refreshValidationIfActive();
      }
    },

    onConnect(connection) {
      const current = get();
      const sourceHandle = connection.sourceHandle ?? null;
      const targetHandle = connection.targetHandle ?? null;
      const result = canConnect({
        nodes: current.nodes,
        edges: current.edges,
        source: connection.source,
        target: connection.target,
        sourceHandle,
        targetHandle,
        limits: GRAPH_LIMITS,
      });

      if (!result.valid) {
        set({
          message: {
            type: 'error',
            text: `Connection blocked: ${result.message}`,
          },
        });
        return false;
      }

      const sourceNode = current.nodes.find((node) => node.id === connection.source);
      const branch = sourceNode?.type === 'condition' ? sourceHandle : null;
      const edge = {
        id: createId('edge', new Set(current.edges.map((item) => item.id))),
        source: connection.source,
        target: connection.target,
        sourceHandle: branch,
        targetHandle: null,
        type: 'workflow',
        label: branch === 'true' ? 'True' : branch === 'false' ? 'False' : null,
        data: { branch },
      };

      set({
        edges: [...current.edges, edge],
        isDirty: true,
        message: null,
      });
      refreshValidationIfActive();
      return true;
    },

    addNode(type, position) {
      if (!NODE_TYPES.includes(type)) {
        return null;
      }

      const current = get();

      if (current.nodes.length >= GRAPH_LIMITS.maxNodes) {
        set({
          message: {
            type: 'error',
            text: `Node limit reached. A workflow can contain at most ${GRAPH_LIMITS.maxNodes} nodes.`,
          },
        });
        return null;
      }

      const id = createId(type, new Set(current.nodes.map((node) => node.id)));
      const node = {
        id,
        type,
        position: {
          x: Math.round(position?.x ?? 0),
          y: Math.round(position?.y ?? 0),
        },
        data: createDefaultNodeData(type),
      };

      set({
        nodes: [...current.nodes, node],
        selectedNodeId: id,
        isDirty: true,
        message: null,
      });
      refreshValidationIfActive();
      return node;
    },

    selectNode(nodeId) {
      set({ selectedNodeId: nodeId ?? null });
    },

    updateNodeData(nodeId, patch) {
      const current = get();
      let found = false;

      const nodes = current.nodes.map((node) => {
        if (node.id !== nodeId) return node;
        found = true;
        return {
          ...node,
          data: { ...node.data, ...patch },
        };
      });

      if (!found) return;

      set({
        nodes,
        isDirty: true,
      });
      refreshValidationIfActive();
    },

    deleteNode(nodeId) {
      const current = get();
      const nodes = current.nodes.filter((node) => node.id !== nodeId);
      const edges = current.edges.filter(
        (edge) => edge.source !== nodeId && edge.target !== nodeId,
      );

      if (nodes.length === current.nodes.length) return;

      set({
        nodes,
        edges,
        selectedNodeId: current.selectedNodeId === nodeId ? null : current.selectedNodeId,
        isDirty: true,
      });
      refreshValidationIfActive();
    },

    setViewport(viewport) {
      if (!viewport) return;
      set({ viewport: { x: viewport.x, y: viewport.y, zoom: viewport.zoom } });
    },

    validate() {
      const { nodes, edges } = get();
      const result = validateWorkflowGraph(nodes, edges, GRAPH_LIMITS);

      set({
        issues: result.issues,
        validationState: result.valid ? 'valid' : 'invalid',
        cycleNodeIds: result.cycleNodeIds,
        cycleEdgeIds: result.cycleEdgeIds,
      });

      return result;
    },

    async saveDraft() {
      const current = get();

      if (current.isSaving) return false;

      const validation = get().validate();

      if (!validation.valid) {
        set({
          message: {
            type: 'error',
            text: `Fix ${validation.issues.length} validation issue${
              validation.issues.length === 1 ? '' : 's'
            } before saving.`,
          },
        });
        return false;
      }

      const name = current.name.trim();
      const slug = current.slug.trim().toLowerCase();

      if (!name) {
        set({ message: { type: 'error', text: 'Workflow name is required.' } });
        return false;
      }

      if (!current.workflowId) {
        if (slug.length < 2 || slug.length > 80 || !SLUG_PATTERN.test(slug)) {
          set({
            message: {
              type: 'error',
              text: 'Workflow slug must be 2 to 80 lowercase letters, numbers, or single hyphens.',
            },
          });
          return false;
        }
      }

      const draft = toDraftPayload(current.nodes, current.edges, current.viewport);

      set({ isSaving: true, message: null });

      try {
        if (!current.workflowId) {
          const response = await workflowApi.createWorkflow({ name, slug, draft });
          const workflow = response.data;

          set({
            workflowId: workflow.id,
            name: workflow.name,
            slug: workflow.slug,
            draftRevision: workflow.draftRevision,
            isDirty: false,
            isSaving: false,
            message: { type: 'success', text: 'Draft created.' },
          });
        } else {
          const response = await workflowApi.saveDraft(current.workflowId, {
            draft,
            draftRevision: current.draftRevision,
          });
          const workflow = response.data;

          set({
            draftRevision: workflow.draftRevision,
            isDirty: false,
            isSaving: false,
            message: { type: 'success', text: 'Draft saved.' },
          });
        }

        return true;
      } catch (error) {
        set({
          isSaving: false,
          message: {
            type: 'error',
            text: `Could not save draft: ${getApiErrorMessage(error)}`,
          },
        });
        return false;
      }
    },
  };
});
