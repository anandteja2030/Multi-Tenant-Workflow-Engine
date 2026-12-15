import { apiClient } from './apiClient.js';

export const workflowApi = {
  async listWorkflows() {
    const response = await apiClient.get('/workflows');
    return response.data;
  },

  async getWorkflow(workflowId) {
    const response = await apiClient.get(`/workflows/${workflowId}`);
    return response.data;
  },

  async createWorkflow({ name, slug, draft }) {
    const response = await apiClient.post('/workflows', { name, slug, draft });
    return response.data;
  },

  async saveDraft(workflowId, { draft, draftRevision }) {
    const response = await apiClient.put(`/workflows/${workflowId}/draft`, {
      draft,
      draftRevision,
    });
    return response.data;
  },
};
