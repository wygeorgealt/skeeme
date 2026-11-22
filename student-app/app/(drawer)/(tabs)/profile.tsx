import { useCallback, useState, type ComponentType } from 'react';
import { Pressable, ScrollView, StyleSheet, TouchableOpacity, View } from 'react-native';
import Animated from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';
import { useFocusEffect, useRouter } from 'expo-router';
import { ArrowRight, ChevronRight, Crown } from 'lucide-react-native';
import FaceIdIcon from '@/assets/icons/streamline-stickies-duo/Face-Id-1--Streamline-Stickies.svg';
import WandIcon from '@/assets/icons/streamline-stickies-duo/Wand--Streamline-Stickies.svg';
import TimeIcon from '@/assets/icons/streamline-stickies-duo/Time--Streamline-Stickies.svg';
import DateTimeIcon from '@/assets/icons/streamline-stickies-duo/Date-Time-Setting--Streamline-Stickies.svg';
import GraphBarIcon from '@/assets/icons/streamline-stickies-duo/Graph-Bar--Streamline-Stickies.svg';
import { Text } from '@/components/ui/Text';
import { useAuthStore } from '@/store/authStore';
import { useStudent } from '@/hooks/useStudent';
import { api } from '@/lib/api';
import { getStoredNotes } from '@/lib/notesService';
import { getStoredSummaries } from '@/lib/summaryService';
import { getSavedDecks, getSavedQuizzes } from '@/lib/offlineSaved';
import { haptics } from '@/lib/haptics';
import { DASHBOARD_THEME } from '@/components/dashboard/dashboardTokens';
import { useTabBarScroll } from '@/components/ui/TabBarScrollContext';
import type { ExplanationPreference } from '@/types';

function formatLearningStyle(pref?: ExplanationPreference | string): string {
    switch (pref) {
        case 'simple':
            return 'Keep it simple';
        case 'real_life_examples':
            return 'Show me examples';
        case 'detailed':
            return 'Give me the details';
        case 'mixture':
            return 'A little bit of everything';
        case 'step_by_step':
            return 'Step-by-step';
        default:
            return 'Keep it simple';
    }
}

function formatDailyGoal(goal?: string): string {
    if (!goal) return '15 min / day';
    if (goal === 'flexible') return 'Flexible pace';
    return `${goal} min / day`;
}

function formatReminderTime(rawTime?: string, enabled?: boolean): string {
    if (enabled === false) return 'Off · Tap to set';
    if (!rawTime) return '7:00 PM · Active';
    const match = /^(\d{1,2}):(\d{2})$/.exec(rawTime.trim());
    if (!match) return `${rawTime} · Active`;
    const hours24 = Number(match[1]);
    const minutes = match[2];
    const period = hours24 >= 12 ? 'PM' : 'AM';
    const hours12 = hours24 % 12 === 0 ? 12 : hours24 % 12;
    return `${hours12}:${minutes} ${period} · Active`;
}

function getGlowRankTitle(streak: number): string {
    if (streak >= 14) return 'Full Wattage Scholar';
    if (streak >= 7) return 'Steady Filament';
    if (streak >= 3) return 'Rising Spark';
    return 'Spark Starter';
}

export default function ProfileScreen() {
    const insets = useSafeAreaInsets();
    const router = useRouter();
    const user = useAuthStore((s) => s.user);
    const isGuest = useAuthStore((s) => s.isGuest);
    const token = useAuthStore((s) => s.token);
    const onboardingData = useAuthStore((s) => s.onboardingData);
    const notificationsEnabled = useAuthStore((s) => s.notificationsEnabled);
    const { refetch: refetchStudent } = useStudent();
    const handleScroll = useTabBarScroll('profile');

    const [savedItemsCount, setSavedItemsCount] = useState<number>(0);

    useFocusEffect(
        useCallback(() => {
            let active = true;
            if (token) {
                void refetchStudent();
            }
            Promise.all([
                getStoredNotes().catch(() => []),
                getStoredSummaries().catch(() => []),
                getSavedDecks().catch(() => []),
                getSavedQuizzes().catch(() => []),
                token
                    ? api.get('quizzes/history', { skipGlobalError: true } as any).catch(() => null)
                    : Promise.resolve(null),
                token
                    ? api.get('flashcards/decks', { skipGlobalError: true } as any).catch(() => null)
                    : Promise.resolve(null),
            ]).then(([notes, summaries, decks, quizzes, quizRes, deckRes]) => {
                if (!active) return;
                const localQuizIds = new Set(quizzes.map((q) => String(q.id)));
                const localDeckIds = new Set(decks.map((d) => String(d.id)));
                const remoteQuizzes = Array.isArray(quizRes?.data)
                    ? quizRes.data
                    : quizRes?.data?.data ?? [];
                const remoteDecks = Array.isArray(deckRes?.data)
                    ? deckRes.data
                    : deckRes?.data?.data ?? [];
                const extraRemoteQuizzes = remoteQuizzes.filter(
                    (rq: any) => !localQuizIds.has(String(rq.id)),
                ).length;
                const extraRemoteDecks = remoteDecks.filter(
                    (rd: any) => !localDeckIds.has(String(rd.id)),
                ).length;
                setSavedItemsCount(
                    notes.length +
                        summaries.length +
                        decks.length +
                        quizzes.length +
                        extraRemoteQuizzes +
                        extraRemoteDecks,
                );
            });
            return () => {
                active = false;
            };
        }, [token, refetchStudent]),
    );

    const isPro =
        user?.plan_name === 'pro' || user?.plan_name === 'max' || user?.is_premium === true;
    const name = user?.name || onboardingData?.first_name || 'Student';

    const bestStreak = Math.max(
        user?.streak?.current_streak ?? 0,
        user?.streak?.longest_streak ?? 0,
    );
    const weeklyPoints = user?.weekly_activity_points ?? [];
    const activeDaysFromPoints = weeklyPoints.filter((point) => {
        const val = typeof point === 'object' && point !== null ? point.value : point;
        return typeof val === 'number' && val > 0;
    }).length;
    const activeDaysThisWeek =
        activeDaysFromPoints > 0
            ? activeDaysFromPoints
            : Math.min(7, user?.study_sessions_this_week ?? 0);

    const onboardingAnswers = user?.ai_preferences?.onboarding_answers;
    const learningStyleLabel = formatLearningStyle(
        onboardingAnswers?.explanation_preference ??
            onboardingData?.explanation_preference ??
            user?.ai_preferences?.learning_style,
    );
    const dailyGoalLabel = formatDailyGoal(
        onboardingAnswers?.daily_goal ?? onboardingData?.daily_goal,
    );
    const reminderEnabled =
        onboardingAnswers?.reminder_enabled ??
        onboardingData?.reminder_enabled ??
        (user ? notificationsEnabled : true);
    const reminderLabel = formatReminderTime(
        onboardingAnswers?.reminder_time ?? onboardingData?.reminder_time,
        reminderEnabled,
    );
    const historyLabel =
        savedItemsCount > 0
            ? `${savedItemsCount} saved ${savedItemsCount === 1 ? 'item' : 'items'}`
            : (user?.study_sessions_this_week ?? 0) > 0
            ? `${user?.study_sessions_this_week} sessions`
            : 'Saved library';

    const profileActions: Array<{
        label: string;
        value: string;
        icon: ComponentType<{ width?: number; height?: number }>;
        route:
            | '/(drawer)/preferences'
            | '/(drawer)/daily-goals'
            | '/(drawer)/reminders'
            | '/(drawer)/(tabs)/history';
    }> = [
        {
            label: 'Learning style',
            value: learningStyleLabel,
            icon: WandIcon,
            route: '/(drawer)/preferences',
        },
        {
            label: 'Daily goals',
            value: dailyGoalLabel,
            icon: TimeIcon,
            route: '/(drawer)/daily-goals',
        },
        {
            label: 'Reminders',
            value: reminderLabel,
            icon: DateTimeIcon,
            route: '/(drawer)/reminders',
        },
        {
            label: 'Study history',
            value: historyLabel,
            icon: GraphBarIcon,
            route: '/(drawer)/(tabs)/history',
        },
    ];

    const handlePlanPress = () => {
        void haptics.selectionAsync();
        if (isGuest) {
            router.push('/(onboarding)/save-study-plan?reason=upgrade' as any);
            return;
        }
        router.push((isPro ? '/billing' : '/paywall') as any);
    };

    return (
        <View style={[styles.root, { backgroundColor: DASHBOARD_THEME.surface }]}>
            <StatusBar style="dark" />

            <ScrollView
                contentContainerStyle={[
                    styles.scrollContent,
                    {
                        paddingTop: Math.max(insets.top, 16) + 12,
                        paddingBottom: Math.max(insets.bottom + 104, 124),
                    },
                ]}
                showsVerticalScrollIndicator={false}
                onScroll={handleScroll}
                scrollEventThrottle={16}
            >
                {/* Top Profile & Long-Term Glow Rhythm Card */}
                <View style={styles.profileCard}>
                    <View style={styles.profileTopSection}>
                        <View style={styles.avatarCircle}>
                            <FaceIdIcon width={38} height={38} />
                        </View>
                        <Text style={styles.nameText}>{name}</Text>
                        <Text style={styles.rankText}>{getGlowRankTitle(bestStreak)}</Text>

                        {isPro ? (
                            <TouchableOpacity
                                activeOpacity={0.78}
                                accessibilityRole="button"
                                accessibilityLabel="Pro Member, manage subscription"
                                onPress={handlePlanPress}
                                style={[styles.planPill, styles.planPillPro]}
                            >
                                <View style={styles.planPillInner}>
                                    <Crown size={14} color="#92400E" strokeWidth={2.4} />
                                    <Text style={[styles.planPillText, styles.planPillTextPro]}>
                                        Pro Member
                                    </Text>
                                </View>
                            </TouchableOpacity>
                        ) : null}
                    </View>

                    {/* B. Long-term Glow Rhythm 2-Column Strip */}
                    <View style={styles.rhythmDivider} />
                    <View style={styles.rhythmRow}>
                        <View style={styles.rhythmCol}>
                            <Text style={styles.rhythmValue}>
                                {bestStreak} {bestStreak === 1 ? 'day' : 'days'}
                            </Text>
                            <Text style={styles.rhythmLabel}>Best glow</Text>
                        </View>
                        <View style={styles.rhythmVerticalRule} />
                        <View style={styles.rhythmCol}>
                            <Text style={styles.rhythmValue}>{activeDaysThisWeek} / 7</Text>
                            <Text style={styles.rhythmLabel}>This week</Text>
                        </View>
                    </View>
                </View>

                {/* A. Study Setup 2x2 Grid with Live Active Settings */}
                <Text style={styles.sectionHeader}>STUDY SETUP</Text>
                <View style={styles.actionGrid}>
                    {profileActions.map(({ label, value, icon: ActionIcon, route }) => (
                        <Pressable
                            key={label}
                            accessibilityRole="button"
                            accessibilityLabel={`${label}: ${value}`}
                            onPress={() => {
                                void haptics.selectionAsync();
                                router.push(route);
                            }}
                            style={styles.actionCard}
                        >
                            {({ pressed }) => (
                                <Animated.View
                                    style={[
                                        styles.actionCardInner,
                                        {
                                            transform: [{ scale: pressed ? 0.98 : 1 }],
                                            transitionProperty: 'transform',
                                            transitionDuration: '120ms',
                                            transitionTimingFunction: 'ease-out',
                                        },
                                    ]}
                                >
                                    <View style={styles.actionTopRow}>
                                        <Animated.View
                                            style={[
                                                styles.actionIconWrap,
                                                {
                                                    transform: [{ scale: pressed ? 0.92 : 1 }],
                                                    transitionProperty: 'transform',
                                                    transitionDuration: '120ms',
                                                    transitionTimingFunction: 'ease-out',
                                                },
                                            ]}
                                        >
                                            <ActionIcon width={40} height={40} />
                                        </Animated.View>
                                        <View style={styles.actionChevronCircle}>
                                            <ChevronRight
                                                size={16}
                                                color={DASHBOARD_THEME.primary}
                                                strokeWidth={2.5}
                                            />
                                        </View>
                                    </View>

                                    <View style={styles.actionCopyGroup}>
                                        <Text style={styles.actionTitle}>{label}</Text>
                                        <View style={styles.valuePill}>
                                            <Text numberOfLines={1} style={styles.actionValue}>
                                                {value}
                                            </Text>
                                        </View>
                                    </View>
                                </Animated.View>
                            )}
                        </Pressable>
                    ))}
                </View>

                {/* C. Save Progress Strip (Guests) or Pro Upgrade Strip (Free Users) */}
                {isGuest ? (
                    <Pressable
                        accessibilityRole="button"
                        accessibilityLabel="Create a free account to save your progress"
                        onPress={() => {
                            void haptics.selectionAsync();
                            router.push('/(onboarding)/save-study-plan?reason=profile' as any);
                        }}
                        style={styles.upgradeBanner}
                    >
                        {({ pressed }) => (
                            <Animated.View
                                style={{
                                    transform: [{ scale: pressed ? 0.985 : 1 }],
                                    transitionProperty: 'transform',
                                    transitionDuration: '120ms',
                                    transitionTimingFunction: 'ease-out',
                                }}
                            >
                                <View style={styles.upgradeBannerRow}>
                                    <View style={styles.upgradeIconCircle}>
                                        <WandIcon width={22} height={22} />
                                    </View>
                                    <View style={styles.upgradeTextCol}>
                                        <Text style={styles.upgradeTitle}>Save your progress</Text>
                                        <Text numberOfLines={1} style={styles.upgradeSubtitle}>
                                            Create a free account to keep notes & history
                                        </Text>
                                    </View>
                                    <View style={styles.upgradeCtaPill}>
                                        <Text style={styles.upgradeCtaText}>Save</Text>
                                        <ArrowRight size={13} color={DASHBOARD_THEME.ink} strokeWidth={2.7} />
                                    </View>
                                </View>
                            </Animated.View>
                        )}
                    </Pressable>
                ) : !isPro ? (
                    <Pressable
                        accessibilityRole="button"
                        accessibilityLabel="Upgrade to Skeeme Pro for higher daily limits"
                        onPress={handlePlanPress}
                        style={styles.upgradeBanner}
                    >
                        {({ pressed }) => (
                            <Animated.View
                                style={{
                                    transform: [{ scale: pressed ? 0.985 : 1 }],
                                    transitionProperty: 'transform',
                                    transitionDuration: '120ms',
                                    transitionTimingFunction: 'ease-out',
                                }}
                            >
                                <View style={styles.upgradeBannerRow}>
                                    <View style={styles.upgradeIconCircle}>
                                        <Crown size={20} color={DASHBOARD_THEME.ink} strokeWidth={2.3} />
                                    </View>
                                    <View style={styles.upgradeTextCol}>
                                        <Text style={styles.upgradeTitle}>Unlock full brightness</Text>
                                        <Text numberOfLines={1} style={styles.upgradeSubtitle}>
                                            Higher daily limits for notes, quizzes & decks
                                        </Text>
                                    </View>
                                    <View style={styles.upgradeCtaPill}>
                                        <Text style={styles.upgradeCtaText}>Pro</Text>
                                        <ArrowRight size={13} color={DASHBOARD_THEME.ink} strokeWidth={2.7} />
                                    </View>
                                </View>
                            </Animated.View>
                        )}
                    </Pressable>
                ) : null}
            </ScrollView>
        </View>
    );
}

const styles = StyleSheet.create({
    root: {
        flex: 1,
    },
    scrollContent: {
        paddingHorizontal: 20,
    },
    profileCard: {
        backgroundColor: DASHBOARD_THEME.card,
        borderRadius: DASHBOARD_THEME.radii.card,
        borderCurve: 'continuous',
        paddingTop: 24,
        paddingBottom: 16,
        paddingHorizontal: 20,
        borderWidth: 1,
        borderColor: DASHBOARD_THEME.borderLight,
        marginBottom: 24,
        ...DASHBOARD_THEME.cardShadow,
    },
    profileTopSection: {
        alignItems: 'center',
    },
    avatarCircle: {
        width: 56,
        height: 56,
        backgroundColor: 'transparent',
        alignItems: 'center',
        justifyContent: 'center',
        marginBottom: 8,
    },
    nameText: {
        fontFamily: 'Allo-Bold',
        fontSize: 21,
        lineHeight: 26,
        color: DASHBOARD_THEME.ink,
        letterSpacing: -0.3,
    },
    rankText: {
        fontFamily: 'Allo-Medium',
        fontSize: 13,
        lineHeight: 18,
        color: DASHBOARD_THEME.textSecondary,
        marginTop: 2,
    },
    planPill: {
        marginTop: 8,
        paddingHorizontal: 12,
        paddingVertical: 6,
        borderRadius: DASHBOARD_THEME.radii.control,
        borderCurve: 'continuous',
    },
    planPillInner: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 6,
    },
    planPillPro: {
        backgroundColor: DASHBOARD_THEME.accentSubtle,
        borderWidth: 1,
        borderColor: DASHBOARD_THEME.accentSoft,
    },
    planPillText: {
        fontFamily: 'Allo-Bold',
        fontSize: 12,
        color: DASHBOARD_THEME.primary,
    },
    planPillTextPro: {
        color: '#92400E',
    },
    rhythmDivider: {
        height: StyleSheet.hairlineWidth,
        backgroundColor: DASHBOARD_THEME.borderLight,
        marginTop: 16,
        marginBottom: 16,
    },
    rhythmRow: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
    },
    rhythmCol: {
        flex: 1,
        alignItems: 'center',
        justifyContent: 'center',
    },
    rhythmValue: {
        fontFamily: 'Allo-Bold',
        fontSize: 16,
        lineHeight: 20,
        color: DASHBOARD_THEME.ink,
        fontVariant: ['tabular-nums'],
    },
    rhythmLabel: {
        fontFamily: 'Allo-Medium',
        fontSize: 12,
        lineHeight: 16,
        color: DASHBOARD_THEME.textSecondary,
        marginTop: 2,
    },
    rhythmVerticalRule: {
        width: StyleSheet.hairlineWidth,
        height: 28,
        backgroundColor: DASHBOARD_THEME.borderLight,
    },
    sectionHeader: {
        fontFamily: 'Allo-Bold',
        fontSize: 12,
        letterSpacing: 0.6,
        color: DASHBOARD_THEME.textMuted,
        marginBottom: 8,
        marginLeft: 4,
    },
    actionGrid: {
        flexDirection: 'row',
        flexWrap: 'wrap',
        gap: 12,
        marginBottom: 16,
    },
    actionCard: {
        flexGrow: 1,
        flexBasis: '46%',
        minHeight: 144,
        padding: 16,
        backgroundColor: DASHBOARD_THEME.card,
        borderRadius: DASHBOARD_THEME.radii.tile,
        borderCurve: 'continuous',
        borderWidth: 1,
        borderColor: DASHBOARD_THEME.borderLight,
        ...DASHBOARD_THEME.cardShadow,
    },
    actionCardInner: {
        flex: 1,
        justifyContent: 'space-between',
    },
    actionTopRow: {
        width: '100%',
        flexDirection: 'row',
        alignItems: 'flex-start',
        justifyContent: 'space-between',
        marginBottom: 12,
    },
    actionIconWrap: {
        width: 44,
        height: 44,
        backgroundColor: 'transparent',
        alignItems: 'center',
        justifyContent: 'center',
    },
    actionChevronCircle: {
        width: 24,
        height: 24,
        backgroundColor: 'transparent',
        alignItems: 'center',
        justifyContent: 'center',
    },
    actionCopyGroup: {
        gap: 6,
    },
    actionTitle: {
        fontFamily: 'Allo-Bold',
        fontSize: 15,
        lineHeight: 20,
        color: DASHBOARD_THEME.ink,
    },
    valuePill: {
        alignSelf: 'flex-start',
        paddingHorizontal: 8,
        paddingVertical: 4,
        borderRadius: DASHBOARD_THEME.radii.chip,
        borderCurve: 'continuous',
        backgroundColor: DASHBOARD_THEME.surfaceSubtle,
    },
    actionValue: {
        fontFamily: 'Allo-Bold',
        fontSize: 11.5,
        lineHeight: 15,
        color: DASHBOARD_THEME.primary,
        fontVariant: ['tabular-nums'],
    },
    upgradeBanner: {
        backgroundColor: DASHBOARD_THEME.card,
        borderRadius: DASHBOARD_THEME.radii.tile,
        borderCurve: 'continuous',
        paddingHorizontal: 16,
        paddingVertical: 12,
        borderWidth: 1,
        borderColor: DASHBOARD_THEME.accentSoft,
        marginBottom: 16,
        ...DASHBOARD_THEME.cardShadow,
    },
    upgradeBannerRow: {
        width: '100%',
        flexDirection: 'row',
        alignItems: 'center',
    },
    upgradeIconCircle: {
        width: 36,
        height: 36,
        backgroundColor: 'transparent',
        alignItems: 'center',
        justifyContent: 'center',
        marginRight: 12,
    },
    upgradeTextCol: {
        flex: 1,
        paddingRight: 8,
    },
    upgradeTitle: {
        fontFamily: 'Allo-Bold',
        fontSize: 14.5,
        lineHeight: 19,
        color: DASHBOARD_THEME.ink,
    },
    upgradeSubtitle: {
        fontFamily: 'Allo-Medium',
        fontSize: 12,
        lineHeight: 16,
        color: DASHBOARD_THEME.textSecondary,
        marginTop: 2,
    },
    upgradeCtaPill: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 4,
        paddingHorizontal: 12,
        paddingVertical: 8,
        borderRadius: 14,
        borderCurve: 'continuous',
        backgroundColor: DASHBOARD_THEME.accentSoft,
    },
    upgradeCtaText: {
        fontFamily: 'Allo-Bold',
        fontSize: 12.5,
        lineHeight: 16,
        color: DASHBOARD_THEME.ink,
    },
});
