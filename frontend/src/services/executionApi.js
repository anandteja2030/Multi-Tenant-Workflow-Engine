import { apiClient } from './apiClient.js';

export const executionApi = {
  async startExecution(workflowId, input) {
    const response = await apiClient.post('/executions', {
      workflowId,
      ...(input !== undefined ? { input } : {}),
    });
    return response.data;
  },

  async listExecutions(params = {}) {
    const response = await apiClient.get('/executions', { params });
    return response.data;
  },

  async getExecution(executionId) {
    const response = await apiClient.get(`/executions/${executionId}`);
    return response.data;
  },

  async getExecutionNodes(executionId) {
    const response = await apiClient.get(`/executions/${executionId}/nodes`);
    return response.data;
  },

  async getExecutionHistory(executionId) {
    const response = await apiClient.get(`/executions/${executionId}/history`);
    return response.data;
  },

  async getSaga(executionId) {
    const response = await apiClient.get(`/executions/${executionId}/saga`);
    return response.data;
  },

  async createTraceTicket(executionId) {
    const response = await apiClient.post(`/executions/${executionId}/trace-ticket`);
    return response.data;
  },
};
