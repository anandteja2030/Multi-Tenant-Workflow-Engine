import { create } from 'zustand';
import { getApiErrorMessage } from '../../services/apiClient.js';
import { executionApi } from '../../services/executionApi.js';
import { createTraceSocketClient } from '../../services/traceSocket.js';
import {
  applyTraceEvent,
  createInitialTraceState,
  reconcileDurableState,
} from './traceState.js';

let socketClient = null;
let reconcileGeneration = 0;

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function closeSocket() {
  if (!socketClient) return;
  const current = socketClient;
  socketClient = null;
  current.close();
}

export const useTraceStore = create((set, get) => ({
  ...createInitialTraceState(),
  executions: [],
  isLoadingExecutions: false,
  isStarting: false,
  traceNotice: null,

  dismissNotice() {
    set({ traceNotice: null });
  },

  async refreshExecutions(workflowId) {
    if (!workflowId) {
      set({ executions: [] });
      return;
    }
    set({ isLoadingExecutions: true });
    try {
      const result = await executionApi.listExecutions({
        workflowId,
        limit: 20,
        sort: '-createdAt',
      });
      set({ executions: Array.isArray(result.data) ? result.data : [], isLoadingExecutions: false });
    } catch (error) {
      set({
        isLoadingExecutions: false,
        traceNotice: `Could not load executions: ${getApiErrorMessage(error)}`,
      });
    }
  },

  async reconcileExecution(executionId) {
    const generation = ++reconcileGeneration;
    try {
      const [execution, nodes, history, saga] = await Promise.all([
        executionApi.getExecution(executionId),
        executionApi.getExecutionNodes(executionId),
        executionApi.getExecutionHistory(executionId),
        executionApi.getSaga(executionId).catch(() => null),
      ]);
      if (generation !== reconcileGeneration) return;
      set((state) =>
        state.executionId !== executionId
          ? state
          : reconcileDurableState(state, {
              execution: execution.data,
              nodes: nodes.data,
              history: history.data,
              saga: saga?.data ?? null,
            }),
      );
    } catch {
      // The live subscription snapshot remains visible. A later reconnect or
      // manual refresh can reconcile durable history again.
    }
  },

  async selectExecution(executionId) {
    if (!executionId) return;
    closeSocket();
    reconcileGeneration += 1;
    set({
      ...createInitialTraceState(),
      executionId,
      connectionStatus: 'connecting',
      traceNotice: null,
    });

    const client = createTraceSocketClient({
      executionId,
      getTicket: async (id) => {
        const response = await executionApi.createTraceTicket(id);
        return response.data.ticket;
      },
      onMessage: (message) => {
        if (socketClient !== client || get().executionId !== executionId) return;
        if (message.type === 'SUBSCRIPTION_ACCEPTED') {
          set((state) => applyTraceEvent(state, message));
          set({ connectionStatus: 'connected', subscriptionError: null });
          get().reconcileExecution(executionId);
          return;
        }
        if (message.type === 'SUBSCRIPTION_REJECTED') {
          set((state) => applyTraceEvent(state, message));
          set({ connectionStatus: 'disconnected' });
          client.close();
          return;
        }
        if (message.type === 'CONNECTION_ERROR') {
          set((state) => applyTraceEvent(state, message));
          return;
        }
        set((state) => applyTraceEvent(state, message));
      },
      onStatus: (status) => {
        if (socketClient !== client || get().executionId !== executionId) return;
        set({ connectionStatus: status });
      },
    });
    socketClient = client;
    await client.connect();
  },

  async startExecution(workflowId) {
    if (!workflowId || get().isStarting) return;
    set({ isStarting: true, traceNotice: null });
    let beforeIds = new Set(get().executions.map((item) => item.executionId));
    try {
      const initial = await executionApi.listExecutions({
        workflowId,
        limit: 20,
        sort: '-createdAt',
      });
      const items = Array.isArray(initial.data) ? initial.data : [];
      set({ executions: items });
      beforeIds = new Set(items.map((item) => item.executionId));
    } catch {
      // Use the list already in memory if a fresh baseline cannot be fetched.
    }

    let startError = null;
    const startPromise = executionApi
      .startExecution(workflowId)
      .then((result) => result)
      .catch((error) => {
        startError = error;
        return null;
      });

    let newExecutionId = null;
    for (let attempt = 0; attempt < 60; attempt += 1) {
      await sleep(100);
      if (startError) break;
      try {
        const result = await executionApi.listExecutions({
          workflowId,
          limit: 20,
          sort: '-createdAt',
        });
        const items = Array.isArray(result.data) ? result.data : [];
        set({ executions: items });
        const fresh = items.find((item) => !beforeIds.has(item.executionId));
        if (fresh) {
          newExecutionId = fresh.executionId;
          break;
        }
      } catch {
        // Keep trying until the start request finishes or the short window ends.
      }
    }

    if (startError) {
      set({
        isStarting: false,
        traceNotice: `Could not start execution: ${getApiErrorMessage(startError)}`,
      });
      return;
    }

    if (newExecutionId) {
      await get().selectExecution(newExecutionId);
    } else {
      set({
        traceNotice:
          'The execution started, but it was not found in time. Refresh the execution list.',
      });
    }

    await startPromise;
    set({ isStarting: false });
    await get().refreshExecutions(workflowId);
  },

  stopTracing() {
    reconcileGeneration += 1;
    closeSocket();
    set((state) => ({
      ...createInitialTraceState(),
      executions: state.executions,
      isLoadingExecutions: state.isLoadingExecutions,
      isStarting: state.isStarting,
      traceNotice: state.traceNotice,
    }));
  },

  disconnect() {
    reconcileGeneration += 1;
    closeSocket();
    set({
      ...createInitialTraceState(),
      executions: [],
      isLoadingExecutions: false,
      isStarting: false,
      traceNotice: null,
    });
  },
}));
