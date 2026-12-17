import { requireTenantContext } from '../../db/tenant-context.js';
import { NotFoundError } from '../../shared/errors/index.js';
import {
  parseListDeadLettersQuery,
  parseReplayDeadLetterInput,
  parseResolveDeadLetterInput,
} from './dead-letter.schema.js';

export function createDeadLetterService({
  deadLetterRepository,
  executionService,
  tracePublisher,
  now = () => new Date(),
}) {
  if (!deadLetterRepository || !executionService) {
    throw new TypeError('Dead-letter service dependencies are required.');
  }

  async function requireRecord(context, dlqId) {
    const record = await deadLetterRepository.findByDlqId(context, dlqId);
    if (!record) {
      throw new NotFoundError('Dead-letter record not found.');
    }
    return record;
  }

  return Object.freeze({
    async listDeadLettersPage(context, query = {}) {
      requireTenantContext(context);
      const options = parseListDeadLettersQuery(query);
      return deadLetterRepository.listPage(context, options);
    },

    async getDeadLetter(context, dlqId) {
      requireTenantContext(context);
      return requireRecord(context, dlqId);
    },

    async listDeadLetterAttempts(context, dlqId) {
      requireTenantContext(context);
      const record = await requireRecord(context, dlqId);
      return {
        dlqId: record.dlqId,
        attempts: record.attemptHistory ?? [],
        retryPolicy: record.retryPolicy,
      };
    },

    async resolveDeadLetter(context, dlqId, rawInput, actor = {}) {
      const tenantId = requireTenantContext(context);
      const input = parseResolveDeadLetterInput(rawInput);
      const record = await deadLetterRepository.resolve(context, dlqId, {
        note: input.note ?? null,
        resolvedAt: now(),
        keyId: actor.keyId ?? null,
      });
      tracePublisher?.publish({
        tenantId,
        executionId: record.executionId,
        type: 'DLQ_ITEM_RESOLVED',
        nodeId: record.nodeId,
        status: record.status,
        data: {
          dlqId: record.dlqId,
          dlqStatus: record.status,
          resolutionType: 'MANUAL',
          failureCategory: record.failureCategory,
        },
      });
      return record;
    },

    async replayDeadLetter(context, dlqId, rawInput, actor = {}) {
      requireTenantContext(context);
      const input = parseReplayDeadLetterInput(rawInput);
      return executionService.replayDeadLetter(context, dlqId, input, actor);
    },
  });
}
