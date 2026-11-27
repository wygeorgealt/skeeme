import React, { useEffect, useMemo } from 'react';
import {
    Dimensions,
    Modal,
    Pressable,
    StyleSheet,
    TouchableOpacity,
    View,
} from 'react-native';
import { router } from 'expo-router';
import { BlurView } from 'expo-blur';
import Animated, {
    Easing,
    FadeIn,
    FadeOut,
    SlideInDown,
    SlideOutDown,
} from 'react-native-reanimated';
import { Text } from '@/components/ui/Text';
import { AnimatedMascot } from '@/components/AnimatedMascot';
import {
    useDashboardTheme,
    type DashboardTheme,
} from '@/components/dashboard/dashboardTokens';
import { isSuperwallEnabled } from '@/lib/monetization';
import { isProUser } from '@/lib/plan';
import { haptics } from '@/lib/haptics';
import { useAuthStore } from '@/store/authStore';
import { formatTimeUntilMidnightUtc } from '@/store/upgradeFlowStore';

const { width } = Dimensions.get('window');

type PlanLimitFeature = 'scan' | 'quiz' | 'flashcard' | 'chat' | 'summary';

interface PlanLimitModalProps {
    visible: boolean;
    onDismiss: () => void;
    featureAttempted: PlanLimitFeature;
}

const FEATURE_COPY: Record<
    PlanLimitFeature,
    { freeTitle: string; freeBody: (resetIn: string) => string }
> = {
    quiz: {
        freeTitle: "You used today's free quiz",
        freeBody: (resetIn) =>
            `Nice work showing up today. Your next free quiz unlocks in ${resetIn} — or go Pro for unlimited quizzes.`,
    },
    flashcard: {
        freeTitle: "You used today's free deck",
        freeBody: (resetIn) =>
            `Great momentum today. Your next free flashcard set unlocks in ${resetIn} — or go Pro for unlimited flashcard decks.`,
    },
    summary: {
        freeTitle: "You used today's free summary",
        freeBody: (resetIn) =>
            `Your next free summary unlocks in ${resetIn} — or go Pro for unlimited summaries plus full study history.`,
    },
    scan: {
        freeTitle: "You used today's free scan",
        freeBody: (resetIn) =>
            `Your next free scan unlocks in ${resetIn} — or go Pro for unlimited scans.`,
    },
    chat: {
        freeTitle: "You used today's free chats",
        freeBody: (resetIn) =>
            `Your next free study chats unlock in ${resetIn} — or go Pro for unlimited study chats.`,
    },
};

export default function PlanLimitModal({
    visible,
    onDismiss,
    featureAttempted,
}: PlanLimitModalProps) {
    const T = useDashboardTheme();
    const styles = useMemo(() => createStyles(T), [T]);
    const user = useAuthStore((s) => s.user);
    const isGuest = useAuthStore((s) => s.isGuest);
    const isPro = isProUser(user, isGuest);

    const resetIn = formatTimeUntilMidnightUtc();
    const copy = FEATURE_COPY[featureAttempted] ?? FEATURE_COPY.quiz;

    // Pro users have unlimited usage and never see limit or upgrade modals.
    // Route guests to Save Study Plan, and Free users directly to Superwall's contextual Feature Gate drawer.
    useEffect(() => {
        if (!visible) return;
        if (isPro) {
            onDismiss();
            return;
        }
        if (isGuest) {
            onDismiss();
            router.push('/(onboarding)/save-study-plan?reason=limit' as any);
            return;
        }
        if (isSuperwallEnabled) {
            const gateFeature =
                featureAttempted === 'quiz'
                    ? 'daily_quiz'
                    : featureAttempted === 'flashcard'
                      ? 'daily_flashcard'
                      : featureAttempted === 'summary'
                        ? 'daily_summary'
                        : 'default';
            onDismiss();
            router.push({
                pathname: '/paywall' as any,
                params: {
                    placement: 'feature_gate_trigger',
                    feature: gateFeature,
                    resetIn,
                },
            });
        }
    }, [visible, isGuest, isPro, featureAttempted, resetIn, onDismiss]);

    // When Pro, Guest, or handled by Superwall, render nothing natively.
    if (!visible || isPro || isGuest || isSuperwallEnabled) {
        return null;
    }

    const handleUpgrade = () => {
        void haptics.selectionAsync();
        onDismiss();
        router.push({
            pathname: '/paywall' as any,
            params: {
                feature: `daily_${featureAttempted}`,
                resetIn,
            },
        });
    };

    return (
        <Modal
            transparent
            visible={visible}
            animationType="none"
            onRequestClose={onDismiss}
        >
            <View style={styles.container}>
                <Animated.View
                    entering={FadeIn.duration(180)}
                    exiting={FadeOut.duration(150)}
                    style={StyleSheet.absoluteFill}
                >
                    <Pressable style={StyleSheet.absoluteFill} onPress={onDismiss}>
                        <BlurView
                            intensity={18}
                            style={StyleSheet.absoluteFill}
                            tint={T.blurTint}
                        />
                        <View
                            style={[
                                StyleSheet.absoluteFill,
                                { backgroundColor: T.modalScrim },
                            ]}
                        />
                    </Pressable>
                </Animated.View>

                <Animated.View
                    entering={SlideInDown.duration(220).easing(Easing.out(Easing.cubic))}
                    exiting={SlideOutDown.duration(180).easing(Easing.in(Easing.cubic))}
                    style={styles.sheetWrap}
                >
                    <View style={styles.sheet}>
                        <View style={styles.handle} />
                        <View style={styles.content}>
                            <View style={styles.mascotWrap}>
                                <AnimatedMascot size={118} animation="encourages" />
                            </View>
                            <Text style={styles.title}>{copy.freeTitle}</Text>
                            <Text style={styles.message}>{copy.freeBody(resetIn)}</Text>
                            <View style={styles.actions}>
                                <TouchableOpacity
                                    activeOpacity={0.85}
                                    onPress={handleUpgrade}
                                    style={styles.goldCta}
                                >
                                    <Text style={styles.goldCtaText}>
                                        Keep studying with Pro
                                    </Text>
                                </TouchableOpacity>
                                <TouchableOpacity
                                    activeOpacity={0.75}
                                    onPress={onDismiss}
                                    style={styles.ghostBtn}
                                >
                                    <Text style={styles.ghostBtnText}>
                                        I&apos;ll wait for tomorrow
                                    </Text>
                                </TouchableOpacity>
                            </View>
                        </View>
                    </View>
                </Animated.View>
            </View>
        </Modal>
    );
}

const createStyles = (T: DashboardTheme) =>
    StyleSheet.create({
        container: { flex: 1, justifyContent: 'flex-end' },
        sheetWrap: { width },
        sheet: {
            width: '100%',
            backgroundColor: T.cardElevated,
            borderTopLeftRadius: 32,
            borderTopRightRadius: 32,
            borderTopWidth: 1,
            borderColor: T.borderLight,
            paddingTop: 12,
            paddingBottom: 40,
        },
        handle: {
            width: 38,
            height: 4,
            borderRadius: 2,
            backgroundColor: T.border,
            alignSelf: 'center',
            marginBottom: 14,
        },
        content: { paddingHorizontal: 26, alignItems: 'center' },
        mascotWrap: { marginBottom: 8 },
        title: {
            fontFamily: 'Allo-Black',
            fontSize: 22,
            lineHeight: 27,
            color: T.ink,
            textAlign: 'center',
            marginBottom: 10,
            letterSpacing: -0.4,
        },
        message: {
            fontFamily: 'Allo-Medium',
            color: T.textSecondary,
            fontSize: 15,
            textAlign: 'center',
            lineHeight: 22,
            marginBottom: 24,
        },
        actions: { width: '100%', gap: 8 },
        goldCta: {
            width: '100%',
            height: 54,
            borderRadius: T.radii.pill,
            borderCurve: 'continuous',
            backgroundColor: T.accent,
            borderWidth: 2,
            borderColor: T.primarySolid,
            alignItems: 'center',
            justifyContent: 'center',
        },
        goldCtaText: {
            fontFamily: 'Allo-Bold',
            color: T.goldCtaText,
            fontSize: 16,
        },
        ghostBtn: {
            width: '100%',
            height: 44,
            alignItems: 'center',
            justifyContent: 'center',
        },
        ghostBtnText: {
            fontFamily: 'Allo-Bold',
            color: T.textSecondary,
            fontSize: 14,
        },
    });
