import * as React from "react";
import { useDevice } from "superwall/hooks";
import { useIsFocused } from "superwall/navigation";
import encouragesIosMov from "@/assets/mascot/encourages-ios.mov";
import encouragesPoster from "@/assets/mascot/encourages-poster.png";

type SkeemyMascotProps = {
  size?: number;
  alt: string;
};

function usePrefersReducedMotion(): boolean {
  const [reduced, setReduced] = React.useState(false);

  React.useEffect(() => {
    if (typeof window === "undefined" || typeof window.matchMedia !== "function") return;
    const query = window.matchMedia("(prefers-reduced-motion: reduce)");
    setReduced(query.matches);
    const onChange = (event: MediaQueryListEvent) => setReduced(event.matches);
    query.addEventListener?.("change", onChange);
    return () => query.removeEventListener?.("change", onChange);
  }, []);

  return reduced;
}

/**
 * Animated encouraging Skeemy mascot.
 * Uses transparent HEVC-alpha video on iOS/Safari with crisp PNG poster fallback
 * on Android/browsers or under prefers-reduced-motion, and pauses when unfocused.
 */
export function SkeemyMascot({ size = 148, alt }: SkeemyMascotProps) {
  const { hostPlatform } = useDevice();
  const isFocused = useIsFocused();
  const reducedMotion = usePrefersReducedMotion();
  const videoRef = React.useRef<HTMLVideoElement>(null);
  const [videoFailed, setVideoFailed] = React.useState(false);

  const useAnimatedVideo = hostPlatform !== "android" && !reducedMotion && !videoFailed;

  React.useEffect(() => {
    const el = videoRef.current;
    if (!el || !useAnimatedVideo) return;
    if (isFocused) {
      void el.play().catch(() => {
        setVideoFailed(true);
      });
    } else {
      el.pause();
    }
  }, [isFocused, useAnimatedVideo]);

  return (
    <div className="mascot-stage" style={{ width: size, height: size }} aria-hidden="true">
      <div className="mascot-glow" />
      {useAnimatedVideo ? (
        <video
          ref={videoRef}
          className="mascot-media"
          poster={encouragesPoster}
          autoPlay
          loop
          muted
          playsInline
          preload="auto"
          onError={() => setVideoFailed(true)}
        >
          <source src={encouragesIosMov} type='video/mp4; codecs="hvc1"' />
        </video>
      ) : (
        <img className="mascot-media" src={encouragesPoster} alt={alt} draggable={false} />
      )}
    </div>
  );
}
