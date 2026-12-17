import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import '../index.css';
import CoachApp from './CoachApp';

createRoot(document.getElementById('root')!).render(<StrictMode><CoachApp /></StrictMode>);
