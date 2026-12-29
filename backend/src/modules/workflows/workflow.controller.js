export function serializeWorkflow(workflow) {
  return {
    id: String(workflow._id),
    name: workflow.name,
    slug: workflow.slug,
    draft: workflow.draft,
    draftRevision: workflow.draftRevision,
    nextVersion: workflow.nextVersion,
    latestVersion: workflow.latestVersion,
    hasWebhookToken: Boolean(workflow.webhookTokenHash),
    scheduleIntervalMs: workflow.scheduleIntervalMs ?? null,
    nextRunAt: workflow.nextRunAt ?? null,
    createdAt: workflow.createdAt,
    updatedAt: workflow.updatedAt,
  };
}

export function serializeWorkflowVersion(version) {
  return {
    id: String(version._id),
    workflowId: String(version.workflowId),
    version: version.version,
    draftRevision: version.draftRevision,
    triggerType: version.triggerType,
    scheduleConfig: version.scheduleConfig ?? null,
    scheduleIntervalMs: version.scheduleIntervalMs ?? null,
    snapshotHash: version.snapshotHash,
    note: version.note ?? '',
    publishedByKeyId: version.publishedByKeyId ?? null,
    publishedAt: version.createdAt,
    draft: version.draft,
  };
}

function serializeWebhook(webhookToken) {
  return {
    token: webhookToken,
    path: webhookToken ? `/api/v1/webhooks/${webhookToken}` : null,
    created: Boolean(webhookToken),
  };
}

export function createWorkflowController({ getService }) {
  if (typeof getService !== 'function') {
    throw new TypeError('A workflow service provider is required.');
  }

  return Object.freeze({
    async list(request, response) {
      const result = await getService().listWorkflowsPage(request.tenantContext, request.query);
      response.status(200).json({
        data: result.workflows.map(serializeWorkflow),
        pagination: result.pagination,
      });
    },

    async create(request, response) {
      const workflow = await getService().createWorkflow(request.tenantContext, request.body);
      response.status(201).json({ data: serializeWorkflow(workflow) });
    },

    async get(request, response) {
      const workflow = await getService().getWorkflow(
        request.tenantContext,
        request.params.workflowId,
      );
      response.status(200).json({ data: serializeWorkflow(workflow) });
    },

    async saveDraft(request, response) {
      const result = await getService().saveDraft(
        request.tenantContext,
        request.params.workflowId,
        request.body,
      );
      response.status(200).json({
        data: serializeWorkflow(result.workflow),
        validation: result.validation,
      });
    },

    async remove(request, response) {
      const deleted = await getService().deleteWorkflow(
        request.tenantContext,
        request.params.workflowId,
      );
      response.status(200).json({ data: { id: String(deleted._id), deleted: true } });
    },

    async publish(request, response) {
      const result = await getService().publishWorkflow(
        request.tenantContext,
        request.params.workflowId,
        request.body ?? {},
        { keyId: request.auth?.keyId ?? null },
      );
      response.status(201).json({
        data: {
          version: serializeWorkflowVersion(result.version),
          workflow: serializeWorkflow(result.workflow),
          webhook: serializeWebhook(result.webhookToken),
        },
      });
    },

    async listVersions(request, response) {
      const result = await getService().listWorkflowVersions(
        request.tenantContext,
        request.params.workflowId,
        request.query,
      );
      response.status(200).json({
        data: result.versions.map(serializeWorkflowVersion),
        pagination: result.pagination,
      });
    },

    async getVersion(request, response) {
      const version = await getService().getWorkflowVersion(
        request.tenantContext,
        request.params.workflowId,
        request.params.version,
      );
      response.status(200).json({ data: serializeWorkflowVersion(version) });
    },

    async rotateWebhookToken(request, response) {
      const result = await getService().rotateWebhookToken(
        request.tenantContext,
        request.params.workflowId,
      );
      response.status(201).json({
        data: {
          workflow: serializeWorkflow(result.workflow),
          webhook: serializeWebhook(result.webhookToken),
        },
      });
    },
  });
}
