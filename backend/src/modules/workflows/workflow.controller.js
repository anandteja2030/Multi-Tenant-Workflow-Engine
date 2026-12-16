export function serializeWorkflow(workflow) {
  return {
    id: String(workflow._id),
    name: workflow.name,
    slug: workflow.slug,
    draft: workflow.draft,
    draftRevision: workflow.draftRevision,
    nextVersion: workflow.nextVersion,
    latestVersion: workflow.latestVersion,
    createdAt: workflow.createdAt,
    updatedAt: workflow.updatedAt,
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
  });
}
