// Where each muscle group sits on Coach Jafar's muscle-map athletes (public/drillcard/athletes).
// fig: image size, top of the head and full height in pixels, and the body's centre line.
// Regions: [x offset from the centre line, y from the top of the head, x radius, y radius] as shares of
// the athlete's height; an x offset above 0 is drawn on both sides.
export interface Fig { w: number; h: number; top: number; st: number; cx: number; /** body width against the reference build (x offsets and x radii scale by it) */ sx: number }
export const FIGS: Record<string, Fig> = {
  front_a0810_f: { w: 256, h: 860, top: 3, st: 854, cx: 140.0, sx: 0.74 },
  front_a0810_m: { w: 290, h: 880, top: 3, st: 874, cx: 146.0, sx: 0.812 },
  front_a1113_f: { w: 306, h: 900, top: 3, st: 894, cx: 155.0, sx: 0.729 },
  front_a1113_m: { w: 290, h: 884, top: 3, st: 880, cx: 143.0, sx: 0.792 },
  front_a1418_f: { w: 282, h: 736, top: 3, st: 830, cx: 140.5, sx: 0.758 },
  front_a1418_m: { w: 318, h: 880, top: 3, st: 874, cx: 159.0, sx: 0.915 },
  front_acol_f: { w: 298, h: 876, top: 3, st: 870, cx: 148.5, sx: 0.79 },
  front_acol_m: { w: 364, h: 900, top: 3, st: 894, cx: 182.0, sx: 1.018 },
  back_a0810_f: { w: 248, h: 859, top: 3, st: 853, cx: 115.0, sx: 0.741 },
  back_a0810_m: { w: 313, h: 878, top: 3, st: 872, cx: 157.5, sx: 0.788 },
  back_a1113_f: { w: 314, h: 900, top: 3, st: 894, cx: 156.5, sx: 0.754 },
  back_a1113_m: { w: 297, h: 886, top: 3, st: 880, cx: 150.5, sx: 0.795 },
  back_a1418_f: { w: 306, h: 851, top: 3, st: 845, cx: 150.0, sx: 0.756 },
  back_a1418_m: { w: 315, h: 878, top: 3, st: 872, cx: 157.5, sx: 0.929 },
  back_acol_f: { w: 297, h: 879, top: 3, st: 873, cx: 149.0, sx: 0.776 },
  back_acol_m: { w: 371, h: 900, top: 3, st: 894, cx: 185.5, sx: 1.036 },
};
export const REGIONS: Record<'front' | 'back', Record<string, [number, number, number, number][]>> = {
  front: {
    shoulders_arms: [[0.105, 0.215, 0.035, 0.035], [0.125, 0.32, 0.025, 0.07]],
    chest: [[0.045, 0.265, 0.045, 0.03]],
    core: [[0, 0.37, 0.055, 0.065]],
    hip_flexors: [[0.055, 0.465, 0.03, 0.03]],
    quadriceps: [[0.06, 0.61, 0.04, 0.085]],
    adductors: [[0.025, 0.585, 0.018, 0.05]],
    shins: [[0.055, 0.8, 0.028, 0.075]],
  },
  back: {
    upper_back: [[0, 0.27, 0.1, 0.06]],
    shoulders_arms: [[0.105, 0.215, 0.035, 0.035], [0.125, 0.32, 0.025, 0.07]],
    core: [[0, 0.385, 0.055, 0.035]],
    glutes: [[0.045, 0.5, 0.045, 0.045]],
    hamstrings: [[0.055, 0.625, 0.04, 0.075]],
    calves: [[0.055, 0.785, 0.035, 0.065]],
  },
};
/** Ellipses (as % of the image box) for a group on one figure. */
export function regionBoxes(fig: Fig, view: 'front' | 'back', group: string): { left: number; top: number; width: number; height: number }[] {
  const out: { left: number; top: number; width: number; height: number }[] = [];
  for (const [ox, cy, rx, ry] of REGIONS[view][group] ?? []) {
    for (const side of ox ? [-1, 1] : [0]) {
      const x = fig.cx + side * ox * fig.sx * fig.st, y = fig.top + cy * fig.st, rw = rx * fig.sx;
      out.push({ left: ((x - rw * fig.st) / fig.w) * 100, top: ((y - ry * fig.st) / fig.h) * 100, width: ((2 * rw * fig.st) / fig.w) * 100, height: ((2 * ry * fig.st) / fig.h) * 100 });
    }
  }
  return out;
}
