// The Flow's logic lives in Viewport (it drives Viewport's controls); its panel
// lives in the Telemetry sidebar. This tiny store carries the flow object across.
import { useSyncExternalStore } from 'react';
import type { ProvenFlow } from './useProvenFlow';

let current: ProvenFlow | null = null;
const listeners = new Set<() => void>();

export const flowStore = {
  set(f: ProvenFlow) {
    current = f;
    listeners.forEach((l) => l());
  },
  subscribe(l: () => void) {
    listeners.add(l);
    return () => listeners.delete(l);
  },
  get: () => current,
};

export function useFlowFromStore(): ProvenFlow | null {
  return useSyncExternalStore(flowStore.subscribe, flowStore.get, flowStore.get);
}
