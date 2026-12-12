/** Shield + sound-wave mark; same geometry as assets/kavach-icon.svg, but tintable via currentColor. */
export function KavachIcon({ className, strokeWidth = 3.5, bars = true }: { className?: string; strokeWidth?: number; bars?: boolean }) {
  return (
    <svg viewBox="0 0 64 64" fill="none" className={className} aria-hidden="true">
      <path
        d="M32 5 L53 12.5 V29.5 C53 43.5 44 53.5 32 59 C20 53.5 11 43.5 11 29.5 V12.5 Z"
        stroke="currentColor"
        strokeWidth={strokeWidth}
        strokeLinejoin="round"
      />
      {bars && (
      <g stroke="currentColor" strokeWidth={strokeWidth} strokeLinecap="round">
        <line x1="21" y1="28" x2="21" y2="34" />
        <line x1="26.5" y1="23" x2="26.5" y2="39" />
        <line x1="32" y1="18" x2="32" y2="44" />
        <line x1="37.5" y1="23" x2="37.5" y2="39" />
        <line x1="43" y1="28" x2="43" y2="34" />
      </g>
      )}
    </svg>
  );
}
