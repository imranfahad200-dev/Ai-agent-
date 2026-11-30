import {createRoot} from 'react-dom/client';
import App from './App.tsx';
import {AgentErrorBoundary} from './components/AgentErrorBoundary.tsx';
import './index.css';

createRoot(document.getElementById('root')!).render(
  <AgentErrorBoundary>
    <App />
  </AgentErrorBoundary>
);
