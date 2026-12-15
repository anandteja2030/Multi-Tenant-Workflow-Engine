import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { validateDraftGraph } from '../../src/modules/workflows/graph-validation.js';
import {
  canConnect,
  createDefaultNodeData,
  toDraftPayload,
  validateNodeData,
  validateWorkflowGraph,
} from '../../../frontend/src/features/workflows/validation/graphValidation.js';

const POSITION = { x: 0, y: 0 };

function makeNode(id, type, data = {}, position = POSITION) {
  return { id, type, position, data };
}

function validTrigger(id = 'trigger-1') {
  return makeNode(id, 'trigger', { label: 'Start', triggerType: 'manual', config: '' });
}

function validTask(id = 'task-1') {
  return makeNode(id, 'task', { label: 'Send email', action: 'send_email', config: '' });
}

function validCondition(id = 'condition-1') {
  return makeNode(id, 'condition', { label: 'Big order?', expression: 'order.total > 100' });
}

function validEnd(id = 'end-1') {
  return makeNode(id, 'end', { label: 'Done', summary: '' });
}

function makeEdge(id, source, target, sourceHandle = null, targetHandle = null) {
  return { id, source, target, sourceHandle, targetHandle, label: null };
}

function issueCodes(result) {
  return result.issues.map((issue) => issue.code);
}

const validBranchingDraft = {
  nodes: [validTrigger(), validCondition(), validTask(), validEnd()],
  edges: [
    makeEdge('e1', 'trigger-1', 'condition-1'),
    makeEdge('e2', 'condition-1', 'task-1', 'true'),
    makeEdge('e3', 'condition-1', 'end-1', 'false'),
    makeEdge('e4', 'task-1', 'end-1'),
  ],
  viewport: { x: 0, y: 0, zoom: 1 },
};

describe('workflow draft graph validation (server)', () => {
  it('accepts all four node types with valid true and false branches', () => {
    const result = validateDraftGraph(validBranchingDraft);

    assert.equal(result.valid, true);
    assert.deepEqual(result.issues, []);
    assert.equal(result.normalized.nodes.length, 4);
    assert.equal(result.normalized.edges.length, 4);
    assert.deepEqual(
      result.normalized.nodes.map((node) => node.type).sort(),
      ['condition', 'end', 'task', 'trigger'],
    );
    assert.equal(result.normalized.edges[1].sourceHandle, 'true');
    assert.equal(result.normalized.edges[2].sourceHandle, 'false');
  });

  it('normalizes typed node data and rejects unknown fields', () => {
    const result = validateDraftGraph({
      nodes: [
        makeNode('t', 'trigger', {
          label: '  Start  ',
          triggerType: 'webhook',
          config: '  path=/hook  ',
          extra: 'not allowed',
        }),
      ],
      edges: [],
    });

    assert.equal(result.valid, false);
    assert.ok(issueCodes(result).includes('INVALID_NODE_CONFIGURATION'));

    const clean = validateDraftGraph({
      nodes: [
        makeNode('t', 'trigger', {
          label: '  Start  ',
          triggerType: 'webhook',
          config: '  path=/hook  ',
        }),
      ],
      edges: [],
    });
    assert.equal(clean.valid, true);
    assert.deepEqual(clean.normalized.nodes[0].data, {
      label: 'Start',
      triggerType: 'webhook',
      config: '  path=/hook  ',
    });
  });

  it('rejects invalid node configurations and required fields', () => {
    const cases = [
      ['missing label', makeNode('n1', 'trigger', { label: '', triggerType: 'manual' })],
      ['invalid trigger type', makeNode('n2', 'trigger', { label: 'Start', triggerType: 'cron' })],
      ['missing task action', makeNode('n3', 'task', { label: 'Task', action: '' })],
      ['invalid task action', makeNode('n4', 'task', { label: 'Task', action: 'drop_table' })],
      ['missing condition expression', makeNode('n5', 'condition', { label: 'Check', expression: ' ' })],
      ['condition with task field', makeNode('n6', 'condition', { label: 'Check', expression: 'x', action: 'delay' })],
      ['label too long', makeNode('n7', 'end', { label: 'x'.repeat(121), summary: '' })],
      ['config too long', makeNode('n8', 'trigger', { label: 'Start', triggerType: 'manual', config: 'x'.repeat(1001) })],
    ];

    for (const [label, node] of cases) {
      const result = validateDraftGraph({ nodes: [node], edges: [] });
      assert.equal(result.valid, false, label);
      assert.ok(
        issueCodes(result).includes('INVALID_NODE_CONFIGURATION'),
        `${label} must report INVALID_NODE_CONFIGURATION`,
      );
    }

    const unknownType = validateDraftGraph({
      nodes: [makeNode('n9', 'saga', { label: 'Unknown' })],
      edges: [],
    });
    assert.ok(issueCodes(unknownType).includes('UNSUPPORTED_NODE_TYPE'));
  });

  it('rejects a self-loop and directed cycles of any length', () => {
    const selfLoop = validateDraftGraph({
      nodes: [validTask('a')],
      edges: [makeEdge('e1', 'a', 'a')],
    });
    assert.equal(selfLoop.valid, false);
    assert.ok(issueCodes(selfLoop).includes('SELF_LOOP'));
    assert.ok(issueCodes(selfLoop).includes('CYCLE_DETECTED'));

    const twoNodeCycle = validateDraftGraph({
      nodes: [validTask('a'), validTask('b')],
      edges: [makeEdge('e1', 'a', 'b'), makeEdge('e2', 'b', 'a')],
    });
    assert.equal(twoNodeCycle.valid, false);
    const cycleIssue = twoNodeCycle.issues.find((issue) => issue.code === 'CYCLE_DETECTED');
    assert.ok(cycleIssue);
    assert.deepEqual(cycleIssue.nodeIds.sort(), ['a', 'b']);
    assert.deepEqual(cycleIssue.edgeIds.sort(), ['e1', 'e2']);

    const threeNodeCycle = validateDraftGraph({
      nodes: [validTask('a'), validTask('b'), validTask('c')],
      edges: [
        makeEdge('e1', 'a', 'b'),
        makeEdge('e2', 'b', 'c'),
        makeEdge('e3', 'c', 'a'),
      ],
    });
    assert.equal(threeNodeCycle.valid, false);
    const pathIssue = threeNodeCycle.issues.find((issue) => issue.code === 'CYCLE_DETECTED');
    assert.deepEqual(pathIssue.nodeIds.sort(), ['a', 'b', 'c']);
    assert.deepEqual(pathIssue.edgeIds.sort(), ['e1', 'e2', 'e3']);
  });

  it('rejects invalid edges, unknown handles, and duplicate condition branches', () => {
    const missingEndpoint = validateDraftGraph({
      nodes: [validTrigger()],
      edges: [makeEdge('e1', 'trigger-1', 'missing')],
    });
    assert.ok(issueCodes(missingEndpoint).includes('EDGE_ENDPOINT_MISSING'));

    const unknownHandle = validateDraftGraph({
      nodes: [validTrigger(), validCondition(), validTask()],
      edges: [makeEdge('e1', 'trigger-1', 'condition-1'), makeEdge('e2', 'condition-1', 'task-1', 'maybe')],
    });
    assert.ok(issueCodes(unknownHandle).includes('UNKNOWN_BRANCH_HANDLE'));

    const conditionWithoutHandle = validateDraftGraph({
      nodes: [validTrigger(), validCondition(), validTask()],
      edges: [makeEdge('e1', 'trigger-1', 'condition-1'), makeEdge('e2', 'condition-1', 'task-1')],
    });
    assert.ok(issueCodes(conditionWithoutHandle).includes('UNKNOWN_BRANCH_HANDLE'));

    const branchOnNonCondition = validateDraftGraph({
      nodes: [validTrigger(), validTask()],
      edges: [makeEdge('e1', 'trigger-1', 'task-1', 'true')],
    });
    assert.ok(issueCodes(branchOnNonCondition).includes('UNKNOWN_BRANCH_HANDLE'));

    const duplicateBranch = validateDraftGraph({
      nodes: [validCondition(), validTask('a'), validTask('b')],
      edges: [
        makeEdge('e1', 'condition-1', 'a', 'true'),
        makeEdge('e2', 'condition-1', 'b', 'true'),
      ],
    });
    assert.ok(issueCodes(duplicateBranch).includes('DUPLICATE_BRANCH'));

    const badTargetHandle = validateDraftGraph({
      nodes: [validTrigger(), validTask()],
      edges: [makeEdge('e1', 'trigger-1', 'task-1', null, 'in')],
    });
    assert.ok(issueCodes(badTargetHandle).includes('UNKNOWN_BRANCH_HANDLE'));
  });

  it('rejects duplicate node and edge ids', () => {
    const duplicateNodes = validateDraftGraph({
      nodes: [validTrigger('dup'), validTask('dup')],
      edges: [],
    });
    assert.ok(issueCodes(duplicateNodes).includes('DUPLICATE_NODE_ID'));

    const duplicateEdges = validateDraftGraph({
      nodes: [validTrigger(), validTask('a'), validTask('b')],
      edges: [makeEdge('e1', 'trigger-1', 'a'), makeEdge('e1', 'trigger-1', 'b')],
    });
    assert.ok(issueCodes(duplicateEdges).includes('DUPLICATE_EDGE_ID'));
  });

  it('rejects invalid draft shapes and client-supplied extra fields', () => {
    assert.equal(validateDraftGraph(null).valid, false);
    assert.equal(validateDraftGraph({ nodes: [], edges: [], extra: true }).valid, false);

    const extraEdgeField = validateDraftGraph({
      nodes: [validTrigger(), validTask()],
      edges: [{ ...makeEdge('e1', 'trigger-1', 'task-1'), bogus: 'x' }],
    });
    assert.equal(extraEdgeField.valid, false);
    assert.ok(issueCodes(extraEdgeField).includes('INVALID_REQUEST'));

    const badPosition = validateDraftGraph({
      nodes: [makeNode('a', 'task', { label: 'Task', action: 'delay' }, { x: 'left', y: 0 })],
      edges: [],
    });
    assert.equal(badPosition.valid, false);
  });

  it('enforces configurable node and edge limits', () => {
    const manyNodes = {
      nodes: Array.from({ length: 4 }, (_, index) => validTask(`t${index}`)),
      edges: [],
    };
    const nodeLimit = validateDraftGraph(manyNodes, { maxNodes: 2, maxEdges: 10 });
    assert.equal(nodeLimit.valid, false);
    assert.ok(issueCodes(nodeLimit).includes('TOO_MANY_NODES'));

    const manyEdges = {
      nodes: [validTrigger(), validTask('a'), validTask('b')],
      edges: [makeEdge('e1', 'trigger-1', 'a'), makeEdge('e2', 'trigger-1', 'b')],
    };
    const edgeLimit = validateDraftGraph(manyEdges, { maxNodes: 10, maxEdges: 1 });
    assert.equal(edgeLimit.valid, false);
    assert.ok(issueCodes(edgeLimit).includes('TOO_MANY_EDGES'));
  });
});

describe('workflow canvas validation helpers (client rules)', () => {
  it('validates all four node types with the same required fields', () => {
    assert.deepEqual(validateNodeData('trigger', createDefaultNodeData('trigger')), []);
    assert.deepEqual(validateNodeData('end', createDefaultNodeData('end')), []);
    assert.deepEqual(validateNodeData('task', { label: 'Task', action: 'http_request' }), []);
    assert.deepEqual(validateNodeData('condition', { label: 'Check', expression: 'a > 1' }), []);

    assert.ok(validateNodeData('trigger', { label: 'Start', triggerType: 'bad' }).length > 0);
    assert.ok(validateNodeData('task', { label: 'Task', action: '' }).length > 0);
    assert.ok(validateNodeData('condition', { label: 'Check', expression: '' }).length > 0);
    assert.ok(validateNodeData('end', { label: '' }).length > 0);
  });

  it('validates a full graph with cycles and conditional branches', () => {
    const valid = validateWorkflowGraph(validBranchingDraft.nodes, validBranchingDraft.edges);
    assert.equal(valid.valid, true);
    assert.deepEqual(valid.issues, []);
    assert.deepEqual(valid.cycleNodeIds, []);

    const cyclic = validateWorkflowGraph(
      [validTask('a'), validTask('b')],
      [makeEdge('e1', 'a', 'b'), makeEdge('e2', 'b', 'a')],
    );
    assert.equal(cyclic.valid, false);
    assert.ok(cyclic.issues.some((issue) => issue.code === 'CYCLE_DETECTED'));
    assert.deepEqual(cyclic.cycleNodeIds.sort(), ['a', 'b']);
    assert.deepEqual(cyclic.cycleEdgeIds.sort(), ['e1', 'e2']);

    const invalidConfig = validateWorkflowGraph([makeNode('c', 'condition', { label: 'C', expression: '' })], []);
    assert.ok(invalidConfig.issues.some((issue) => issue.code === 'INVALID_NODE_CONFIGURATION'));
  });

  it('accepts valid connections and blocks invalid connections', () => {
    const nodes = [validTrigger(), validTask(), validCondition(), validEnd()];
    const edges = [];

    assert.equal(
      canConnect({ nodes, edges, source: 'trigger-1', target: 'condition-1' }).valid,
      true,
    );
    assert.equal(
      canConnect({
        nodes,
        edges,
        source: 'condition-1',
        target: 'task-1',
        sourceHandle: 'true',
      }).valid,
      true,
    );
    assert.equal(
      canConnect({
        nodes,
        edges,
        source: 'condition-1',
        target: 'end-1',
        sourceHandle: 'false',
      }).valid,
      true,
    );

    // Self-loop and cycle rejection.
    assert.equal(
      canConnect({ nodes, edges, source: 'task-1', target: 'task-1' }).code,
      'SELF_LOOP',
    );

    const existingEdges = [
      makeEdge('e1', 'condition-1', 'task-1', 'true'),
      makeEdge('e2', 'condition-1', 'end-1', 'false'),
      makeEdge('e3', 'task-1', 'end-1'),
    ];
    const cycleAttempt = canConnect({
      nodes: [
        validTask('a'),
        validTask('b'),
        validTask('c'),
      ],
      edges: [makeEdge('e1', 'a', 'b'), makeEdge('e2', 'b', 'c')],
      source: 'c',
      target: 'a',
    });
    assert.equal(cycleAttempt.valid, false);
    assert.equal(cycleAttempt.code, 'CYCLE_DETECTED');

    // Duplicate true branch.
    const duplicateBranch = canConnect({
      nodes,
      edges: existingEdges,
      source: 'condition-1',
      target: 'task-1',
      sourceHandle: 'true',
    });
    assert.equal(duplicateBranch.valid, false);
    assert.equal(duplicateBranch.code, 'DUPLICATE_BRANCH');

    // Wrong handles and endpoint rules.
    assert.equal(
      canConnect({ nodes, edges, source: 'condition-1', target: 'task-1' }).code,
      'INVALID_BRANCH_HANDLE',
    );
    assert.equal(
      canConnect({
        nodes,
        edges,
        source: 'trigger-1',
        target: 'task-1',
        sourceHandle: 'true',
      }).code,
      'INVALID_BRANCH_HANDLE',
    );
    assert.equal(
      canConnect({ nodes, edges, source: 'trigger-1', target: 'trigger-1' }).valid,
      false,
    );
    assert.equal(
      canConnect({ nodes, edges, source: 'task-1', target: 'trigger-1' }).code,
      'INVALID_CONNECTION',
    );
    assert.equal(
      canConnect({ nodes, edges, source: 'end-1', target: 'task-1' }).code,
      'INVALID_CONNECTION',
    );
  });

  it('enforces node and edge limits in the client checks', () => {
    const nodes = Array.from({ length: 3 }, (_, index) => validTask(`t${index}`));
    const limited = validateWorkflowGraph(nodes, [], { maxNodes: 2, maxEdges: 10 });
    assert.equal(limited.valid, false);
    assert.ok(limited.issues.some((issue) => issue.code === 'TOO_MANY_NODES'));

    const edgeAttempt = canConnect({
      nodes: [validTrigger(), validTask('a'), validTask('b')],
      edges: [makeEdge('e1', 'trigger-1', 'a')],
      source: 'trigger-1',
      target: 'b',
      limits: { maxNodes: 10, maxEdges: 1 },
    });
    assert.equal(edgeAttempt.code, 'TOO_MANY_EDGES');
  });

  it('builds a normalized draft payload for the API', () => {
    const payload = toDraftPayload(
      [
        {
          ...validTrigger(),
          selected: true,
          measured: { width: 100, height: 50 },
          data: { label: ' Start ', triggerType: 'manual', config: '', unknown: 'drop me' },
        },
      ],
      [{ ...makeEdge('e1', 'trigger-1', 'end-1'), type: 'workflow', data: { branch: null } }],
      { x: 10, y: 20, zoom: 1.2 },
    );

    assert.deepEqual(payload.nodes[0], {
      id: 'trigger-1',
      type: 'trigger',
      position: { x: 0, y: 0 },
      data: { label: 'Start', triggerType: 'manual', config: '' },
    });
    assert.deepEqual(payload.edges[0], {
      id: 'e1',
      source: 'trigger-1',
      target: 'end-1',
      sourceHandle: null,
      targetHandle: null,
      label: null,
    });
    assert.deepEqual(payload.viewport, { x: 10, y: 20, zoom: 1.2 });
  });
});
