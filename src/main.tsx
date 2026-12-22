import { createRoot } from 'react-dom/client';
import App from './App.tsx';
import { ErrorBoundary } from './components/ErrorBoundary.tsx';
import './index.css';

if (typeof location !== 'undefined' && new URLSearchParams(location.search).has('audit')) {
  void import('./game/debug/auditHook').then((m) => m.installAuditHook());
}

createRoot(document.getElementById('root')!).render(
  <ErrorBoundary>
    <App />
  </ErrorBoundary>
);
