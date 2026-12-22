import { useEffect } from 'react';
import { ReactFlowProvider } from '@xyflow/react';
import { useParams } from 'react-router-dom';
import ExecutionTracePanel from '../features/execution/ExecutionTracePanel.jsx';
import DeadLetterPanel from '../features/execution/DeadLetterPanel.jsx';
import ConfigPanel from '../features/workflows/canvas/ConfigPanel.jsx';
import EditorToolbar from '../features/workflows/canvas/EditorToolbar.jsx';
import NodePalette from '../features/workflows/canvas/NodePalette.jsx';
import ValidationPanel from '../features/workflows/canvas/ValidationPanel.jsx';
import WorkflowCanvas from '../features/workflows/canvas/WorkflowCanvas.jsx';
import { useWorkflowStore } from '../features/workflows/canvas/workflowStore.js';
import {
  getApiErrorMessage,
  hasApiKey,
  subscribeApiKey,
} from '../services/apiClient.js';
import { workflowApi } from '../services/workflowApi.js';
import '../styles/workflow-editor.css';

export default function WorkflowEditorPage() {
  const { workflowId } = useParams();
  const loadWorkflow = useWorkflowStore((state) => state.loadWorkflow);
  const setMessage = useWorkflowStore((state) => state.setMessage);
  const setLoading = useWorkflowStore((state) => state.setLoading);
  const currentWorkflowId = useWorkflowStore((state) => state.workflowId);
  const isLoading = useWorkflowStore((state) => state.isLoading);
  const isDirty = useWorkflowStore((state) => state.isDirty);

  useEffect(() => {
    if (!workflowId || workflowId === currentWorkflowId) return undefined;

    let cancelled = false;
    const load = () => {
      setLoading(true);
      workflowApi
        .getWorkflow(workflowId)
        .then((response) => {
          if (!cancelled) loadWorkflow(response.data);
        })
        .catch((error) => {
          if (!cancelled) {
            setLoading(false);
            setMessage('error', `Could not load workflow: ${getApiErrorMessage(error)}`);
          }
        });
    };

    // Wait for the in-memory API key instead of sending a request that fails.
    if (hasApiKey()) {
      load();
    } else {
      setLoading(false);
      setMessage('error', 'Enter an API key in the toolbar to load this workflow.');
    }

    const unsubscribe = subscribeApiKey((present) => {
      if (present) {
        load();
      } else {
        setLoading(false);
      }
    });

    return () => {
      cancelled = true;
      unsubscribe();
    };
  }, [workflowId, currentWorkflowId, loadWorkflow, setMessage, setLoading]);

  useEffect(() => {
    if (!isDirty) return undefined;

    const handleBeforeUnload = (event) => {
      event.preventDefault();
      event.returnValue = '';
    };

    window.addEventListener('beforeunload', handleBeforeUnload);
    return () => window.removeEventListener('beforeunload', handleBeforeUnload);
  }, [isDirty]);

  useEffect(() => {
    const handleKeyDown = (event) => {
      const target = event.target;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable)
      ) {
        return;
      }

      const state = useWorkflowStore.getState();
      const modifier = event.ctrlKey || event.metaKey;
      const key = event.key.toLowerCase();

      if (modifier && key === 'z') {
        event.preventDefault();
        if (event.shiftKey) state.redo();
        else state.undo();
        return;
      }

      if (modifier && key === 'y') {
        event.preventDefault();
        state.redo();
        return;
      }

      if (modifier && key === 's') {
        event.preventDefault();
        state.saveDraft();
        return;
      }

      if (modifier && (event.key === 'Enter' || key === 'enter')) {
        event.preventDefault();
        state.validate();
        return;
      }

      if (event.key === 'Delete' || event.key === 'Backspace') {
        const hasSelection =
          state.nodes.some((node) => node.selected || node.id === state.selectedNodeId) ||
          state.edges.some((edge) => edge.selected || edge.id === state.selectedEdgeId);
        if (hasSelection) {
          event.preventDefault();
          if (window.confirm('Delete the selected nodes and edges? You can undo this action.')) {
            state.deleteSelection();
          }
        }
        return;
      }

      if (event.key === 'Escape') {
        state.clearSelection();
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, []);

  return (
    <ReactFlowProvider>
      <div className="editor-shell">
        <EditorToolbar />
        <div className="editor-layout">
          <aside className="editor-sidebar editor-sidebar--left" aria-label="Available nodes">
            <NodePalette />
          </aside>

          <section className="editor-center" aria-label="Workflow canvas">
            <div className="editor-canvas">
              <WorkflowCanvas />
              {isLoading ? (
                <div className="editor-loading" role="status" aria-live="polite">
                  Loading workflow…
                </div>
              ) : null}
            </div>
            <ValidationPanel />
          </section>

          <aside
            className="editor-sidebar editor-sidebar--right"
            aria-label="Selected node configuration and live execution tracing"
          >
            <ConfigPanel />
            <ExecutionTracePanel />
            <DeadLetterPanel />
          </aside>
        </div>
      </div>
    </ReactFlowProvider>
  );
}
