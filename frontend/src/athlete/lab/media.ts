// Exercise demo media saved by the coach in storage ("storage:<bucket>/<path>").
// The app is cross-origin isolated, so stored pictures load with a signed link in CORS mode.
import { useEffect, useState } from 'react';
import { sb } from '../../proven/cloud';

export const MEDIA_BUCKET = 'exercise-library-media';
export const isStored = (src: string | null | undefined): src is string => !!src && src.startsWith('storage:');

export function parseStored(src: string): { bucket: string; path: string } | null {
  const m = src.match(/^storage:([^/]+)\/(.+)$/);
  return m ? { bucket: m[1], path: m[2] } : null;
}

const cache = new Map<string, { url: string; until: number }>();
export async function signedMedia(src: string): Promise<string | null> {
  const p = parseStored(src);
  if (!p || !sb) return null;
  const hit = cache.get(src);
  if (hit && hit.until > Date.now()) return hit.url;
  const { data } = await sb.storage.from(p.bucket).createSignedUrl(p.path, 3600);
  if (!data?.signedUrl) return null;
  cache.set(src, { url: data.signedUrl, until: Date.now() + 50 * 60_000 });
  return data.signedUrl;
}

/** The address to show a demo picture at: app files as they are, stored ones by signed link. */
export function useDemoSrc(src: string | null | undefined): string | null {
  const [url, setUrl] = useState<string | null>(isStored(src) ? cache.get(src)?.url ?? null : src ?? null);
  useEffect(() => {
    let on = true;
    if (!isStored(src)) { setUrl(src ?? null); return; }
    void signedMedia(src).then((u) => on && setUrl(u));
    return () => { on = false; };
  }, [src]);
  return url;
}

export const slug = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 60) || 'exercise';
export const kindOf = (f: File): 'image' | 'video' | null =>
  f.type.startsWith('video/') || /\.(mp4|mov|webm|m4v)$/i.test(f.name) ? 'video'
    : f.type.startsWith('image/') || /\.(gif|png|jpe?g|webp)$/i.test(f.name) ? 'image' : null;
