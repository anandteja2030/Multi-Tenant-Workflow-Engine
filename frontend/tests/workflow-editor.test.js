import assert from 'node:assert/strict';
import { beforeEach, describe, it } from 'node:test';
import { useWorkflowStore } from '../src/features/workflows/canvas/workflowStore.js';
import {
  autoLayoutNodes,
} from '../src/features/workflows/validation/layout.js';
import {
  canConnect,
  validateWorkflowGraph,
  validateWorkflowStructure,
} from '../src/features/workflows/validation/graphValidation.js';
import {
  buildWorkflowExport,
  parseWorkflowImport,
  WORKFLOW_EXPORT_FORMAT,
} from '../src/features/workflows/validation/workflowTransfer.js';
import { workflowApi } from '../src/services/workflowApi.js';

function reset() {
  useWorkflowStore.getState().resetEditor();
}

function addValidGraph() {
  const store = useWorkflowStore.getState();
  const trigger = store.addNode('trigger', { x: 10, y: 10 });
  const task = store.addNode('task', { x: 20, y: 20 });
  const condition = store.addNode('condition', { x: 30, y: 30 });
  const endTrue = store.addNode('end', { x: 40, y: 40 });
  const endFalse = store.addNode('end', { x: 40, y: 140 });

  const state = useWorkflowStore.getState();
  state.updateNodeData(task.id, { label: 'Send email', action: 'send_email', config: 'to=team' });
  state.updateNodeData(condition.id, {
    label: 'Big order?',
    expression: 'order.total > 100',
  });
  state.updateNodeData(endTrue.id, { label: 'Approve', summary: 'done' });
  state.updateNodeData(endFalse.id, { label: 'Reject', summary: '' });

  const connect = useWorkflowStore.getState().onConnect;
  assert.equal(
    connect({ source: trigger.id, target: task.id, sourceHandle: null, targetHandle: null }),
    true,
  );
  assert.equal(
    connect({ source: task.id, target: condition.id, sourceHandle: null, targetHandle: null }),
    true,
  );
  assert.equal(
    connect({
      source: condition.id,
      target: endTrue.id,
      sourceHandle: 'true',
      targetHandle: null,
    }),
    true,
  );
  assert.equal(
    connect({
      source: condition.id,
      target: endFalse.id,
      sourceHandle: 'false',
      targetHandle: null,
    }),
    true,
  );

  return { trigger, task, condition, endTrue, endFalse };
}

describe('workflow editor store and tools', () => {
  beforeEach(reset);

  it('supports all node types, configuration, connections, and undo/redo', () => {
    const { trigger, task } = addValidGraph();
    const state = useWorkflowStore.getState();

    assert.equal(state.nodes.length, 5);
    assert.equal(state.edges.length, 4);
    assert.deepEqual(
      [...new Set(state.nodes.map((node) => node.type))].sort(),
      ['condition', 'end', 'task', 'trigger'],
    );
    assert.equal(state.validate().valid, true);
    assert.equal(useWorkflowStore.getState().validationState, 'valid');
    assert.equal(state.isDirty, true);

    const triggerPosition = useWorkflowStore.getState().nodes.find((n) => n.id === trigger.id).position;
    assert.equal(useWorkflowStore.getState().undo(), true);
    assert.equal(useWorkflowStore.getState().edges.length, 3);
    assert.equal(useWorkflowStore.getState().redo(), true);
    assert.equal(useWorkflowStore.getState().edges.length, 4);
    assert.ok(trigger);
    assert.ok(task);
    assert.deepEqual(
      useWorkflowStore.getState().nodes.find((n) => n.id === trigger.id).position,
      triggerPosition,
    );
  });

  it('deletes selected nodes and edges, with undo and redo', () => {
    const { task } = addValidGraph();
    const store = useWorkflowStore.getState();

    store.selectNode(task.id);
    assert.equal(useWorkflowStore.getState().deleteSelection(), true);
    assert.equal(useWorkflowStore.getState().nodes.length, 4);
    assert.equal(useWorkflowStore.getState().edges.length, 2);
    assert.equal(useWorkflowStore.getState().selectedNodeId, null);

    assert.equal(useWorkflowStore.getState().undo(), true);
    assert.equal(useWorkflowStore.getState().nodes.length, 5);
    assert.equal(useWorkflowStore.getState().edges.length, 4);

    assert.equal(useWorkflowStore.getState().redo(), true);
    assert.equal(useWorkflowStore.getState().nodes.length, 4);
    assert.equal(useWorkflowStore.getState().edges.length, 2);
    assert.equal(useWorkflowStore.getState().undo(), true);
    assert.equal(useWorkflowStore.getState().nodes.length, 5);

    const edgeId = useWorkflowStore.getState().edges[0].id;
    useWorkflowStore.getState().selectEdge(edgeId);
    assert.equal(useWorkflowStore.getState().deleteSelection(), true);
    assert.equal(useWorkflowStore.getState().edges.length, 3);
    assert.equal(useWorkflowStore.getState().redo(), false);
    assert.equal(useWorkflowStore.getState().undo(), true);
    assert.equal(useWorkflowStore.getState().edges.length, 4);
  });

  it('blocks duplicate edges and cycles and rejects invalid graphs', () => {
    const { trigger, task, condition } = addValidGraph();

    const duplicate = useWorkflowStore.getState().onConnect({
      source: trigger.id,
      target: task.id,
      sourceHandle: null,
      targetHandle: null,
    });
    assert.equal(duplicate, false);
    assert.match(useWorkflowStore.getState().message.text, /Connection blocked/);

    const duplicateEdge = canConnect({
      nodes: useWorkflowStore.getState().nodes,
      edges: useWorkflowStore.getState().edges,
      source: trigger.id,
      target: task.id,
    });
    assert.equal(duplicateEdge.valid, false);
    assert.equal(duplicateEdge.code, 'DUPLICATE_EDGE');

    const cyclicGraph = validateWorkflowGraph(
      [
        { id: 'a', type: 'task', position: { x: 0, y: 0 }, data: { label: 'A', action: 'delay' } },
        { id: 'b', type: 'task', position: { x: 0, y: 0 }, data: { label: 'B', action: 'delay' } },
      ],
      [
        { id: 'e1', source: 'a', target: 'b', sourceHandle: null, targetHandle: null },
        { id: 'e2', source: 'b', target: 'a', sourceHandle: null, targetHandle: null },
      ],
    );
    assert.equal(cyclicGraph.valid, false);
    assert.ok(cyclicGraph.issues.some((issue) => issue.code === 'CYCLE_DETECTED'));

    // Condition branch limit is still enforced.
    const blockedBranch = useWorkflowStore.getState().onConnect({
      source: condition.id,
      target: trigger.id,
      sourceHandle: 'true',
      targetHandle: null,
    });
    assert.equal(blockedBranch, false);
  });

  it('auto-layouts nodes left to right and supports undo', () => {
    const { trigger } = addValidGraph();
    const before = useWorkflowStore.getState().nodes.map((node) => ({ ...node.position }));
    assert.equal(useWorkflowStore.getState().autoLayout(), true);
    const after = useWorkflowStore.getState().nodes;
    const triggerNode = after.find((node) => node.id === trigger.id);
    const positions = after.map((node) => `${node.position.x}:${node.position.y}`);
    assert.equal(new Set(positions).size, after.length);
    assert.ok(triggerNode.position.x >= 60);
    assert.ok(after.every((node) => Number.isFinite(node.position.x) && Number.isFinite(node.position.y)));

    const levels = [...new Set(after.map((node) => node.position.x))].sort((a, b) => a - b);
    assert.ok(levels.length >= 3);

    assert.equal(useWorkflowStore.getState().undo(), true);
    assert.deepEqual(
      useWorkflowStore.getState().nodes.map((node) => node.position),
      before,
    );
  });

  it('exports and imports workflow JSON with full validation', () => {
    addValidGraph();
    const state = useWorkflowStore.getState();
    const exported = buildWorkflowExport({
      name: 'Order approval',
      slug: 'order-approval',
      nodes: state.nodes,
      edges: state.edges,
      viewport: state.viewport,
    });

    assert.equal(exported.format, WORKFLOW_EXPORT_FORMAT);
    assert.equal(exported.draft.nodes.length, 5);
    assert.equal(exported.draft.edges.length, 4);

    const plain = JSON.parse(JSON.stringify(exported));
    plain.draft.nodes[0].data.extra = 'not allowed';
    const unknownField = parseWorkflowImport(plain);
    assert.equal(unknownField.valid, false);
    assert.ok(unknownField.issues.some((issue) => issue.code === 'INVALID_IMPORT'));

    const roundTrip = parseWorkflowImport(JSON.stringify(exported));
    assert.equal(roundTrip.valid, true);
    assert.equal(roundTrip.name, 'Order approval');
    assert.equal(roundTrip.slug, 'order-approval');
    assert.equal(roundTrip.draft.nodes.length, 5);

    const badJson = parseWorkflowImport('{not json');
    assert.equal(badJson.valid, false);
    assert.equal(badJson.issues[0].code, 'INVALID_JSON');

    const cyclic = parseWorkflowImport({
      nodes: [
        { id: 'a', type: 'task', position: { x: 0, y: 0 }, data: { label: 'A', action: 'delay' } },
        { id: 'b', type: 'task', position: { x: 0, y: 0 }, data: { label: 'B', action: 'delay' } },
      ],
      edges: [
        { id: 'e1', source: 'a', target: 'b' },
        { id: 'e2', source: 'b', target: 'a' },
      ],
    });
    assert.equal(cyclic.valid, false);
    assert.ok(cyclic.issues.some((issue) => issue.code === 'CYCLE_DETECTED'));

    reset();
    assert.equal(useWorkflowStore.getState().importDraft(roundTrip), true);
    assert.equal(useWorkflowStore.getState().nodes.length, 5);
    assert.equal(useWorkflowStore.getState().name, 'Order approval');
    assert.equal(useWorkflowStore.getState().validationState, 'valid');
    assert.equal(useWorkflowStore.getState().undo(), true);
    assert.equal(useWorkflowStore.getState().nodes.length, 0);
  });

  it('reports structure readiness separately from draft validity', () => {
    const valid = [
      { id: 't', type: 'trigger', position: { x: 0, y: 0 }, data: { label: 'Start', triggerType: 'manual' } },
      { id: 'c', type: 'condition', position: { x: 0, y: 0 }, data: { label: 'Check', expression: 'x > 1' } },
      { id: 'e', type: 'end', position: { x: 0, y: 0 }, data: { label: 'Done' } },
    ];
    const edges = [
      { id: 'e1', source: 't', target: 'c', sourceHandle: null, targetHandle: null },
      { id: 'e2', source: 'c', target: 'e', sourceHandle: 'true', targetHandle: null },
      { id: 'e3', source: 'c', target: 'e', sourceHandle: 'false', targetHandle: null },
    ];

    assert.equal(validateWorkflowStructure(valid, edges).valid, true);

    const missingTrigger = validateWorkflowStructure(valid.slice(1), edges);
    assert.equal(missingTrigger.valid, false);
    assert.ok(missingTrigger.issues.some((issue) => issue.code === 'INVALID_TRIGGER_COUNT'));

    const incompleteBranch = validateWorkflowStructure(valid, edges.slice(0, 2));
    assert.ok(
      incompleteBranch.issues.some((issue) => issue.code === 'INCOMPLETE_CONDITION_BRANCH'),
    );

    const unreachable = validateWorkflowStructure(
      [
        ...valid,
        { id: 'extra', type: 'end', position: { x: 0, y: 0 }, data: { label: 'Extra' } },
      ],
      edges,
    );
    assert.ok(unreachable.issues.some((issue) => issue.code === 'UNREACHABLE_NODE'));

    // A draft with no trigger is still structurally valid for draft save.
    assert.equal(validateWorkflowGraph([], []).valid, true);
    assert.equal(validateWorkflowStructure([], []).valid, false);
  });

  it('keeps local work on a draft revision conflict and reloads clearly', async () => {
    const originalSaveDraft = workflowApi.saveDraft;
    const originalGetWorkflow = workflowApi.getWorkflow;

    try {
      useWorkflowStore.getState().loadWorkflow({
        id: '64b7f0c2a1b2c3d4e5f60718',
        name: 'Conflict flow',
        slug: 'conflict-flow',
        draftRevision: 4,
        draft: {
          nodes: [
            { id: 't', type: 'trigger', position: { x: 0, y: 0 }, data: { label: 'Start', triggerType: 'manual', config: '' } },
            { id: 'e', type: 'end', position: { x: 200, y: 0 }, data: { label: 'Done', summary: '' } },
          ],
          edges: [
            { id: 'e1', source: 't', target: 'e', sourceHandle: null, targetHandle: null, label: null },
          ],
          viewport: null,
        },
      });

      useWorkflowStore.getState().updateNodeData('t', { label: 'Local edit' });
      workflowApi.saveDraft = async () => {
        const error = new Error('Conflict');
        error.response = { status: 409, data: { error: { message: 'Stale revision.' } } };
        throw error;
      };

      const saved = await useWorkflowStore.getState().saveDraft();
      assert.equal(saved, false);
      assert.equal(useWorkflowStore.getState().isConflict, true);
      assert.equal(useWorkflowStore.getState().draftRevision, 4);
      assert.match(useWorkflowStore.getState().message.text, /Draft conflict/);
      assert.equal(useWorkflowStore.getState().isDirty, true);

      workflowApi.getWorkflow = async () => ({
        data: {
          id: '64b7f0c2a1b2c3d4e5f60718',
          name: 'Conflict flow',
          slug: 'conflict-flow',
          draftRevision: 5,
          draft: {
            nodes: [
              { id: 't', type: 'trigger', position: { x: 0, y: 0 }, data: { label: 'Remote edit', triggerType: 'manual', config: '' } },
            ],
            edges: [],
            viewport: null,
          },
        },
      });
      const reloaded = await useWorkflowStore.getState().reloadWorkflow();
      assert.equal(reloaded, true);
      assert.equal(useWorkflowStore.getState().draftRevision, 5);
      assert.equal(useWorkflowStore.getState().nodes[0].data.label, 'Remote edit');
      assert.equal(useWorkflowStore.getState().isDirty, false);
    } finally {
      workflowApi.saveDraft = originalSaveDraft;
      workflowApi.getWorkflow = originalGetWorkflow;
    }
  });

  it('auto-layout keeps cyclic and disconnected nodes at finite positions', () => {
    const nodes = [
      { id: 'a', type: 'task', position: { x: 999, y: 999 }, data: {} },
      { id: 'b', type: 'task', position: { x: 999, y: 999 }, data: {} },
      { id: 'c', type: 'end', position: { x: 5, y: 5 }, data: {} },
    ];
    const edges = [
      { id: 'e1', source: 'a', target: 'b' },
      { id: 'e2', source: 'b', target: 'a' },
    ];
    const laidOut = autoLayoutNodes(nodes, edges);
    assert.equal(laidOut.length, 3);
    assert.ok(laidOut.every((node) => Number.isFinite(node.position.x) && Number.isFinite(node.position.y)));
  });
});
