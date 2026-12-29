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
  validateWorkflowStructure,
} from '../validation/graphValidation.js';
import { autoLayoutNodes } from '../validation/layout.js';

const SLUG_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const HISTORY_LIMIT = 50;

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

function cloneGraph(nodes, edges) {
  return {
    nodes: nodes.map((node) => ({
      ...node,
      position: { ...node.position },
      data: { ...node.data },
    })),
    edges: edges.map((edge) => ({
      ...edge,
      data: edge.data ? { ...edge.data } : edge.data,
    })),
  };
}

function historyPatch(state) {
  const snapshot = cloneGraph(state.nodes, state.edges);
  return {
    past: [...state.past.slice(-(HISTORY_LIMIT - 1)), snapshot],
    future: [],
  };
}

function initialState() {
  return {
    workflowId: null,
    name: 'Untitled workflow',
    slug: '',
    draftRevision: null,
    latestVersion: null,
    hasWebhookToken: false,
    isPublishing: false,
    isDeleting: false,
    nodes: [],
    edges: [],
    viewport: null,
    selectedNodeId: null,
    selectedEdgeId: null,
    issues: [],
    structureIssues: [],
    validationState: 'idle',
    cycleNodeIds: [],
    cycleEdgeIds: [],
    message: null,
    isSaving: false,
    isLoading: false,
    isPublishing: false,
    isDeleting: false,
    isDirty: false,
    isConflict: false,
    past: [],
    future: [],
  };
}

function hydrateNodes(nodes) {
  return (Array.isArray(nodes) ? nodes : []).map((node) => ({
    ...node,
    selected: false,
    data: { ...createDefaultNodeData(node.type), ...(node.data ?? {}) },
  }));
}

function hydrateEdges(edges) {
  return (Array.isArray(edges) ? edges : []).map((edge) => ({
    ...edge,
    type: 'workflow',
    selected: false,
    data: { branch: edge.sourceHandle ?? null },
  }));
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

    setLoading(isLoading) {
      set({ isLoading: Boolean(isLoading) });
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
      set({
        workflowId: workflow.id,
        name: workflow.name ?? 'Untitled workflow',
        slug: workflow.slug ?? '',
        draftRevision: workflow.draftRevision ?? 0,
        latestVersion: workflow.latestVersion ?? null,
        hasWebhookToken: Boolean(workflow.hasWebhookToken),
        nodes: hydrateNodes(workflow?.draft?.nodes),
        edges: hydrateEdges(workflow?.draft?.edges),
        viewport: workflow?.draft?.viewport ?? null,
        selectedNodeId: null,
        selectedEdgeId: null,
        issues: [],
        structureIssues: [],
        validationState: 'idle',
        cycleNodeIds: [],
        cycleEdgeIds: [],
        message: null,
        isSaving: false,
        isLoading: false,
        isDirty: false,
        isConflict: false,
        past: [],
        future: [],
      });
    },

    async reloadWorkflow() {
      const { workflowId } = get();
      if (!workflowId) return false;

      set({ isLoading: true, message: null });

      try {
        const response = await workflowApi.getWorkflow(workflowId);
        get().loadWorkflow(response.data);
        set({ message: { type: 'success', text: 'Loaded the latest saved draft.' } });
        return true;
      } catch (error) {
        set({
          isLoading: false,
          message: {
            type: 'error',
            text: `Could not reload workflow: ${getApiErrorMessage(error)}`,
          },
        });
        return false;
      }
    },

    beginHistorySnapshot() {
      const current = get();
      set(historyPatch(current));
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
      const structuralChange = list.some(
        (change) => change.type === 'position' || change.type === 'remove' || change.type === 'add',
      );
      // Drag movement is captured once on drag start; other structural changes
      // record their own undo snapshot.
      const needsSnapshot = list.some(
        (change) => change.type === 'remove' || change.type === 'add',
      );

      let selectedNodeId =
        current.selectedNodeId && nodeIds.has(current.selectedNodeId)
          ? current.selectedNodeId
          : null;
      let selectedEdgeId = current.selectedEdgeId;

      for (const change of list) {
        if (change.type === 'select') {
          if (change.selected) {
            selectedNodeId = change.id;
            selectedEdgeId = null;
          } else if (selectedNodeId === change.id) {
            selectedNodeId = null;
          }
        }
      }

      if (selectedEdgeId && !edges.some((edge) => edge.id === selectedEdgeId)) {
        selectedEdgeId = null;
      }

      set({
        ...(needsSnapshot ? historyPatch(current) : {}),
        nodes,
        edges,
        selectedNodeId,
        selectedEdgeId,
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
      let selectedEdgeId = current.selectedEdgeId;
      let selectedNodeId = current.selectedNodeId;

      for (const change of list) {
        if (change.type === 'select') {
          if (change.selected) {
            selectedEdgeId = change.id;
            selectedNodeId = null;
          } else if (selectedEdgeId === change.id) {
            selectedEdgeId = null;
          }
        }
      }

      if (selectedEdgeId && !edges.some((edge) => edge.id === selectedEdgeId)) {
        selectedEdgeId = null;
      }

      set({
        ...(structuralChange ? historyPatch(current) : {}),
        edges,
        selectedNodeId,
        selectedEdgeId,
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
        selected: false,
        data: { branch },
      };

      set({
        ...historyPatch(current),
        edges: [...current.edges, edge],
        isDirty: true,
        isConflict: current.isConflict,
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
        selected: true,
        data: createDefaultNodeData(type),
      };

      set({
        ...historyPatch(current),
        nodes: [
          ...current.nodes.map((item) => (item.selected ? { ...item, selected: false } : item)),
          node,
        ],
        selectedNodeId: id,
        selectedEdgeId: null,
        isDirty: true,
        isConflict: current.isConflict,
        message: null,
      });
      refreshValidationIfActive();
      return node;
    },

    selectNode(nodeId) {
      const id = nodeId ?? null;
      set((state) => ({
        selectedNodeId: id,
        selectedEdgeId: null,
        nodes: state.nodes.map((node) => ({ ...node, selected: id !== null && node.id === id })),
        edges: state.edges.map((edge) => ({ ...edge, selected: false })),
      }));
    },

    selectEdge(edgeId) {
      const id = edgeId ?? null;
      set((state) => ({
        selectedEdgeId: id,
        selectedNodeId: null,
        nodes: state.nodes.map((node) => ({ ...node, selected: false })),
        edges: state.edges.map((edge) => ({ ...edge, selected: id !== null && edge.id === id })),
      }));
    },

    clearSelection() {
      set((state) => ({
        selectedNodeId: null,
        selectedEdgeId: null,
        nodes: state.nodes.map((node) => ({ ...node, selected: false })),
        edges: state.edges.map((edge) => ({ ...edge, selected: false })),
      }));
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
        ...historyPatch(current),
        nodes,
        isDirty: true,
        isConflict: current.isConflict,
      });
      refreshValidationIfActive();
    },

    deleteNode(nodeId) {
      const current = get();
      const nodes = current.nodes.filter((node) => node.id !== nodeId);
      const edges = current.edges.filter(
        (edge) => edge.source !== nodeId && edge.target !== nodeId,
      );

      if (nodes.length === current.nodes.length) return false;

      set({
        ...historyPatch(current),
        nodes,
        edges,
        selectedNodeId: current.selectedNodeId === nodeId ? null : current.selectedNodeId,
        selectedEdgeId: edges.some((edge) => edge.id === current.selectedEdgeId)
          ? current.selectedEdgeId
          : null,
        isDirty: true,
        isConflict: current.isConflict,
      });
      refreshValidationIfActive();
      return true;
    },

    deleteEdge(edgeId) {
      const current = get();
      const edges = current.edges.filter((edge) => edge.id !== edgeId);

      if (edges.length === current.edges.length) return false;

      set({
        ...historyPatch(current),
        edges,
        selectedEdgeId: current.selectedEdgeId === edgeId ? null : current.selectedEdgeId,
        isDirty: true,
        isConflict: current.isConflict,
      });
      refreshValidationIfActive();
      return true;
    },

    deleteSelection() {
      const current = get();
      const removedNodeIds = new Set(
        current.nodes
          .filter((node) => node.selected || node.id === current.selectedNodeId)
          .map((node) => node.id),
      );
      const removedEdgeIds = new Set(
        current.edges
          .filter((edge) => edge.selected || edge.id === current.selectedEdgeId)
          .map((edge) => edge.id),
      );

      if (removedNodeIds.size === 0 && removedEdgeIds.size === 0) {
        return false;
      }

      const nodes = current.nodes.filter((node) => !removedNodeIds.has(node.id));
      const edges = current.edges.filter(
        (edge) =>
          !removedEdgeIds.has(edge.id) &&
          !removedNodeIds.has(edge.source) &&
          !removedNodeIds.has(edge.target),
      );

      set({
        ...historyPatch(current),
        nodes,
        edges,
        selectedNodeId: null,
        selectedEdgeId: null,
        isDirty: true,
        isConflict: current.isConflict,
        message: null,
      });
      refreshValidationIfActive();
      return true;
    },

    autoLayout() {
      const current = get();
      if (current.nodes.length === 0) return false;

      const nodes = autoLayoutNodes(current.nodes, current.edges).map((node) => ({
        ...node,
        selected: false,
      }));

      set({
        ...historyPatch(current),
        nodes,
        selectedNodeId: null,
        selectedEdgeId: null,
        isDirty: true,
        isConflict: current.isConflict,
        message: null,
      });
      refreshValidationIfActive();
      return true;
    },

    importDraft(imported) {
      if (!imported || !imported.draft) return false;
      const current = get();
      const nodes = hydrateNodes(imported.draft.nodes);
      const edges = hydrateEdges(imported.draft.edges);

      set({
        ...historyPatch(current),
        name: imported.name ?? current.name,
        slug: imported.slug ?? current.slug,
        nodes,
        edges,
        viewport: imported.draft.viewport ?? null,
        selectedNodeId: null,
        selectedEdgeId: null,
        issues: [],
        structureIssues: [],
        cycleNodeIds: [],
        cycleEdgeIds: [],
        validationState: 'idle',
        isDirty: true,
        isConflict: current.isConflict,
        message: {
          type: 'success',
          text: 'Workflow JSON imported. Review it, then save the draft.',
        },
      });
      get().validate();
      return true;
    },

    undo() {
      const current = get();
      if (current.past.length === 0) return false;

      const previous = current.past[current.past.length - 1];
      const snapshot = cloneGraph(current.nodes, current.edges);
      const restored = cloneGraph(previous.nodes, previous.edges);

      set({
        nodes: restored.nodes,
        edges: restored.edges,
        past: current.past.slice(0, -1),
        future: [snapshot, ...current.future].slice(0, HISTORY_LIMIT),
        selectedNodeId: null,
        selectedEdgeId: null,
        isDirty: true,
        isConflict: current.isConflict,
        message: null,
      });
      refreshValidationIfActive();
      return true;
    },

    redo() {
      const current = get();
      if (current.future.length === 0) return false;

      const next = current.future[0];
      const snapshot = cloneGraph(current.nodes, current.edges);

      set({
        nodes: cloneGraph(next.nodes, next.edges).nodes,
        edges: cloneGraph(next.nodes, next.edges).edges,
        past: [...current.past, snapshot].slice(-HISTORY_LIMIT),
        future: current.future.slice(1),
        selectedNodeId: null,
        selectedEdgeId: null,
        isDirty: true,
        isConflict: current.isConflict,
        message: null,
      });
      refreshValidationIfActive();
      return true;
    },

    setViewport(viewport) {
      if (!viewport) return;
      set({ viewport: { x: viewport.x, y: viewport.y, zoom: viewport.zoom } });
    },

    validate() {
      const { nodes, edges } = get();
      const result = validateWorkflowGraph(nodes, edges, GRAPH_LIMITS);
      const structure = validateWorkflowStructure(nodes, edges);

      set({
        issues: result.issues,
        structureIssues: structure.issues,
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

      set({ isSaving: true, message: null, isConflict: false });

      try {
        if (!current.workflowId) {
          const response = await workflowApi.createWorkflow({ name, slug, draft });
          const workflow = response.data;

          set({
            workflowId: workflow.id,
            name: workflow.name,
            slug: workflow.slug,
            draftRevision: workflow.draftRevision,
            latestVersion: workflow.latestVersion ?? null,
            hasWebhookToken: Boolean(workflow.hasWebhookToken),
            isDirty: false,
            isSaving: false,
            isConflict: false,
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
            latestVersion: workflow.latestVersion ?? current.latestVersion,
            hasWebhookToken: workflow.hasWebhookToken ?? current.hasWebhookToken,
            isDirty: false,
            isSaving: false,
            isConflict: false,
            message: { type: 'success', text: `Draft saved at revision ${workflow.draftRevision}.` },
          });
        }

        return true;
      } catch (error) {
        const isConflict = error?.response?.status === 409;
        set({
          isSaving: false,
          isConflict,
          message: {
            type: 'error',
            text: isConflict
              ? 'Draft conflict: another save changed this workflow. Reload the latest draft before saving again. Your local changes were not overwritten on the server.'
              : `Could not save draft: ${getApiErrorMessage(error)}`,
          },
        });
        return false;
      }
    },

    async publishWorkflow() {
      const current = get();

      if (!current.workflowId) {
        set({ message: { type: 'error', text: 'Save the draft before publishing.' } });
        return null;
      }
      if (current.isPublishing) return null;
      if (current.isDirty) {
        set({ message: { type: 'error', text: 'Save the draft before publishing.' } });
        return null;
      }

      const validation = get().validate();
      if (!validation.valid) {
        set({
          message: {
            type: 'error',
            text: `Fix ${validation.issues.length} validation issue${
              validation.issues.length === 1 ? '' : 's'
            } before publishing.`,
          },
        });
        return null;
      }

      set({ isPublishing: true, message: null });

      try {
        const response = await workflowApi.publishWorkflow(current.workflowId);
        const { version, workflow, webhook } = response.data;
        let webhookText = '';

        if (webhook?.token) {
          const origin =
            typeof window !== 'undefined' && window.location?.origin
              ? window.location.origin
              : '';
          webhookText = ` Webhook URL: ${origin}${webhook.path} (copy it now; it is shown once).`;
        }

        set({
          isPublishing: false,
          latestVersion: workflow?.latestVersion ?? version.version,
          hasWebhookToken: Boolean(workflow?.hasWebhookToken ?? webhook?.token ?? current.hasWebhookToken),
          message: { type: 'success', text: `Published version ${version.version}.${webhookText}` },
        });
        return response.data;
      } catch (error) {
        set({
          isPublishing: false,
          message: { type: 'error', text: `Could not publish: ${getApiErrorMessage(error)}` },
        });
        return null;
      }
    },

    async rotateWebhookToken() {
      const current = get();

      if (!current.workflowId) {
        set({ message: { type: 'error', text: 'Save the draft before creating a webhook token.' } });
        return null;
      }

      set({ message: null });

      try {
        const response = await workflowApi.rotateWebhookToken(current.workflowId);
        const { workflow, webhook } = response.data;
        const origin =
          typeof window !== 'undefined' && window.location?.origin ? window.location.origin : '';
        set({
          hasWebhookToken: true,
          latestVersion: workflow?.latestVersion ?? current.latestVersion,
          message: {
            type: 'success',
            text: `New webhook token created. Webhook URL: ${origin}${webhook.path} (copy it now; it is shown once).`,
          },
        });
        return response.data;
      } catch (error) {
        set({
          message: { type: 'error', text: `Could not rotate webhook token: ${getApiErrorMessage(error)}` },
        });
        return null;
      }
    },

    async deleteWorkflow() {
      const current = get();

      if (!current.workflowId || current.isDeleting) return false;

      set({ isDeleting: true, message: null });

      try {
        await workflowApi.deleteWorkflow(current.workflowId);
        set({ ...initialState(), message: { type: 'success', text: 'Workflow deleted.' } });
        return true;
      } catch (error) {
        set({
          isDeleting: false,
          message: { type: 'error', text: `Could not delete workflow: ${getApiErrorMessage(error)}` },
        });
        return false;
      }
    },
  };
});
