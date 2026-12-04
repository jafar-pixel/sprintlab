// PROVEN mode: the AI Flow runs the setup, calibration, analysis and
// measurement controls, so SprintLab's own buttons for those are hidden.
// Set to false to bring back the original SprintLab controls.
// Coaches can switch between "All tools" (SprintLab's full control panel next to the
// AI Flow — the default) and "AI flow" (the AI runs setup, calibration and measuring).
const TOOLS_KEY = 'proven.tools';
export const PROVEN_AI_CONTROLS: boolean = (() => { try { return localStorage.getItem(TOOLS_KEY) === 'ai'; } catch { return false; } })();
export function setToolsMode(mode: 'all' | 'ai') {
  try { localStorage.setItem(TOOLS_KEY, mode); } catch { /* ignore */ }
  window.location.reload();
}
