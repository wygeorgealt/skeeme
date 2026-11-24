import { useEffect, useMemo, useState, type ComponentType } from 'react';
import {
    Pressable,
    ScrollView,
    StyleSheet,
    TouchableOpacity,
    View,
} from 'react-native';
import Animated from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';
import { useRouter } from 'expo-router';
import { ArrowLeft, Check } from 'lucide-react-native';
import PenIcon from '@/assets/icons/streamline-stickies-duo/Pen--Streamline-Stickies.svg';
import LibraryResearchIcon from '@/assets/icons/streamline-stickies-duo/Library-Research--Streamline-Stickies.svg';
import EducationDegreeIcon from '@/assets/icons/streamline-stickies-duo/Education-Degree--Streamline-Stickies.svg';
import DrawerInboxIcon from '@/assets/icons/streamline-stickies-duo/Drawer-Inbox--Streamline-Stickies.svg';
import WandIcon from '@/assets/icons/streamline-stickies-duo/Wand--Streamline-Stickies.svg';
import TimeIcon from '@/assets/icons/streamline-stickies-duo/Time--Streamline-Stickies.svg';
import {
    explanationPreferences,
    learningGoals,
    studyChallenges,
} from '@/components/onboarding/onboardingContent';
import { FloatingSaveCapsule } from '@/components/dashboard/FloatingSaveCapsule';
import { Text } from '@/components/ui/Text';
import { useAuthStore } from '@/store/authStore';
import { api } from '@/lib/api';
import { haptics } from '@/lib/haptics';
import {
    useDashboardTheme,
    type DashboardTheme,
} from '@/components/dashboard/dashboardTokens';
import type {
    ExplanationPreference,
    LearningGoal,
    StudyChallenge,
} from '@/types';

const EXPLANATION_ICONS: Record<
    ExplanationPreference,
    ComponentType<{ width?: number; height?: number }>
> = {
    simple: PenIcon,
    real_life_examples: LibraryResearchIcon,
    detailed: EducationDegreeIcon,
    mixture: DrawerInboxIcon,
    step_by_step: WandIcon,
};

const GOAL_ICONS: Record<
    LearningGoal,
    ComponentType<{ width?: number; height?: number }>
> = {
    prepare_for_exams: EducationDegreeIcon,
    remember_learning: LibraryResearchIcon,
    test_knowledge: PenIcon,
    make_studying_easier: WandIcon,
    understand_difficult_topics: WandIcon,
    clear_study_notes: PenIcon,
};

const CHALLENGE_ICONS: Record<
    StudyChallenge,
    ComponentType<{ width?: number; height?: number }>
> = {
    understanding_concepts: WandIcon,
    remembering_reading: LibraryResearchIcon,
    staying_focused: EducationDegreeIcon,
    managing_study_time: TimeIcon,
    knowing_where_to_start: PenIcon,
    exam_preparation: EducationDegreeIcon,
};

export default function LearningStyleScreen() {
    const T = useDashboardTheme();
    const styles = useMemo(() => createStyles(T), [T]);
    const insets = useSafeAreaInsets();
    const router = useRouter();
    const user = useAuthStore((s) => s.user);
    const token = useAuthStore((s) => s.token);
    const onboardingData = useAuthStore((s) => s.onboardingData);
    const setOnboardingData = useAuthStore((s) => s.setOnboardingData);
    const updateUser = useAuthStore((s) => s.updateUser);

    const savedAnswers = user?.ai_preferences?.onboarding_answers;

    const initialExplanation: ExplanationPreference =
        savedAnswers?.explanation_preference ??
        onboardingData?.explanation_preference ??
        (user?.ai_preferences?.learning_style as ExplanationPreference | undefined) ??
        'simple';

    const initialGoal: LearningGoal =
        savedAnswers?.learning_goals?.[0] ??
        onboardingData?.learning_goals?.[0] ??
        'prepare_for_exams';

    const initialChallenge: StudyChallenge =
        savedAnswers?.study_challenges?.[0] ??
        onboardingData?.study_challenges?.[0] ??
        'understanding_concepts';

    const [selectedExplanation, setSelectedExplanation] =
        useState<ExplanationPreference>(initialExplanation);
    const [selectedGoal, setSelectedGoal] = useState<LearningGoal>(initialGoal);
    const [selectedChallenge, setSelectedChallenge] =
        useState<StudyChallenge>(initialChallenge);
    const [baseline, setBaseline] = useState({
        explanation: initialExplanation,
        goal: initialGoal,
        challenge: initialChallenge,
    });

    useEffect(() => {
        if (savedAnswers) {
            const nextExp = savedAnswers.explanation_preference ?? initialExplanation;
            const nextGoal = savedAnswers.learning_goals?.[0] ?? initialGoal;
            const nextChal = savedAnswers.study_challenges?.[0] ?? initialChallenge;
            setSelectedExplanation(nextExp);
            setSelectedGoal(nextGoal);
            setSelectedChallenge(nextChal);
            setBaseline({
                explanation: nextExp,
                goal: nextGoal,
                challenge: nextChal,
            });
        }
    }, [savedAnswers, initialExplanation, initialGoal, initialChallenge]);

    const isDirty =
        selectedExplanation !== baseline.explanation ||
        selectedGoal !== baseline.goal ||
        selectedChallenge !== baseline.challenge;

    const goBack = () => {
        if (router.canGoBack()) {
            router.back();
        } else {
            router.replace('/(drawer)/(tabs)/profile' as any);
        }
    };

    const performSave = async () => {
        await setOnboardingData({
            explanation_preference: selectedExplanation,
            learning_style: selectedExplanation,
            learning_goals: [selectedGoal],
            study_challenges: [selectedChallenge],
        });

        const nextOnboardingAnswers = {
            learning_goals: [selectedGoal],
            explanation_preference: selectedExplanation,
            study_challenges: [selectedChallenge],
            daily_goal:
                savedAnswers?.daily_goal ?? onboardingData?.daily_goal ?? '15',
            reminder_choice:
                savedAnswers?.reminder_choice ??
                onboardingData?.reminder_choice ??
                'evening',
            reminder_enabled:
                savedAnswers?.reminder_enabled ??
                onboardingData?.reminder_enabled ??
                true,
            ...(savedAnswers?.reminder_time || onboardingData?.reminder_time
                ? {
                      reminder_time:
                          savedAnswers?.reminder_time ??
                          onboardingData?.reminder_time,
                  }
                : {}),
        };

        const nextAiPrefs = {
            ...user?.ai_preferences,
            learning_style: selectedExplanation,
            onboarding_answers: nextOnboardingAnswers,
        };

        if (token) {
            await api.post('me/onboarding', {
                education_level: user?.ai_preferences?.education_level ?? '',
                field_of_study: user?.ai_preferences?.field_of_study ?? '',
                learning_style: selectedExplanation,
                onboarding_data: nextOnboardingAnswers,
            });
        }

        if (user) {
            await updateUser({ ai_preferences: nextAiPrefs });
        }
    };

    return (
        <View style={[styles.root, { backgroundColor: T.surface }]}>
            <StatusBar style={T.statusBarStyle} />

            {/* Top Header */}
            <View
                style={[
                    styles.header,
                    { paddingTop: Math.max(insets.top, 16) + 6 },
                ]}
            >
                <TouchableOpacity
                    activeOpacity={0.78}
                    accessibilityRole="button"
                    accessibilityLabel="Back"
                    onPress={goBack}
                    style={styles.backButton}
                >
                    <ArrowLeft size={20} color={T.ink} strokeWidth={2.5} />
                </TouchableOpacity>
                <Text style={styles.headerTitle}>Learning style</Text>
            </View>

            <ScrollView
                contentContainerStyle={[
                    styles.scrollContent,
                    { paddingBottom: Math.max(insets.bottom + 110, 130) },
                ]}
                showsVerticalScrollIndicator={false}
            >
                {/* 1. 2x2 Grid: How would you like me to explain things? */}
                <Text style={styles.sectionHeader}>
                    HOW WOULD YOU LIKE ME TO EXPLAIN THINGS?
                </Text>
                <View style={styles.gridList}>
                    {explanationPreferences.map(({ id, label }) => {
                        const isSelected = selectedExplanation === id;
                        const StyleIcon = EXPLANATION_ICONS[id] ?? WandIcon;
                        return (
                            <Pressable
                                key={id}
                                accessibilityRole="radio"
                                accessibilityState={{ checked: isSelected }}
                                accessibilityLabel={label}
                                onPress={() => {
                                    void haptics.selectionAsync();
                                    setSelectedExplanation(id);
                                }}
                                style={[
                                    styles.gridCard,
                                    isSelected && styles.cardSelected,
                                ]}
                            >
                                {({ pressed }) => (
                                    <Animated.View
                                        style={[
                                            styles.gridCardInner,
                                            {
                                                transform: [{ scale: pressed ? 0.98 : 1 }],
                                                transitionProperty: 'transform',
                                                transitionDuration: '120ms',
                                                transitionTimingFunction: 'ease-out',
                                            },
                                        ]}
                                    >
                                        <View style={styles.gridTopRow}>
                                            <Animated.View
                                                style={[
                                                    styles.optionIconWrap,
                                                    isSelected &&
                                                        styles.optionIconWrapSelected,
                                                    {
                                                        transform: [
                                                            { scale: pressed ? 0.92 : 1 },
                                                        ],
                                                        transitionProperty: 'transform',
                                                        transitionDuration: '120ms',
                                                        transitionTimingFunction: 'ease-out',
                                                    },
                                                ]}
                                            >
                                                <StyleIcon width={32} height={32} />
                                            </Animated.View>

                                            <View
                                                style={[
                                                    styles.radioCircle,
                                                    isSelected &&
                                                        styles.radioCircleSelected,
                                                ]}
                                            >
                                                {isSelected ? (
                                                    <Check
                                                        size={14}
                                                        color={T.accentInk}
                                                        strokeWidth={3}
                                                    />
                                                ) : null}
                                            </View>
                                        </View>

                                        <Text style={styles.gridTitle}>{label}</Text>
                                    </Animated.View>
                                )}
                            </Pressable>
                        );
                    })}
                </View>

                {/* 2. Normal Full-Width Cards: What's keeping you in the dark? */}
                <Text style={styles.sectionHeader}>
                    WHAT&apos;S KEEPING YOU IN THE DARK?
                </Text>
                <View style={styles.cardList}>
                    {learningGoals.map(({ id, label }) => {
                        const isSelected = selectedGoal === id;
                        const GoalIcon = GOAL_ICONS[id] ?? WandIcon;
                        return (
                            <Pressable
                                key={id}
                                accessibilityRole="radio"
                                accessibilityState={{ checked: isSelected }}
                                accessibilityLabel={label}
                                onPress={() => {
                                    void haptics.selectionAsync();
                                    setSelectedGoal(id);
                                }}
                                style={[
                                    styles.optionCard,
                                    isSelected && styles.cardSelected,
                                ]}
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
                                        <View style={styles.optionRow}>
                                            <Animated.View
                                                style={[
                                                    styles.optionIconWrap,
                                                    isSelected &&
                                                        styles.optionIconWrapSelected,
                                                    {
                                                        transform: [
                                                            { scale: pressed ? 0.92 : 1 },
                                                        ],
                                                        transitionProperty: 'transform',
                                                        transitionDuration: '120ms',
                                                        transitionTimingFunction: 'ease-out',
                                                    },
                                                ]}
                                            >
                                                <GoalIcon width={32} height={32} />
                                            </Animated.View>

                                            <View style={styles.optionCopyCol}>
                                                <Text style={styles.optionTitle}>
                                                    {label}
                                                </Text>
                                            </View>

                                            <View
                                                style={[
                                                    styles.radioCircle,
                                                    isSelected &&
                                                        styles.radioCircleSelected,
                                                ]}
                                            >
                                                {isSelected ? (
                                                    <Check
                                                        size={14}
                                                        color={T.accentInk}
                                                        strokeWidth={3}
                                                    />
                                                ) : null}
                                            </View>
                                        </View>
                                    </Animated.View>
                                )}
                            </Pressable>
                        );
                    })}
                </View>

                {/* 3. 2x2 Grid: What's giving you the most trouble? */}
                <Text style={styles.sectionHeader}>
                    WHAT&apos;S GIVING YOU THE MOST TROUBLE?
                </Text>
                <View style={styles.gridList}>
                    {studyChallenges.map(({ id, label }) => {
                        const isSelected = selectedChallenge === id;
                        const ChallengeIcon = CHALLENGE_ICONS[id] ?? WandIcon;
                        return (
                            <Pressable
                                key={id}
                                accessibilityRole="radio"
                                accessibilityState={{ checked: isSelected }}
                                accessibilityLabel={label}
                                onPress={() => {
                                    void haptics.selectionAsync();
                                    setSelectedChallenge(id);
                                }}
                                style={[
                                    styles.gridCard,
                                    isSelected && styles.cardSelected,
                                ]}
                            >
                                {({ pressed }) => (
                                    <Animated.View
                                        style={[
                                            styles.gridCardInner,
                                            {
                                                transform: [{ scale: pressed ? 0.98 : 1 }],
                                                transitionProperty: 'transform',
                                                transitionDuration: '120ms',
                                                transitionTimingFunction: 'ease-out',
                                            },
                                        ]}
                                    >
                                        <View style={styles.gridTopRow}>
                                            <Animated.View
                                                style={[
                                                    styles.optionIconWrap,
                                                    isSelected &&
                                                        styles.optionIconWrapSelected,
                                                    {
                                                        transform: [
                                                            { scale: pressed ? 0.92 : 1 },
                                                        ],
                                                        transitionProperty: 'transform',
                                                        transitionDuration: '120ms',
                                                        transitionTimingFunction: 'ease-out',
                                                    },
                                                ]}
                                            >
                                                <ChallengeIcon width={32} height={32} />
                                            </Animated.View>

                                            <View
                                                style={[
                                                    styles.radioCircle,
                                                    isSelected &&
                                                        styles.radioCircleSelected,
                                                ]}
                                            >
                                                {isSelected ? (
                                                    <Check
                                                        size={14}
                                                        color={T.accentInk}
                                                        strokeWidth={3}
                                                    />
                                                ) : null}
                                            </View>
                                        </View>

                                        <Text style={styles.gridTitle}>{label}</Text>
                                    </Animated.View>
                                )}
                            </Pressable>
                        );
                    })}
                </View>
            </ScrollView>

            {/* Floating Dirty-State 3D Capsule + Full-Screen Faint Skeemy Loader */}
            <FloatingSaveCapsule
                visible={isDirty}
                label="Save learning style"
                loadingTitle="Dialing in your learning style..."
                onSave={performSave}
                onSuccess={goBack}
            />
        </View>
    );
}

const createStyles = (T: DashboardTheme) =>
    StyleSheet.create({
        root: {
            flex: 1,
        },
        header: {
            flexDirection: 'row',
            alignItems: 'center',
            paddingHorizontal: 20,
            paddingBottom: 16,
            gap: 12,
        },
        backButton: {
            width: 44,
            height: 44,
            borderRadius: 22,
            borderCurve: 'continuous',
            backgroundColor: T.card,
            alignItems: 'center',
            justifyContent: 'center',
            borderWidth: 1,
            borderColor: T.borderLight,
            ...T.cardShadow,
        },
        headerTitle: {
            fontFamily: 'Allo-Bold',
            fontSize: 23,
            lineHeight: 28,
            color: T.ink,
            letterSpacing: -0.4,
        },
        scrollContent: {
            paddingHorizontal: 20,
            paddingTop: 4,
        },
        sectionHeader: {
            fontFamily: 'Allo-Bold',
            fontSize: 12,
            letterSpacing: 0.6,
            color: T.textMuted,
            marginBottom: 8,
            marginLeft: 4,
        },
        gridList: {
            flexDirection: 'row',
            flexWrap: 'wrap',
            gap: 12,
            marginBottom: 24,
        },
        gridCard: {
            flexGrow: 1,
            flexBasis: '46%',
            minHeight: 132,
            backgroundColor: T.card,
            borderRadius: T.radii.tile,
            borderCurve: 'continuous',
            padding: 16,
            borderWidth: 1.5,
            borderColor: T.borderLight,
            ...T.cardShadow,
        },
        gridCardInner: {
            flex: 1,
            justifyContent: 'space-between',
        },
        gridTopRow: {
            width: '100%',
            flexDirection: 'row',
            alignItems: 'flex-start',
            justifyContent: 'space-between',
            marginBottom: 12,
        },
        gridTitle: {
            fontFamily: 'Allo-Bold',
            fontSize: 14.5,
            lineHeight: 19,
            color: T.ink,
        },
        cardList: {
            gap: 12,
            marginBottom: 24,
        },
        optionCard: {
            backgroundColor: T.card,
            borderRadius: T.radii.tile,
            borderCurve: 'continuous',
            padding: 16,
            borderWidth: 1.5,
            borderColor: T.borderLight,
            ...T.cardShadow,
        },
        cardSelected: {
            borderColor: T.primary,
            backgroundColor: T.card,
        },
        optionRow: {
            width: '100%',
            flexDirection: 'row',
            alignItems: 'center',
        },
        optionIconWrap: {
            width: 40,
            height: 40,
            backgroundColor: 'transparent',
            alignItems: 'center',
            justifyContent: 'center',
        },
        optionIconWrapSelected: {
            backgroundColor: 'transparent',
        },
        optionCopyCol: {
            flex: 1,
            marginLeft: 12,
            paddingRight: 12,
        },
        optionTitle: {
            fontFamily: 'Allo-Bold',
            fontSize: 15.5,
            lineHeight: 20,
            color: T.ink,
        },
        radioCircle: {
            width: 24,
            height: 24,
            borderRadius: 12,
            borderCurve: 'continuous',
            borderWidth: 1.5,
            borderColor: T.border,
            backgroundColor: T.surface,
            alignItems: 'center',
            justifyContent: 'center',
        },
        radioCircleSelected: {
            backgroundColor: T.accentSoft,
            borderColor: T.isDark ? T.accentBorder : '#FFC21C',
        },
    });
