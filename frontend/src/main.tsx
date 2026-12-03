import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { TooltipProvider } from './components/ui/tooltip.tsx';
import { DesktopOnly } from './components/layout/DesktopOnly.tsx';

import './index.css';
import App from './App.tsx';

// Restore the theme picked with the theme button (dark by default).
try { if (localStorage.getItem('proven.theme') === 'light') document.body.classList.remove('dark'); } catch { /* private mode */ }

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <DesktopOnly>
      <TooltipProvider>
        <App />
      </TooltipProvider>
    </DesktopOnly>
  </StrictMode>,
);
