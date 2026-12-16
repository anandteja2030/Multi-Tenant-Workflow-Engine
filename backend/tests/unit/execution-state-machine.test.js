import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  assertExecutionTransition,
  assertSagaTransition,
  canTransitionExecution,
  canTransitionSaga,
} from '../../src/modules/execution/execution-state-machine.js';
import { NodeExecutionError } from '../../src/modules/execution/execution.errors.js';
import { evaluateCondition, parseConditionExpression } from '../../src/modules/execution/expression.js';
import { createNodeExecutorRegistry } from '../../src/modules/execution/node-executor.registry.js';
import { InvalidStateTransitionError } from '../../src/shared/errors/index.js';

describe('Week 2 execution state machine and safe node configuration', () => {
  it('allows only legal execution state transitions', () => {
    const legal = [
      ['PENDING', 'RUNNING'],
      ['PENDING', 'FAILED'],
      ['PENDING', 'CANCELLED'],
      ['RUNNING', 'WAITING'],
      ['RUNNING', 'COMPLETED'],
      ['RUNNING', 'FAILED'],
      ['RUNNING', 'COMPENSATING'],
      ['RUNNING', 'CANCELLED'],
      ['WAITING', 'RUNNING'],
      ['WAITING', 'FAILED'],
      ['WAITING', 'CANCELLED'],
      ['COMPENSATING', 'COMPENSATED'],
      ['COMPENSATING', 'FAILED'],
      ['COMPENSATING', 'CANCELLED'],
    ];

    for (const [from, to] of legal) {
      assert.equal(canTransitionExecution(from, to), true, `${from} -> ${to}`);
      assert.doesNotThrow(() => assertExecutionTransition(from, to));
    }
  });

  it('rejects illegal execution state transitions with a typed error', () => {
    const illegal = [
      ['PENDING', 'COMPLETED'],
      ['PENDING', 'WAITING'],
      ['RUNNING', 'PENDING'],
      ['RUNNING', 'COMPENSATED'],
      ['WAITING', 'COMPLETED'],
      ['COMPLETED', 'RUNNING'],
      ['FAILED', 'COMPENSATING'],
      ['FAILED', 'COMPLETED'],
      ['COMPENSATED', 'RUNNING'],
      ['CANCELLED', 'RUNNING'],
      ['COMPENSATING', 'RUNNING'],
      ['COMPENSATING', 'COMPLETED'],
      ['UNKNOWN', 'RUNNING'],
      ['RUNNING', 'UNKNOWN'],
    ];

    for (const [from, to] of illegal) {
      assert.equal(canTransitionExecution(from, to), false, `${from} -> ${to}`);
      assert.throws(
        () => assertExecutionTransition(from, to),
        (error) =>
          error instanceof InvalidStateTransitionError &&
          error.status === 409 &&
          error.code === 'INVALID_STATE_TRANSITION',
        `${from} -> ${to}`,
      );
    }
  });

  it('enforces saga state transitions and terminal states', () => {
    assert.equal(canTransitionSaga('RUNNING', 'COMPENSATING'), true);
    assert.equal(canTransitionSaga('COMPENSATING', 'COMPENSATED'), true);
    assert.equal(canTransitionSaga('COMPENSATING', 'PARTIALLY_COMPENSATED'), true);
    assert.equal(canTransitionSaga('RUNNING', 'COMPLETED'), true);
    assert.equal(canTransitionSaga('COMPLETED', 'COMPENSATING'), false);
    assert.equal(canTransitionSaga('COMPENSATED', 'FAILED'), false);
    assert.equal(canTransitionSaga('PARTIALLY_COMPENSATED', 'COMPENSATED'), false);
    assert.throws(
      () => assertSagaTransition('RUNNING', 'COMPENSATED'),
      (error) => error.code === 'INVALID_STATE_TRANSITION',
    );
    assert.throws(
      () => assertSagaTransition('NOPE', 'RUNNING'),
      (error) => error.code === 'INVALID_STATE_TRANSITION',
    );
  });

  it('evaluates only the safe condition expression language', () => {
    const input = { order: { total: 150, status: 'paid' }, input: 'not-the-root' };
    const greater = parseConditionExpression('order.total > 100');
    const equality = parseConditionExpression('order.status == "paid"');
    const prefix = parseConditionExpression('input.order.total >= 150');
    const missing = parseConditionExpression('order.unknown != 5');

    assert.equal(greater.operator, '>');
    assert.equal(evaluateCondition(greater, input), true);
    assert.equal(evaluateCondition(greater, { order: { total: 50 } }), false);
    assert.equal(evaluateCondition(equality, input), true);
    assert.equal(evaluateCondition(prefix, input), true);
    assert.equal(evaluateCondition(missing, input), false);

    for (const expression of [
      'process.exit()',
      'order.total > Math.random()',
      'order.total >',
      'order.total > "unterminated',
      'function() {}',
      '',
    ]) {
      assert.throws(
        () => parseConditionExpression(expression),
        (error) => error instanceof NodeExecutionError && error.code === 'INVALID_CONDITION_EXPRESSION',
        expression,
      );
    }
  });

  it('validates task and compensation configuration before execution', () => {
    const registry = createNodeExecutorRegistry({
      httpDefaults: {
        defaultTimeoutMs: 500,
        defaultMaxRetries: 0,
        defaultRetryBackoffMs: 5,
      },
    });

    const valid = registry.prepareWorkflow([
      {
        id: 'task-1',
        type: 'task',
        data: {
          label: 'Call webhook',
          action: 'http_request',
          config: JSON.stringify({
            url: 'https://example.com/hook',
            method: 'POST',
            headers: { 'X-Test': 'yes' },
            body: { id: 1 },
            timeoutMs: 500,
            maxRetries: 1,
            retryBackoffMs: 5,
            compensation: {
              type: 'http_request',
              url: 'https://example.com/rollback',
              method: 'POST',
            },
          }),
        },
      },
    ]);
    const descriptor = valid.get('task-1');
    assert.equal(descriptor.action, 'http_request');
    assert.equal(descriptor.config.timeoutMs, 500);
    assert.equal(descriptor.compensation.type, 'http_request');
    assert.equal(descriptor.compensation.url, 'https://example.com/rollback');

    const emptyComp = registry.prepareNode({
      id: 'task-2',
      type: 'task',
      data: {
        label: 'Local step',
        action: 'transform_data',
        config: '{"note":"ok","compensation":{"type":"noop"}}',
      },
    });
    assert.equal(emptyComp.compensation.type, 'noop');

    const email = registry.prepareNode({
      id: 'email-1',
      type: 'task',
      data: { label: 'Mail', action: 'send_email', config: 'to=team@example.test' },
    });
    assert.equal(email.config.to, 'team@example.test');

    const invalidCases = [
      [
        'unknown compensation handler',
        {
          id: 'bad-comp',
          type: 'task',
          data: {
            label: 'Bad',
            action: 'http_request',
            config: JSON.stringify({
              url: 'https://example.com/hook',
              compensation: { type: 'shell', command: 'rm -rf /' },
            }),
          },
        },
        'INVALID_COMPENSATION_CONFIG',
      ],
      [
        'invalid compensation URL',
        {
          id: 'bad-comp-url',
          type: 'task',
          data: {
            label: 'Bad',
            action: 'http_request',
            config: JSON.stringify({
              url: 'https://example.com/hook',
              compensation: { type: 'http_request', url: 'file:///etc/passwd' },
            }),
          },
        },
        'INVALID_COMPENSATION_CONFIG',
      ],
      [
        'credentials in URL',
        {
          id: 'bad-url-cred',
          type: 'task',
          data: {
            label: 'Bad',
            action: 'http_request',
            config: JSON.stringify({ url: 'https://user:pass@example.com/hook' }),
          },
        },
        'INVALID_TASK_CONFIG',
      ],
      [
        'metadata host is blocked',
        {
          id: 'bad-url-meta',
          type: 'task',
          data: {
            label: 'Bad',
            action: 'http_request',
            config: JSON.stringify({ url: 'http://169.254.169.254/latest/meta-data' }),
          },
        },
        'INVALID_TASK_CONFIG',
      ],
      [
        'forbidden Host header',
        {
          id: 'bad-header',
          type: 'task',
          data: {
            label: 'Bad',
            action: 'http_request',
            config: JSON.stringify({
              url: 'https://example.com/hook',
              headers: { Host: 'internal.local' },
            }),
          },
        },
        'INVALID_TASK_CONFIG',
      ],
      [
        'unsupported setting',
        {
          id: 'bad-setting',
          type: 'task',
          data: {
            label: 'Bad',
            action: 'http_request',
            config: JSON.stringify({ url: 'https://example.com/hook', code: 'process.exit()' }),
          },
        },
        'INVALID_TASK_CONFIG',
      ],
      [
        'missing email recipient',
        { id: 'bad-email', type: 'task', data: { label: 'Bad', action: 'send_email', config: '' } },
        'INVALID_TASK_CONFIG',
      ],
      [
        'non-JSON configuration',
        { id: 'bad-json', type: 'task', data: { label: 'Bad', action: 'http_request', config: '{broken' } },
        'INVALID_TASK_CONFIG',
      ],
    ];

    for (const [label, node, expectedCode] of invalidCases) {
      assert.throws(
        () => registry.prepareNode(node),
        (error) => error instanceof NodeExecutionError && error.code === expectedCode,
        label,
      );
    }
  });
});
