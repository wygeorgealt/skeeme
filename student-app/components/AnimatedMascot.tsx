import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { MaskoView, type MaskoHandle } from '@masko/player-react-native';
import { Image, type ImageSourcePropType, StyleSheet, View } from 'react-native';
import { useReducedMotion } from 'react-native-reanimated';
import {
  DEFAULT_MASCOT_ANIMATION,
  type MascotAnimation,
} from './mascotClipUrls';
import {
  getCachedMascotClip,
  loadMascotClip,
  REMOTE_MASCOT_CLIPS,
} from './mascotClip';

const MASCOT_POSTERS: Partial<Record<MascotAnimation, ImageSourcePropType>> = {
  'enthusiastic-scribbles': require('../assets/mascot/enthusiastic-scribbles-poster.png'),
  'peacefully-opens': require('../assets/mascot/peacefully-opens-poster.png'),
  reading: require('../assets/mascot/reading-poster.png'),
  celebrates: require('../assets/mascot/celebrates-poster.png'),
  encourages: require('../assets/mascot/encourages-poster.png'),
  error: require('../assets/mascot/error-poster.png'),
};

export function AnimatedMascot({
  size = 260,
  animation = DEFAULT_MASCOT_ANIMATION,
  playbackKey,
  stopAfterMs,
  onPlaybackStart,
  onPlaybackEnd,
  onPlaybackError,
}: {
  size?: number;
  animation?: MascotAnimation;
  playbackKey?: string | number;
  stopAfterMs?: number;
  onPlaybackStart?: () => void;
  onPlaybackEnd?: () => void;
  onPlaybackError?: () => void;
}) {
  const reduceMotion = useReducedMotion();
  const [clip, setClip] = useState(() => getCachedMascotClip(animation));
  const [hasRenderedFrame, setHasRenderedFrame] = useState(false);
  const playerRef = useRef<MaskoHandle>(null);
  const playbackEndTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const currentAnimation = useRef(animation);
  const hasStartedPlayback = useRef(false);
  const hasCompletedPlayback = useRef(false);
  const posterSource = MASCOT_POSTERS[animation];

  useEffect(() => {
    let active = true;
    if (currentAnimation.current !== animation) {
      currentAnimation.current = animation;
      hasStartedPlayback.current = false;
      hasCompletedPlayback.current = false;
      setHasRenderedFrame(false);
      if (playbackEndTimer.current !== null) {
        clearTimeout(playbackEndTimer.current);
        playbackEndTimer.current = null;
      }
    }

    loadMascotClip(animation)
      .then((source) => {
        if (active) setClip(source);
      })
      .catch((error: unknown) => {
        console.error(
          '[AnimatedMascot] Could not load the bundled clip; using the remote clip.',
          error,
        );
        if (active) setClip(REMOTE_MASCOT_CLIPS[animation]);
      });

    return () => {
      active = false;
      if (playbackEndTimer.current !== null) {
        clearTimeout(playbackEndTimer.current);
        playbackEndTimer.current = null;
      }
    };
  }, [animation]);

  // Reset the native MaskoNativeView synchronously on unmount so React Native Fabric
  // never recycles a paused or mid-clip player (e.g. Reminders -> Daily goals) into the
  // next screen on its final frame.
  useLayoutEffect(() => {
    return () => {
      playerRef.current?.reset();
    };
  }, []);

  // Always start from frame 0 on mount and whenever clip or playbackKey changes so a
  // Fabric-recycled native view that kept the same clip URL still plays from the beginning.
  useLayoutEffect(() => {
    hasStartedPlayback.current = false;
    hasCompletedPlayback.current = false;
    if (playbackEndTimer.current !== null) {
      clearTimeout(playbackEndTimer.current);
      playbackEndTimer.current = null;
    }

    if (!clip || reduceMotion) return;
    playerRef.current?.reset();
    playerRef.current?.play();
  }, [clip, playbackKey, reduceMotion]);

  const handlePlaybackStart = useCallback(() => {
    setHasRenderedFrame(true);
    if (hasStartedPlayback.current || hasCompletedPlayback.current) return;
    hasStartedPlayback.current = true;
    onPlaybackStart?.();
    if (stopAfterMs === undefined) return;

    playbackEndTimer.current = setTimeout(() => {
      playerRef.current?.pause();
      hasCompletedPlayback.current = true;
      onPlaybackEnd?.();
    }, stopAfterMs);
  }, [onPlaybackEnd, onPlaybackStart, stopAfterMs]);

  const handleClip = useCallback(
    ({ kind }: { kind: string }) => {
      if (kind !== 'still') handlePlaybackStart();
    },
    [handlePlaybackStart],
  );

  useEffect(() => {
    if (
      !clip ||
      reduceMotion ||
      (stopAfterMs === undefined && onPlaybackStart === undefined)
    ) {
      return;
    }

    if (hasStartedPlayback.current || hasCompletedPlayback.current) return;
    hasStartedPlayback.current = true;
    onPlaybackStart?.();
    if (stopAfterMs === undefined) return;

    playbackEndTimer.current = setTimeout(() => {
      playerRef.current?.pause();
      hasCompletedPlayback.current = true;
      onPlaybackEnd?.();
    }, stopAfterMs);
  }, [
    clip,
    onPlaybackEnd,
    onPlaybackStart,
    playbackKey,
    reduceMotion,
    stopAfterMs,
  ]);

  return (
    <View
      accessible={false}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      pointerEvents="none"
      style={[styles.container, { width: size, height: size }]}
    >
      {clip ? (
        <MaskoView
          ref={playerRef}
          clip={clip}
          autoPlay={!reduceMotion}
          sound={false}
          onPose={handlePlaybackStart}
          onClip={handleClip}
          onError={({ code, detail }) => {
            if (code === 'missing_end') {
              // Simulator software HEVC decode can lag wall-clock under heavy CPU load
              // (e.g. Metro rebuild or Maestro UI polling). Restart loop quietly if still active.
              if (!hasCompletedPlayback.current) {
                playerRef.current?.reset();
                playerRef.current?.play();
              }
              return;
            }
            if (__DEV__) {
              console.warn(`[AnimatedMascot] Playback failed (${code})`, detail);
            }
            onPlaybackError?.();
          }}
          style={[styles.animation, { width: size, height: size }]}
        />
      ) : null}
      {posterSource && (!hasRenderedFrame || reduceMotion) ? (
        <Image
          source={posterSource}
          resizeMode="contain"
          fadeDuration={0}
          style={[styles.poster, { width: size, height: size }]}
        />
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  animation: {
    width: 260,
    height: 260,
  },
  poster: {
    position: 'absolute',
  },
});
