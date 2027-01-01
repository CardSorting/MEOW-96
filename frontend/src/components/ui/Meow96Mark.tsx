// [LAYER: UI]
/** MEOW96 mark: a rounded tangerine tile wearing cat ears with the studio 96 emblem (MEOW/ACC heritage). */
export function Meow96Mark({
  size = 34,
  title,
  inverse = false,
  className = "",
}: {
  size?: number;
  title?: string;
  inverse?: boolean;
  className?: string;
}) {
  const tile = inverse ? "#fffdf9" : "#ff6b1a";
  const ear = inverse ? "#ffd8b5" : "#e05206";
  const innerEar = inverse ? "#ff9c54" : "#ffd8b5";
  const ink = inverse ? "#c94600" : "#fffdf9";

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 40 40"
      role={title ? "img" : undefined}
      aria-hidden={title ? undefined : true}
      aria-label={title}
      className={`meow-wiggle-hover shrink-0 ${className}`.trim()}
    >
      {/* Left & right cat ears */}
      <path d="M7 15.5 8.6 4.8c.2-1.3 1.8-1.8 2.7-.8l6.1 6.6Z" fill={ear} />
      <path d="M9.4 13.4 10.4 7.3l3.6 3.9Z" fill={innerEar} opacity="0.85" />
      <path d="M33 15.5 31.4 4.8c-.2-1.3-1.8-1.8-2.7-.8l-6.1 6.6Z" fill={ear} />
      <path d="M30.6 13.4 29.6 7.3l-3.6 3.9Z" fill={innerEar} opacity="0.85" />
      {/* Rounded studio tile */}
      <rect x="4" y="9" width="32" height="28" rx="11" fill={tile} />
      {/* Playful 96 slash & cat-eye dots */}
      <path d="M22.4 15.6 17.6 30.4" stroke={ink} strokeWidth="3.2" strokeLinecap="round" />
      <circle cx="12.2" cy="23.5" r="2.3" fill={ink} />
      <circle cx="27.8" cy="23.5" r="2.3" fill={ink} />
      <path
        d="M17.4 27.6c1.2 1.1 2.2 1.1 2.6.2.4.9 1.4.9 2.6-.2"
        fill="none"
        stroke={ink}
        strokeWidth="1.6"
        strokeLinecap="round"
        strokeLinejoin="round"
        opacity="0.85"
      />
    </svg>
  );
}
