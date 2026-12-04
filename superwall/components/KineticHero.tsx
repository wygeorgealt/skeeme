import { SkeemyMascot } from "@/components/SkeemyMascot";
import quizIcon from "@/assets/icons/Education-Degree--Streamline-Stickies.svg";
import summaryIcon from "@/assets/icons/Library-Research--Streamline-Stickies.svg";
import penIcon from "@/assets/icons/Pen--Streamline-Stickies.svg";

type KineticHeroProps = {
  variant: "crest" | "pulse";
  mascotAlt: string;
  badgeLabel?: string;
  leftChipLabel?: string;
  rightChipLabel?: string;
};

const PULSE_BARS = [
  { x: 14, y: 24, h: 42, w: 6, delay: "0s" },
  { x: 32, y: 14, h: 64, w: 7, delay: "0.25s" },
  { x: 52, y: 30, h: 46, w: 6, delay: "0.5s" },
  { x: 70, y: 8, h: 78, w: 8, delay: "0.15s" },
  { x: 92, y: 22, h: 52, w: 6, delay: "0.65s" },
  { x: 112, y: 12, h: 70, w: 7, delay: "0.35s" },
  { x: 204, y: 18, h: 58, w: 7, delay: "0.45s" },
  { x: 224, y: 6, h: 82, w: 8, delay: "0.1s" },
  { x: 246, y: 26, h: 48, w: 6, delay: "0.55s" },
  { x: 264, y: 14, h: 66, w: 7, delay: "0.3s" },
  { x: 284, y: 28, h: 44, w: 6, delay: "0.7s" },
  { x: 302, y: 18, h: 54, w: 6, delay: "0.2s" },
] as const;

function Sparkle({ className }: { className: string }) {
  return (
    <svg
      className={`kinetic-spark ${className}`}
      viewBox="0 0 18 18"
      width="14"
      height="14"
      fill="none"
      aria-hidden="true"
    >
      <path
        d="M9 1.5L10.8 7.2L16.5 9L10.8 10.8L9 16.5L7.2 10.8L1.5 9L7.2 7.2L9 1.5Z"
        fill="currentColor"
      />
    </svg>
  );
}

function OrbitRing() {
  return (
    <svg
      className="kinetic-orbit-svg"
      viewBox="0 0 146 146"
      fill="none"
      aria-hidden="true"
    >
      <circle
        cx="73"
        cy="73"
        r="64"
        stroke="var(--color-orbit-stroke)"
        strokeWidth="1.5"
        strokeDasharray="6 8"
      />
      <circle
        cx="73"
        cy="73"
        r="53"
        stroke="var(--color-orbit-gold)"
        strokeWidth="1.25"
        strokeDasharray="2 10"
      />
      <circle cx="73" cy="9" r="3.2" fill="var(--color-accent)" />
      <circle cx="137" cy="73" r="2.6" fill="var(--color-cobalt)" />
    </svg>
  );
}

export function KineticHero({
  variant,
  mascotAlt,
  badgeLabel,
  leftChipLabel,
  rightChipLabel,
}: KineticHeroProps) {
  if (variant === "pulse") {
    return (
      <div className="kinetic-hero kinetic-hero--pulse" aria-hidden="true">
        <div className="kinetic-wash" />
        <svg
          className="kinetic-pulse-bars"
          viewBox="0 0 320 96"
          preserveAspectRatio="xMidYMid meet"
        >
          {PULSE_BARS.map((bar, idx) => (
            <rect
              key={idx}
              className="kinetic-pulse-bar"
              x={bar.x}
              y={bar.y}
              width={bar.w}
              height={bar.h}
              rx={bar.w / 2}
              fill="currentColor"
              style={{ animationDelay: bar.delay }}
            />
          ))}
        </svg>

        <div className="kinetic-halo-primary" />
        <OrbitRing />
        <Sparkle className="kinetic-spark--tr" />
        <Sparkle className="kinetic-spark--bl" />

        {leftChipLabel ? (
          <span className="kinetic-chip kinetic-chip--left">
            <img className="kinetic-chip-icon" src={penIcon} alt="" draggable={false} />
            <span>{leftChipLabel}</span>
          </span>
        ) : null}

        <div className="kinetic-mascot-center">
          <SkeemyMascot size={98} alt={mascotAlt} />
        </div>

        {rightChipLabel ? (
          <span className="kinetic-chip kinetic-chip--right">
            <img className="kinetic-chip-icon" src={quizIcon} alt="" draggable={false} />
            <span>{rightChipLabel}</span>
          </span>
        ) : null}
      </div>
    );
  }

  return (
    <div className="kinetic-hero kinetic-hero--crest" aria-hidden="true">
      <div className="kinetic-halo-primary" />
      <div className="kinetic-halo-accent" />
      <OrbitRing />
      <Sparkle className="kinetic-spark--tl" />
      <Sparkle className="kinetic-spark--tr" />
      <Sparkle className="kinetic-spark--br" />

      <span className="kinetic-medallion kinetic-medallion--left">
        <img className="kinetic-medallion-icon" src={quizIcon} alt="" draggable={false} />
      </span>

      <div className="kinetic-mascot-center">
        <SkeemyMascot size={84} alt={mascotAlt} />
        {badgeLabel ? <span className="kinetic-pro-ribbon cta-shine">{badgeLabel}</span> : null}
      </div>

      <span className="kinetic-medallion kinetic-medallion--right">
        <img className="kinetic-medallion-icon" src={summaryIcon} alt="" draggable={false} />
      </span>
    </div>
  );
}
