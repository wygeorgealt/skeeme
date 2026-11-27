import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
    Modal,
    Pressable,
    StyleSheet,
    TouchableOpacity,
    View,
    useWindowDimensions,
} from 'react-native';
import Animated, {
    Easing,
    useAnimatedStyle,
    useReducedMotion,
    useSharedValue,
    withSpring,
    withTiming,
} from 'react-native-reanimated';
import { BlurView } from 'expo-blur';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import * as ExpoHaptics from 'expo-haptics';
import { AlertTriangle, Check } from 'lucide-react-native';
import { AnimatedMascot } from '@/components/AnimatedMascot';
import { loadMascotClip } from '@/components/mascotClip';
import type { MascotAnimation } from '@/components/mascotClipUrls';
import { Text } from '@/components/ui/Text';
import {
    OFFLINE_ERROR_MESSAGE,
    checkIsOffline,
    getFriendlyErrorMessage,
    isNetworkUnavailableError,
} from '@/lib/api';
import { haptics } from '@/lib/haptics';
import { useDashboardTheme, type DashboardTheme } from './dashboardTokens';

const LIGHTS_UP_DURATION_MS = 5200;
const LIGHTS_UP_STOP_MS = 5140;

interface FloatingSaveCapsuleProps {
    /** Whether the user has unsaved changes; controls the floating capsule entrance. */
    visible: boolean;
    /** Label shown on the floating 3D capsule button. */
    label?: string;
    /** Status headline shown under Skeemy while lighting up. */
    loadingTitle?: string;
    /** Optional bad-response mascot clip when an error occurs. */
    errorAnimation?: MascotAnimation;
    /** Perform the save operation. Throw an Error to trigger the bad-response state. */
    onSave: () => Promise<void>;
    /** Called after both the save and the lighting-up animation finish. */
    onSuccess: () => void;
}

export function FloatingSaveCapsule({
    visible,
    label = 'Save changes',
    loadingTitle = 'Shedding light on your changes...',
    errorAnimation = 'error',
    onSave,
    onSuccess,
}: FloatingSaveCapsuleProps) {
    const T = useDashboardTheme();
    const styles = useMemo(() => createStyles(T), [T]);
    const insets = useSafeAreaInsets();
    const { height: screenHeight } = useWindowDimensions();
    const reduceMotion = useReducedMotion();

    const [pressed, setPressed] = useState(false);
    const [overlayVisible, setOverlayVisible] = useState(false);
    const [phase, setPhase] = useState<'loading' | 'error'>('loading');
    const [errorText, setErrorText] = useState('');
    const [playbackKey, setPlaybackKey] = useState(0);
    const activeRunRef = useRef(0);

    // Preload the success & error clips so they start on frame 0
    useEffect(() => {
        loadMascotClip('success').catch(() => {});
        loadMascotClip(errorAnimation).catch(() => {});
    }, [errorAnimation]);

    // Floating capsule dirty-state entrance animation
    const capsuleProgress = useSharedValue(visible ? 1 : 0);

    useEffect(() => {
        capsuleProgress.value = reduceMotion
            ? withTiming(visible ? 1 : 0, { duration: 150 })
            : withSpring(visible ? 1 : 0, {
                  damping: 18,
                  stiffness: 240,
                  mass: 0.8,
              });
    }, [visible, reduceMotion, capsuleProgress]);

    const capsuleAnimatedStyle = useAnimatedStyle(() => ({
        opacity: capsuleProgress.value,
        transform: [
            { translateY: (1 - capsuleProgress.value) * 76 },
            { scale: 0.9 + capsuleProgress.value * 0.1 },
        ],
    }));

    // Full-screen faint page slide-up animation
    const sheetTranslateY = useSharedValue(screenHeight);
    const sheetOpacity = useSharedValue(0);

    const sheetAnimatedStyle = useAnimatedStyle(() => ({
        opacity: sheetOpacity.value,
        transform: [{ translateY: sheetTranslateY.value }],
    }));

    const inFlightRef = useRef(false);

    const runSaveSequence = useCallback(async () => {
        if (inFlightRef.current) return;
        inFlightRef.current = true;
        const runId = activeRunRef.current + 1;
        activeRunRef.current = runId;

        const openOverlay = () => {
            if (!overlayVisible) {
                setOverlayVisible(true);
                sheetTranslateY.value = reduceMotion ? 0 : screenHeight;
                sheetOpacity.value = 0;

                sheetOpacity.value = withTiming(1, { duration: 240 });
                sheetTranslateY.value = reduceMotion
                    ? 0
                    : withTiming(0, {
                          duration: 360,
                          easing: Easing.out(Easing.cubic),
                      });
            }
        };

        // If offline, skip the thumbs-up loading mascot completely and go straight
        // to the red sad mascot with a clear network error message.
        if (await checkIsOffline()) {
            inFlightRef.current = false;
            if (activeRunRef.current !== runId) return;
            void haptics.notificationAsync(
                ExpoHaptics.NotificationFeedbackType.Error,
                true,
            );
            setPlaybackKey((k) => k + 1);
            setErrorText(OFFLINE_ERROR_MESSAGE);
            setPhase('error');
            openOverlay();
            return;
        }

        if (activeRunRef.current !== runId) return;

        setPhase('loading');
        setErrorText('');
        setPlaybackKey((k) => k + 1);
        openOverlay();

        const waitDuration = reduceMotion ? 1200 : LIGHTS_UP_DURATION_MS;
        const timerPromise = new Promise<void>((resolve) => {
            setTimeout(resolve, waitDuration);
        });

        try {
            await Promise.all([onSave(), timerPromise]);
            if (activeRunRef.current !== runId) return;

            void haptics.notificationAsync(
                ExpoHaptics.NotificationFeedbackType.Success,
                true,
            );

            sheetOpacity.value = withTiming(0, { duration: 200 });
            sheetTranslateY.value = withTiming(
                reduceMotion ? 0 : screenHeight * 0.35,
                { duration: 220, easing: Easing.in(Easing.quad) },
            );

            setTimeout(() => {
                if (activeRunRef.current !== runId) return;
                setOverlayVisible(false);
                onSuccess();
            }, 220);
        } catch (err: unknown) {
            if (activeRunRef.current !== runId) return;
            void haptics.notificationAsync(
                ExpoHaptics.NotificationFeedbackType.Error,
                true,
            );
            const message = getFriendlyErrorMessage(
                err,
                'Could not save your changes right now. Please try again.',
            );
            setErrorText(message);
            setPhase('error');
        } finally {
            inFlightRef.current = false;
        }
    }, [
        onSave,
        onSuccess,
        overlayVisible,
        reduceMotion,
        screenHeight,
        sheetOpacity,
        sheetTranslateY,
    ]);

    const handleDismissError = () => {
        activeRunRef.current += 1;
        sheetOpacity.value = withTiming(0, { duration: 180 });
        setTimeout(() => {
            setOverlayVisible(false);
        }, 180);
    };

    return (
        <>
            {/* Idea A + C: Floating 3D Duo-Tone Dirty-State Capsule */}
            <View
                pointerEvents={visible ? 'box-none' : 'none'}
                style={[
                    styles.floatingPositioner,
                    { bottom: Math.max(insets.bottom, 16) + 8 },
                ]}
            >
                <Animated.View style={capsuleAnimatedStyle}>
                    <Pressable
                        accessibilityRole="button"
                        accessibilityLabel={label}
                        disabled={!visible || overlayVisible}
                        onPressIn={() => setPressed(true)}
                        onPressOut={() => setPressed(false)}
                        onPress={() => {
                            void haptics.selectionAsync();
                            void runSaveSequence();
                        }}
                    >
                        <View style={styles.capsuleBase}>
                            <View
                                style={[
                                    styles.capsuleFace,
                                    pressed && styles.capsuleFacePressed,
                                ]}
                            >
                                <View style={styles.checkBadge}>
                                    <Check
                                        size={14}
                                        color="#FFD500"
                                        strokeWidth={3.2}
                                    />
                                </View>
                                <Text style={styles.capsuleLabel}>{label}</Text>
                            </View>
                        </View>
                    </Pressable>
                </Animated.View>
            </View>

            {/* Full-Screen Faint Slide-Up Skeemy Loader Page */}
            <Modal
                visible={overlayVisible}
                transparent
                animationType="none"
                statusBarTranslucent
                onRequestClose={() => {
                    if (phase === 'error') handleDismissError();
                }}
            >
                <View style={styles.modalRoot}>
                    <Animated.View style={sheetAnimatedStyle}>
                        <View
                            style={[
                                styles.fullScreenPage,
                                { height: screenHeight },
                            ]}
                        >
                            <BlurView
                                intensity={45}
                                tint={T.blurTint}
                                style={StyleSheet.absoluteFill}
                            />
                            <View style={styles.faintTintOverlay} />

                            <View
                                style={[
                                    styles.loaderContent,
                                    {
                                        paddingTop: Math.max(insets.top, 24),
                                        paddingBottom: Math.max(
                                            insets.bottom,
                                            24,
                                        ),
                                    },
                                ]}
                            >
                                {phase === 'loading' ? (
                                    <View style={styles.centerStage}>
                                        <AnimatedMascot
                                            size={248}
                                            animation="success"
                                            playbackKey={playbackKey}
                                            stopAfterMs={LIGHTS_UP_STOP_MS}
                                        />
                                        <Text style={styles.loadingTitle}>
                                            {loadingTitle}
                                        </Text>
                                    </View>
                                ) : (
                                    <View style={styles.centerStage}>
                                        {errorAnimation ? (
                                            <AnimatedMascot
                                                size={220}
                                                animation={errorAnimation}
                                                stopAfterMs={4800}
                                                playbackKey={`err-${playbackKey}`}
                                            />
                                        ) : (
                                            <View style={styles.errorIconCircle}>
                                                <AlertTriangle
                                                    size={36}
                                                    color={T.accentInk}
                                                    strokeWidth={2.4}
                                                />
                                            </View>
                                        )}
                                        <Text style={styles.loadingTitle}>
                                            Skeemy lost the spark
                                        </Text>
                                        <Text style={styles.errorSubtitle}>
                                            {errorText}
                                        </Text>

                                        <View style={styles.errorActions}>
                                            <TouchableOpacity
                                                activeOpacity={0.85}
                                                accessibilityRole="button"
                                                accessibilityLabel="Try saving again"
                                                onPress={() => {
                                                    void haptics.selectionAsync();
                                                    void runSaveSequence();
                                                }}
                                                style={styles.retryButton}
                                            >
                                                <Text style={styles.retryButtonText}>
                                                    Try again
                                                </Text>
                                            </TouchableOpacity>

                                            <TouchableOpacity
                                                activeOpacity={0.75}
                                                accessibilityRole="button"
                                                accessibilityLabel="Cancel"
                                                onPress={handleDismissError}
                                                style={styles.cancelButton}
                                            >
                                                <Text style={styles.cancelButtonText}>
                                                    Cancel
                                                </Text>
                                            </TouchableOpacity>
                                        </View>
                                    </View>
                                )}
                            </View>
                        </View>
                    </Animated.View>
                </View>
            </Modal>
        </>
    );
}

const createStyles = (T: DashboardTheme) =>
    StyleSheet.create({
        floatingPositioner: {
            position: 'absolute',
            left: 0,
            right: 0,
            alignItems: 'center',
            justifyContent: 'center',
            zIndex: 40,
        },
        capsuleBase: {
            backgroundColor: T.primarySolid,
            borderRadius: 28,
            borderCurve: 'continuous',
            paddingBottom: 4,
            shadowColor: T.isDark ? '#000000' : '#101B54',
            shadowOffset: { width: 0, height: 6 },
            shadowOpacity: T.isDark ? 0.36 : 0.18,
            shadowRadius: 12,
            elevation: 6,
        },
        capsuleFace: {
            flexDirection: 'row',
            alignItems: 'center',
            justifyContent: 'center',
            gap: 10,
            height: 50,
            paddingHorizontal: 26,
            borderRadius: 26,
            borderCurve: 'continuous',
            backgroundColor: '#FFD500',
            borderWidth: 2,
            borderColor: T.primarySolid,
        },
        capsuleFacePressed: {
            transform: [{ translateY: 3 }],
        },
        checkBadge: {
            width: 24,
            height: 24,
            borderRadius: 12,
            borderCurve: 'continuous',
            backgroundColor: T.primarySolid,
            alignItems: 'center',
            justifyContent: 'center',
        },
        capsuleLabel: {
            fontFamily: 'Allo-Bold',
            fontSize: 16,
            lineHeight: 20,
            color: T.goldCtaText,
            fontVariant: ['tabular-nums'],
        },
        modalRoot: {
            flex: 1,
        },
        fullScreenPage: {
            width: '100%',
            overflow: 'hidden',
        },
        faintTintOverlay: {
            position: 'absolute',
            top: 0,
            right: 0,
            bottom: 0,
            left: 0,
            backgroundColor: T.isDark ? 'rgba(0, 0, 0, 0.88)' : 'rgba(247, 249, 252, 0.86)',
        },
        loaderContent: {
            flex: 1,
            alignItems: 'center',
            justifyContent: 'center',
            paddingHorizontal: 28,
        },
        centerStage: {
            alignItems: 'center',
            justifyContent: 'center',
            maxWidth: 320,
        },
        loadingTitle: {
            fontFamily: 'Allo-Bold',
            fontSize: 20,
            lineHeight: 26,
            color: T.ink,
            textAlign: 'center',
            marginTop: 16,
            letterSpacing: -0.3,
        },
        errorIconCircle: {
            width: 76,
            height: 76,
            borderRadius: 38,
            borderCurve: 'continuous',
            backgroundColor: T.accentSubtle,
            borderWidth: 2,
            borderColor: T.primary,
            alignItems: 'center',
            justifyContent: 'center',
            marginBottom: 8,
        },
        errorSubtitle: {
            fontFamily: 'Allo-Medium',
            fontSize: 14,
            lineHeight: 20,
            color: T.textSecondary,
            textAlign: 'center',
            marginTop: 6,
        },
        errorActions: {
            marginTop: 24,
            width: 220,
            gap: 10,
        },
        retryButton: {
            height: 48,
            borderRadius: 24,
            borderCurve: 'continuous',
            backgroundColor: T.accent,
            borderWidth: 2,
            borderColor: T.primarySolid,
            alignItems: 'center',
            justifyContent: 'center',
        },
        retryButtonText: {
            fontFamily: 'Allo-Bold',
            fontSize: 15,
            color: T.goldCtaText,
        },
        cancelButton: {
            minHeight: 44,
            alignItems: 'center',
            justifyContent: 'center',
        },
        cancelButtonText: {
            fontFamily: 'Allo-Bold',
            fontSize: 14,
            color: T.textSecondary,
        },
    });
