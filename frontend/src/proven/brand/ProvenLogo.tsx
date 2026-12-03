// PROVEN logo, from the "Proven Logo" design: Direction A, the check-V
// wordmark (the V is a checkmark, so the word confirms itself), and
// Direction B, the P monogram tile (a check tick running into the P) for
// small sizes and the app icon.

export function ProvenWordmark({ height = 18, color = 'currentColor', accent = '#2D7BFF' }: { height?: number; color?: string; accent?: string }) {
  const fs = height / 0.78; // cap height ≈ 0.78 of the font size at line-height 0.78
  return (
    <span
      aria-label="PROVEN"
      className="inline-flex items-end"
      style={{ fontFamily: "'Space Grotesk', sans-serif", fontWeight: 700, fontSize: fs, lineHeight: 0.78, letterSpacing: '-0.04em', color, gap: height * 0.03 }}
    >
      <span>PRO</span>
      <svg width={height * 0.76} height={height * 0.76} viewBox="0 0 112 112" aria-hidden style={{ display: 'block', margin: `0 ${height * 0.015}px` }}>
        <path d="M8 58 L42 100 L104 8" fill="none" stroke={accent} strokeWidth="22" strokeLinecap="square" strokeLinejoin="miter" />
      </svg>
      <span>EN</span>
    </span>
  );
}

export function ProvenMonogram({ size = 24, tile = '#2D7BFF', stroke = '#FFFFFF' }: { size?: number; tile?: string; stroke?: string }) {
  return (
    <svg width={size} height={size} viewBox="0 0 120 120" role="img" aria-label="PROVEN">
      <rect x="0" y="0" width="120" height="120" rx="26" fill={tile} />
      <path d="M26 72 L40 92 V28 H64 a21 21 0 0 1 0 42 H40" fill="none" stroke={stroke} strokeWidth="12" strokeLinejoin="miter" strokeLinecap="square" />
    </svg>
  );
}
