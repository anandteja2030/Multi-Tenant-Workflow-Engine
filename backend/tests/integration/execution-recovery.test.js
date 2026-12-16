import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { createServer } from 'node:http';
import { after, before, beforeEach, describe, it } from 'node:test';
import { MongoMemoryServer } from 'mongodb-memory-server';
import { connectDatabase, disconnectDatabase } from '../../src/db/connection.js';
import { createVerifiedTenantContext } from '../../src/db/tenant-context.js';
import { createExecutionEventRepository } from '../../src/modules/execution/execution-event.repository.js';
import { createExecutionRepository } from '../../src/modules/execution/execution.repository.js';
import { createExecutionServiceForModels } from '../../src/modules/execution/execution.service.js';
import { createNodeExecutionRepository } from '../../src/modules/execution/node-execution.repository.js';
import { recoverInterruptedExecutionsForAllTenants } from '../../src/modules/execution/recovery.js';
import { createSagaRepository } from '../../src/modules/execution/saga.repository.js';
import { createTenantRepository } from '../../src/modules/tenants/tenant.repository.js';
import { createWorkflowRepository } from '../../src/modules/workflows/workflow.repository.js';

const DB_NAME = 'workflow_engine';

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function trigger(id = 'trigger-1') {
  return {
    id,
    type: 'trigger',
    position: { x: 0, y: 0 },
    data: { label: 'Start', triggerType: 'manual', config: '' },
  };
}

function task(id, action, config = '', label = id) {
  return {
    id,
    type: 'task',
    position: { x: 0, y: 0 },
    data: { label, action, config },
  };
}

function end(id = 'end-1', label = 'Done') {
  return { id, type: 'end', position: { x: 0, y: 0 }, data: { label, summary: '' } };
}

function edge(source, target, sourceHandle = null, id = `e-${source}-${target}-${sourceHandle ?? 'out'}`) {
  return {
    id,
    source,
    target,
    sourceHandle,
    targetHandle: null,
    label: null,
  };
}

function linearDraft(taskNodes, endNode = end()) {
  const nodes = [trigger(), ...taskNodes, endNode];
  const edges = [];

  for (let index = 0; index < nodes.length - 1; index += 1) {
    edges.push(edge(nodes[index].id, nodes[index + 1].id));
  }

  return { nodes, edges, viewport: { x: 0, y: 0, zoom: 1 } };
}

function snapshotFromDraft(draft) {
  return {
    nodes: draft.nodes.map((node) => ({ id: node.id, type: node.type, data: node.data })),
    edges: draft.edges.map((item) => ({
      id: item.id,
      source: item.source,
      target: item.target,
      sourceHandle: item.sourceHandle ?? null,
      targetHandle: item.targetHandle ?? null,
      label: item.label ?? null,
    })),
  };
}

describe('Week 2 recovery hardening integration', () => {
  let mongoServer;
  let models;
  let tenants;
  let workflows;
  let executionRepository;
  let nodeExecutionRepository;
  let executionEventRepository;
  let sagaRepository;
  let tenantA;
  let tenantB;
  let contextA;
  let contextB;

  let httpServer;
  let httpBase;
  let routeHandlers;
  let calls;

  before(async () => {
    mongoServer = await MongoMemoryServer.create({ instance: { dbName: DB_NAME } });
    const connection = await connectDatabase({
      uri: mongoServer.getUri(DB_NAME),
      dbName: DB_NAME,
    });
    models = connection.models;
    tenants = createTenantRepository(models);
    workflows = createWorkflowRepository(models);
    executionRepository = createExecutionRepository(models);
    nodeExecutionRepository = createNodeExecutionRepository(models);
    executionEventRepository = createExecutionEventRepository(models);
    sagaRepository = createSagaRepository(models);

    routeHandlers = new Map();
    calls = [];
    httpServer = createServer(async (request, response) => {
      response.on('error', () => {});
      const chunks = [];
      for await (const chunk of request) {
        chunks.push(chunk);
      }
      const path = new URL(request.url, 'http://localhost').pathname;
      const call = {
        path,
        method: request.method,
        headers: request.headers,
        body: Buffer.concat(chunks).toString('utf8'),
      };
      calls.push(call);
      const handler = routeHandlers.get(path);

      if (!handler) {
        response.statusCode = 404;
        response.setHeader('content-type', 'application/json');
        response.end(JSON.stringify({ error: 'not found' }));
        return;
      }

      const result = await handler({ request, count: calls.filter((item) => item.path === path).length });
      if (result.delayMs) {
        await sleep(result.delayMs);
      }
      if (response.destroyed || response.writableEnded) {
        return;
      }
      response.statusCode = result.status ?? 200;
      response.setHeader('content-type', 'application/json');
      response.end(JSON.stringify(result.body ?? { ok: true }));
    });
    await new Promise((resolve) => httpServer.listen(0, '127.0.0.1', resolve));
    httpBase = `http://127.0.0.1:${httpServer.address().port}`;
  });

  after(async () => {
    httpServer?.closeAllConnections?.();
    if (httpServer) {
      await new Promise((resolve) => httpServer.close(resolve));
    }
    await disconnectDatabase();
    if (mongoServer) {
      await mongoServer.stop();
    }
  });

  beforeEach(async () => {
    routeHandlers.clear();
    calls.length = 0;
    await Promise.all([
      models.ExecutionEvent.deleteMany({}),
      models.NodeExecution.deleteMany({}),
      models.Saga.deleteMany({}),
      models.Workflow.deleteMany({}),
      models.WorkflowExecution.deleteMany({}),
      models.Tenant.deleteMany({}),
    ]);

    tenantA = await tenants.create({ name: 'Tenant A', slug: 'tenant-a' });
    tenantB = await tenants.create({ name: 'Tenant B', slug: 'tenant-b' });
    contextA = createVerifiedTenantContext(tenantA._id);
    contextB = createVerifiedTenantContext(tenantB._id);
  });

  function httpTaskConfig(path, options = {}) {
    const config = {
      url: `${httpBase}${path}`,
      method: 'POST',
    };
    if (options.compensationPath) {
      config.compensation = {
        type: 'http_request',
        url: `${httpBase}${options.compensationPath}`,
        method: 'POST',
      };
      if (options.compensationMaxRetries !== undefined) {
        config.compensation.maxRetries = options.compensationMaxRetries;
      }
      if (options.compensationRetryBackoffMs !== undefined) {
        config.compensation.retryBackoffMs = options.compensationRetryBackoffMs;
      }
    }
    return JSON.stringify(config);
  }

  async function createWorkflow(context, slug, draft) {
    return workflows.create(context, { name: slug, slug, draft });
  }

  async function seedExecution({
    context,
    workflow,
    draft,
    status = 'PENDING',
    executionId = randomUUID(),
    error = null,
  }) {
    const snapshot = snapshotFromDraft(draft);
    const execution = await executionRepository.create(context, {
      executionId,
      workflowId: workflow._id,
      workflowRevision: workflow.draftRevision,
      workflowVersion: `draft:${workflow.draftRevision}`,
      workflowSnapshotHash: 'a'.repeat(64),
      workflowSnapshot: snapshot,
      status: 'PENDING',
      activeLock: workflow._id,
      input: null,
      progress: {
        totalNodes: snapshot.nodes.length,
        completedNodes: 0,
        skippedNodes: 0,
        failedNodes: 0,
        percent: 0,
      },
      retry: { totalRetries: 0 },
    });

    if (status !== 'PENDING') {
      await executionRepository.transition(context, executionId, 'RUNNING', {
        startedAt: new Date(),
        currentNodeId: snapshot.nodes[0]?.id ?? null,
      });
      if (status === 'COMPENSATING') {
        await executionRepository.transition(context, executionId, 'COMPENSATING', {
          error: error ?? {
            code: 'HTTP_TASK_FAILED',
            message: 'HTTP task failed with status 500.',
            nodeId: 'task-fail',
          },
          currentNodeId: 'task-fail',
        });
      } else if (status !== 'RUNNING') {
        throw new Error(`Unsupported seed status: ${status}`);
      }
    }

    return { execution, snapshot };
  }

  function sagaStep({
    stepId,
    action = 'http_request',
    label = stepId,
    status = 'COMPLETED',
    compensatable = true,
    compensationStatus,
    attempts = 0,
    attemptHistory = [],
    lastError = null,
    error = null,
  }) {
    const now = new Date();
    return {
      stepId,
      action,
      label,
      status,
      compensatable,
      compensation: {
        handler: compensatable ? (action === 'http_request' ? 'http_request' : 'noop') : null,
        status: compensatable ? (compensationStatus ?? 'PENDING') : 'NOT_REQUIRED',
        attempts,
        attemptHistory,
        lastError,
        startedAt: null,
        compensatedAt: null,
      },
      forwardResult: status === 'COMPLETED' ? { statusCode: 200, durationMs: 1, attempts: 1 } : null,
      retryCount: 0,
      error,
      startedAt: now,
      completedAt: now,
    };
  }

  async function seedNodes(context, executionId, workflowId, snapshot, statuses = {}) {
    await nodeExecutionRepository.initializeForExecution(context, {
      executionId,
      workflowId,
      nodes: snapshot.nodes,
    });
    const now = new Date();

    for (const [nodeId, status] of Object.entries(statuses)) {
      const updates = { status };
      if (status !== 'PENDING') {
        updates.startedAt = now;
      }
      if (['COMPLETED', 'FAILED', 'SKIPPED'].includes(status)) {
        updates.completedAt = now;
      }
      if (status === 'FAILED') {
        updates.error = { code: 'HTTP_TASK_FAILED', message: 'HTTP task failed with status 500.' };
      }
      if (status === 'SKIPPED') {
        updates.skipReason = 'execution_interrupted';
      }
      await nodeExecutionRepository.updateNode(context, executionId, nodeId, updates);
    }
  }

  async function seedSaga(context, { executionId, workflowId, status, failureReason = null, steps }) {
    return sagaRepository.create(context, {
      sagaId: randomUUID(),
      workflowExecutionId: executionId,
      workflowId,
      status,
      failureReason,
      compensationSummary: { requiredSteps: 0, completedSteps: 0, failedSteps: 0, pendingSteps: 0 },
      steps,
      startedAt: new Date(),
    });
  }

  function makeService(envConfig) {
    return createExecutionServiceForModels(models, envConfig ? { envConfig } : {});
  }

  it('repeated recovery invocation is idempotent and does not repeat compensation', async () => {
    routeHandlers.set('/comp-1', () => ({ status: 200 }));
    const draft = linearDraft([
      task('task-1', 'http_request', httpTaskConfig('/unused', { compensationPath: '/comp-1' })),
    ]);
    const workflow = await createWorkflow(contextA, 'recover-repeat', draft);
    const { execution, snapshot } = await seedExecution({
      context: contextA,
      workflow,
      draft,
      status: 'COMPENSATING',
      error: { code: 'HTTP_TASK_FAILED', message: 'HTTP task failed with status 500.', nodeId: 'task-fail' },
    });
    await seedNodes(contextA, execution.executionId, workflow._id, snapshot, {
      'trigger-1': 'COMPLETED',
      'task-1': 'COMPLETED',
    });
    await seedSaga(contextA, {
      executionId: execution.executionId,
      workflowId: workflow._id,
      status: 'COMPENSATING',
      failureReason: execution.error,
      steps: [sagaStep({ stepId: 'task-1', compensationStatus: 'PENDING' })],
    });

    const service = makeService();
    const first = await service.recoverInterruptedExecutions(contextA);
    assert.deepEqual(first, [{ executionId: execution.executionId, status: 'COMPENSATED' }]);
    assert.equal(calls.filter((call) => call.path === '/comp-1').length, 1);

    const second = await service.recoverInterruptedExecutions(contextA);
    const third = await makeService().recoverInterruptedExecutions(contextA);
    assert.deepEqual(second, []);
    assert.deepEqual(third, []);
    assert.equal(calls.filter((call) => call.path === '/comp-1').length, 1);

    const storedExecution = await executionRepository.findByExecutionId(
      contextA,
      execution.executionId,
    );
    assert.equal(storedExecution.status, 'COMPENSATED');
    assert.equal(storedExecution.activeLock, undefined);
    assert.equal(storedExecution.recovery.attempts, 1);
    assert.ok(storedExecution.recovery.completedAt);
    assert.equal(storedExecution.recovery.claimId, undefined);

    const events = await executionEventRepository.listByExecution(contextA, execution.executionId);
    assert.equal(events.filter((event) => event.toState === 'COMPENSATED').length, 1);
  });

  it('prevents concurrent recovery attempts from processing the same execution', async () => {
    routeHandlers.set('/comp-slow', () => ({ status: 200, delayMs: 150 }));
    const draft = linearDraft([
      task('task-1', 'http_request', httpTaskConfig('/unused', { compensationPath: '/comp-slow' })),
    ]);
    const workflow = await createWorkflow(contextA, 'recover-concurrent', draft);
    const { execution, snapshot } = await seedExecution({
      context: contextA,
      workflow,
      draft,
      status: 'COMPENSATING',
    });
    await seedNodes(contextA, execution.executionId, workflow._id, snapshot, {
      'trigger-1': 'COMPLETED',
      'task-1': 'COMPLETED',
    });
    await seedSaga(contextA, {
      executionId: execution.executionId,
      workflowId: workflow._id,
      status: 'COMPENSATING',
      steps: [sagaStep({ stepId: 'task-1', compensationStatus: 'PENDING' })],
    });

    const service = makeService();
    const [first, second] = await Promise.all([
      service.recoverInterruptedExecutions(contextA),
      service.recoverInterruptedExecutions(contextA),
    ]);
    const allEntries = [...first, ...second];

    assert.equal(allEntries.length, 1);
    assert.equal(allEntries[0].executionId, execution.executionId);
    assert.equal(allEntries[0].status, 'COMPENSATED');
    assert.equal(calls.filter((call) => call.path === '/comp-slow').length, 1);

    const storedExecution = await executionRepository.findByExecutionId(
      contextA,
      execution.executionId,
    );
    assert.equal(storedExecution.status, 'COMPENSATED');
    assert.equal(storedExecution.recovery.attempts, 1);
    assert.equal(storedExecution.recovery.claimId, undefined);
  });

  it('recovers a crash after a forward request was sent but before persistence without repeating the request', async () => {
    routeHandlers.set('/fwd', () => ({ status: 200 }));
    routeHandlers.set('/comp-1', () => ({ status: 200 }));
    const draft = linearDraft([
      task('task-1', 'http_request', httpTaskConfig('/fwd', { compensationPath: '/comp-1' })),
    ]);
    const workflow = await createWorkflow(contextA, 'recover-forward-crash', draft);
    const { execution, snapshot } = await seedExecution({
      context: contextA,
      workflow,
      draft,
      status: 'RUNNING',
    });
    await executionRepository.updateFields(contextA, execution.executionId, {
      currentNodeId: 'task-1',
    });
    await seedNodes(contextA, execution.executionId, workflow._id, snapshot, {
      'trigger-1': 'COMPLETED',
      'task-1': 'RUNNING',
    });
    await seedSaga(contextA, {
      executionId: execution.executionId,
      workflowId: workflow._id,
      status: 'RUNNING',
      steps: [
        sagaStep({
          stepId: 'task-1',
          status: 'RUNNING',
          compensationStatus: 'PENDING',
        }),
      ],
    });

    const recovered = await makeService().recoverInterruptedExecutions(contextA);
    assert.deepEqual(recovered, [{ executionId: execution.executionId, status: 'FAILED' }]);
    assert.equal(calls.length, 0);

    const storedExecution = await executionRepository.findByExecutionId(
      contextA,
      execution.executionId,
    );
    assert.equal(storedExecution.status, 'FAILED');
    assert.equal(storedExecution.error.code, 'EXECUTION_INTERRUPTED');
    assert.equal(storedExecution.activeLock, undefined);
    assert.equal(storedExecution.recovery.attempts, 1);
    assert.ok(storedExecution.recovery.completedAt);

    const storedSaga = await sagaRepository.findByExecutionId(contextA, execution.executionId);
    assert.equal(storedSaga.status, 'FAILED');
    assert.equal(storedSaga.steps[0].status, 'UNCERTAIN');
    assert.equal(storedSaga.steps[0].error.code, 'EXTERNAL_OUTCOME_UNKNOWN');
    assert.equal(storedSaga.steps[0].compensation.status, 'PENDING');

    const storedNodes = await nodeExecutionRepository.listByExecution(
      contextA,
      execution.executionId,
    );
    const taskNode = storedNodes.find((node) => node.nodeId === 'task-1');
    assert.equal(taskNode.status, 'UNCERTAIN');
    assert.equal(taskNode.error.code, 'EXTERNAL_OUTCOME_UNKNOWN');

    const again = await makeService().recoverInterruptedExecutions(contextA);
    assert.deepEqual(again, []);
    assert.equal(calls.length, 0);
  });

  it('marks compensation with an unknown outcome UNCERTAIN and does not repeat it after a crash before persistence', async () => {
    routeHandlers.set('/comp-1', () => ({ status: 200 }));
    routeHandlers.set('/comp-2', () => ({ status: 200 }));
    const draft = linearDraft([
      task('task-1', 'http_request', httpTaskConfig('/unused-1', { compensationPath: '/comp-1' })),
      task('task-2', 'http_request', httpTaskConfig('/unused-2', { compensationPath: '/comp-2' })),
      task('task-3', 'http_request', httpTaskConfig('/unused-3')),
    ]);
    const workflow = await createWorkflow(contextA, 'recover-comp-uncertain', draft);
    const startedAt = new Date(Date.now() - 50);
    const { execution, snapshot } = await seedExecution({
      context: contextA,
      workflow,
      draft,
      status: 'COMPENSATING',
      error: { code: 'HTTP_TASK_FAILED', message: 'HTTP task failed with status 500.', nodeId: 'task-3' },
    });
    await seedNodes(contextA, execution.executionId, workflow._id, snapshot, {
      'trigger-1': 'COMPLETED',
      'task-1': 'COMPLETED',
      'task-2': 'COMPLETED',
      'task-3': 'FAILED',
    });
    const runningCompensation = sagaStep({
      stepId: 'task-1',
      compensationStatus: 'RUNNING',
    });
    runningCompensation.compensation.startedAt = startedAt;
    await seedSaga(contextA, {
      executionId: execution.executionId,
      workflowId: workflow._id,
      status: 'COMPENSATING',
      failureReason: execution.error,
      steps: [
        runningCompensation,
        sagaStep({ stepId: 'task-2', compensationStatus: 'PENDING' }),
        sagaStep({
          stepId: 'task-3',
          status: 'FAILED',
          compensatable: false,
          error: { code: 'HTTP_TASK_FAILED', message: 'HTTP task failed with status 500.' },
        }),
      ],
    });

    const recovered = await makeService().recoverInterruptedExecutions(contextA);
    assert.deepEqual(recovered, [{ executionId: execution.executionId, status: 'FAILED' }]);
    assert.deepEqual(
      calls.map((call) => call.path),
      ['/comp-2'],
    );

    const storedExecution = await executionRepository.findByExecutionId(
      contextA,
      execution.executionId,
    );
    assert.equal(storedExecution.status, 'FAILED');
    assert.equal(storedExecution.activeLock, undefined);
    assert.equal(storedExecution.output.compensation.status, 'PARTIAL');
    assert.deepEqual(storedExecution.output.compensation.completedStepIds, ['task-2']);
    assert.deepEqual(storedExecution.output.compensation.failedSteps, []);
    assert.equal(storedExecution.output.compensation.uncertainSteps.length, 1);
    assert.equal(storedExecution.output.compensation.uncertainSteps[0].stepId, 'task-1');
    assert.equal(
      storedExecution.output.compensation.uncertainSteps[0].error.code,
      'EXTERNAL_OUTCOME_UNKNOWN',
    );

    const storedSaga = await sagaRepository.findByExecutionId(contextA, execution.executionId);
    assert.equal(storedSaga.status, 'PARTIALLY_COMPENSATED');
    assert.deepEqual(storedSaga.compensationSummary, {
      requiredSteps: 2,
      completedSteps: 1,
      failedSteps: 0,
      pendingSteps: 0,
      uncertainSteps: 1,
    });
    const stepOne = storedSaga.steps.find((step) => step.stepId === 'task-1');
    assert.equal(stepOne.compensation.status, 'UNCERTAIN');
    assert.equal(stepOne.compensation.attempts, 1);
    assert.equal(stepOne.compensation.attemptHistory.length, 1);
    assert.equal(stepOne.compensation.attemptHistory[0].status, 'UNCERTAIN');
    assert.equal(stepOne.compensation.attemptHistory[0].error.code, 'EXTERNAL_OUTCOME_UNKNOWN');
    assert.equal(
      storedSaga.steps.find((step) => step.stepId === 'task-2').compensation.status,
      'COMPLETED',
    );

    const again = await makeService().recoverInterruptedExecutions(contextA);
    assert.deepEqual(again, []);
    assert.deepEqual(
      calls.map((call) => call.path),
      ['/comp-2'],
    );
  });

  it('represents uncertain external outcomes explicitly and does not confuse them with local task failures', async () => {
    routeHandlers.set('/never-called', () => ({ status: 200 }));
    const externalDraft = linearDraft([
      task(
        'task-1',
        'http_request',
        httpTaskConfig('/never-called', { compensationPath: '/never-called-comp' }),
      ),
    ]);
    const localDraft = linearDraft([task('task-1', 'transform_data', '{"note":"local"}')]);
    const externalWorkflow = await createWorkflow(contextA, 'uncertain-external', externalDraft);
    const localWorkflow = await createWorkflow(contextA, 'uncertain-local', localDraft);

    const externalSeed = await seedExecution({
      context: contextA,
      workflow: externalWorkflow,
      draft: externalDraft,
      status: 'RUNNING',
    });
    const localSeed = await seedExecution({
      context: contextA,
      workflow: localWorkflow,
      draft: localDraft,
      status: 'RUNNING',
    });

    await seedNodes(
      contextA,
      externalSeed.execution.executionId,
      externalWorkflow._id,
      externalSeed.snapshot,
      { 'trigger-1': 'COMPLETED', 'task-1': 'RUNNING' },
    );
    await seedNodes(
      contextA,
      localSeed.execution.executionId,
      localWorkflow._id,
      localSeed.snapshot,
      { 'trigger-1': 'COMPLETED', 'task-1': 'RUNNING' },
    );
    await seedSaga(contextA, {
      executionId: externalSeed.execution.executionId,
      workflowId: externalWorkflow._id,
      status: 'RUNNING',
      steps: [sagaStep({ stepId: 'task-1', status: 'RUNNING' })],
    });
    await seedSaga(contextA, {
      executionId: localSeed.execution.executionId,
      workflowId: localWorkflow._id,
      status: 'RUNNING',
      steps: [
        sagaStep({
          stepId: 'task-1',
          action: 'transform_data',
          status: 'RUNNING',
          compensatable: false,
        }),
      ],
    });

    const recovered = await makeService().recoverInterruptedExecutions(contextA);
    assert.equal(recovered.length, 2);
    assert.ok(recovered.every((entry) => entry.status === 'FAILED'));
    assert.equal(calls.length, 0);

    const externalSaga = await sagaRepository.findByExecutionId(
      contextA,
      externalSeed.execution.executionId,
    );
    assert.equal(externalSaga.steps[0].status, 'UNCERTAIN');
    assert.equal(externalSaga.steps[0].error.code, 'EXTERNAL_OUTCOME_UNKNOWN');
    const externalNode = (
      await nodeExecutionRepository.listByExecution(contextA, externalSeed.execution.executionId)
    ).find((node) => node.nodeId === 'task-1');
    assert.equal(externalNode.status, 'UNCERTAIN');
    assert.equal(externalNode.error.code, 'EXTERNAL_OUTCOME_UNKNOWN');

    const localSaga = await sagaRepository.findByExecutionId(
      contextA,
      localSeed.execution.executionId,
    );
    assert.equal(localSaga.steps[0].status, 'FAILED');
    assert.equal(localSaga.steps[0].error.code, 'EXECUTION_INTERRUPTED');
    const localNode = (
      await nodeExecutionRepository.listByExecution(contextA, localSeed.execution.executionId)
    ).find((node) => node.nodeId === 'task-1');
    assert.equal(localNode.status, 'SKIPPED');
    assert.equal(localNode.skipReason, 'execution_interrupted');
  });

  it('keeps recovery tenant-scoped and recovers all tenants independently', async () => {
    const draft = linearDraft([task('task-1', 'transform_data', '{"note":"tenant"}')]);
    const workflowA = await createWorkflow(contextA, 'tenant-a-recovery', draft);
    const workflowB = await createWorkflow(contextB, 'tenant-b-recovery', draft);
    const sharedExecutionId = 'shared-recovery-id';

    const seedA = await seedExecution({
      context: contextA,
      workflow: workflowA,
      draft,
      status: 'RUNNING',
      executionId: sharedExecutionId,
    });
    const seedB = await seedExecution({
      context: contextB,
      workflow: workflowB,
      draft,
      status: 'RUNNING',
      executionId: sharedExecutionId,
    });
    await seedNodes(contextA, sharedExecutionId, workflowA._id, seedA.snapshot, {
      'trigger-1': 'COMPLETED',
      'task-1': 'RUNNING',
    });
    await seedNodes(contextB, sharedExecutionId, workflowB._id, seedB.snapshot, {
      'trigger-1': 'COMPLETED',
      'task-1': 'RUNNING',
    });
    await seedSaga(contextA, {
      executionId: sharedExecutionId,
      workflowId: workflowA._id,
      status: 'RUNNING',
      steps: [
        sagaStep({
          stepId: 'task-1',
          action: 'transform_data',
          status: 'RUNNING',
          compensatable: false,
        }),
      ],
    });
    await seedSaga(contextB, {
      executionId: sharedExecutionId,
      workflowId: workflowB._id,
      status: 'RUNNING',
      steps: [
        sagaStep({
          stepId: 'task-1',
          action: 'transform_data',
          status: 'RUNNING',
          compensatable: false,
        }),
      ],
    });

    const service = makeService();
    const recoveredB = await service.recoverInterruptedExecutions(contextB);
    assert.deepEqual(recoveredB, [{ executionId: sharedExecutionId, status: 'FAILED' }]);

    const storedA = await executionRepository.findByExecutionId(contextA, sharedExecutionId);
    assert.equal(storedA.status, 'RUNNING');
    assert.ok(storedA.activeLock);
    assert.equal(storedA.recovery?.attempts ?? 0, 0);
    const nodesA = await nodeExecutionRepository.listByExecution(contextA, sharedExecutionId);
    assert.equal(nodesA.find((node) => node.nodeId === 'task-1').status, 'RUNNING');
    const sagaA = await sagaRepository.findByExecutionId(contextA, sharedExecutionId);
    assert.equal(sagaA.status, 'RUNNING');
    assert.equal(sagaA.steps[0].status, 'RUNNING');
    const eventsA = await executionEventRepository.listByExecution(contextA, sharedExecutionId);
    assert.equal(eventsA.length, 0);

    const storedB = await executionRepository.findByExecutionId(contextB, sharedExecutionId);
    assert.equal(storedB.status, 'FAILED');
    assert.equal(storedB.recovery.attempts, 1);

    const recoveredAll = await recoverInterruptedExecutionsForAllTenants(models);
    assert.deepEqual(recoveredAll, [{ executionId: sharedExecutionId, status: 'FAILED' }]);

    const finalA = await executionRepository.findByExecutionId(contextA, sharedExecutionId);
    assert.equal(finalA.status, 'FAILED');
    assert.equal(finalA.recovery.attempts, 1);
    assert.equal(finalA.activeLock, undefined);
    const finalB = await executionRepository.findByExecutionId(contextB, sharedExecutionId);
    assert.equal(finalB.status, 'FAILED');
    assert.equal(finalB.recovery.attempts, 1);
  });

  it('handles repeated restart cycles, respects live claims, and takes over expired claims safely', async () => {
    const draft = linearDraft([task('task-1', 'transform_data', '{"note":"restart"}')]);
    const workflow = await createWorkflow(contextA, 'recover-restarts', draft);
    const { execution, snapshot } = await seedExecution({
      context: contextA,
      workflow,
      draft,
      status: 'RUNNING',
    });
    await seedNodes(contextA, execution.executionId, workflow._id, snapshot, {
      'trigger-1': 'COMPLETED',
      'task-1': 'RUNNING',
    });
    await seedSaga(contextA, {
      executionId: execution.executionId,
      workflowId: workflow._id,
      status: 'RUNNING',
      steps: [
        sagaStep({
          stepId: 'task-1',
          action: 'transform_data',
          status: 'RUNNING',
          compensatable: false,
        }),
      ],
    });

    await models.WorkflowExecution.updateOne(
      { tenantId: tenantA._id, executionId: execution.executionId },
      {
        $set: {
          recovery: {
            claimId: 'live-restart-claim',
            claimedAt: new Date(),
            claimExpiresAt: new Date(Date.now() + 60_000),
            attempts: 1,
            completedAt: null,
            lastError: null,
          },
        },
      },
    ).exec();

    const skipped = await makeService().recoverInterruptedExecutions(contextA);
    assert.deepEqual(skipped, []);
    const stillRunning = await executionRepository.findByExecutionId(
      contextA,
      execution.executionId,
    );
    assert.equal(stillRunning.status, 'RUNNING');
    assert.equal(stillRunning.recovery.attempts, 1);
    assert.equal(stillRunning.recovery.claimId, 'live-restart-claim');

    await models.WorkflowExecution.updateOne(
      { tenantId: tenantA._id, executionId: execution.executionId },
      { $set: { 'recovery.claimExpiresAt': new Date(Date.now() - 1_000) } },
    ).exec();

    const recovered = await makeService().recoverInterruptedExecutions(contextA);
    assert.deepEqual(recovered, [{ executionId: execution.executionId, status: 'FAILED' }]);
    const afterRecovery = await executionRepository.findByExecutionId(
      contextA,
      execution.executionId,
    );
    assert.equal(afterRecovery.status, 'FAILED');
    assert.equal(afterRecovery.recovery.attempts, 2);
    assert.ok(afterRecovery.recovery.completedAt);
    assert.equal(afterRecovery.recovery.claimId, undefined);
    const eventsAfterRecovery = await executionEventRepository.listByExecution(
      contextA,
      execution.executionId,
    );

    const nextRestart = await makeService().recoverInterruptedExecutions(contextA);
    const thirdRestart = await makeService().recoverInterruptedExecutions(contextA);
    assert.deepEqual(nextRestart, []);
    assert.deepEqual(thirdRestart, []);
    const afterRestarts = await executionRepository.findByExecutionId(
      contextA,
      execution.executionId,
    );
    assert.equal(afterRestarts.status, 'FAILED');
    assert.equal(afterRestarts.recovery.attempts, 2);
    assert.equal(
      (await executionEventRepository.listByExecution(contextA, execution.executionId)).length,
      eventsAfterRecovery.length,
    );
  });

  it('safely retries a recorded failed compensation on recovery and keeps later failures terminal', async () => {
    routeHandlers.set('/comp-retry', () => ({ status: 200 }));
    const draft = linearDraft([
      task('task-1', 'http_request', httpTaskConfig('/unused', { compensationPath: '/comp-retry' })),
      task('task-2', 'http_request', httpTaskConfig('/unused-2')),
    ]);
    const workflow = await createWorkflow(contextA, 'recover-failed-comp', draft);
    const failure = { code: 'HTTP_TASK_FAILED', message: 'HTTP task failed with status 500.', nodeId: 'task-2' };
    const { execution, snapshot } = await seedExecution({
      context: contextA,
      workflow,
      draft,
      status: 'COMPENSATING',
      error: failure,
    });
    await seedNodes(contextA, execution.executionId, workflow._id, snapshot, {
      'trigger-1': 'COMPLETED',
      'task-1': 'COMPLETED',
      'task-2': 'FAILED',
    });
    const failedAttemptAt = new Date(Date.now() - 100);
    await seedSaga(contextA, {
      executionId: execution.executionId,
      workflowId: workflow._id,
      status: 'COMPENSATING',
      failureReason: failure,
      steps: [
        sagaStep({
          stepId: 'task-1',
          compensationStatus: 'FAILED',
          attempts: 1,
          attemptHistory: [
            {
              attempt: 1,
              status: 'FAILED',
              startedAt: failedAttemptAt,
              completedAt: failedAttemptAt,
              durationMs: 0,
              error: { code: 'HTTP_TASK_FAILED', message: 'HTTP task failed with status 500.' },
            },
          ],
          lastError: { code: 'HTTP_TASK_FAILED', message: 'HTTP task failed with status 500.' },
        }),
        sagaStep({
          stepId: 'task-2',
          status: 'FAILED',
          compensatable: false,
          error: { code: 'HTTP_TASK_FAILED', message: 'HTTP task failed with status 500.' },
        }),
      ],
    });

    const recovered = await makeService().recoverInterruptedExecutions(contextA);
    assert.deepEqual(recovered, [{ executionId: execution.executionId, status: 'COMPENSATED' }]);
    assert.equal(calls.filter((call) => call.path === '/comp-retry').length, 1);
    assert.equal(
      calls.find((call) => call.path === '/comp-retry').headers['idempotency-key'],
      `${execution.executionId}:task-1:compensate`,
    );
    const storedSaga = await sagaRepository.findByExecutionId(contextA, execution.executionId);
    assert.equal(storedSaga.status, 'COMPENSATED');
    const retriedStep = storedSaga.steps.find((step) => step.stepId === 'task-1');
    assert.equal(retriedStep.compensation.status, 'COMPLETED');
    assert.equal(retriedStep.compensation.attempts, 2);
    assert.deepEqual(
      retriedStep.compensation.attemptHistory.map((attempt) => attempt.status),
      ['FAILED', 'SUCCEEDED'],
    );
    const storedExecution = await executionRepository.findByExecutionId(
      contextA,
      execution.executionId,
    );
    assert.equal(storedExecution.status, 'COMPENSATED');
    assert.equal(storedExecution.recovery.attempts, 1);
    assert.ok(storedExecution.recovery.completedAt);

    routeHandlers.set('/comp-fail-again', () => ({ status: 500 }));
    const draft2 = linearDraft([
      task(
        'task-1',
        'http_request',
        httpTaskConfig('/unused-3', { compensationPath: '/comp-fail-again' }),
      ),
      task('task-2', 'http_request', httpTaskConfig('/unused-4')),
    ]);
    const workflow2 = await createWorkflow(contextA, 'recover-failed-comp-2', draft2);
    const secondSeed = await seedExecution({
      context: contextA,
      workflow: workflow2,
      draft: draft2,
      status: 'COMPENSATING',
      error: failure,
    });
    await seedNodes(contextA, secondSeed.execution.executionId, workflow2._id, secondSeed.snapshot, {
      'trigger-1': 'COMPLETED',
      'task-1': 'COMPLETED',
      'task-2': 'FAILED',
    });
    await seedSaga(contextA, {
      executionId: secondSeed.execution.executionId,
      workflowId: workflow2._id,
      status: 'COMPENSATING',
      failureReason: failure,
      steps: [
        sagaStep({
          stepId: 'task-1',
          compensationStatus: 'FAILED',
          attempts: 1,
          attemptHistory: [
            {
              attempt: 1,
              status: 'FAILED',
              startedAt: failedAttemptAt,
              completedAt: failedAttemptAt,
              durationMs: 0,
              error: { code: 'HTTP_TASK_FAILED', message: 'HTTP task failed with status 500.' },
            },
          ],
          lastError: { code: 'HTTP_TASK_FAILED', message: 'HTTP task failed with status 500.' },
        }),
        sagaStep({
          stepId: 'task-2',
          status: 'FAILED',
          compensatable: false,
        }),
      ],
    });

    const secondRecovered = await makeService().recoverInterruptedExecutions(contextA);
    assert.deepEqual(secondRecovered, [
      { executionId: secondSeed.execution.executionId, status: 'FAILED' },
    ]);
    assert.equal(calls.filter((call) => call.path === '/comp-fail-again').length, 1);
    const secondSaga = await sagaRepository.findByExecutionId(
      contextA,
      secondSeed.execution.executionId,
    );
    assert.equal(secondSaga.status, 'PARTIALLY_COMPENSATED');
    assert.equal(secondSaga.steps[0].compensation.status, 'FAILED');
    assert.equal(secondSaga.steps[0].compensation.attempts, 2);
    assert.equal(secondSaga.steps[0].compensation.attemptHistory.length, 2);
    assert.equal(secondSaga.steps[0].compensation.attemptHistory[1].status, 'FAILED');

    const secondAgain = await makeService().recoverInterruptedExecutions(contextA);
    assert.deepEqual(secondAgain, []);
    assert.equal(calls.filter((call) => call.path === '/comp-fail-again').length, 1);
  });

  it('records sanitized recovery errors and continues recovering other executions', async () => {
    const badDraft = linearDraft([
      task(
        'task-1',
        'http_request',
        JSON.stringify({
          url: 'http://user:super-secret-password@example.com/hook',
          compensation: { type: 'noop' },
        }),
      ),
      task('task-2', 'http_request', httpTaskConfig('/unused-5')),
    ]);
    const goodDraft = linearDraft([task('task-1', 'transform_data', '{"note":"ok"}')]);
    const badWorkflow = await createWorkflow(contextA, 'recover-bad-config', badDraft);
    const goodWorkflow = await createWorkflow(contextA, 'recover-good-config', goodDraft);

    const badSeed = await seedExecution({
      context: contextA,
      workflow: badWorkflow,
      draft: badDraft,
      status: 'COMPENSATING',
    });
    await seedNodes(
      contextA,
      badSeed.execution.executionId,
      badWorkflow._id,
      badSeed.snapshot,
      { 'trigger-1': 'COMPLETED', 'task-1': 'COMPLETED', 'task-2': 'FAILED' },
    );
    await seedSaga(contextA, {
      executionId: badSeed.execution.executionId,
      workflowId: badWorkflow._id,
      status: 'COMPENSATING',
      steps: [
        sagaStep({ stepId: 'task-1', compensationStatus: 'PENDING' }),
        sagaStep({ stepId: 'task-2', status: 'FAILED', compensatable: false }),
      ],
    });

    const goodSeed = await seedExecution({
      context: contextA,
      workflow: goodWorkflow,
      draft: goodDraft,
      status: 'RUNNING',
    });
    await seedNodes(
      contextA,
      goodSeed.execution.executionId,
      goodWorkflow._id,
      goodSeed.snapshot,
      { 'trigger-1': 'COMPLETED', 'task-1': 'RUNNING' },
    );
    await seedSaga(contextA, {
      executionId: goodSeed.execution.executionId,
      workflowId: goodWorkflow._id,
      status: 'RUNNING',
      steps: [
        sagaStep({
          stepId: 'task-1',
          action: 'transform_data',
          status: 'RUNNING',
          compensatable: false,
        }),
      ],
    });

    const recovered = await makeService().recoverInterruptedExecutions(contextA);
    assert.equal(recovered.length, 2);
    assert.ok(
      recovered.every((entry) => entry.status === 'FAILED'),
      JSON.stringify(recovered),
    );

    const badExecution = await executionRepository.findByExecutionId(
      contextA,
      badSeed.execution.executionId,
    );
    assert.equal(badExecution.status, 'FAILED');
    assert.equal(badExecution.recovery.lastError.code, 'INVALID_TASK_CONFIG');
    assert.equal(
      JSON.stringify(badExecution.recovery.lastError).includes('super-secret-password'),
      false,
    );
    assert.deepEqual(Object.keys(badExecution.recovery.lastError).sort(), ['code', 'message']);

    const badSaga = await sagaRepository.findByExecutionId(
      contextA,
      badSeed.execution.executionId,
    );
    assert.equal(badSaga.status, 'PARTIALLY_COMPENSATED');
    const badStep = badSaga.steps.find((step) => step.stepId === 'task-1');
    assert.equal(badStep.compensation.status, 'PENDING');

    const goodExecution = await executionRepository.findByExecutionId(
      contextA,
      goodSeed.execution.executionId,
    );
    assert.equal(goodExecution.status, 'FAILED');
    assert.equal(goodExecution.error.code, 'EXECUTION_INTERRUPTED');
  });
});
