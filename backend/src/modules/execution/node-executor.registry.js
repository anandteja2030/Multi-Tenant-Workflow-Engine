import { env } from '../../config/env.js';
import { createCompensationRegistry } from './compensation.registry.js';
import { NodeExecutionError } from './execution.errors.js';
import { evaluateCondition, parseConditionExpression } from './expression.js';
import { performHttpRequest, parseHttpRequestConfig } from './http-task.js';
import { createSandboxManager } from '../sandbox/sandbox.manager.js';
import {
  assertAllowedKeys,
  isPlainObject,
  parseIntegerSetting,
  parseNodeConfig,
} from './safe-config.js';

function defaultSleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function prepareCompensation(config, nodeId, compensationRegistry) {
  try {
    return compensationRegistry.validateConfig(config);
  } catch (error) {
    const reason =
      error instanceof NodeExecutionError ? error.message : 'Compensation configuration is invalid.';
    throw new NodeExecutionError(
      'INVALID_COMPENSATION_CONFIG',
      `Node "${nodeId}" has an invalid compensation configuration: ${reason}`,
    );
  }
}

/**
 * Builds the modular node executor registry. Add new node handlers here later
 * without changing the state machine or persistence layer.
 */
export function createNodeExecutorRegistry(options = {}) {
  const httpDefaults = {
    defaultTimeoutMs: options.httpDefaults?.defaultTimeoutMs ?? env.HTTP_TASK_TIMEOUT_MS,
    defaultMaxRetries: options.httpDefaults?.defaultMaxRetries ?? env.HTTP_TASK_MAX_RETRIES,
    defaultRetryBackoffMs:
      options.httpDefaults?.defaultRetryBackoffMs ?? env.HTTP_TASK_RETRY_BACKOFF_MS,
    allowPrivateNetwork: options.httpDefaults?.allowPrivateNetwork,
  };
  const fetchImpl = options.fetchImpl ?? globalThis.fetch;
  const sleep = options.sleep ?? defaultSleep;
  const now = options.now ?? (() => Date.now());
  const compensationRegistry =
    options.compensationRegistry ??
    createCompensationRegistry({ httpDefaults, fetchImpl, sleep, now });
  // Honor the documented SANDBOX_* environment limits. Before this wiring,
  // callers that did not pass sandboxConfig silently received defaults even
  // when SANDBOX_MAX_CONCURRENT_WORKERS and related variables were set.
  const sandboxConfig = options.sandboxConfig ?? {
    maxExecutionTimeMs: env.SANDBOX_MAX_EXECUTION_TIME_MS,
    maxScriptBytes: env.SANDBOX_MAX_SCRIPT_BYTES,
    maxInputBytes: env.SANDBOX_MAX_INPUT_BYTES,
    maxOutputBytes: env.SANDBOX_MAX_OUTPUT_BYTES,
    maxWorkerMemoryMb: env.SANDBOX_MAX_WORKER_MEMORY_MB,
    maxConcurrentWorkers: env.SANDBOX_MAX_CONCURRENT_WORKERS,
    workerStartupTimeoutMs: env.SANDBOX_WORKER_STARTUP_TIMEOUT_MS,
    workerShutdownTimeoutMs: env.SANDBOX_WORKER_SHUTDOWN_TIMEOUT_MS,
  };
  const sandboxManager =
    options.sandboxManager ?? createSandboxManager({ config: sandboxConfig });

  function prepareNode(node) {
    if (!node || typeof node !== 'object') {
      throw new NodeExecutionError('INVALID_NODE_CONFIGURATION', 'A node is invalid.');
    }

    if (node.type === 'trigger') {
      return Object.freeze({ nodeId: node.id, nodeType: 'trigger', data: node.data });
    }

    if (node.type === 'end') {
      return Object.freeze({ nodeId: node.id, nodeType: 'end', data: node.data });
    }

    if (node.type === 'condition') {
      let parsedExpression;
      try {
        parsedExpression = parseConditionExpression(node.data?.expression);
      } catch (error) {
        throw new NodeExecutionError(
          'INVALID_CONDITION_EXPRESSION',
          `Condition node "${node.id}" has an invalid expression: ${error.message}`,
        );
      }
      return Object.freeze({
        nodeId: node.id,
        nodeType: 'condition',
        label: node.data?.label ?? '',
        parsedExpression,
      });
    }

    if (node.type !== 'task') {
      throw new NodeExecutionError(
        'UNSUPPORTED_NODE_TYPE',
        `Node "${node.id}" has an unsupported type.`,
      );
    }

    const action = node.data?.action;
    const parsedConfig = parseNodeConfig(node.data?.config);

    if (action === 'http_request') {
      const compensation = prepareCompensation(
        parsedConfig.compensation,
        node.id,
        compensationRegistry,
      );
      const request = parseHttpRequestConfig(parsedConfig, httpDefaults);
      return Object.freeze({
        nodeId: node.id,
        nodeType: 'task',
        action,
        label: node.data?.label ?? '',
        config: request,
        compensation,
      });
    }

    if (action === 'transform_data' || action === 'transform_script') {
      assertAllowedKeys(
        parsedConfig,
        ['note', 'script', 'compensation'],
        `${action} configuration`,
      );
      if (
        parsedConfig.note !== undefined &&
        (typeof parsedConfig.note !== 'string' || parsedConfig.note.length > 500)
      ) {
        throw new NodeExecutionError(
          'INVALID_TASK_CONFIG',
          'transform note must be a string of at most 500 characters.',
        );
      }
      if (parsedConfig.script !== undefined) {
        if (typeof parsedConfig.script !== 'string' || parsedConfig.script.trim().length === 0) {
          throw new NodeExecutionError(
            'INVALID_TASK_CONFIG',
            'transform script must be a non-empty string.',
          );
        }
      }
      const compensation = prepareCompensation(
        parsedConfig.compensation,
        node.id,
        compensationRegistry,
      );
      return Object.freeze({
        nodeId: node.id,
        nodeType: 'task',
        action: 'transform_data',
        label: node.data?.label ?? '',
        config: Object.freeze({
          note: parsedConfig.note ?? null,
          script: parsedConfig.script?.trim() ?? null,
        }),
        compensation,
      });
    }

    if (action === 'delay') {
      assertAllowedKeys(parsedConfig, ['delayMs', 'compensation'], 'delay configuration');
      const delayMs = parseIntegerSetting(parsedConfig.delayMs, {
        label: 'delayMs',
        min: 0,
        max: 5000,
        fallback: 0,
      });
      const compensation = prepareCompensation(
        parsedConfig.compensation,
        node.id,
        compensationRegistry,
      );
      return Object.freeze({
        nodeId: node.id,
        nodeType: 'task',
        action,
        label: node.data?.label ?? '',
        config: Object.freeze({ delayMs }),
        compensation,
      });
    }

    if (action === 'send_email') {
      assertAllowedKeys(
        parsedConfig,
        ['to', 'subject', 'body', 'compensation'],
        'send_email configuration',
      );
      if (
        typeof parsedConfig.to !== 'string' ||
        parsedConfig.to.trim().length === 0 ||
        parsedConfig.to.length > 254
      ) {
        throw new NodeExecutionError(
          'INVALID_TASK_CONFIG',
          'send_email requires a recipient in the "to" setting.',
        );
      }
      if (
        parsedConfig.subject !== undefined &&
        (typeof parsedConfig.subject !== 'string' || parsedConfig.subject.length > 200)
      ) {
        throw new NodeExecutionError(
          'INVALID_TASK_CONFIG',
          'send_email subject must be a string of at most 200 characters.',
        );
      }
      if (
        parsedConfig.body !== undefined &&
        (typeof parsedConfig.body !== 'string' || parsedConfig.body.length > 1000)
      ) {
        throw new NodeExecutionError(
          'INVALID_TASK_CONFIG',
          'send_email body must be a string of at most 1000 characters.',
        );
      }
      const compensation = prepareCompensation(
        parsedConfig.compensation,
        node.id,
        compensationRegistry,
      );
      return Object.freeze({
        nodeId: node.id,
        nodeType: 'task',
        action,
        label: node.data?.label ?? '',
        config: Object.freeze({
          to: parsedConfig.to.trim(),
          subject: parsedConfig.subject ?? '',
        }),
        compensation,
      });
    }

    throw new NodeExecutionError(
      'UNSUPPORTED_TASK_ACTION',
      `Task action "${String(action)}" is not supported.`,
    );
  }

  function prepareWorkflow(nodes) {
    const prepared = new Map();

    for (const node of nodes) {
      try {
        prepared.set(node.id, prepareNode(node));
      } catch (error) {
        if (error instanceof NodeExecutionError) {
          if (error.message.startsWith(`Node "${node.id}"`)) {
            throw error;
          }
          throw new NodeExecutionError(error.code, `Node "${node.id}": ${error.message}`);
        }
        throw error;
      }
    }

    return prepared;
  }

  async function executeNode(descriptor, context) {
    const { nodeId, nodeType } = descriptor;

    if (nodeType === 'trigger') {
      return { output: { triggered: true } };
    }

    if (nodeType === 'end') {
      return { output: { ended: true } };
    }

    if (nodeType === 'condition') {
      const branch = evaluateCondition(descriptor.parsedExpression, context.input ?? {});
      return {
        branch,
        output: { branch: branch ? 'true' : 'false' },
      };
    }

    if (descriptor.action === 'http_request') {
      const idempotencyScope = context.idempotencyScope ?? context.executionId;
      const result = await performHttpRequest(descriptor.config, {
        defaultTimeoutMs: httpDefaults.defaultTimeoutMs,
        deadlineAt: context.deadlineAt ?? null,
        idempotencyKey:
          descriptor.config.idempotencyKey ?? `${idempotencyScope}:${nodeId}`,
        attemptNumber: context.attemptNumber ?? 1,
        allowPrivateNetwork: httpDefaults.allowPrivateNetwork,
        fetchImpl,
        now,
      });
      return {
        output: {
          statusCode: result.statusCode,
          durationMs: result.durationMs,
          attempts: result.attempts,
        },
        retryCount: result.retryCount,
      };
    }

    if (descriptor.action === 'transform_data') {
      if (descriptor.config.script) {
        const startedAt = now();
        try {
          const result = await sandboxManager.execute({
            script: descriptor.config.script,
            input: context.input ?? null,
          });
          return {
            output: {
              transformed: true,
              result: result.output,
              durationMs: result.durationMs,
              ...(descriptor.config.note ? { note: descriptor.config.note } : {}),
            },
            retryCount: 0,
          };
        } catch (error) {
          throw new NodeExecutionError(
            error instanceof NodeExecutionError ? error.code : 'SANDBOX_ERROR',
            error instanceof NodeExecutionError
              ? error.message
              : 'The sandbox transformation failed.',
          );
        }
      }

      return {
        output: {
          transformed: true,
          ...(descriptor.config.note ? { note: descriptor.config.note } : {}),
        },
      };
    }

    if (descriptor.action === 'delay') {
      const { delayMs } = descriptor.config;
      if (context.deadlineAt !== null && now() + delayMs >= context.deadlineAt) {
        throw new NodeExecutionError('EXECUTION_TIMEOUT', 'Execution timeout reached.');
      }
      if (delayMs > 0) {
        await sleep(delayMs);
      }
      return { output: { waitedMs: delayMs } };
    }

    if (descriptor.action === 'send_email') {
      // No email provider is part of the approved free architecture. This
      // handler records a safe simulation result and does not send mail.
      return {
        output: {
          simulated: true,
          recipientCount: 1,
        },
      };
    }

    throw new NodeExecutionError('UNSUPPORTED_TASK_ACTION', 'Task action is not supported.');
  }

  return Object.freeze({
    compensationRegistry,
    prepareNode,
    prepareWorkflow,
    executeNode,
  });
}
