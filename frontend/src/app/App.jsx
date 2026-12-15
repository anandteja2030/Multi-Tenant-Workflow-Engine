import { BrowserRouter, Route, Routes } from 'react-router-dom';
import HomePage from '../pages/HomePage.jsx';
import WorkflowEditorPage from '../pages/WorkflowEditorPage.jsx';

export default function App() {
  return (
    <BrowserRouter>
      <Routes>
        <Route path="/" element={<HomePage />} />
        <Route path="/workflows/editor" element={<WorkflowEditorPage />} />
        <Route path="/workflows/:workflowId/edit" element={<WorkflowEditorPage />} />
        <Route path="*" element={<HomePage />} />
      </Routes>
    </BrowserRouter>
  );
}
