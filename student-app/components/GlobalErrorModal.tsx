import React, { useMemo, useState } from 'react';
import {
    ActivityIndicator,
    Modal,
    Pressable,
    StyleSheet,
    TouchableOpacity,
    View,
} from 'react-native';
import { BlurView } from 'expo-blur';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Animated, {
    FadeIn,
    FadeOut,
    SlideInDown,
    SlideOutDown,
} from 'react-native-reanimated';
import { AnimatedMascot } from '@/components/AnimatedMascot';
import {
    useDashboardTheme,
    type DashboardTheme,
} from '@/components/dashboard/dashboardTokens';
import { Text } from '@/components/ui/Text';
import { haptics } from '@/lib/haptics';

interface GlobalErrorModalProps {
    visible: boolean;
    error: string | null;
    onDismiss: () => void;
    onRetry?: () => void;
    retrying?: boolean;
}

export default function GlobalErrorModal({
    visible,
    error,
    onDismiss,
    onRetry,
    retrying = false,
}: GlobalErrorModalProps) {
    const T = useDashboardTheme();
    const styles = useMemo(() => createStyles(T), [T]);
    const insets = useSafeAreaInsets();
    const [ctaPressed, setCtaPressed] = useState(false);

    return (
        <Modal
            transparent
            visible={visible}
            animationType="none"
            statusBarTranslucent
            onRequestClose={onDismiss}
        >
            <View style={styles.container}>
                {/* Backdrop with Blur */}
                <Animated.View
                    entering={FadeIn.duration(200)}
                    exiting={FadeOut.duration(150)}
                    style={StyleSheet.absoluteFill}
                >
                    <Pressable style={StyleSheet.absoluteFill} onPress={onDismiss}>
                        <BlurView
                            intensity={30}
                            style={StyleSheet.absoluteFill}
                            tint={T.blurTint}
                        />
                        <View style={styles.backdropScrim} />
                    </Pressable>
                </Animated.View>

                {/* Bottom Sheet */}
                <Animated.View
                    entering={SlideInDown.springify().damping(20).stiffness(160)}
                    exiting={SlideOutDown.duration(180)}
                    style={[
                        styles.sheet,
                        { paddingBottom: Math.max(insets.bottom, 20) + 12 },
                    ]}
                >
                    <View style={styles.handle} />

                    <View style={styles.content}>
                        <View style={styles.mascotWrap}>
                            <AnimatedMascot
                                size={188}
                                animation="error"
                                stopAfterMs={4800}
                                playbackKey={visible ? 'err-open' : 'err-closed'}
                            />
                        </View>

                        <Text style={styles.title}>Skeemy lost the spark</Text>

                        <Text style={styles.message}>
                            {error ||
                                'We had trouble connecting to the study server. Check your connection and try again.'}
                        </Text>

                        <View style={styles.actions}>
                            <Pressable
                                accessibilityRole="button"
                                accessibilityLabel={onRetry ? 'Try Again' : 'Got it'}
                                disabled={retrying}
                                onPressIn={() => setCtaPressed(true)}
                                onPressOut={() => setCtaPressed(false)}
                                onPress={() => {
                                    void haptics.selectionAsync();
                                    (onRetry || onDismiss)();
                                }}
                                style={styles.ctaWrap}
                            >
                                <View style={styles.capsuleBase}>
                                    <View
                                        style={[
                                            styles.capsuleFace,
                                            ctaPressed && styles.capsuleFacePressed,
                                        ]}
                                    >
                                        {retrying ? (
                                            <ActivityIndicator
                                                size="small"
                                                color={T.goldCtaText}
                                            />
                                        ) : (
                                            <Text style={styles.capsuleLabel}>
                                                {onRetry ? 'Try Again' : 'Got it'}
                                            </Text>
                                        )}
                                    </View>
                                </View>
                            </Pressable>

                            {onRetry ? (
                                <TouchableOpacity
                                    onPress={() => {
                                        void haptics.selectionAsync();
                                        onDismiss();
                                    }}
                                    activeOpacity={0.75}
                                    style={styles.secondaryBtn}
                                >
                                    <Text style={styles.secondaryBtnText}>Dismiss</Text>
                                </TouchableOpacity>
                            ) : null}
                        </View>
                    </View>
                </Animated.View>
            </View>
        </Modal>
    );
}

const createStyles = (T: DashboardTheme) =>
    StyleSheet.create({
        container: {
            flex: 1,
            justifyContent: 'flex-end',
        },
        backdropScrim: {
            position: 'absolute',
            top: 0,
            right: 0,
            bottom: 0,
            left: 0,
            backgroundColor: T.isDark ? 'rgba(0, 0, 0, 0.62)' : 'rgba(16, 27, 84, 0.24)',
        },
        sheet: {
            width: '100%',
            backgroundColor: T.cardElevated,
            borderTopLeftRadius: T.radii.sheet,
            borderTopRightRadius: T.radii.sheet,
            borderCurve: 'continuous',
            borderTopWidth: T.isDark ? 1 : 0,
            borderColor: T.borderLight,
            paddingTop: 12,
            ...T.cardShadowHover,
        },
        handle: {
            width: 40,
            height: 4,
            borderRadius: 2,
            backgroundColor: T.border,
            alignSelf: 'center',
            marginBottom: 10,
        },
        content: {
            paddingHorizontal: 24,
            alignItems: 'center',
        },
        mascotWrap: {
            alignItems: 'center',
            justifyContent: 'center',
            marginBottom: 4,
        },
        title: {
            fontFamily: 'Allo-Black',
            fontSize: 23,
            lineHeight: 28,
            letterSpacing: -0.4,
            color: T.ink,
            textAlign: 'center',
            marginBottom: 8,
        },
        message: {
            fontFamily: 'Allo-Medium',
            fontSize: 15,
            lineHeight: 21,
            color: T.textSecondary,
            textAlign: 'center',
            marginBottom: 24,
            paddingHorizontal: 6,
        },
        actions: {
            width: '100%',
            gap: 10,
        },
        ctaWrap: {
            width: '100%',
        },
        capsuleBase: {
            backgroundColor: T.primarySolid,
            borderRadius: 28,
            borderCurve: 'continuous',
            paddingBottom: 4,
            shadowColor: T.isDark ? '#000000' : '#101B54',
            shadowOffset: { width: 0, height: 6 },
            shadowOpacity: T.isDark ? 0.36 : 0.16,
            shadowRadius: 10,
            elevation: 5,
        },
        capsuleFace: {
            height: 52,
            borderRadius: 26,
            borderCurve: 'continuous',
            backgroundColor: '#FFD500',
            borderWidth: 2,
            borderColor: T.primarySolid,
            alignItems: 'center',
            justifyContent: 'center',
        },
        capsuleFacePressed: {
            transform: [{ translateY: 3 }],
        },
        capsuleLabel: {
            fontFamily: 'Allo-Bold',
            fontSize: 16,
            color: T.goldCtaText,
        },
        secondaryBtn: {
            width: '100%',
            minHeight: 44,
            alignItems: 'center',
            justifyContent: 'center',
        },
        secondaryBtnText: {
            fontFamily: 'Allo-Bold',
            fontSize: 14.5,
            color: T.textSecondary,
        },
    });
