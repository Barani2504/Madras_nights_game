import { createRoot } from 'react-dom/client';
import App from './App.tsx';
import { ErrorBoundary } from './components/ErrorBoundary.tsx';
import './index.css';

function mountApp(): void {
  createRoot(document.getElementById('root')!).render(
    <ErrorBoundary>
      <App />
    </ErrorBoundary>
  );
}

if (typeof location !== 'undefined' && new URLSearchParams(location.search).has('audit')) {
  // Ensure `?audit=1` binds synchronously before MarinaEngine constructor runs (fixes Bug #2).
  void import('./game/debug/auditHook')
    .then((m) => m.installAuditHook())
    .finally(() => mountApp());
} else {
  mountApp();
}
