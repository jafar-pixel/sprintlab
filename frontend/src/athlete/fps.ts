// The clip's real frame rate, read from the file itself (MP4 / MOV header: video track's
// sample count ÷ duration). Browsers don't expose it, and guessing 30 throws away 50–88% of
// a 60 / 120 / 240 fps iPhone clip. Reads only the header boxes (range requests for a URL).

type Read = (start: number, end: number) => Promise<Uint8Array>; // end exclusive

const u32 = (b: Uint8Array, o: number) => ((b[o] << 24) >>> 0) + (b[o + 1] << 16) + (b[o + 2] << 8) + b[o + 3];
const u64 = (b: Uint8Array, o: number) => u32(b, o) * 2 ** 32 + u32(b, o + 4);
const typ = (b: Uint8Array, o: number) => String.fromCharCode(b[o], b[o + 1], b[o + 2], b[o + 3]);

/** Boxes inside a buffer: [type, start of body, end]. */
function boxes(b: Uint8Array, from = 0, to = b.length): [string, number, number][] {
  const out: [string, number, number][] = [];
  let o = from;
  while (o + 8 <= to) {
    let size = u32(b, o), head = 8;
    const t = typ(b, o + 4);
    if (size === 1) { size = u64(b, o + 8); head = 16; } else if (size === 0) size = to - o;
    if (size < head || o + size > to) break;
    out.push([t, o + head, o + size]);
    o += size;
  }
  return out;
}

/** Frame rate from a 'moov' box body. null when no video track is found. */
export function fpsFromMoov(m: Uint8Array): number | null {
  for (const [t, s, e] of boxes(m)) {
    if (t !== 'trak') continue;
    const mdia = boxes(m, s, e).find((x) => x[0] === 'mdia');
    if (!mdia) continue;
    const kids = boxes(m, mdia[1], mdia[2]);
    const hdlr = kids.find((x) => x[0] === 'hdlr');
    if (!hdlr || typ(m, hdlr[1] + 8) !== 'vide') continue;
    const mdhd = kids.find((x) => x[0] === 'mdhd');
    const minf = kids.find((x) => x[0] === 'minf');
    if (!mdhd || !minf) continue;
    const v = m[mdhd[1]];
    const timescale = v === 1 ? u32(m, mdhd[1] + 20) : u32(m, mdhd[1] + 12);
    const duration = v === 1 ? u64(m, mdhd[1] + 24) : u32(m, mdhd[1] + 16);
    const stbl = boxes(m, minf[1], minf[2]).find((x) => x[0] === 'stbl');
    if (!stbl) continue;
    const stts = boxes(m, stbl[1], stbl[2]).find((x) => x[0] === 'stts');
    if (!stts || !timescale || !duration) continue;
    const n = u32(m, stts[1] + 4);
    let samples = 0;
    for (let i = 0; i < n; i++) samples += u32(m, stts[1] + 8 + i * 8);
    const fps = samples / (duration / timescale);
    return Number.isFinite(fps) && fps > 1 ? Math.round(fps * 1000) / 1000 : null;
  }
  return null;
}

/** Walk the file's top-level boxes to 'moov' and read the frame rate. */
export async function fpsOfFile(read: Read, size: number): Promise<number | null> {
  let o = 0;
  for (let guard = 0; guard < 64 && o + 8 <= size; guard++) {
    const h = await read(o, Math.min(size, o + 16));
    let len = u32(h, 0), head = 8;
    const t = typ(h, 4);
    if (len === 1) { len = u64(h, 8); head = 16; } else if (len === 0) len = size - o;
    if (len < head) return null;
    if (t === 'moov') {
      if (len > 64 * 1024 * 1024) return null;
      const body = await read(o + head, o + len);
      return fpsFromMoov(body);
    }
    o += len;
  }
  return null;
}

/** Frame rate of a Blob or URL (null when it can't be read; callers fall back to 30). */
export async function probeFps(src: Blob | string): Promise<number | null> {
  try {
    if (typeof src !== 'string') {
      return await fpsOfFile(async (a, b) => new Uint8Array(await src.slice(a, b).arrayBuffer()), src.size);
    }
    const head = await fetch(src, { headers: { Range: 'bytes=0-15' } });
    const total = Number(head.headers.get('content-range')?.split('/')[1] ?? head.headers.get('content-length'));
    if (head.status !== 206 || !Number.isFinite(total)) return null;
    return await fpsOfFile(async (a, b) => new Uint8Array(await (await fetch(src, { headers: { Range: `bytes=${a}-${b - 1}` } })).arrayBuffer()), total);
  } catch {
    return null;
  }
}

/** How many frames a second to track: the clip's own rate, stepped down only for very long clips. */
export function trackingFps(native: number | null, durationS: number, maxFrames = 3000): number {
  const f = native && native >= 20 && native <= 300 ? native : 30;
  if (durationS * f <= maxFrames) return f;
  return Math.max(10, Math.floor(maxFrames / durationS));
}
