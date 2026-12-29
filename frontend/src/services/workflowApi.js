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

  async publishWorkflow(workflowId, note) {
    const response = await apiClient.post(
      `/workflows/${workflowId}/publish`,
      note ? { note } : {},
    );
    return response.data;
  },

  async listVersions(workflowId, params = {}) {
    const response = await apiClient.get(`/workflows/${workflowId}/versions`, { params });
    return response.data;
  },

  async getVersion(workflowId, version) {
    const response = await apiClient.get(`/workflows/${workflowId}/versions/${version}`);
    return response.data;
  },

  async rotateWebhookToken(workflowId) {
    const response = await apiClient.post(`/workflows/${workflowId}/webhook-token/rotate`);
    return response.data;
  },

  async deleteWorkflow(workflowId) {
    const response = await apiClient.delete(`/workflows/${workflowId}`);
    return response.data;
  },
};
