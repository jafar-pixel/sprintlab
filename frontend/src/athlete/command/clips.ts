// Deleting a clip. A clip that is on an athlete's file and on the public site comes off the public
// site only; the athlete keeps it. Any other clip is deleted for good with its analysis.
import { deleteVideo, updateVideo } from '../api';
import type { Video } from '../api';

export const deleteLabel = (v: Video) => (v.library === 'public' && v.athlete_id ? 'Remove from public site' : 'Delete clip');
export const deleteQuestion = (v: Video) => (v.library === 'public' && v.athlete_id
  ? 'Take this clip off the public site? It stays in the athlete’s library.'
  : 'Delete this clip and its analysis for good?');

export async function removeClip(v: Video): Promise<'unpublished' | 'deleted'> {
  if (v.library === 'public' && v.athlete_id) { await updateVideo(v.id, { library: 'private' }); return 'unpublished'; }
  await deleteVideo(v);
  return 'deleted';
}
