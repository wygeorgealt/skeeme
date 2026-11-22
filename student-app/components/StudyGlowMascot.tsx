import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState, Image, StyleSheet, View } from 'react-native';
import { useReducedMotion } from 'react-native-reanimated';
import { MaskoView, type DeliveryInput, type MaskoHandle } from '@masko/player-react-native';
import { attachSkeemyPlayer, configureSkeemyGraph, reportSkeemyPose, skeemy } from '@/lib/skeemyController';
import {
    getBundledStudyGlowRuntimeGraph,
    isStudyGlowBundledLocally,
    loadStudyGlowDelivery,
    loadStudyGlowRuntimeGraph,
    studyGlowRefreshDelayMs,
} from '@/lib/studyGlowRuntime';

/** Backoff between recovery attempts if a remote fallback clip ever fails. */
const RETRY_DELAYS_MS = [1000, 3000, 8000, 20000];

/**
 * Reusable, fixed-size Study Glow canvas view with app-level animation controls.
 *
 * On iOS, all 9 graph clips (Idle, Reading, Encourages, Celebrates, and their
 * transitions) are bundled inside the app and played via local `file://` URLs,
 * eliminating network fetches, signed-URL expiry, and clip timeouts while
 * preserving all state machine triggers (`skeemy.idle()`, `skeemy.read()`,
 * `skeemy.encourage()`, `skeemy.celebrate()`).
 */
export default function StudyGlowMascot({ size = 220, autoRead = true }: { size?: number; autoRead?: boolean }) {
    const playerRef = useRef<MaskoHandle>(null);
    const reduceMotion = useReducedMotion();
    const [hasPlayedPose, setHasPlayedPose] = useState(false);
    const [delivery, setDelivery] = useState<DeliveryInput | null>(null);
    const [isLocalBundled, setIsLocalBundled] = useState(false);
    const [playerKey, setPlayerKey] = useState(0);
    const retryAttempt = useRef(0);
    const retryTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
    const mounted = useRef(true);
    const mascotStyle = { width: size, height: size };

    const syncDelivery = useCallback(async (refresh: boolean) => {
        try {
            const [nextDelivery, graph] = await Promise.all([
                loadStudyGlowDelivery(refresh),
                loadStudyGlowRuntimeGraph(),
            ]);
            if (!mounted.current) return false;
            setDelivery(nextDelivery);
            setIsLocalBundled(isStudyGlowBundledLocally());
            configureSkeemyGraph(graph);
            return true;
        } catch (error: unknown) {
            if (__DEV__) console.warn('[StudyGlowMascot] Could not load Masko canvas metadata.', error);
            return false;
        }
    }, []);

    useEffect(() => {
        mounted.current = true;
        // Configure the bundled runtime graph immediately so app triggers work on frame 0.
        configureSkeemyGraph(getBundledStudyGlowRuntimeGraph());
        void syncDelivery(false);
        return () => {
            mounted.current = false;
            if (retryTimer.current) clearTimeout(retryTimer.current);
            configureSkeemyGraph(null);
        };
    }, [syncDelivery]);

    // Refresh remote signed links shortly before they expire (no-op when bundled locally).
    useEffect(() => {
        if (!delivery || isLocalBundled) return;
        const delay = studyGlowRefreshDelayMs();
        if (delay === null) return;
        const timer = setTimeout(() => void syncDelivery(true), delay);
        return () => clearTimeout(timer);
    }, [delivery, isLocalBundled, syncDelivery]);

    // Coming back from the background: refresh stale remote links if not bundled locally.
    useEffect(() => {
        if (isLocalBundled) return;
        const subscription = AppState.addEventListener('change', (state) => {
            if (state !== 'active') return;
            const delay = studyGlowRefreshDelayMs();
            if (delay !== null && delay <= 0) void syncDelivery(true);
        });
        return () => subscription.remove();
    }, [isLocalBundled, syncDelivery]);

    useEffect(() => () => attachSkeemyPlayer(null), []);

    useEffect(() => {
        if (!autoRead || reduceMotion || !hasPlayedPose) return;
        const timer = setTimeout(() => skeemy.read(), 1200);
        return () => clearTimeout(timer);
    }, [autoRead, hasPlayedPose, reduceMotion]);

    const setPlayerRef = useCallback((player: MaskoHandle | null) => {
        playerRef.current = player;
        attachSkeemyPlayer(player);
    }, []);

    const getFreshDelivery = useCallback(() => loadStudyGlowDelivery(true), []);

    const handlePose = useCallback(({ pose }: { pose: string }) => {
        retryAttempt.current = 0;
        reportSkeemyPose(pose);
        setHasPlayedPose(true);
    }, []);

    const handleError = useCallback(
        ({ code, detail }: { code: string; detail?: string }) => {
            if (__DEV__) console.warn(`[StudyGlowMascot] Masko playback error (${code}); recovering.`, detail);
            if (retryTimer.current) return;

            const attempt = retryAttempt.current;
            const delay = RETRY_DELAYS_MS[Math.min(attempt, RETRY_DELAYS_MS.length - 1)];
            retryAttempt.current = attempt + 1;
            setHasPlayedPose(false);

            retryTimer.current = setTimeout(async () => {
                retryTimer.current = null;
                const ok = await syncDelivery(true);
                if (ok && mounted.current) setPlayerKey((key) => key + 1);
            }, delay);
        },
        [syncDelivery],
    );

    if (reduceMotion) {
        return (
            <View style={[styles.container, mascotStyle]}>
                <Image
                    source={require('@/assets/images/study-glow-idle.png')}
                    style={mascotStyle}
                    resizeMode="contain"
                    accessibilityLabel="Skeemy ready to help with your study plan"
                />
            </View>
        );
    }

    return (
        <View style={[styles.container, mascotStyle]}>
            {delivery ? (
                <MaskoView
                    key={playerKey}
                    ref={setPlayerRef}
                    delivery={delivery}
                    getDelivery={isLocalBundled ? undefined : getFreshDelivery}
                    autoPlay
                    sound={false}
                    onPose={handlePose}
                    onClip={({ kind }) => {
                        if (kind !== 'still') {
                            retryAttempt.current = 0;
                            setHasPlayedPose(true);
                        }
                    }}
                    onError={handleError}
                    style={[styles.player, mascotStyle]}
                />
            ) : null}
            {!hasPlayedPose ? (
                <View style={[styles.poster, mascotStyle]} pointerEvents="none">
                    <Image
                        source={require('@/assets/images/study-glow-idle.png')}
                        style={mascotStyle}
                        resizeMode="contain"
                        accessibilityLabel="Skeemy ready to help with your study plan"
                    />
                </View>
            ) : null}
        </View>
    );
}

const styles = StyleSheet.create({
    container: { alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
    player: { flexShrink: 0 },
    poster: { position: 'absolute', alignItems: 'center', justifyContent: 'center' },
});
