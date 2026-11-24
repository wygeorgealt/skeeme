import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { AppState, Image, StyleSheet, View } from 'react-native';
import { useReducedMotion } from 'react-native-reanimated';
import { MaskoView, type DeliveryInput, type MaskoHandle } from '@masko/player-react-native';
import {
    attachSkeemyPlayer,
    configureSkeemyGraph,
    reportSkeemyPose,
    skeemy,
    type SkeemyMode,
} from '@/lib/skeemyController';
import {
    getBundledStudyGlowRuntimeGraph,
    isStudyGlowBundledLocally,
    loadStudyGlowDelivery,
    loadStudyGlowRuntimeGraph,
    studyGlowRefreshDelayMs,
    type StudyGlowRuntimeGraph,
} from '@/lib/studyGlowRuntime';

/** Backoff between recovery attempts if a remote fallback clip ever fails. */
const RETRY_DELAYS_MS = [1000, 3000, 8000, 20000];

function findNodeId(graph: StudyGlowRuntimeGraph | null, name: string) {
    return graph?.nodes?.find((node) => node.name.toLowerCase() === name.toLowerCase())?.id;
}

function findTransitionInput(graph: StudyGlowRuntimeGraph | null, from: string, to: string) {
    const source = findNodeId(graph, from);
    const target = findNodeId(graph, to);
    if (!source || !target) return undefined;

    const edge = graph?.edges?.find(
        (candidate) =>
            candidate.source === source &&
            candidate.target === target &&
            candidate.conditions?.length,
    );
    const inputName = edge?.conditions?.find((condition) => condition.op === '==')?.input;
    const input = graph?.inputs?.find((candidate) => candidate.name === inputName);
    return input?.type === 'boolean' ? input.name : undefined;
}

/**
 * Reusable, fixed-size Study Glow canvas view.
 *
 * Pass an explicit `mode` (`'idle' | 'reading' | 'encourages' | 'celebrates'`) to
 * isolate this instance's MaskoView player so multiple mounted screens (e.g. Home
 * underneath Save Study Plan) never hijack each other's animation state.
 */
export default function StudyGlowMascot({
    size = 220,
    autoRead = true,
    mode,
    syncToken = 0,
}: {
    size?: number;
    autoRead?: boolean;
    mode?: SkeemyMode;
    syncToken?: number;
}) {
    const isInstanceControlled = mode !== undefined;
    const playerRef = useRef<MaskoHandle | null>(null);
    const graphRef = useRef<StudyGlowRuntimeGraph | null>(getBundledStudyGlowRuntimeGraph());
    const currentPoseRef = useRef<string | null>(null);
    const appliedModeRef = useRef<SkeemyMode | null>(null);
    const lastSyncTokenRef = useRef(syncToken);
    const celebrationPendingRef = useRef(false);

    const reduceMotion = useReducedMotion();
    const [hasPlayedPose, setHasPlayedPose] = useState(false);
    const [delivery, setDelivery] = useState<DeliveryInput | null>(null);
    const [isLocalBundled, setIsLocalBundled] = useState(false);
    const [playerKey, setPlayerKey] = useState(0);
    const retryAttempt = useRef(0);
    const retryTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
    const mounted = useRef(true);
    const mascotStyle = { width: size, height: size };

    const applyLocalMode = useCallback((nextMode: SkeemyMode, force = false) => {
        const player = playerRef.current;
        const graph = graphRef.current;
        if (!player || !graph) return;
        if (!findNodeId(graph, 'Idle')) return;

        appliedModeRef.current = nextMode;

        if (nextMode === 'idle') {
            celebrationPendingRef.current = false;
            // Always reset when currentPoseRef is unknown (null, e.g. a Fabric-recycled
            // MaskoNativeView arriving from save-study-plan still in Reading) or non-idle.
            if (force || currentPoseRef.current !== 'idle') {
                player.reset();
                player.play();
                currentPoseRef.current = 'idle';
            }
            return;
        }

        if (nextMode === 'reading') {
            const focusInput = findTransitionInput(graph, 'Idle', 'Reading');
            if (!focusInput) return;
            celebrationPendingRef.current = false;
            if (!force && currentPoseRef.current === 'reading') return;
            player.reset();
            player.play();
            player.set(focusInput, true);
            return;
        }

        const encourageInput = findTransitionInput(graph, 'Idle', 'Encourages');
        const celebrateInput = findTransitionInput(graph, 'Encourages', 'Celebrates');
        if (!encourageInput) return;

        if (nextMode === 'encourages') {
            celebrationPendingRef.current = false;
            if (!force && currentPoseRef.current === 'encourages') return;

            if (currentPoseRef.current === 'celebrates' && celebrateInput) {
                player.set(celebrateInput, false);
                return;
            }

            if (currentPoseRef.current !== 'idle') {
                player.reset();
            }
            player.play();
            player.set(encourageInput, true);
            if (celebrateInput) player.set(celebrateInput, false);
            return;
        }

        // nextMode === 'celebrates' (3 / 3 Full Daily Glow):
        // 1. If already celebrating, keep looping smoothly without resetting.
        if (!force && currentPoseRef.current === 'celebrates') {
            celebrationPendingRef.current = false;
            player.set(encourageInput, true);
            if (celebrateInput) player.set(celebrateInput, true);
            return;
        }

        // 2. If progressing live from 2/3 ('encourages'), transition directly into Celebrates.
        if (currentPoseRef.current === 'encourages' && celebrateInput) {
            celebrationPendingRef.current = false;
            player.set(encourageInput, true);
            player.set(celebrateInput, true);
            return;
        }

        // 3. Otherwise (already at 3/3 on load/focus), jump straight into the happy
        //    Celebrates loop instead of replaying Idle -> Encourages -> Celebrates.
        const celebratesId = findNodeId(graph, 'Celebrates');
        celebrationPendingRef.current = false;
        player.set(encourageInput, true);
        if (celebrateInput) player.set(celebrateInput, true);
        player.play();
        if (celebratesId) {
            player.preview.showPose(celebratesId);
            currentPoseRef.current = 'celebrates';
        } else {
            player.reset();
            player.play();
            player.set(encourageInput, true);
            celebrationPendingRef.current = true;
        }
    }, []);

    const syncDelivery = useCallback(
        async (refresh: boolean) => {
            try {
                const [nextDelivery, graph] = await Promise.all([
                    loadStudyGlowDelivery(refresh),
                    loadStudyGlowRuntimeGraph(),
                ]);
                if (!mounted.current) return false;
                graphRef.current = graph;
                setDelivery(nextDelivery);
                setIsLocalBundled(isStudyGlowBundledLocally());
                if (!isInstanceControlled) {
                    configureSkeemyGraph(graph);
                }
                return true;
            } catch (error: unknown) {
                if (__DEV__) {
                    console.warn('[StudyGlowMascot] Could not load Masko canvas metadata.', error);
                }
                return false;
            }
        },
        [isInstanceControlled],
    );

    useEffect(() => {
        mounted.current = true;
        graphRef.current = getBundledStudyGlowRuntimeGraph();
        if (!isInstanceControlled) {
            configureSkeemyGraph(graphRef.current);
        }
        void syncDelivery(false);
        return () => {
            mounted.current = false;
            if (retryTimer.current) clearTimeout(retryTimer.current);
            if (!isInstanceControlled) {
                configureSkeemyGraph(null);
            }
        };
    }, [isInstanceControlled, syncDelivery]);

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

    useEffect(() => {
        if (isInstanceControlled) return;
        return () => attachSkeemyPlayer(null);
    }, [isInstanceControlled]);

    // Reset the native MaskoPlayer on unmount before React Native Fabric can
    // recycle the underlying MaskoNativeView (e.g. leaving save-study-plan's
    // Reading pose and returning to Home's Idle mascot).
    useLayoutEffect(() => {
        if (!isInstanceControlled) return;
        return () => {
            playerRef.current?.reset();
        };
    }, [isInstanceControlled]);

    // Instance-controlled mode sync (e.g. Home Daily Glow or Save Study Plan)
    useEffect(() => {
        if (!isInstanceControlled || !mode || reduceMotion) return;

        const syncChanged = lastSyncTokenRef.current !== syncToken;
        lastSyncTokenRef.current = syncToken;

        if (mode === 'idle') {
            if (delivery && (syncChanged || appliedModeRef.current !== 'idle' || currentPoseRef.current !== 'idle')) {
                applyLocalMode('idle', true);
            }
            return;
        }

        if (!hasPlayedPose) return;

        if (mode === 'reading' && autoRead) {
            const timer = setTimeout(() => applyLocalMode('reading'), 1200);
            return () => clearTimeout(timer);
        }

        if (appliedModeRef.current !== mode || (syncChanged && currentPoseRef.current !== mode)) {
            applyLocalMode(mode);
        }
    }, [isInstanceControlled, mode, autoRead, hasPlayedPose, reduceMotion, delivery, syncToken, applyLocalMode]);

    // Legacy global autoRead path (only when no explicit `mode` prop is provided)
    useEffect(() => {
        if (isInstanceControlled || !autoRead || reduceMotion || !hasPlayedPose) return;
        const timer = setTimeout(() => skeemy.read(), 1200);
        return () => clearTimeout(timer);
    }, [isInstanceControlled, autoRead, hasPlayedPose, reduceMotion]);

    const setPlayerRef = useCallback(
        (player: MaskoHandle | null) => {
            playerRef.current = player;
            if (!player) {
                currentPoseRef.current = null;
                appliedModeRef.current = null;
            }
            if (!isInstanceControlled) {
                attachSkeemyPlayer(player);
            }
        },
        [isInstanceControlled],
    );

    const getFreshDelivery = useCallback(() => loadStudyGlowDelivery(true), []);

    const handlePose = useCallback(
        ({ pose }: { pose: string }) => {
            retryAttempt.current = 0;
            setHasPlayedPose(true);

            if (!isInstanceControlled) {
                reportSkeemyPose(pose);
                return;
            }

            const graph = graphRef.current;
            const player = playerRef.current;
            const poseName = graph?.nodes
                ?.find((node) => node.id === pose)
                ?.name?.toLowerCase();
            if (poseName) currentPoseRef.current = poseName;

            if (player && mode === 'idle' && poseName && poseName !== 'idle') {
                celebrationPendingRef.current = false;
                player.reset();
                player.play();
                currentPoseRef.current = 'idle';
                return;
            }

            if (
                player &&
                graph &&
                poseName === 'encourages' &&
                (celebrationPendingRef.current || mode === 'celebrates')
            ) {
                const celebrateInput = findTransitionInput(graph, 'Encourages', 'Celebrates');
                if (celebrateInput) {
                    celebrationPendingRef.current = false;
                    player.set(celebrateInput, true);
                }
            } else if (
                player &&
                graph &&
                poseName === 'celebrates' &&
                mode === 'encourages'
            ) {
                const celebrateInput = findTransitionInput(graph, 'Encourages', 'Celebrates');
                if (celebrateInput) {
                    player.set(celebrateInput, false);
                }
            }
        },
        [isInstanceControlled, mode],
    );

    const handleError = useCallback(
        ({ code, detail }: { code: string; detail?: string }) => {
            if (code === 'missing_end') {
                // Transient simulator HEVC decode stall under CPU load: resume in place
                // without flashing the static poster or waiting on network backoff.
                if (mode && isInstanceControlled) {
                    applyLocalMode(mode, true);
                } else {
                    playerRef.current?.reset();
                    playerRef.current?.play();
                }
                return;
            }
            if (__DEV__) {
                console.warn(`[StudyGlowMascot] Masko playback error (${code}); recovering.`, detail);
            }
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
        [applyLocalMode, isInstanceControlled, mode, syncDelivery],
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
