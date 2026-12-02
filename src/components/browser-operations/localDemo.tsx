import { createRoot } from 'react-dom/client';
import BrowserOperationsDashboard from './BrowserOperationsDashboard';
import '../../index.css';
const root = document.getElementById('root');
if (import.meta.env.DEV && root) createRoot(root).render(<BrowserOperationsDashboard/>);