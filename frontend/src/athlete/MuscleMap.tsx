// Sprinter muscle map for cards: the muscles a drill or limiter is about glow
// orange (target) and Electric Blue (support), on the PROVEN sprinter artwork.

import { BLUE, ORANGE } from './ui';
import { VIEWS, bestViews, muscleName } from './muscles';
import type { View } from './muscles';

const base = () => new URL('../bio/masks/', location.href).href;

function Layer({ src, color, opacity = 1, glow }: { src: string; color: string; opacity?: number; glow?: boolean }) {
  const url = `url("${src}")`;
  return (
    <div className="absolute inset-0" style={{
      background: color, opacity,
      WebkitMaskImage: url, maskImage: url, WebkitMaskSize: 'contain', maskSize: 'contain',
      WebkitMaskRepeat: 'no-repeat', maskRepeat: 'no-repeat', WebkitMaskPosition: 'center', maskPosition: 'center',
      filter: glow ? `drop-shadow(0 0 6px ${color})` : undefined,
    }} />
  );
}

export function MuscleMap({ target, support = [], height = 180, legend = true }: { target: string[]; support?: string[]; height?: number; legend?: boolean }) {
  const views: View[] = bestViews([...target, ...support]);
  const b = base();
  const ratio = (v: View) => (v === 'left' || v === 'right' ? 444 / 590 : 282 / 596);
  return (
    <div className="flex flex-col gap-2">
      <div className="flex justify-center gap-3">
        {views.map((v) => (
          <div key={v} className="relative" style={{ height, width: height * ratio(v) }}>
            <Layer src={`${b}${v}_body.png`} color="#1b2333" />
            {support.filter((m) => VIEWS[v].includes(m) && !target.includes(m)).map((m) => <Layer key={m} src={`${b}${v}_${m}.png`} color={BLUE} opacity={0.85} />)}
            {target.filter((m) => VIEWS[v].includes(m)).map((m) => <Layer key={m} src={`${b}${v}_${m}.png`} color={ORANGE} glow />)}
            <Layer src={`${b}${v}_lines.png`} color="#9fb3d1" opacity={0.35} />
          </div>
        ))}
      </div>
      {legend && (
        <div className="flex flex-wrap gap-1 justify-center">
          {target.map((m) => <span key={m} className="text-[10px] px-2 py-0.5 rounded-full border border-orange-500/50 text-orange-300">{muscleName(m)}</span>)}
          {support.filter((m) => !target.includes(m)).map((m) => <span key={m} className="text-[10px] px-2 py-0.5 rounded-full border border-proven/50 text-[#FF9A4A]">{muscleName(m)}</span>)}
        </div>
      )}
    </div>
  );
}
