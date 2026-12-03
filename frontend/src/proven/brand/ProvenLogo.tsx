// PROVEN logo — vector redraw of Jafar's PROVEN artwork ("The Benchmark Method"):
//   • the P mark: an orange slash, a white italic P, and a glowing blue benchmark
//     line with gate nodes climbing through the P's counter;
//   • the "/PROVEN" wordmark (orange slash + heavy italic white letters);
//   • the lockup: mark + wordmark + "THE BENCHMARK METHOD" between orange rules;
//   • the app icon: the mark on a dark rounded tile.

import { useId } from 'react';

export const BRAND = { orange: '#FF7A00', blue: '#2D9BFF', ink: '#0B0F17', white: '#FFFFFF', node: '#EAF5FF' };

const P_PATH = 'M276 112 H404 C470 112 502 152 488 208 C472 270 418 306 336 308 L302 308 L256 404 H128 C200 338 300 292 384 270 C424 258 436 214 410 192 C402 185 392 183 380 183 H246 Z';
const LINE = 'M152 384 C205 326 255 296 310 282 C360 270 392 252 404 214';
const NODES: [number, number, number][] = [[164, 371, 6], [222, 329, 10], [310, 282, 8], [370, 261, 8], [404, 214, 15]];

/** The P mark artwork in 512-unit space (no background). */
function MarkArt({ glowId, white = BRAND.white, glow = true }: { glowId: string; white?: string; glow?: boolean }) {
  const f = glow ? `url(#${glowId})` : undefined;
  return (
    <>
      <defs>
        <filter id={glowId} x="-50%" y="-50%" width="200%" height="200%">
          <feGaussianBlur stdDeviation="5" result="b" />
          <feMerge><feMergeNode in="b" /><feMergeNode in="SourceGraphic" /></feMerge>
        </filter>
      </defs>
      <polygon points="168,112 250,112 116,404 34,404" fill={BRAND.orange} />
      <path d={P_PATH} fill={white} />
      <path d={LINE} fill="none" stroke={BRAND.blue} strokeWidth={7} strokeLinecap="round" filter={f} />
      <g fill={BRAND.node} stroke={BRAND.blue} strokeWidth={5} filter={f}>
        {NODES.map(([x, y, r]) => <circle key={`${x}-${y}`} cx={x} cy={y} r={r} />)}
      </g>
    </>
  );
}

/** The P mark alone. `size` is the height in px. */
export function ProvenMark({ size = 24, white = BRAND.white, title = 'PROVEN' }: { size?: number; white?: string; title?: string }) {
  const id = useId().replace(/:/g, '');
  return (
    <svg viewBox="30 104 476 306" height={size} width={(size * 476) / 306} role="img" aria-label={title}>
      <MarkArt glowId={`pg${id}`} white={white} glow={size >= 20} />
    </svg>
  );
}

/** App icon: the mark on the dark rounded tile. */
export function ProvenMonogram({ size = 24 }: { size?: number; tile?: string; stroke?: string }) {
  const id = useId().replace(/:/g, '');
  return (
    <svg viewBox="0 0 512 512" width={size} height={size} role="img" aria-label="PROVEN">
      <rect x="8" y="8" width="496" height="496" rx="112" fill={BRAND.ink} stroke="#2A3550" strokeWidth="8" />
      <g transform="translate(256 256) scale(0.8) translate(-268 -258)">
        <MarkArt glowId={`pm${id}`} glow={size >= 28} />
      </g>
    </svg>
  );
}

/** "/PROVEN" — orange slash and heavy italic letters. `height` ≈ cap height in px. */
export function ProvenWordmark({ height = 18, color = BRAND.white, accent = BRAND.orange }: { height?: number; color?: string; accent?: string }) {
  // Drawn as SVG text so it scales cleanly; Sora is bundled with the app.
  const w = (height * 520) / 100;
  return (
    <svg viewBox="0 0 520 100" height={height} width={w} role="img" aria-label="PROVEN">
      <polygon points="30,2 48,2 18,98 0,98" fill={accent} />
      <g transform="skewX(-12)">
        <text x="78" y="96" fill={color} fontFamily="'Sora Variable', 'Sora', 'Inter Variable', sans-serif" fontWeight={800}
          fontSize="132" letterSpacing="-3" textLength="430" lengthAdjust="spacingAndGlyphs">PROVEN</text>
      </g>
    </svg>
  );
}

/** Full lockup: mark + /PROVEN + THE BENCHMARK METHOD. `height` is the mark height in px. */
export function ProvenLockup({ height = 48, tagline = true }: { height?: number; tagline?: boolean }) {
  const cap = height * 0.62;
  return (
    <div className="inline-flex items-center" style={{ gap: height * 0.18 }}>
      <ProvenMark size={height} />
      <div className="flex flex-col items-center" style={{ gap: height * 0.1 }}>
        <ProvenWordmark height={cap} />
        {tagline && (
          <div className="flex items-center w-full" style={{ gap: height * 0.12, paddingLeft: cap * 0.4 }}>
            <span className="flex-1 h-px" style={{ background: BRAND.orange, height: Math.max(1, height * 0.03) }} />
            <span style={{ fontFamily: "'Inter Variable', sans-serif", fontWeight: 600, fontSize: height * 0.17, letterSpacing: '0.28em', color: '#E8ECF3', whiteSpace: 'nowrap' }}>
              THE BENCHMARK METHOD
            </span>
            <span className="flex-1 h-px" style={{ background: BRAND.orange, height: Math.max(1, height * 0.03) }} />
          </div>
        )}
      </div>
    </div>
  );
}
