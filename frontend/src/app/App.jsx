import { BrowserRouter, Route, Routes } from 'react-router-dom';
import HomePage from '../pages/HomePage.jsx';
import WorkflowEditorPage from '../pages/WorkflowEditorPage.jsx';
import AdminDashboardPage from '../features/admin/AdminDashboardPage.jsx';
import ApiKeysPage from '../features/identity/ApiKeysPage.jsx';

export default function App() {
  return (
    <BrowserRouter>
      <Routes>
        <Route path="/" element={<HomePage />} />
        <Route path="/workflows/editor" element={<WorkflowEditorPage />} />
        <Route path="/workflows/:workflowId/edit" element={<WorkflowEditorPage />} />
        <Route path="/admin" element={<AdminDashboardPage />} />
        <Route path="/admin/dashboard" element={<AdminDashboardPage />} />
        <Route path="/keys" element={<ApiKeysPage />} />
        <Route path="*" element={<HomePage />} />
      </Routes>
    </BrowserRouter>
  );
}
