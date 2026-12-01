import { useId } from "react";

interface Props {
  className?: string;
  /** Moving parts: a moon on its orbit, eyes that blink now and then. */
  animated?: boolean;
  /** Faster orbit while the assistant is working. */
  busy?: boolean;
}

/**
 * The assistant's mark: a small glowing orb with a friendly face, a tilted
 * orbit ring around it and a moon travelling along the ring. Drawn for a
 * coloured background (white light, accent-coloured eyes). Animation is CSS
 * only (transform, offset-distance) and stops for reduced motion.
 * Decorative: buttons carry their own label.
 */
export default function AssistantMark({ className = "", animated = false, busy = false }: Props) {
  const id = useId().replace(/:/g, "");
  const orbit = "M3 16a13 4.6 0 1 0 26 0a13 4.6 0 1 0 -26 0";
  return (
    <svg viewBox="0 0 32 32" aria-hidden className={className} overflow="visible">
      <defs>
        <radialGradient id={`${id}-orb`} cx="38%" cy="32%" r="75%">
          <stop offset="0" stopColor="#fff" />
          <stop offset=".55" stopColor="#fff" stopOpacity=".88" />
          <stop offset="1" stopColor="#fff" stopOpacity=".5" />
        </radialGradient>
        <radialGradient id={`${id}-glow`} r="50%">
          <stop offset="0" stopColor="#fff" stopOpacity=".45" />
          <stop offset="1" stopColor="#fff" stopOpacity="0" />
        </radialGradient>
      </defs>
      {animated && (
        <style>{`
          .m${id}-moon { offset-path: path("${orbit}"); offset-rotate: 0deg; animation: m${id}-orbit ${busy ? "1.6s" : "7s"} linear infinite; }
          .m${id}-eyes { transform-box: fill-box; transform-origin: center; animation: m${id}-blink 5s ease-in-out infinite; }
          @keyframes m${id}-orbit { from { offset-distance: 0%; } to { offset-distance: 100%; } }
          @keyframes m${id}-blink { 0%, 92%, 100% { transform: scaleY(1); } 95% { transform: scaleY(0.1); } }
          @media (prefers-reduced-motion: reduce) { .m${id}-moon, .m${id}-eyes { animation: none; } }
        `}</style>
      )}
      <g transform="rotate(-18 16 16)">
        {/* Back half of the ring, behind the orb. */}
        <path d="M3 16a13 4.6 0 0 1 26 0" fill="none" stroke="#fff" strokeOpacity=".35" strokeWidth="1.2" />
        <circle cx="16" cy="16" r="12" fill={`url(#${id}-glow)`} />
        <circle cx="16" cy="16" r="8.6" fill={`url(#${id}-orb)`} />
        {/* Front half of the ring, over the orb. */}
        <path d="M29 16a13 4.6 0 0 1 -26 0" fill="none" stroke="#fff" strokeOpacity=".85" strokeWidth="1.4" strokeLinecap="round" />
        {animated ? (
          <circle className={`m${id}-moon`} r="1.7" fill="#fff" />
        ) : (
          <circle cx="27.2" cy="18" r="1.7" fill="#fff" />
        )}
      </g>
      {/* The face stays level while the ring is tilted. */}
      <g className={animated ? `m${id}-eyes` : undefined} fill="var(--sa-accent)">
        <rect x="12.4" y="11.6" width="2.4" height="4.2" rx="1.2" />
        <rect x="17.2" y="11.6" width="2.4" height="4.2" rx="1.2" />
      </g>
      <path d="M13.6 18.1q2.4 1.7 4.8 0" fill="none" stroke="var(--sa-accent)" strokeWidth="1.2" strokeLinecap="round" opacity=".8" />
    </svg>
  );
}
