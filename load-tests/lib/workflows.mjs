import { randomBytes } from 'node:crypto';
import { connectDatabase, disconnectDatabase } from '../../backend/src/db/connection.js';
import { createVerifiedTenantContext } from '../../backend/src/db/tenant-context.js';
import { createApiKeyRepository } from '../../backend/src/modules/identity/api-key.repository.js';
import { createApiKeyService } from '../../backend/src/modules/identity/api-key.service.js';
import { createTenantRepository } from '../../backend/src/modules/tenants/tenant.repository.js';
import { createWorkflowRepository } from '../../backend/src/modules/workflows/workflow.repository.js';

export const TEST_PEPPER = 'load-test-only-pepper-not-a-production-secret-1234567890';

export const FULL_SCOPES = Object.freeze([
  'workflows:read',
  'workflows:write',
  'keys:read',
  'keys:write',
  'executions:read',
  'executions:write',
  'dlq:read',
  'dlq:write',
]);

export const EXPECTED_STATUSES_BY_KIND = Object.freeze({
  delay_short: ['COMPLETED'],
  dag_small: ['COMPLETED'],
  condition: ['COMPLETED'],
  dag_large: ['COMPLETED'],
  sandbox: ['COMPLETED'],
  transient: ['COMPLETED'],
  compensation: ['COMPENSATED'],
  dlq: ['FAILED'],
  ws_long: ['COMPLETED'],
  recovery_long: ['FAILED'],
  recovery_retry: ['COMPLETED'],
});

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

function condition(id, expression, label = id) {
  return {
    id,
    type: 'condition',
    position: { x: 0, y: 0 },
    data: { label, expression },
  };
}

function end(id = 'end-1', label = 'Done') {
  return {
    id,
    type: 'end',
    position: { x: 0, y: 0 },
    data: { label, summary: '' },
  };
}

function edge(source, target, sourceHandle = null) {
  return {
    id: `e-${source}-${target}`,
    source,
    target,
    sourceHandle,
    targetHandle: null,
    label: sourceHandle,
  };
}

function delayTask(id, delayMs) {
  return task(id, 'delay', JSON.stringify({ delayMs }), `Delay ${delayMs} ms`);
}

function linearDraft(taskNodes) {
  const nodes = [trigger(), ...taskNodes, end()];
  const edges = [];
  for (let index = 0; index < nodes.length - 1; index += 1) {
    edges.push(edge(nodes[index].id, nodes[index + 1].id));
  }
  return { nodes, edges, viewport: { x: 0, y: 0, zoom: 1 } };
}

function httpConfig(mockBaseUrl, path, options = {}) {
  const config = {
    url: `${mockBaseUrl}${path}`,
    method: options.method ?? 'POST',
    timeoutMs: options.timeoutMs ?? 1000,
    ...(options.retryPolicy ? { retryPolicy: options.retryPolicy } : {}),
    ...(options.compensationPath
      ? {
          compensation: {
            type: 'http_request',
            url: `${mockBaseUrl}${options.compensationPath}`,
            method: 'POST',
            timeoutMs: 1000,
          },
        }
      : {}),
  };
  const serialized = JSON.stringify(config);
  if (serialized.length > 1000) {
    throw new Error(`HTTP task configuration is too long: ${serialized.length} chars.`);
  }
  return serialized;
}

const NO_RETRY_POLICY = Object.freeze({
  maxAttempts: 1,
  initialDelayMs: 0,
  maxDelayMs: 0,
  backoffMultiplier: 1,
  jitterRatio: 0,
  maxTotalRetryDurationMs: 0,
});

function transientPolicy(initialDelayMs = 100) {
  return {
    maxAttempts: 2,
    initialDelayMs,
    maxDelayMs: initialDelayMs,
    backoffMultiplier: 1,
    jitterRatio: 0,
    maxTotalRetryDurationMs: 5000,
    retryableStatusCodes: [503],
  };
}

export function buildDraft(kind, mockBaseUrl) {
  switch (kind) {
    case 'delay_short':
      return linearDraft([delayTask('task-1', 50)]);
    case 'dag_small':
      return linearDraft([delayTask('task-1', 20), delayTask('task-2', 20)]);
    case 'condition': {
      const nodes = [
        trigger(),
        condition('condition-1', 'input.amount >= 50', 'Amount threshold'),
        delayTask('task-true', 30),
        delayTask('task-false', 30),
        end('end-true', 'True done'),
        end('end-false', 'False done'),
      ];
      const edges = [
        edge('trigger-1', 'condition-1'),
        edge('condition-1', 'task-true', 'true'),
        edge('condition-1', 'task-false', 'false'),
        edge('task-true', 'end-true'),
        edge('task-false', 'end-false'),
      ];
      return { nodes, edges, viewport: { x: 0, y: 0, zoom: 1 } };
    }
    case 'dag_large': {
      const nodes = [
        trigger(),
        delayTask('task-1', 20),
        condition('condition-1', 'input.amount >= 50', 'Amount threshold'),
        delayTask('task-2', 30),
        delayTask('task-3', 30),
        delayTask('task-4', 20),
        end('end-true', 'True done'),
        end('end-false', 'False done'),
      ];
      const edges = [
        edge('trigger-1', 'task-1'),
        edge('task-1', 'condition-1'),
        edge('condition-1', 'task-2', 'true'),
        edge('condition-1', 'task-4', 'false'),
        edge('task-2', 'task-3'),
        edge('task-3', 'end-true'),
        edge('task-4', 'end-false'),
      ];
      return { nodes, edges, viewport: { x: 0, y: 0, zoom: 1 } };
    }
    case 'sandbox':
      return linearDraft([
        task(
          'task-1',
          'transform_data',
          JSON.stringify({ script: 'return { value: (input.value ?? 0) + 1 };' }),
          'Sandbox transform',
        ),
      ]);
    case 'transient':
      return linearDraft([
        task(
          'task-1',
          'http_request',
          httpConfig(mockBaseUrl, '/flaky', { retryPolicy: transientPolicy(100) }),
          'Transient mock call',
        ),
      ]);
    case 'compensation':
      return linearDraft([
        task(
          'task-1',
          'http_request',
          httpConfig(mockBaseUrl, '/ok', { compensationPath: '/compensate' }),
          'Compensatable call',
        ),
        task(
          'task-2',
          'http_request',
          httpConfig(mockBaseUrl, '/always-503', { retryPolicy: NO_RETRY_POLICY }),
          'Permanent failure call',
        ),
      ]);
    case 'dlq':
      return linearDraft([
        task(
          'task-1',
          'http_request',
          httpConfig(mockBaseUrl, '/always-503', { retryPolicy: NO_RETRY_POLICY }),
          'Permanent failure call',
        ),
      ]);
    case 'ws_long':
      return linearDraft([delayTask('task-1', 1500)]);
    case 'recovery_long':
      return linearDraft([delayTask('task-1', 5000)]);
    case 'recovery_retry':
      return linearDraft([
        task(
          'task-1',
          'http_request',
          httpConfig(mockBaseUrl, '/flaky', { retryPolicy: transientPolicy(1500) }),
          'Recovery retry call',
        ),
      ]);
    default:
      throw new Error(`Unsupported load-test workflow kind: ${kind}`);
  }
}

async function mapLimit(items, limit, worker) {
  const results = new Array(items.length);
  let cursor = 0;
  async function next() {
    while (cursor < items.length) {
      const index = cursor;
      cursor += 1;
      results[index] = await worker(items[index], index);
    }
  }
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, () => next()));
  return results;
}

/**
 * Seeds tenants, keys, and workflows into a fresh isolated test database.
 * This is bounded by the profile definition (at most 1,000 workflows for the
 * 1,000 VU target profile) and uses a concurrency limit of 10 writes.
 */
export async function seedDataset({
  uri,
  dbName,
  mockBaseUrl,
  tenants,
  perTenant,
  pattern,
  issueAdminKeys = true,
}) {
  if (!/loadtest/i.test(dbName) || !/^127\.0\.0\.1|^localhost/.test(uri.replace(/^mongodb:\/\//, ''))) {
    throw new Error('Load-test seeding requires a local isolated database named *loadtest*.');
  }

  const pepper = randomBytes(24).toString('base64url');
  const connection = await connectDatabase({ uri, dbName });
  const { models } = connection;
  const tenantRepository = createTenantRepository(models);
  const apiKeyService = createApiKeyService({
    repository: createApiKeyRepository(models),
    tenantRepository,
    pepper,
    pepperVersion: 1,
  });
  const workflowRepository = createWorkflowRepository(models);

  try {
    const tenantRecords = await mapLimit(
      Array.from({ length: tenants }, (_, index) => index),
      5,
      async (index) => {
        const slug = `lt-t${String(index + 1).padStart(2, '0')}`;
        const tenant = await tenantRepository.create({
          name: `Load Test Tenant ${index + 1}`,
          slug,
          status: 'active',
        });
        const context = createVerifiedTenantContext(tenant._id);
        const { rawKey } = await apiKeyService.createKey(context, { scopes: FULL_SCOPES });
        return { index, tenant, slug, context, rawKey };
      },
    );

    const workflowTasks = [];
    for (const tenantRecord of tenantRecords) {
      for (let index = 0; index < perTenant; index += 1) {
        workflowTasks.push({ tenantRecord, index });
      }
    }

    const workflowRecords = await mapLimit(workflowTasks, 10, async ({ tenantRecord, index }) => {
      const kind = pattern[index % pattern.length];
      const slug = `${tenantRecord.slug}-w${String(index + 1).padStart(3, '0')}`;
      const workflow = await workflowRepository.create(tenantRecord.context, {
        name: slug,
        slug,
        draft: buildDraft(kind, mockBaseUrl),
      });
      return {
        tenantSlug: tenantRecord.slug,
        workflowId: String(workflow._id),
        slug,
        kind,
        expectedStatuses: [...EXPECTED_STATUSES_BY_KIND[kind]],
      };
    });

    let tenantDashboardKey = null;
    let platformDashboardKey = null;
    if (issueAdminKeys) {
      const adminContext = tenantRecords[0].context;
      tenantDashboardKey = (
        await apiKeyService.createKey(
          adminContext,
          { scopes: FULL_SCOPES },
          { role: 'tenant_admin' },
        )
      ).rawKey;
      platformDashboardKey = (
        await apiKeyService.createKey(
          adminContext,
          { scopes: FULL_SCOPES },
          { role: 'platform_admin' },
        )
      ).rawKey;
    }

    const tenantKeys = Object.fromEntries(
      tenantRecords.map((record) => [record.slug, record.rawKey]),
    );

    return {
      pepper,
      manifest: {
        tenants: tenantRecords.map((record) => ({
          slug: record.slug,
          tenantId: String(record.tenant._id),
        })),
        tenantKeys,
        workflows: workflowRecords,
        dashboardKeys: {
          tenant: tenantDashboardKey,
          platform: platformDashboardKey,
        },
      },
    };
  } finally {
    await disconnectDatabase();
  }
}
