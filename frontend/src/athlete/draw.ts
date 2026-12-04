// Telestration: drawing shapes on the video (normalized 0..1 coordinates).
import type { Shape } from './studio';

export const COLORS = ['#FFD400', '#FF3B30', '#00E5FF', '#34C759', '#FFFFFF'];

/** Angle at the middle point (degrees, 0–180). */
export function angleDeg(a: [number, number], b: [number, number], c: [number, number], w: number, h: number) {
  const v1 = [(a[0] - b[0]) * w, (a[1] - b[1]) * h], v2 = [(c[0] - b[0]) * w, (c[1] - b[1]) * h];
  const d = Math.hypot(v1[0], v1[1]) * Math.hypot(v2[0], v2[1]);
  if (!d) return 0;
  return (Math.acos(Math.max(-1, Math.min(1, (v1[0] * v2[0] + v1[1] * v2[1]) / d))) * 180) / Math.PI;
}

export function drawShape(ctx: CanvasRenderingContext2D, s: Shape, w: number, h: number) {
  const P = (p: [number, number]) => [p[0] * w, p[1] * h] as const;
  const lw = Math.max(3, w / 220);
  ctx.save();
  ctx.strokeStyle = s.color; ctx.fillStyle = s.color; ctx.lineWidth = lw; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  ctx.shadowColor = 'rgba(0,0,0,0.6)'; ctx.shadowBlur = 3;
  const pts = s.pts.map(P);
  if (!pts.length) { ctx.restore(); return; }
  if (s.type === 'pen') {
    ctx.beginPath(); pts.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y))); ctx.stroke();
  } else if (s.type === 'line' || s.type === 'arrow') {
    const [a, b] = [pts[0], pts[pts.length - 1]];
    ctx.beginPath(); ctx.moveTo(...a); ctx.lineTo(...b); ctx.stroke();
    if (s.type === 'arrow') {
      const ang = Math.atan2(b[1] - a[1], b[0] - a[0]), L = lw * 5;
      ctx.beginPath(); ctx.moveTo(...b);
      ctx.lineTo(b[0] - L * Math.cos(ang - 0.45), b[1] - L * Math.sin(ang - 0.45));
      ctx.lineTo(b[0] - L * Math.cos(ang + 0.45), b[1] - L * Math.sin(ang + 0.45));
      ctx.closePath(); ctx.fill();
    }
  } else if (s.type === 'circle') {
    const [a, b] = [pts[0], pts[pts.length - 1]];
    ctx.beginPath(); ctx.arc(a[0], a[1], Math.max(4, Math.hypot(b[0] - a[0], b[1] - a[1])), 0, Math.PI * 2); ctx.stroke();
  } else if (s.type === 'angle') {
    ctx.beginPath(); pts.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y))); ctx.stroke();
    for (const [x, y] of pts) { ctx.beginPath(); ctx.arc(x, y, lw * 1.3, 0, Math.PI * 2); ctx.fill(); }
    if (s.pts.length === 3) {
      const deg = Math.round(angleDeg(s.pts[0], s.pts[1], s.pts[2], w, h));
      const [bx, by] = pts[1];
      const a1 = Math.atan2(pts[0][1] - by, pts[0][0] - bx), a2 = Math.atan2(pts[2][1] - by, pts[2][0] - bx);
      ctx.beginPath(); ctx.arc(bx, by, lw * 7, Math.min(a1, a2), Math.max(a1, a2), Math.abs(a2 - a1) > Math.PI); ctx.stroke();
      ctx.font = `700 ${Math.max(14, w / 40)}px Inter, sans-serif`;
      const label = `${deg}°`, tw = ctx.measureText(label).width;
      ctx.shadowBlur = 0; ctx.fillStyle = 'rgba(0,0,0,0.7)'; ctx.fillRect(bx + 10, by - 26, tw + 10, 24);
      ctx.fillStyle = s.color; ctx.fillText(label, bx + 15, by - 8);
    }
  }
  ctx.restore();
}
