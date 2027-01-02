// Rep counting contracts (docs/rep-counting/): what counts as one rep for an activity, and whether the
// camera may count it. Activities without an approved, implemented contract are counted by the athlete.
import DATA from './countingContracts.json';

export type CountingStatus = 'manual' | 'experimental automatic' | 'validated automatic for specified conditions';
export interface Contract {
  id: string; activity: string; rule_version: string; status: string; counting: CountingStatus; matches: string[];
  unit: string; sides: Record<string, string | string[]>; default_target: number | null;
}
const LIST = (DATA as unknown as { contracts: Contract[] }).contracts;
const norm = (s: string) => s.trim().toLowerCase();

/** The contract for an exercise by its exact library name, if one is written. */
export function contractFor(name: string | null | undefined): Contract | null {
  if (!name) return null;
  const n = norm(name);
  return LIST.find((c) => c.matches.some((m) => norm(m) === n)) ?? null;
}
/** Whether the camera counts this exercise: only under a contract that is implemented and released (experimental or validated). */
export function cameraCounts(name: string | null | undefined): boolean {
  const c = contractFor(name);
  return !!c && c.counting !== 'manual';
}
/** The label shown with a camera count. */
export const countingLabel = (name: string | null | undefined) => contractFor(name)?.counting === 'validated automatic for specified conditions' ? 'Camera count' : 'Camera count · experimental';
