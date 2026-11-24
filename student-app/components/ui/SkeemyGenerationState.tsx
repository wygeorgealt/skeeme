import { useEffect, useMemo, useState } from 'react';
import { Pressable, StyleSheet, TouchableOpacity, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';
import { AnimatedMascot } from '@/components/AnimatedMascot';
import { loadMascotClip } from '@/components/mascotClip';
import {
    useDashboardTheme,
    type DashboardTheme,
} from '@/components/dashboard/dashboardTokens';
import { Text } from '@/components/ui/Text';
import { haptics } from '@/lib/haptics';

interface SkeemyGenerationStateProps {
    phase: 'loading' | 'error';
    loadingTitle?: string;
    loadingSubtitle?: string;
    errorTitle?: string;
    errorMessage?: string;
    onRetry?: () => void;
    onBack?: () => void;
    backLabel?: string;
}

const FALLBACK_ERROR_MESSAGE =
    'Something went wrong while generating. Please try again in a moment.';

/** Never expose raw JSON payloads, status codes, or internal error keys to users. */
function toFriendlyErrorMessage(raw?: string): string {
    if (!raw) return FALLBACK_ERROR_MESSAGE;
    const trimmed = raw.trim();
    if (!trimmed) return FALLBACK_ERROR_MESSAGE;

    // If a raw JSON error payload slipped through, pull its human message or fall back.
    if (trimmed.startsWith('{') || trimmed.startsWith('[') || trimmed.includes('{"')) {
        try {
            const match = trimmed.match(/\{[\s\S]*\}/);
            if (match) {
                const parsed = JSON.parse(match[0]);
                if (typeof parsed?.message === 'string' && parsed.message.trim().length > 0) {
                    return parsed.message.trim();
                }
            }
        } catch {
            // Fall through to generic friendly copy
        }
        return FALLBACK_ERROR_MESSAGE;
    }

    // Hide technical / code-style error strings (snake_case codes, HTTP/network dumps)
    if (
        /^[a-z0-9_:-]+$/.test(trimmed) ||
        /\b(AxiosError|TypeError|SyntaxError|ECONN|ETIMEDOUT|Network Error|status code \d{3})\b/i.test(
            trimmed,
        )
    ) {
        return FALLBACK_ERROR_MESSAGE;
    }

    return trimmed;
}

/**
 * Full-screen Skeemy generation feedback view using the glowing thumbs-up
 * mascot (`success`) while generating and the red sad mascot (`error`) on failure.
 */
export function SkeemyGenerationState({
    phase,
    loadingTitle = 'Lighting up your study guide...',
    loadingSubtitle,
    errorTitle = 'Skeemy lost the spark',
    errorMessage = FALLBACK_ERROR_MESSAGE,
    onRetry,
    onBack,
    backLabel = 'Go back',
}: SkeemyGenerationStateProps) {
    const T = useDashboardTheme();
    const styles = useMemo(() => createStyles(T), [T]);
    const insets = useSafeAreaInsets();
    const [retryPressed, setRetryPressed] = useState(false);
    const safeErrorMessage = toFriendlyErrorMessage(errorMessage);

    useEffect(() => {
        loadMascotClip('success').catch(() => {});
        loadMascotClip('error').catch(() => {});
    }, []);

    return (
        <View
            style={[
                styles.root,
                {
                    paddingTop: Math.max(insets.top, 24),
                    paddingBottom: Math.max(insets.bottom, 24),
                },
            ]}
        >
            <StatusBar style={T.statusBarStyle} />

            <View style={styles.centerStage}>
                {phase === 'loading' ? (
                    <>
                        <AnimatedMascot
                            size={248}
                            animation="success"
                            stopAfterMs={5140}
                            playbackKey="skeemy-gen-loading"
                        />
                        <Text style={styles.title}>{loadingTitle}</Text>
                        {loadingSubtitle ? (
                            <Text style={styles.subtitle}>{loadingSubtitle}</Text>
                        ) : null}
                    </>
                ) : (
                    <>
                        <AnimatedMascot
                            size={228}
                            animation="error"
                            stopAfterMs={4800}
                            playbackKey="skeemy-gen-error"
                        />
                        <Text style={styles.title}>{errorTitle}</Text>
                        <Text style={styles.subtitle}>{safeErrorMessage}</Text>

                        <View style={styles.actionsWrap}>
                            {onRetry ? (
                                <Pressable
                                    accessibilityRole="button"
                                    accessibilityLabel="Try again"
                                    onPressIn={() => setRetryPressed(true)}
                                    onPressOut={() => setRetryPressed(false)}
                                    onPress={() => {
                                        void haptics.selectionAsync();
                                        onRetry();
                                    }}
                                >
                                    <View style={styles.retryBase}>
                                        <View
                                            style={[
                                                styles.retryFace,
                                                retryPressed && styles.retryFacePressed,
                                            ]}
                                        >
                                            <Text style={styles.retryLabel}>Try again</Text>
                                        </View>
                                    </View>
                                </Pressable>
                            ) : null}

                            {onBack ? (
                                <TouchableOpacity
                                    activeOpacity={0.78}
                                    accessibilityRole="button"
                                    accessibilityLabel={backLabel}
                                    onPress={() => {
                                        void haptics.selectionAsync();
                                        onBack();
                                    }}
                                    style={styles.backBtn}
                                >
                                    <Text style={styles.backLabel}>{backLabel}</Text>
                                </TouchableOpacity>
                            ) : null}
                        </View>
                    </>
                )}
            </View>
        </View>
    );
}

const createStyles = (T: DashboardTheme) =>
    StyleSheet.create({
        root: {
            flex: 1,
            backgroundColor: T.surface,
            alignItems: 'center',
            justifyContent: 'center',
            paddingHorizontal: 28,
        },
        centerStage: {
            width: '100%',
            alignItems: 'center',
            justifyContent: 'center',
            gap: 10,
        },
        title: {
            fontFamily: 'Allo-Bold',
            fontSize: 21,
            lineHeight: 27,
            letterSpacing: -0.3,
            color: T.ink,
            textAlign: 'center',
            marginTop: 6,
        },
        subtitle: {
            fontFamily: 'Allo-Medium',
            fontSize: 14.5,
            lineHeight: 20,
            color: T.textSecondary,
            textAlign: 'center',
            maxWidth: 310,
        },
        actionsWrap: {
            width: '100%',
            maxWidth: 260,
            marginTop: 18,
            gap: 12,
        },
        retryBase: {
            backgroundColor: T.primarySolid,
            borderRadius: 26,
            borderCurve: 'continuous',
            paddingBottom: 4,
            shadowColor: T.isDark ? '#000000' : T.ink,
            shadowOffset: { width: 0, height: 6 },
            shadowOpacity: T.isDark ? 0.36 : 0.16,
            shadowRadius: 12,
            elevation: 6,
        },
        retryFace: {
            height: 50,
            borderRadius: 24,
            borderCurve: 'continuous',
            backgroundColor: T.accent,
            borderWidth: 2,
            borderColor: T.primarySolid,
            alignItems: 'center',
            justifyContent: 'center',
        },
        retryFacePressed: {
            transform: [{ translateY: 3 }],
        },
        retryLabel: {
            fontFamily: 'Allo-Bold',
            fontSize: 15.5,
            color: T.goldCtaText,
        },
        backBtn: {
            height: 46,
            borderRadius: 23,
            borderCurve: 'continuous',
            backgroundColor: T.card,
            borderWidth: 1,
            borderColor: T.borderLight,
            alignItems: 'center',
            justifyContent: 'center',
        },
        backLabel: {
            fontFamily: 'Allo-Bold',
            fontSize: 14.5,
            color: T.ink,
        },
    });
