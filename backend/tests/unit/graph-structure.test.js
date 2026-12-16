import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  validateDraftGraph,
  validateWorkflowStructure,
} from '../../src/modules/workflows/graph-validation.js';

const trigger = {
  id: 't1',
  type: 'trigger',
  position: { x: 0, y: 0 },
  data: { label: 'Start', triggerType: 'manual', config: '' },
};
const condition = {
  id: 'c1',
  type: 'condition',
  position: { x: 0, y: 0 },
  data: { label: 'Check', expression: 'order.total > 100' },
};
const end = {
  id: 'e1',
  type: 'end',
  position: { x: 0, y: 0 },
  data: { label: 'Done', summary: '' },
};
const edge = (id, source, target, sourceHandle = null) => ({
  id,
  source,
  target,
  sourceHandle,
  targetHandle: null,
  label: null,
});

describe('workflow graph hardening', () => {
  it('rejects duplicate connections while still permitting distinct branches', () => {
    const valid = [
      edge('e1', 't1', 'c1'),
      edge('e2', 'c1', 'e1', 'true'),
      edge('e3', 'c1', 'e1', 'false'),
    ];
    const good = validateDraftGraph({ nodes: [trigger, condition, end], edges: valid });
    assert.equal(good.valid, true);

    const duplicate = validateDraftGraph({
      nodes: [trigger, condition, end],
      edges: [edge('e1', 't1', 'c1'), edge('e2', 't1', 'c1')],
    });
    assert.equal(duplicate.valid, false);
    assert.ok(duplicate.issues.some((issue) => issue.code === 'DUPLICATE_EDGE'));
  });

  it('checks publish readiness structure separately from draft validity', () => {
    const edges = [
      edge('e1', 't1', 'c1'),
      edge('e2', 'c1', 'e1', 'true'),
      edge('e3', 'c1', 'e1', 'false'),
    ];

    assert.equal(validateWorkflowStructure([trigger, condition, end], edges).valid, true);

    const noTrigger = validateWorkflowStructure([condition, end], edges);
    assert.ok(noTrigger.issues.some((issue) => issue.code === 'INVALID_TRIGGER_COUNT'));

    const noEnd = validateWorkflowStructure([trigger, condition], edges.slice(0, 2));
    assert.ok(noEnd.issues.some((issue) => issue.code === 'INCOMPLETE_CONDITION_BRANCH'));

    const duplicateTrigger = validateWorkflowStructure(
      [trigger, { ...trigger, id: 't2' }, end],
      [edge('e1', 't1', 'e1')],
    );
    assert.ok(duplicateTrigger.issues.some((issue) => issue.code === 'INVALID_TRIGGER_COUNT'));

    const unreachable = validateWorkflowStructure(
      [trigger, condition, end, { ...end, id: 'e2' }],
      edges,
    );
    assert.ok(unreachable.issues.some((issue) => issue.code === 'UNREACHABLE_NODE'));
    assert.ok(unreachable.issues.some((issue) => issue.code === 'MISSING_INCOMING'));

    // Incomplete drafts remain valid for saving; structure checks are separate.
    assert.equal(validateDraftGraph({ nodes: [condition], edges: [] }).valid, true);
    assert.equal(validateWorkflowStructure([condition], []).valid, false);
  });
});
