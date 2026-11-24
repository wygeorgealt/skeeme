import React, { useEffect, useMemo, useState } from 'react';
import {
    ActivityIndicator,
    Alert,
    Pressable,
    ScrollView,
    StyleSheet,
    TouchableOpacity,
    View,
} from 'react-native';
import Animated, {
    FadeInDown,
    ZoomIn,
    useAnimatedStyle,
    useReducedMotion,
    useSharedValue,
    withSpring,
    withTiming,
} from 'react-native-reanimated';
import { useLocalSearchParams, router } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';
import * as ExpoHaptics from 'expo-haptics';
import { ArrowLeft, Check } from 'lucide-react-native';
import ValidationIcon from '@/assets/icons/streamline-stickies-duo/Validation-1--Streamline-Stickies.svg';
import CancelIcon from '@/assets/icons/streamline-stickies-duo/Cancel-2--Streamline-Stickies.svg';
import EducationDegreeIcon from '@/assets/icons/streamline-stickies-duo/Education-Degree--Streamline-Stickies.svg';
import RecycleIcon from '@/assets/icons/streamline-stickies-duo/Recycle--Streamline-Stickies.svg';
import { Text } from '@/components/ui/Text';
import { useDashboardTheme, type DashboardTheme } from '@/components/dashboard/dashboardTokens';
import { AnimatedMascot } from '@/components/AnimatedMascot';
import { haptics } from '@/lib/haptics';
import { getSavedQuizzes } from '@/lib/offlineSaved';
import { MCQCard } from '@/components/quiz/MCQCard';
import { TheoryCard } from '@/components/quiz/TheoryCard';

type SavedQuiz = Awaited<ReturnType<typeof getSavedQuizzes>>[number];

export default function SavedQuizOfflineScreen() {
    const T = useDashboardTheme();
    const styles = useMemo(() => createStyles(T), [T]);
    const { id } = useLocalSearchParams<{ id: string }>();
    const insets = useSafeAreaInsets();
    const reduceMotion = useReducedMotion();

    const [loading, setLoading] = useState(true);
    const [quiz, setQuiz] = useState<SavedQuiz | null>(null);

    // Runtime quiz state (offline)
    const [selectedAnswers, setSelectedAnswers] = useState<Record<number, string>>({});
    const [theoryResults, setTheoryResults] = useState<Record<number, boolean>>({});
    const [currentQIndex, setCurrentQIndex] = useState(0);
    const [isFinished, setIsFinished] = useState(false);
    const [ctaPressed, setCtaPressed] = useState(false);
    const [retakePressed, setRetakePressed] = useState(false);

    useEffect(() => {
        let mounted = true;
        (async () => {
            try {
                const all = await getSavedQuizzes();
                const found = all.find((q) => q.id === id);
                if (!mounted) return;
                setQuiz(found ?? null);
            } catch {
                Alert.alert('Offline Error', 'Could not load saved quiz from offline storage.');
            } finally {
                if (mounted) setLoading(false);
            }
        })();
        return () => {
            mounted = false;
        };
    }, [id]);

    const questions = useMemo(() => {
        if (!quiz?.questions) return [];
        return (quiz.questions || []).map((q: any) => {
            const savedType = q.type ?? q.question_type;
            const type = savedType === 'essay' || savedType === 'theory' ? 'essay' : 'mcq';
            return {
                question_text: q.question_text ?? q.question ?? '',
                question_type: type,
                options: q.options || [],
                correct_answer: q.correct_answer || '',
                explanation: q.explanation || '',
                explanation_right: q.explanation_right,
                explanation_wrong: q.explanation_wrong,
                id: q.id,
                difficulty_level: q.difficulty_level ?? q.difficulty ?? 'easy',
            };
        });
    }, [quiz]);

    const isTheory = questions[currentQIndex]?.question_type === 'essay';

    const hasSelectedAction = useMemo(() => {
        if (!questions.length) return false;
        if (isTheory) return theoryResults[currentQIndex] !== undefined;
        return selectedAnswers[currentQIndex] !== undefined;
    }, [questions.length, isTheory, theoryResults, selectedAnswers, currentQIndex]);

    // Appearing 3D Gold/Cobalt Capsule spring entrance (matches FloatingSaveCapsule)
    const capsuleProgress = useSharedValue(hasSelectedAction ? 1 : 0);

    useEffect(() => {
        capsuleProgress.value = reduceMotion
            ? withTiming(hasSelectedAction ? 1 : 0, { duration: 150 })
            : withSpring(hasSelectedAction ? 1 : 0, {
                  damping: 18,
                  stiffness: 240,
                  mass: 0.8,
              });
    }, [hasSelectedAction, reduceMotion, capsuleProgress]);

    const capsuleAnimatedStyle = useAnimatedStyle(() => ({
        opacity: capsuleProgress.value,
        transform: [
            { translateY: (1 - capsuleProgress.value) * 76 },
            { scale: 0.9 + capsuleProgress.value * 0.1 },
        ],
    }));

    const { correctCount, missedCount, computedScore } = useMemo(() => {
        if (!questions.length) {
            return {
                correctCount: 0,
                missedCount: 0,
                computedScore: Math.round(quiz?.percentage ?? 0),
            };
        }
        let correct = 0;
        questions.forEach((q, idx) => {
            if (q.question_type === 'essay') {
                if (theoryResults[idx]) correct += 1;
            } else if (selectedAnswers[idx] && selectedAnswers[idx] === q.correct_answer) {
                correct += 1;
            }
        });
        const missed = Math.max(0, questions.length - correct);
        const pct = Math.round((correct / questions.length) * 100);
        return {
            correctCount: correct,
            missedCount: missed,
            computedScore: pct,
        };
    }, [questions, selectedAnswers, theoryResults, quiz?.percentage]);

    const handleGoBack = () => {
        if (router.canGoBack()) {
            router.back();
        } else {
            router.replace('/(drawer)/(tabs)/history' as any);
        }
    };

    const handleRetake = () => {
        void haptics.selectionAsync();
        setSelectedAnswers({});
        setTheoryResults({});
        setCurrentQIndex(0);
        setIsFinished(false);
    };

    const onNext = () => {
        if (!hasSelectedAction || !quiz) return;
        void haptics.selectionAsync();

        if (currentQIndex >= questions.length - 1) {
            void haptics.notificationAsync(
                computedScore >= 50
                    ? ExpoHaptics.NotificationFeedbackType.Success
                    : ExpoHaptics.NotificationFeedbackType.Warning,
                true,
            );
            setIsFinished(true);
            return;
        }

        setCurrentQIndex((p) => p + 1);
    };

    if (loading) {
        return (
            <View style={[styles.centerRoot, { backgroundColor: T.surface }]}>
                <StatusBar style={T.statusBarStyle} />
                <ActivityIndicator size="small" color={T.primary} />
            </View>
        );
    }

    if (!quiz || questions.length === 0) {
        return (
            <View
                style={[
                    styles.root,
                    {
                        backgroundColor: T.surface,
                        paddingTop: Math.max(insets.top, 16) + 6,
                    },
                ]}
            >
                <StatusBar style={T.statusBarStyle} />
                <View style={styles.headerBar}>
                    <TouchableOpacity
                        activeOpacity={0.78}
                        accessibilityRole="button"
                        accessibilityLabel="Back"
                        onPress={handleGoBack}
                        style={styles.backButton}
                    >
                        <ArrowLeft size={20} color={T.ink} strokeWidth={2.5} />
                    </TouchableOpacity>
                </View>

                <View style={styles.emptyStage}>
                    <AnimatedMascot
                        size={180}
                        animation="error"
                        stopAfterMs={4800}
                        playbackKey="saved-quiz-missing"
                    />
                    <Text style={styles.emptyTitle}>Saved quiz not found</Text>
                    <Text style={styles.emptySub}>
                        This quiz may have been removed from offline storage.
                    </Text>
                </View>
            </View>
        );
    }

    if (isFinished) {
        const isHighScore = computedScore >= 70;
        const isMidScore = computedScore >= 50 && computedScore < 70;

        const resultMascot = isHighScore ? 'celebrates' : isMidScore ? 'encourages' : 'error';
        const resultSubcopy = isHighScore
            ? 'You lit up this deck with sharp recall.'
            : isMidScore
              ? 'Solid flow — one more run will lock this in.'
              : 'Take a fresh pass while the answers are warm.';

        return (
            <View style={[styles.root, { backgroundColor: T.surface }]}>
                <StatusBar style={T.statusBarStyle} />

                {/* Top Bar */}
                <View style={[styles.headerBar, { paddingTop: Math.max(insets.top, 16) + 6 }]}>
                    <TouchableOpacity
                        activeOpacity={0.78}
                        accessibilityRole="button"
                        accessibilityLabel="Back"
                        onPress={handleGoBack}
                        style={styles.backButton}
                    >
                        <ArrowLeft size={20} color={T.ink} strokeWidth={2.5} />
                    </TouchableOpacity>
                </View>

                <ScrollView
                    contentContainerStyle={[
                        styles.resultScroll,
                        {
                            paddingBottom: Math.max(insets.bottom, 20) + 116,
                        },
                    ]}
                    showsVerticalScrollIndicator={false}
                >
                    {/* Open Hero Mascot Stage */}
                    <Animated.View
                        entering={ZoomIn.springify().damping(15).stiffness(170)}
                        style={styles.heroStageWrap}
                    >
                        <AnimatedMascot
                            size={224}
                            animation={resultMascot}
                            stopAfterMs={resultMascot === 'error' ? 4800 : undefined}
                            playbackKey={`offline-quiz-done-${computedScore}`}
                        />
                    </Animated.View>

                    {/* Outgoing Score & Remark Typography */}
                    <Animated.View
                        entering={FadeInDown.delay(70).springify().damping(16).stiffness(180)}
                    >
                        <View style={styles.scoreBlock}>
                            <Text style={styles.resultScore}>{computedScore}%</Text>
                            <Text style={styles.resultSubcopy}>{resultSubcopy}</Text>
                        </View>
                    </Animated.View>

                    {/* 3-Column Bento Breakdown Strip */}
                    <Animated.View
                        entering={FadeInDown.delay(145).springify().damping(16).stiffness(180)}
                    >
                        <View style={styles.statsBentoRow}>
                            <View style={styles.statBentoCard}>
                                <ValidationIcon width={24} height={24} />
                                <Text style={styles.statBentoValue}>{correctCount}</Text>
                                <Text style={styles.statBentoLabel}>Correct</Text>
                            </View>

                            <View style={styles.statBentoCard}>
                                <CancelIcon width={24} height={24} />
                                <Text style={styles.statBentoValue}>{missedCount}</Text>
                                <Text style={styles.statBentoLabel}>Missed</Text>
                            </View>

                            <View style={styles.statBentoCard}>
                                <EducationDegreeIcon width={24} height={24} />
                                <Text style={styles.statBentoValue}>{questions.length}</Text>
                                <Text style={styles.statBentoLabel}>Total</Text>
                            </View>
                        </View>
                    </Animated.View>
                </ScrollView>

                {/* Floating Bottom Dual 3D Tactile Capsule Dock */}
                <Animated.View
                    entering={FadeInDown.delay(220).springify().damping(16).stiffness(180)}
                    style={[
                        styles.resultBottomDock,
                        { paddingBottom: Math.max(insets.bottom, 16) + 8 },
                    ]}
                >
                    <View style={styles.resultDockRow}>
                        <Pressable
                            accessibilityRole="button"
                            accessibilityLabel="Retake quiz"
                            onPressIn={() => setRetakePressed(true)}
                            onPressOut={() => setRetakePressed(false)}
                            onPress={handleRetake}
                            style={styles.dockBtnFlexSecondary}
                        >
                            <View style={styles.capsuleBase}>
                                <View
                                    style={[
                                        styles.secondaryCapsuleFace,
                                        retakePressed && styles.capsuleFacePressed,
                                    ]}
                                >
                                    <RecycleIcon width={20} height={20} />
                                    <Text style={styles.secondaryCapsuleLabel}>Retake</Text>
                                </View>
                            </View>
                        </Pressable>

                        <Pressable
                            accessibilityRole="button"
                            accessibilityLabel="Done"
                            onPressIn={() => setCtaPressed(true)}
                            onPressOut={() => setCtaPressed(false)}
                            onPress={() => {
                                void haptics.selectionAsync();
                                handleGoBack();
                            }}
                            style={styles.dockBtnFlexPrimary}
                        >
                            <View style={styles.capsuleBase}>
                                <View
                                    style={[
                                        styles.capsuleFace,
                                        ctaPressed && styles.capsuleFacePressed,
                                    ]}
                                >
                                    <View style={styles.checkBadge}>
                                        <Check size={14} color="#FFD500" strokeWidth={3.2} />
                                    </View>
                                    <Text style={styles.capsuleLabel}>Done</Text>
                                </View>
                            </View>
                        </Pressable>
                    </View>
                </Animated.View>
            </View>
        );
    }

    const q = questions[currentQIndex];
    const progressPct = ((currentQIndex + 1) / questions.length) * 100;
    const isLastQuestion = currentQIndex === questions.length - 1;
    const ctaTitle = isLastQuestion ? 'Finish' : 'Next';

    return (
        <View style={[styles.root, { backgroundColor: T.surface }]}>
            <StatusBar style={T.statusBarStyle} />

            {/* Clean Top Bar: Back + Compact Progress Track + Counter Pill */}
            <View style={[styles.headerBar, { paddingTop: Math.max(insets.top, 16) + 6 }]}>
                <TouchableOpacity
                    activeOpacity={0.78}
                    accessibilityRole="button"
                    accessibilityLabel="Back"
                    onPress={handleGoBack}
                    style={styles.backButton}
                >
                    <ArrowLeft size={20} color={T.ink} strokeWidth={2.5} />
                </TouchableOpacity>

                <View style={styles.progressCenterWrap}>
                    <View style={styles.progressTrack}>
                        <View style={[styles.progressFill, { width: `${progressPct}%` }]} />
                    </View>
                </View>

                <View style={styles.counterPill}>
                    <Text style={styles.counterText}>
                        {currentQIndex + 1} / {questions.length}
                    </Text>
                </View>
            </View>

            {/* Quiz Question Body */}
            <ScrollView
                style={styles.scroll}
                contentContainerStyle={[
                    styles.scrollContent,
                    { paddingBottom: Math.max(insets.bottom, 20) + 108 },
                ]}
                showsVerticalScrollIndicator={false}
            >
                {!isTheory ? (
                    <MCQCard
                        q={q as any}
                        qi={currentQIndex}
                        quizFinished={isFinished}
                        selectedAnswer={selectedAnswers[currentQIndex]}
                        onAnswer={(qi, opt) => {
                            setSelectedAnswers((p) => ({ ...p, [qi]: opt }));
                        }}
                    />
                ) : (
                    <TheoryCard
                        q={q as any}
                        qi={currentQIndex}
                        onGraded={(qi: number, passed: boolean) =>
                            setTheoryResults((p) => ({ ...p, [qi]: passed }))
                        }
                    />
                )}
            </ScrollView>

            {/* Appearing Centered 3D Gold/Cobalt Capsule */}
            <View
                pointerEvents={hasSelectedAction ? 'box-none' : 'none'}
                style={[
                    styles.floatingPositioner,
                    { bottom: Math.max(insets.bottom, 16) + 8 },
                ]}
            >
                <Animated.View style={capsuleAnimatedStyle}>
                    <Pressable
                        accessibilityRole="button"
                        accessibilityLabel={ctaTitle}
                        disabled={!hasSelectedAction}
                        onPressIn={() => setCtaPressed(true)}
                        onPressOut={() => setCtaPressed(false)}
                        onPress={onNext}
                    >
                        <View style={styles.capsuleBase}>
                            <View
                                style={[
                                    styles.capsuleFace,
                                    ctaPressed && styles.capsuleFacePressed,
                                ]}
                            >
                                <View style={styles.checkBadge}>
                                    <Check
                                        size={14}
                                        color="#FFD500"
                                        strokeWidth={3.2}
                                    />
                                </View>
                                <Text style={styles.capsuleLabel}>{ctaTitle}</Text>
                            </View>
                        </View>
                    </Pressable>
                </Animated.View>
            </View>
        </View>
    );
}

const createStyles = (T: DashboardTheme) =>
    StyleSheet.create({
        root: {
            flex: 1,
        },
        centerRoot: {
            flex: 1,
            alignItems: 'center',
            justifyContent: 'center',
        },
        headerBar: {
            flexDirection: 'row',
            alignItems: 'center',
            paddingHorizontal: 20,
            paddingBottom: 14,
            gap: 12,
        },
        backButton: {
            width: 44,
            height: 44,
            borderRadius: 22,
            borderCurve: 'continuous',
            backgroundColor: T.card,
            borderWidth: 1,
            borderColor: T.borderLight,
            alignItems: 'center',
            justifyContent: 'center',
            ...T.cardShadow,
        },
        progressCenterWrap: {
            flex: 1,
            alignItems: 'center',
            justifyContent: 'center',
        },
        progressTrack: {
            width: 112,
            height: 5,
            borderRadius: 2.5,
            backgroundColor: T.borderLight,
            overflow: 'hidden',
        },
        progressFill: {
            height: '100%',
            borderRadius: 2.5,
            backgroundColor: T.primary,
        },
        counterPill: {
            minHeight: 34,
            paddingHorizontal: 12,
            borderRadius: T.radii.pill,
            borderCurve: 'continuous',
            backgroundColor: T.card,
            borderWidth: 1,
            borderColor: T.borderLight,
            alignItems: 'center',
            justifyContent: 'center',
            ...T.cardShadow,
        },
        counterText: {
            fontFamily: 'Allo-Bold',
            fontSize: 12.5,
            color: T.ink,
            fontVariant: ['tabular-nums'],
        },
        scroll: {
            flex: 1,
        },
        scrollContent: {
            paddingHorizontal: 20,
            paddingTop: 8,
        },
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
            paddingHorizontal: 28,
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
        },
        secondaryCapsuleLabel: {
            fontFamily: 'Allo-Bold',
            fontSize: 16,
            lineHeight: 20,
            color: T.ink,
        },
        emptyStage: {
            flex: 1,
            alignItems: 'center',
            justifyContent: 'center',
            paddingHorizontal: 28,
            gap: 8,
        },
        emptyTitle: {
            fontFamily: 'Allo-Black',
            fontSize: 22,
            color: T.ink,
            textAlign: 'center',
        },
        emptySub: {
            fontFamily: 'Allo-Medium',
            fontSize: 14.5,
            color: T.textSecondary,
            textAlign: 'center',
        },
        resultScroll: {
            flexGrow: 1,
            alignItems: 'center',
            justifyContent: 'center',
            paddingHorizontal: 20,
            paddingTop: 6,
        },
        heroStageWrap: {
            alignItems: 'center',
            justifyContent: 'center',
            marginTop: 4,
        },
        scoreBlock: {
            alignItems: 'center',
            marginTop: 6,
            paddingHorizontal: 12,
        },
        resultScore: {
            fontFamily: 'Allo-Black',
            fontSize: 66,
            lineHeight: 72,
            letterSpacing: -2.4,
            color: T.ink,
            fontVariant: ['tabular-nums'],
        },
        resultSubcopy: {
            fontFamily: 'Allo-Medium',
            fontSize: 14.5,
            lineHeight: 20,
            color: T.textSecondary,
            textAlign: 'center',
            marginTop: 6,
        },
        statsBentoRow: {
            flexDirection: 'row',
            alignItems: 'stretch',
            gap: 10,
            marginTop: 22,
            width: '100%',
        },
        statBentoCard: {
            flex: 1,
            backgroundColor: T.card,
            borderRadius: 22,
            borderCurve: 'continuous',
            paddingVertical: 14,
            paddingHorizontal: 10,
            borderWidth: 1,
            borderColor: T.borderLight,
            alignItems: 'center',
            justifyContent: 'center',
            gap: 4,
            ...T.cardShadow,
        },
        statBentoValue: {
            fontFamily: 'Allo-Black',
            fontSize: 22,
            lineHeight: 26,
            color: T.ink,
            fontVariant: ['tabular-nums'],
            marginTop: 2,
        },
        statBentoLabel: {
            fontFamily: 'Allo-Bold',
            fontSize: 12,
            color: T.textSecondary,
        },
        resultBottomDock: {
            position: 'absolute',
            left: 0,
            right: 0,
            bottom: 0,
            paddingHorizontal: 20,
            paddingTop: 10,
            zIndex: 40,
        },
        resultDockRow: {
            flexDirection: 'row',
            alignItems: 'center',
            gap: 12,
        },
        dockBtnFlexSecondary: {
            flex: 1,
        },
        dockBtnFlexPrimary: {
            flex: 1.15,
        },
        secondaryCapsuleFace: {
            flexDirection: 'row',
            alignItems: 'center',
            justifyContent: 'center',
            gap: 8,
            height: 50,
            paddingHorizontal: 20,
            borderRadius: 26,
            borderCurve: 'continuous',
            backgroundColor: T.card,
            borderWidth: 2,
            borderColor: T.primarySolid,
        },
    });
