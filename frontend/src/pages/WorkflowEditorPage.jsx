import { useEffect } from 'react';
import { ReactFlowProvider } from '@xyflow/react';
import { useParams } from 'react-router-dom';
import ConfigPanel from '../features/workflows/canvas/ConfigPanel.jsx';
import EditorToolbar from '../features/workflows/canvas/EditorToolbar.jsx';
import NodePalette from '../features/workflows/canvas/NodePalette.jsx';
import ValidationPanel from '../features/workflows/canvas/ValidationPanel.jsx';
import WorkflowCanvas from '../features/workflows/canvas/WorkflowCanvas.jsx';
import { useWorkflowStore } from '../features/workflows/canvas/workflowStore.js';
import { getApiErrorMessage } from '../services/apiClient.js';
import { workflowApi } from '../services/workflowApi.js';
import '../styles/workflow-editor.css';

export default function WorkflowEditorPage() {
  const { workflowId } = useParams();
  const loadWorkflow = useWorkflowStore((state) => state.loadWorkflow);
  const setMessage = useWorkflowStore((state) => state.setMessage);
  const currentWorkflowId = useWorkflowStore((state) => state.workflowId);

  useEffect(() => {
    if (!workflowId || workflowId === currentWorkflowId) return undefined;

    let cancelled = false;

    workflowApi
      .getWorkflow(workflowId)
      .then((response) => {
        if (!cancelled) loadWorkflow(response.data);
      })
      .catch((error) => {
        if (!cancelled) {
          setMessage('error', `Could not load workflow: ${getApiErrorMessage(error)}`);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [workflowId, currentWorkflowId, loadWorkflow, setMessage]);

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
            </div>
            <ValidationPanel />
          </section>

          <aside
            className="editor-sidebar editor-sidebar--right"
            aria-label="Selected node configuration"
          >
            <ConfigPanel />
          </aside>
        </div>
      </div>
    </ReactFlowProvider>
  );
}
