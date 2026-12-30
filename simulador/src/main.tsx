import { createRoot } from 'react-dom/client';
import App from './App';

// La escena posee recursos GPU: se monta una sola vez en desarrollo.
createRoot(document.getElementById('root')!).render(<App />);
