import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { createTracePublisher, buildTraceEnvelope } from '../../src/modules/tracing/trace.publisher.js';
import { createTraceTicketService } from '../../src/modules/tracing/trace.ticket.service.js';

describe('Week 3 trace protocol helpers', () => {
  it('issues single-use tickets with expiry and tenant binding', () => {
    let currentTime = 1_000_000;
    const service = createTraceTicketService({ ttlMs: 5_000, now: () => currentTime });
    const issued = service.issue({
      tenantId: 'tenant-a',
      keyId: 'key-a',
      scopes: ['executions:read'],
    });
    assert.ok(issued.ticket);
    assert.equal(issued.expiresAt, new Date(1_005_000).toISOString());

    const consumed = service.consume(issued.ticket);
    assert.deepEqual(consumed, {
      tenantId: 'tenant-a',
      keyId: 'key-a',
      scopes: ['executions:read'],
    });
    assert.equal(service.consume(issued.ticket), null);

    const expired = service.issue({ tenantId: 'tenant-b', keyId: 'key-b', scopes: [] });
    currentTime += 6_000;
    assert.equal(service.consume(expired.ticket), null);
    assert.equal(service.consume('not-a-ticket'), null);
  });

  it('builds versioned envelopes with safe fields only', () => {
    const now = () => new Date('2026-12-17T00:00:00.000Z');
    const first = buildTraceEnvelope({
      type: 'NODE_COMPLETED',
      executionId: 'exec-1',
      nodeId: 'task-1',
      status: 'COMPLETED',
      progress: { totalNodes: 2, completedNodes: 1, skippedNodes: 0, failedNodes: 0, percent: 50 },
      data: {
        rawKey: 'wfk_secret',
        headers: { authorization: 'Bearer secret' },
        durationMs: 12,
        error: { code: 'ERR', message: 'safe', stack: 'hidden' },
      },
      now,
    });
    const second = buildTraceEnvelope({ type: 'HEARTBEAT', now });

    assert.equal(first.protocolVersion, 'v1');
    assert.equal(first.type, 'NODE_COMPLETED');
    assert.equal(first.timestamp, '2026-12-17T00:00:00.000Z');
    assert.notEqual(first.eventId, second.eventId);
    assert.equal(first.nodeId, 'task-1');
    assert.equal(first.data.durationMs, 12);
    assert.equal(first.data.error.code, 'ERR');
    assert.equal(first.data.error.stack, undefined);
    assert.equal(first.data.rawKey, undefined);
    assert.equal(first.data.headers, undefined);
    assert.equal(JSON.stringify(first).includes('wfk_secret'), false);
    assert.equal(JSON.stringify(first).includes('Bearer secret'), false);
    assert.equal(second.executionId, null);
  });

  it('publishes only to listeners of the matching tenant and execution', () => {
    const publisher = createTracePublisher();
    const seenA = [];
    const seenB = [];
    const seenOtherExecution = [];

    const stopA = publisher.subscribe('tenant-a', 'exec-a', (event) => seenA.push(event));
    publisher.subscribe('tenant-b', 'exec-a', (event) => seenB.push(event));
    publisher.subscribe('tenant-a', 'exec-b', (event) => seenOtherExecution.push(event));

    assert.equal(
      publisher.publish({
        tenantId: 'tenant-a',
        executionId: 'exec-a',
        type: 'NODE_STARTED',
        nodeId: 'task-1',
        status: 'RUNNING',
      }),
      1,
    );
    assert.equal(seenA.length, 1);
    assert.equal(seenA[0].executionId, 'exec-a');
    assert.equal(seenB.length, 0);
    assert.equal(seenOtherExecution.length, 0);

    stopA();
    stopA();
    assert.equal(publisher.subscriberCount(), 2);
    publisher.clear();
    assert.equal(publisher.subscriberCount(), 0);
  });
});
