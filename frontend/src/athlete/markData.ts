import type { VideoNote } from './studio';

/** A marked moment: a clip note at one frame, with the angles seen at that frame. */
export interface MarkData { mark: true; frame: number; angles?: Record<string, number> }
export const isMark = (n: VideoNote) => n.kind === 'note' && Array.isArray(n.timeline) && (n.timeline[0] as unknown as MarkData | undefined)?.mark === true;
export const markData = (n: VideoNote) => n.timeline?.[0] as unknown as MarkData;

export const MARK_LABELS = ['Touchdown', 'Toe-off', 'Fault', 'Good position'];
