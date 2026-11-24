import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
    ActivityIndicator,
    Alert,
    type NativeScrollEvent,
    type NativeSyntheticEvent,
    Platform,
    Pressable,
    ScrollView,
    StyleSheet,
    TouchableOpacity,
    View,
} from 'react-native';
import Animated, {
    Extrapolation,
    FadeInDown,
    ZoomIn,
    interpolate,
    useAnimatedStyle,
    useReducedMotion,
    useSharedValue,
} from 'react-native-reanimated';
import { useLocalSearchParams, router } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';
import { useQuery } from '@tanstack/react-query';
import { BlurView } from 'expo-blur';
import { LinearGradient } from 'expo-linear-gradient';
import { captureRef } from 'react-native-view-shot';
import * as Sharing from 'expo-sharing';
import * as FileSystem from 'expo-file-system/legacy';
import * as Print from 'expo-print';
import { ArrowLeft, Check, Download, Share } from 'lucide-react-native';
import ValidationIcon from '@/assets/icons/streamline-stickies-duo/Validation-1--Streamline-Stickies.svg';
import CancelIcon from '@/assets/icons/streamline-stickies-duo/Cancel-2--Streamline-Stickies.svg';
import EducationDegreeIcon from '@/assets/icons/streamline-stickies-duo/Education-Degree--Streamline-Stickies.svg';
import RecycleIcon from '@/assets/icons/streamline-stickies-duo/Recycle--Streamline-Stickies.svg';
import DrawerInboxIcon from '@/assets/icons/streamline-stickies-duo/Drawer-Inbox--Streamline-Stickies.svg';
import WandIcon from '@/assets/icons/streamline-stickies-duo/Wand--Streamline-Stickies.svg';
import TimeIcon from '@/assets/icons/streamline-stickies-duo/Time--Streamline-Stickies.svg';
import { AnimatedMascot } from '@/components/AnimatedMascot';
import { useDashboardTheme, type DashboardTheme } from '@/components/dashboard/dashboardTokens';
import { MathText, formatMathPlainText } from '@/components/ui/MathText';
import { ShareCard } from '@/components/ui/ShareCard';
import { SkeletonLoader } from '@/components/ui/SkeletonLoader';
import { Text } from '@/components/ui/Text';
import { api } from '@/lib/api';
import { formatTopicTitle } from '@/lib/formatTopicTitle';
import { haptics } from '@/lib/haptics';
import { generateQuizHTML } from '@/lib/pdfGenerator';

const storage = {
    getItem: async (key: string) => {
        try {
            if (Platform.OS === 'web') return localStorage.getItem(key);
            const path = `${FileSystem.documentDirectory}${key}.json`;
            const info = await FileSystem.getInfoAsync(path);
            if (!info.exists) return null;
            return await FileSystem.readAsStringAsync(path);
        } catch {
            return null;
        }
    },
    setItem: async (key: string, value: string) => {
        try {
            if (Platform.OS === 'web') {
                localStorage.setItem(key, value);
            } else {
                const path = `${FileSystem.documentDirectory}${key}.json`;
                await FileSystem.writeAsStringAsync(path, value);
            }
        } catch {
            /* ignore */
        }
    },
};

type QuizQuestionItem = {
    id: number;
    question: string;
    type: string;
    options: string | null;
    correct_answer: string;
    user_answer: string | null;
    is_correct: boolean;
    explanation: string | null;
};

type QuizSessionDetail = {
    id: number;
    topic: string;
    difficulty: string;
    score_percentage: number;
    total_questions: number;
    correct_answers: number;
    time_spent_seconds: number | null;
    created_at: string;
    questions: QuizQuestionItem[];
};

function formatDuration(seconds?: number | null): string | null {
    if (!seconds || seconds <= 0) return null;
    const mins = Math.floor(seconds / 60);
    const secs = Math.round(seconds % 60);
    if (mins === 0) return `${secs}s`;
    return secs > 0 ? `${mins}m ${secs}s` : `${mins}m`;
}

function HistoryQuestionCard({
    q,
    index,
    T,
    styles,
    forceExpanded,
    isHighlighted,
}: {
    q: QuizQuestionItem;
    index: number;
    T: DashboardTheme;
    styles: ReturnType<typeof createStyles>;
    forceExpanded: boolean | null;
    isHighlighted: boolean;
}) {
    const isTheory = q.type === 'essay' || q.type === 'theory';
    const [showExplanation, setShowExplanation] = useState(!q.is_correct);

    useEffect(() => {
        if (forceExpanded !== null) {
            setShowExplanation(forceExpanded);
        }
    }, [forceExpanded]);

    const parsedOptions: string[] = useMemo(() => {
        const raw: unknown = q.options;
        if (Array.isArray(raw)) return raw.map(String);
        if (typeof raw !== 'string' || !raw) return [];
        try {
            const v = JSON.parse(raw);
            return Array.isArray(v) ? v.map(String) : [];
        } catch {
            return [];
        }
    }, [q.options]);

    const statusColor = q.is_correct ? T.success : T.destructive;
    const statusBg = q.is_correct ? T.successBg : T.destructiveBg;

    return (
        <View
            style={[
                styles.questionCard,
                isHighlighted && {
                    borderColor: T.primarySolid,
                    borderWidth: 2,
                },
            ]}
        >
            {/* Left Vertical Status Spine */}
            <View
                style={[
                    styles.questionSpine,
                    { backgroundColor: statusColor },
                ]}
            />

            {/* Header Row */}
            <View style={styles.questionHeaderRow}>
                <View style={styles.questionHeaderLeft}>
                    <View style={styles.qIndexBadge}>
                        <Text style={styles.qIndexText}>
                            Q{String(index + 1).padStart(2, '0')}
                        </Text>
                    </View>

                    <View
                        style={[
                            styles.statusPill,
                            { backgroundColor: statusBg },
                        ]}
                    >
                        {q.is_correct ? (
                            <ValidationIcon width={14} height={14} />
                        ) : (
                            <CancelIcon width={14} height={14} />
                        )}
                        <Text
                            style={[
                                styles.statusPillText,
                                { color: statusColor },
                            ]}
                        >
                            {q.is_correct ? 'Correct' : 'Missed'}
                        </Text>
                    </View>
                </View>

                {q.explanation ? (
                    <Pressable
                        accessibilityRole="button"
                        accessibilityLabel={
                            showExplanation ? 'Hide explanation' : 'Show explanation'
                        }
                        onPress={() => {
                            void haptics.selectionAsync();
                            setShowExplanation((prev) => !prev);
                        }}
                        style={[
                            styles.whyTogglePill,
                            showExplanation && styles.whyTogglePillActive,
                        ]}
                    >
                        <WandIcon width={13} height={13} />
                        <Text
                            style={[
                                styles.whyToggleText,
                                showExplanation && styles.whyToggleTextActive,
                            ]}
                        >
                            {showExplanation ? 'Hide Why' : 'Why?'}
                        </Text>
                    </Pressable>
                ) : null}
            </View>

            {/* Question Stem */}
            <View style={styles.questionStemWrap}>
                <MathText
                    content={q.question}
                    color={T.ink}
                    fontSize={15.5}
                    fontWeight="700"
                    containerStyle={{ width: '100%' }}
                />
            </View>

            {/* Options / Theory Answer */}
            {isTheory ? (
                <View style={styles.theoryAnswerBox}>
                    <Text style={styles.theoryAnswerLabel}>MODEL ANSWER</Text>
                    <MathText
                        content={q.correct_answer}
                        color={T.ink}
                        fontSize={14}
                    />
                </View>
            ) : (
                <View style={styles.optionsList}>
                    {parsedOptions.map((opt, i) => {
                        const isSelected = q.user_answer === opt;
                        const isCorrectOpt = q.correct_answer === opt;
                        const letter = ['A', 'B', 'C', 'D', 'E'][i] || `${i + 1}`;

                        let rowBg = T.surfaceSubtle;
                        let rowBorder = T.borderLight;
                        let optColor = T.textSecondary;
                        let badgeBg = T.card;
                        let badgeText = T.textSecondary;

                        if (isCorrectOpt) {
                            rowBg = T.successBg;
                            rowBorder = T.success;
                            optColor = T.isDark ? '#4ADE80' : '#047857';
                            badgeBg = T.success;
                            badgeText = '#FFFFFF';
                        } else if (isSelected && !isCorrectOpt) {
                            rowBg = T.destructiveBg;
                            rowBorder = T.destructive;
                            optColor = T.isDark ? '#F87171' : '#B91C1C';
                            badgeBg = T.destructive;
                            badgeText = '#FFFFFF';
                        }

                        return (
                            <View
                                key={i}
                                style={[
                                    styles.optionRow,
                                    {
                                        backgroundColor: rowBg,
                                        borderColor: rowBorder,
                                    },
                                ]}
                            >
                                <View
                                    style={[
                                        styles.optionLetterBadge,
                                        { backgroundColor: badgeBg },
                                    ]}
                                >
                                    <Text
                                        style={[
                                            styles.optionLetterText,
                                            { color: badgeText },
                                        ]}
                                    >
                                        {letter}
                                    </Text>
                                </View>

                                <View style={styles.optionContentCol}>
                                    <MathText
                                        content={opt}
                                        color={optColor}
                                        fontSize={14}
                                        fontWeight="600"
                                    />
                                </View>

                                {isCorrectOpt ? (
                                    <View style={styles.optionTagCorrect}>
                                        <Check size={11} color="#FFFFFF" strokeWidth={3} />
                                        <Text style={styles.optionTagTextLight}>
                                            {isSelected ? 'YOUR PICK' : 'CORRECT'}
                                        </Text>
                                    </View>
                                ) : isSelected ? (
                                    <View style={styles.optionTagWrong}>
                                        <Text style={styles.optionTagTextLight}>
                                            YOUR PICK
                                        </Text>
                                    </View>
                                ) : null}
                            </View>
                        );
                    })}
                </View>
            )}

            {/* Illuminated Skeemy Explanation Box */}
            {q.explanation && showExplanation ? (
                <View style={styles.explanationBox}>
                    <View style={styles.explanationHeader}>
                        <WandIcon width={15} height={15} />
                        <Text style={styles.explanationLabel}>
                            SKEEMY’S BREAKDOWN
                        </Text>
                    </View>
                    <MathText
                        content={q.explanation}
                        color={T.ink}
                        fontSize={14}
                    />
                </View>
            ) : null}
        </View>
    );
}

export default function QuizHistoryDetailScreen() {
    const { id } = useLocalSearchParams<{ id: string }>();
    const T = useDashboardTheme();
    const styles = useMemo(() => createStyles(T), [T]);
    const insets = useSafeAreaInsets();
    const reduceMotion = useReducedMotion();

    const [isSharing, setIsSharing] = useState(false);
    const [isExporting, setIsExporting] = useState(false);
    const [reviewFilter, setReviewFilter] = useState<'all' | 'missed' | 'correct'>('all');
    const [forceExplainAll, setForceExplainAll] = useState<boolean | null>(null);
    const [highlightedIndex, setHighlightedIndex] = useState<number | null>(null);
    const [cachedSession, setCachedSession] = useState<QuizSessionDetail | null>(null);
    const [retakePressed, setRetakePressed] = useState(false);
    const [flashcardsPressed, setFlashcardsPressed] = useState(false);
    const [isScrolled, setIsScrolled] = useState(false);

    const viewShotRef = useRef<View>(null);
    const scrollRef = useRef<ScrollView>(null);
    const questionOffsetsRef = useRef<Record<number, number>>({});
    const questionsSectionYRef = useRef(0);
    const isScrolledRef = useRef(false);
    const scrollY = useSharedValue(0);

    useEffect(() => {
        const hydrate = async () => {
            const cacheKey = `cache_quiz_detail_${id}`;
            const cached = await storage.getItem(cacheKey);
            if (cached) setCachedSession(JSON.parse(cached));
        };
        void hydrate();
    }, [id]);

    const { data: remoteSession, isLoading } = useQuery({
        queryKey: ['quiz-history', id],
        queryFn: async () => {
            const res = await api.get(`/quizzes/history/${id}`);
            const body = res.data?.data ?? res.data;
            const data = {
                ...body,
                questions: Array.isArray(body?.questions) ? body.questions : [],
            } as QuizSessionDetail;
            await storage.setItem(`cache_quiz_detail_${id}`, JSON.stringify(data));
            return data;
        },
    });

    const session = remoteSession || cachedSession;

    const handleScroll = useCallback(
        (event: NativeSyntheticEvent<NativeScrollEvent>) => {
            const y = Math.max(0, event.nativeEvent.contentOffset.y);
            scrollY.value = y;
            if (!isScrolledRef.current && y > 8) {
                isScrolledRef.current = true;
                setIsScrolled(true);
            } else if (isScrolledRef.current && y <= 2) {
                isScrolledRef.current = false;
                setIsScrolled(false);
            }
        },
        [scrollY],
    );

    const dockFadeAnimatedStyle = useAnimatedStyle(() => ({
        opacity: reduceMotion
            ? 1
            : interpolate(scrollY.value, [0, 32], [0.74, 1], Extrapolation.CLAMP),
    }));

    const dockFadeColors = useMemo(
        () =>
            T.isDark
                ? ([
                      'rgba(0, 0, 0, 0)',
                      'rgba(0, 0, 0, 0.56)',
                      'rgba(0, 0, 0, 0.94)',
                  ] as const)
                : ([
                      'rgba(247, 249, 252, 0)',
                      'rgba(247, 249, 252, 0.54)',
                      'rgba(247, 249, 252, 0.94)',
                  ] as const),
        [T.isDark],
    );

    const handleGoBack = useCallback(() => {
        void haptics.selectionAsync();
        if (router.canGoBack()) {
            router.back();
        } else {
            router.replace('/(drawer)/(tabs)/history' as any);
        }
    }, []);

    const handleExport = async () => {
        if (!session || isExporting) return;
        void haptics.selectionAsync();
        setIsExporting(true);
        try {
            const html = generateQuizHTML(
                formatTopicTitle(session.topic),
                session.score_percentage,
                session.questions ?? [],
            );
            const { uri } = await Print.printToFileAsync({
                html,
                base64: false,
            });
            await Sharing.shareAsync(uri);
        } catch {
            Alert.alert('Export Failed', 'Could not generate PDF report.');
        } finally {
            setIsExporting(false);
        }
    };

    const handleShare = async () => {
        if (!viewShotRef.current || isSharing) return;
        void haptics.selectionAsync();
        setIsSharing(true);
        try {
            const uri = await captureRef(viewShotRef.current as any, {
                format: 'png',
                quality: 1.0,
            });
            await Sharing.shareAsync(uri);
        } catch {
            /* ignore */
        } finally {
            setIsSharing(false);
        }
    };

    const handleJumpToQuestion = useCallback((qIdx: number) => {
        void haptics.selectionAsync();
        setReviewFilter('all');
        setHighlightedIndex(qIdx);
        setTimeout(() => {
            const yOffset = questionOffsetsRef.current[qIdx];
            if (yOffset !== undefined && scrollRef.current) {
                (scrollRef.current as any).scrollTo({
                    y: Math.max(0, questionsSectionYRef.current + yOffset - 16),
                    animated: true,
                });
            }
        }, 60);
        setTimeout(() => {
            setHighlightedIndex((curr) => (curr === qIdx ? null : curr));
        }, 1800);
    }, []);

    if (isLoading && !session) {
        return (
            <View style={[styles.root, { backgroundColor: T.surface }]}>
                <StatusBar style={T.statusBarStyle} />
                <View style={[styles.topBar, { paddingTop: Math.max(insets.top, 16) + 6 }]}>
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
                <View style={styles.loadingStage}>
                    <SkeletonLoader width={140} height={140} borderRadius={70} style={{ marginBottom: 18 }} />
                    <SkeletonLoader width={150} height={38} style={{ marginBottom: 10 }} />
                    <SkeletonLoader width="64%" height={18} style={{ marginBottom: 24 }} />
                    {[1, 2, 3].map((i) => (
                        <SkeletonLoader
                            key={i}
                            width="100%"
                            height={110}
                            borderRadius={24}
                            style={{ marginBottom: 14 }}
                        />
                    ))}
                </View>
            </View>
        );
    }

    if (!session) return null;

    const scorePct = Math.round(session.score_percentage || 0);
    const totalQ = session.total_questions || (session.questions?.length ?? 0);
    const correctQ =
        session.correct_answers ??
        (session.questions?.filter((q) => q.is_correct).length ?? 0);
    const missedQ = Math.max(0, totalQ - correctQ);
    const cleanTopic = formatMathPlainText(
        formatTopicTitle(session.topic || 'Study Quiz'),
    );
    const durationLabel = formatDuration(session.time_spent_seconds);

    const isHighScore = scorePct >= 75;
    const isMidScore = scorePct >= 50 && scorePct < 75;
    const mascotAnimation = isHighScore
        ? 'celebrates'
        : isMidScore
          ? 'encourages'
          : 'error';

    const diagnostic =
        scorePct >= 90
            ? {
                  tier: 'FULL WATTAGE · A+',
                  headline: 'Brilliant Mastery',
                  whisper: 'You lit up every corner of this topic with surgical recall.',
                  accent: T.success,
                  pillBg: T.successBg,
              }
            : scorePct >= 75
              ? {
                    tier: 'BRIGHT SPARK · B+',
                    headline: 'Strong Command',
                    whisper: 'Your core concepts are glowing — review the final slips below.',
                    accent: T.primary,
                    pillBg: T.primarySoft,
                }
              : scorePct >= 50
                ? {
                      tier: 'WARMING UP · C',
                      headline: 'Building Momentum',
                      whisper: 'Halfway to full glow — check Skeemy’s breakdowns below and run it back.',
                      accent: '#D97706',
                      pillBg: T.accentSubtle,
                  }
                : {
                      tier: 'FILAMENT RECHARGE',
                      headline: 'Needs a Fresh Spark',
                      whisper: 'Tap any red circuit node below to inspect what tripped you up, then retake.',
                      accent: T.destructive,
                      pillBg: T.destructiveBg,
                  };

    const allQuestions = (session.questions ?? []).map((q, index) => ({ q, index }));
    const filteredQuestions = allQuestions.filter(({ q }) => {
        if (reviewFilter === 'missed') return !q.is_correct;
        if (reviewFilter === 'correct') return q.is_correct;
        return true;
    });

    const filterTabs: Array<{
        key: 'all' | 'missed' | 'correct';
        label: string;
        count: number;
        dotColor?: string;
    }> = [
        { key: 'all', label: 'All', count: totalQ },
        { key: 'missed', label: 'Missed', count: missedQ, dotColor: T.destructive },
        { key: 'correct', label: 'Correct', count: correctQ, dotColor: T.success },
    ];

    return (
        <View style={[styles.root, { backgroundColor: T.surface }]}>
            <StatusBar style={T.statusBarStyle} />

            <ShareCard
                type="quiz"
                data={{ topic: cleanTopic, score_percentage: scorePct }}
                viewShotRef={viewShotRef}
            />

            {/* Floating Minimal Top Bar */}
            <View style={[styles.topBar, { paddingTop: Math.max(insets.top, 16) + 6 }]}>
                <TouchableOpacity
                    activeOpacity={0.78}
                    accessibilityRole="button"
                    accessibilityLabel="Back"
                    onPress={handleGoBack}
                    style={styles.backButton}
                >
                    <ArrowLeft size={20} color={T.ink} strokeWidth={2.5} />
                </TouchableOpacity>

                <View style={styles.topActionsRow}>
                    <TouchableOpacity
                        activeOpacity={0.78}
                        accessibilityRole="button"
                        accessibilityLabel="Share quiz report"
                        disabled={isSharing}
                        onPress={handleShare}
                        style={styles.actionPillBtn}
                    >
                        {isSharing ? (
                            <ActivityIndicator size="small" color={T.primary} />
                        ) : (
                            <>
                                <Share size={15} color={T.primary} strokeWidth={2.4} />
                                <Text style={styles.actionPillText}>Share</Text>
                            </>
                        )}
                    </TouchableOpacity>

                    <TouchableOpacity
                        activeOpacity={0.78}
                        accessibilityRole="button"
                        accessibilityLabel="Export quiz report as PDF"
                        disabled={isExporting}
                        onPress={handleExport}
                        style={styles.iconCircleBtn}
                    >
                        {isExporting ? (
                            <ActivityIndicator size="small" color={T.primary} />
                        ) : (
                            <Download size={17} color={T.primary} strokeWidth={2.4} />
                        )}
                    </TouchableOpacity>
                </View>
            </View>

            <ScrollView
                ref={scrollRef as any}
                style={styles.scroll}
                contentContainerStyle={[
                    styles.scrollContent,
                    { paddingBottom: Math.max(insets.bottom, 16) + 128 },
                ]}
                onScroll={handleScroll}
                scrollEventThrottle={16}
                showsVerticalScrollIndicator={false}
            >
                {/* 1. Wattage Diagnostic Hero Card */}
                <Animated.View
                    entering={FadeInDown.springify().damping(16).stiffness(180)}
                >
                    <View style={styles.heroCard}>
                        {/* Top Tier Pill & Topic */}
                        <View style={styles.heroTopMetaRow}>
                            <View
                                style={[
                                    styles.tierPill,
                                    { backgroundColor: diagnostic.pillBg },
                                ]}
                            >
                                <View
                                    style={[
                                        styles.tierDot,
                                        { backgroundColor: diagnostic.accent },
                                    ]}
                                />
                                <Text
                                    style={[
                                        styles.tierPillText,
                                        { color: diagnostic.accent },
                                    ]}
                                >
                                    {diagnostic.tier}
                                </Text>
                            </View>

                            {durationLabel ? (
                                <View style={styles.durationChip}>
                                    <TimeIcon width={13} height={13} />
                                    <Text style={styles.durationChipText}>
                                        {durationLabel}
                                    </Text>
                                </View>
                            ) : null}
                        </View>

                        {/* Split Hero Stage: Score & Verdict Left, Animated Skeemy Right */}
                        <View style={styles.heroMainRow}>
                            <View style={styles.heroCopyCol}>
                                <Text numberOfLines={2} style={styles.topicOverline}>
                                    {cleanTopic}
                                </Text>
                                <View style={styles.scoreBaselineRow}>
                                    <Text style={styles.giantScoreText}>{scorePct}%</Text>
                                </View>
                                <Text style={styles.verdictHeadline}>
                                    {diagnostic.headline}
                                </Text>
                                <Text style={styles.verdictWhisper}>
                                    {diagnostic.whisper}
                                </Text>
                            </View>

                            <Animated.View
                                entering={ZoomIn.delay(60).springify().damping(15).stiffness(170)}
                                style={styles.heroMascotCol}
                            >
                                <AnimatedMascot
                                    size={132}
                                    animation={mascotAnimation}
                                    stopAfterMs={mascotAnimation === 'error' ? 4800 : undefined}
                                    playbackKey={`report-${session.id}-${scorePct}`}
                                />
                            </Animated.View>
                        </View>

                        {/* Proportional Accuracy Bar */}
                        <View style={styles.masteryMeterTrack}>
                            {correctQ > 0 ? (
                                <View
                                    style={[
                                        styles.masteryMeterCorrect,
                                        { flex: Math.max(0.08, correctQ) },
                                    ]}
                                />
                            ) : null}
                            {missedQ > 0 ? (
                                <View
                                    style={[
                                        styles.masteryMeterMissed,
                                        { flex: Math.max(0.08, missedQ) },
                                    ]}
                                />
                            ) : null}
                        </View>

                        {/* Interactive Question Circuit Strip (Tap any node to jump) */}
                        {allQuestions.length > 0 ? (
                            <View style={styles.circuitBlock}>
                                <View style={styles.circuitHeaderRow}>
                                    <Text style={styles.circuitTitle}>
                                        QUESTION CIRCUIT
                                    </Text>
                                    <Text style={styles.circuitHint}>
                                        Tap any node to inspect
                                    </Text>
                                </View>
                                <ScrollView
                                    horizontal
                                    showsHorizontalScrollIndicator={false}
                                    contentContainerStyle={styles.circuitNodesRow}
                                >
                                    {allQuestions.map(({ q, index }) => {
                                        const isFocused = highlightedIndex === index;
                                        return (
                                            <Pressable
                                                key={q.id || index}
                                                accessibilityRole="button"
                                                accessibilityLabel={`Jump to Question ${index + 1}, ${q.is_correct ? 'correct' : 'missed'}`}
                                                onPress={() => handleJumpToQuestion(index)}
                                                style={[
                                                    styles.circuitNode,
                                                    q.is_correct
                                                        ? styles.circuitNodeCorrect
                                                        : styles.circuitNodeMissed,
                                                    isFocused && styles.circuitNodeFocused,
                                                ]}
                                            >
                                                <Text
                                                    style={[
                                                        styles.circuitNodeText,
                                                        {
                                                            color: q.is_correct
                                                                ? T.success
                                                                : T.destructive,
                                                        },
                                                    ]}
                                                >
                                                    {index + 1}
                                                </Text>
                                            </Pressable>
                                        );
                                    })}
                                </ScrollView>
                            </View>
                        ) : null}
                    </View>
                </Animated.View>

                {/* 2. 3-Column Tactile Bento Telemetry Strip */}
                <Animated.View
                    entering={FadeInDown.delay(80).springify().damping(16).stiffness(180)}
                >
                    <View style={styles.bentoRow}>
                        <Pressable
                            accessibilityRole="button"
                            accessibilityLabel={`Filter by ${correctQ} correct questions`}
                            onPress={() => {
                                void haptics.selectionAsync();
                                setReviewFilter(
                                    reviewFilter === 'correct' ? 'all' : 'correct',
                                );
                            }}
                            style={[
                                styles.bentoTile,
                                reviewFilter === 'correct' && styles.bentoTileActiveCorrect,
                            ]}
                        >
                            <ValidationIcon width={24} height={24} />
                            <Text style={styles.bentoValue}>
                                {correctQ}
                                <Text style={styles.bentoValueDenom}>/{totalQ}</Text>
                            </Text>
                            <Text style={styles.bentoLabel}>Correct</Text>
                        </Pressable>

                        <Pressable
                            accessibilityRole="button"
                            accessibilityLabel={`Filter by ${missedQ} missed questions`}
                            onPress={() => {
                                void haptics.selectionAsync();
                                setReviewFilter(
                                    reviewFilter === 'missed' ? 'all' : 'missed',
                                );
                            }}
                            style={[
                                styles.bentoTile,
                                reviewFilter === 'missed' && styles.bentoTileActiveMissed,
                            ]}
                        >
                            <CancelIcon width={24} height={24} />
                            <Text style={styles.bentoValue}>{missedQ}</Text>
                            <Text style={styles.bentoLabel}>Missed</Text>
                        </Pressable>

                        <View style={styles.bentoTile}>
                            <EducationDegreeIcon width={24} height={24} />
                            <Text numberOfLines={1} style={styles.bentoValueCap}>
                                {session.difficulty || 'Medium'}
                            </Text>
                            <Text style={styles.bentoLabel}>Difficulty</Text>
                        </View>
                    </View>
                </Animated.View>

                {/* 3. Segmented Filter Pills + 1-Tap Explain All Toggle */}
                <Animated.View
                    entering={FadeInDown.delay(140).springify().damping(16).stiffness(180)}
                >
                    <View style={styles.filterHeaderBar}>
                        <View style={styles.filterPillsRow}>
                            {filterTabs.map((tab) => {
                                const active = reviewFilter === tab.key;
                                return (
                                    <Pressable
                                        key={tab.key}
                                        accessibilityRole="tab"
                                        accessibilityState={{ selected: active }}
                                        onPress={() => {
                                            void haptics.selectionAsync();
                                            setReviewFilter(tab.key);
                                        }}
                                        style={[
                                            styles.filterPill,
                                            active && styles.filterPillActive,
                                        ]}
                                    >
                                        {tab.dotColor ? (
                                            <View
                                                style={[
                                                    styles.filterDot,
                                                    {
                                                        backgroundColor: active
                                                            ? '#FFFFFF'
                                                            : tab.dotColor,
                                                    },
                                                ]}
                                            />
                                        ) : null}
                                        <Text
                                            style={[
                                                styles.filterPillText,
                                                active && styles.filterPillTextActive,
                                            ]}
                                        >
                                            {tab.label} ({tab.count})
                                        </Text>
                                    </Pressable>
                                );
                            })}
                        </View>

                        <Pressable
                            accessibilityRole="button"
                            accessibilityLabel="Toggle all explanations"
                            onPress={() => {
                                void haptics.selectionAsync();
                                setForceExplainAll((prev) => (prev === true ? false : true));
                            }}
                            style={styles.explainAllBtn}
                        >
                            <WandIcon width={13} height={13} />
                            <Text style={styles.explainAllText}>
                                {forceExplainAll === true ? 'Collapse' : 'Explain all'}
                            </Text>
                        </Pressable>
                    </View>
                </Animated.View>

                {/* 4. Question Breakdown List */}
                <View
                    onLayout={(e) => {
                        questionsSectionYRef.current = e.nativeEvent.layout.y;
                    }}
                >
                    {filteredQuestions.length === 0 ? (
                        <View style={styles.emptyFilterCard}>
                            <ValidationIcon width={32} height={32} />
                            <Text style={styles.emptyFilterTitle}>
                                {reviewFilter === 'missed'
                                    ? 'Zero missed questions!'
                                    : 'No questions in this filter'}
                            </Text>
                            <Text style={styles.emptyFilterSub}>
                                {reviewFilter === 'missed'
                                    ? 'You got every single question right on this run.'
                                    : 'Switch back to All to inspect the full quiz.'}
                            </Text>
                        </View>
                    ) : (
                        filteredQuestions.map(({ q, index }) => (
                            <View
                                key={q.id || index}
                                onLayout={(e) => {
                                    questionOffsetsRef.current[index] =
                                        e.nativeEvent.layout.y;
                                }}
                            >
                                <HistoryQuestionCard
                                    q={q}
                                    index={index}
                                    T={T}
                                    styles={styles}
                                    forceExpanded={forceExplainAll}
                                    isHighlighted={highlightedIndex === index}
                                />
                            </View>
                        ))
                    )}
                </View>
            </ScrollView>

            {/* Progressive Frosted Blur & Soft Fade Behind Floating Action Capsules */}
            <View
                pointerEvents="none"
                style={[
                    styles.bottomBlurBackdrop,
                    { height: Math.max(insets.bottom, 16) + 116 },
                ]}
            >
                <BlurView
                    intensity={isScrolled ? (T.isDark ? 16 : 18) : T.isDark ? 8 : 10}
                    tint={T.blurTint}
                    style={styles.blurLayerFull}
                />
                <BlurView
                    intensity={isScrolled ? (T.isDark ? 32 : 36) : T.isDark ? 18 : 22}
                    tint={T.blurTint}
                    style={styles.blurLayerMid}
                />
                <BlurView
                    intensity={isScrolled ? (T.isDark ? 52 : 58) : T.isDark ? 32 : 38}
                    tint={T.blurTint}
                    style={styles.blurLayerBase}
                />
                <Animated.View style={dockFadeAnimatedStyle}>
                    <View style={{ height: Math.max(insets.bottom, 16) + 116 }}>
                        <LinearGradient
                            colors={dockFadeColors}
                            locations={[0, 0.52, 1]}
                            style={StyleSheet.absoluteFill}
                        />
                    </View>
                </Animated.View>
            </View>

            {/* Floating Dual 3D Tactile Capsule Dock: Retake Quiz & Make Flashcards */}
            <View
                pointerEvents="box-none"
                style={[
                    styles.bottomDock,
                    { paddingBottom: Math.max(insets.bottom, 16) + 8 },
                ]}
            >
                <View style={styles.dualDockRow}>
                    <Pressable
                        accessibilityRole="button"
                        accessibilityLabel="Retake this quiz"
                        onPressIn={() => setRetakePressed(true)}
                        onPressOut={() => setRetakePressed(false)}
                        onPress={() => {
                            void haptics.selectionAsync();
                            router.push({
                                pathname: '/(drawer)/generate',
                                params: { topic: session.topic },
                            });
                        }}
                        style={styles.dockFlex}
                    >
                        <View style={styles.capsulePrimaryBase}>
                            <View
                                style={[
                                    styles.capsulePrimaryFace,
                                    retakePressed && styles.capsuleFacePressed,
                                ]}
                            >
                                <RecycleIcon width={20} height={20} />
                                <Text style={styles.capsulePrimaryLabel}>
                                    Retake Quiz
                                </Text>
                            </View>
                        </View>
                    </Pressable>

                    <Pressable
                        accessibilityRole="button"
                        accessibilityLabel="Make flashcards for this topic"
                        onPressIn={() => setFlashcardsPressed(true)}
                        onPressOut={() => setFlashcardsPressed(false)}
                        onPress={() => {
                            void haptics.selectionAsync();
                            router.push({
                                pathname: '/(drawer)/flashcards/create',
                                params: { topic: session.topic },
                            });
                        }}
                        style={styles.dockFlex}
                    >
                        <View style={styles.capsuleSecondaryBase}>
                            <View
                                style={[
                                    styles.capsuleSecondaryFace,
                                    flashcardsPressed && styles.capsuleFacePressed,
                                ]}
                            >
                                <DrawerInboxIcon width={20} height={20} />
                                <Text style={styles.capsuleSecondaryLabel}>
                                    Flashcards
                                </Text>
                            </View>
                        </View>
                    </Pressable>
                </View>
            </View>
        </View>
    );
}

const createStyles = (T: DashboardTheme) =>
    StyleSheet.create({
        root: {
            flex: 1,
        },
        topBar: {
            flexDirection: 'row',
            alignItems: 'center',
            justifyContent: 'space-between',
            paddingHorizontal: 20,
            paddingBottom: 10,
        },
        backButton: {
            width: 42,
            height: 42,
            borderRadius: 21,
            backgroundColor: T.card,
            borderWidth: 1,
            borderColor: T.borderLight,
            alignItems: 'center',
            justifyContent: 'center',
            ...T.cardShadow,
        },
        topActionsRow: {
            flexDirection: 'row',
            alignItems: 'center',
            gap: 8,
        },
        actionPillBtn: {
            flexDirection: 'row',
            alignItems: 'center',
            gap: 6,
            height: 40,
            paddingHorizontal: 15,
            borderRadius: 20,
            borderCurve: 'continuous',
            backgroundColor: T.card,
            borderWidth: 1,
            borderColor: T.borderLight,
            ...T.cardShadow,
        },
        actionPillText: {
            fontFamily: 'Allo-Bold',
            fontSize: 13.5,
            color: T.primary,
        },
        iconCircleBtn: {
            width: 40,
            height: 40,
            borderRadius: 20,
            backgroundColor: T.card,
            borderWidth: 1,
            borderColor: T.borderLight,
            alignItems: 'center',
            justifyContent: 'center',
            ...T.cardShadow,
        },
        loadingStage: {
            flex: 1,
            alignItems: 'center',
            paddingHorizontal: 20,
            paddingTop: 28,
        },
        scroll: {
            flex: 1,
        },
        scrollContent: {
            paddingHorizontal: 20,
            paddingTop: 6,
        },
        heroCard: {
            backgroundColor: T.card,
            borderRadius: 28,
            borderCurve: 'continuous',
            padding: 20,
            borderWidth: 1,
            borderColor: T.borderLight,
            marginBottom: 14,
            ...T.cardShadow,
        },
        heroTopMetaRow: {
            flexDirection: 'row',
            alignItems: 'center',
            justifyContent: 'space-between',
            marginBottom: 12,
        },
        tierPill: {
            flexDirection: 'row',
            alignItems: 'center',
            gap: 6,
            paddingHorizontal: 11,
            paddingVertical: 5,
            borderRadius: 999,
        },
        tierDot: {
            width: 7,
            height: 7,
            borderRadius: 3.5,
        },
        tierPillText: {
            fontFamily: 'Allo-Bold',
            fontSize: 11,
            letterSpacing: 0.6,
        },
        durationChip: {
            flexDirection: 'row',
            alignItems: 'center',
            gap: 5,
            paddingHorizontal: 10,
            paddingVertical: 5,
            borderRadius: 999,
            backgroundColor: T.surfaceSubtle,
        },
        durationChipText: {
            fontFamily: 'Allo-Bold',
            fontSize: 11.5,
            color: T.textSecondary,
        },
        heroMainRow: {
            flexDirection: 'row',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 10,
        },
        heroCopyCol: {
            flex: 1,
        },
        topicOverline: {
            fontFamily: 'Allo-Bold',
            fontSize: 13.5,
            lineHeight: 18,
            color: T.textSecondary,
            marginBottom: 2,
        },
        scoreBaselineRow: {
            flexDirection: 'row',
            alignItems: 'baseline',
        },
        giantScoreText: {
            fontFamily: 'Allo-Bold',
            fontSize: 54,
            lineHeight: 60,
            letterSpacing: -1.8,
            color: T.ink,
            fontVariant: ['tabular-nums'],
        },
        verdictHeadline: {
            fontFamily: 'Allo-Bold',
            fontSize: 18,
            lineHeight: 23,
            color: T.ink,
            marginTop: 2,
        },
        verdictWhisper: {
            fontFamily: 'Allo-Medium',
            fontSize: 13,
            lineHeight: 18,
            color: T.textSecondary,
            marginTop: 3,
        },
        heroMascotCol: {
            width: 132,
            height: 132,
            alignItems: 'center',
            justifyContent: 'center',
        },
        masteryMeterTrack: {
            flexDirection: 'row',
            height: 8,
            borderRadius: 999,
            backgroundColor: T.surfaceSubtle,
            overflow: 'hidden',
            gap: 4,
            marginTop: 18,
        },
        masteryMeterCorrect: {
            height: '100%',
            borderRadius: 999,
            backgroundColor: T.success,
        },
        masteryMeterMissed: {
            height: '100%',
            borderRadius: 999,
            backgroundColor: T.destructive,
        },
        circuitBlock: {
            marginTop: 16,
            paddingTop: 14,
            borderTopWidth: StyleSheet.hairlineWidth,
            borderTopColor: T.borderLight,
        },
        circuitHeaderRow: {
            flexDirection: 'row',
            alignItems: 'center',
            justifyContent: 'space-between',
            marginBottom: 10,
        },
        circuitTitle: {
            fontFamily: 'Allo-Bold',
            fontSize: 10.5,
            letterSpacing: 0.9,
            color: T.textMuted,
        },
        circuitHint: {
            fontFamily: 'Allo-Medium',
            fontSize: 11.5,
            color: T.textMuted,
        },
        circuitNodesRow: {
            flexDirection: 'row',
            gap: 8,
            paddingRight: 4,
        },
        circuitNode: {
            minWidth: 36,
            height: 36,
            paddingHorizontal: 10,
            borderRadius: 12,
            borderCurve: 'continuous',
            alignItems: 'center',
            justifyContent: 'center',
            borderWidth: 1.5,
        },
        circuitNodeCorrect: {
            backgroundColor: T.successBg,
            borderColor: T.success,
        },
        circuitNodeMissed: {
            backgroundColor: T.destructiveBg,
            borderColor: T.destructive,
        },
        circuitNodeFocused: {
            transform: [{ scale: 1.08 }],
            borderColor: T.primarySolid,
            borderWidth: 2,
        },
        circuitNodeText: {
            fontFamily: 'Allo-Bold',
            fontSize: 13.5,
            fontVariant: ['tabular-nums'],
        },
        bentoRow: {
            flexDirection: 'row',
            gap: 10,
            marginBottom: 18,
        },
        bentoTile: {
            flex: 1,
            backgroundColor: T.card,
            borderRadius: 22,
            borderCurve: 'continuous',
            paddingVertical: 14,
            paddingHorizontal: 14,
            borderWidth: 1,
            borderColor: T.borderLight,
            gap: 6,
            ...T.cardShadow,
        },
        bentoTileActiveCorrect: {
            borderColor: T.success,
            borderWidth: 1.8,
            backgroundColor: T.successBg,
        },
        bentoTileActiveMissed: {
            borderColor: T.destructive,
            borderWidth: 1.8,
            backgroundColor: T.destructiveBg,
        },
        bentoValue: {
            fontFamily: 'Allo-Bold',
            fontSize: 21,
            lineHeight: 26,
            color: T.ink,
            marginTop: 2,
            fontVariant: ['tabular-nums'],
        },
        bentoValueDenom: {
            fontFamily: 'Allo-Bold',
            fontSize: 14,
            color: T.textMuted,
        },
        bentoValueCap: {
            fontFamily: 'Allo-Bold',
            fontSize: 17,
            lineHeight: 24,
            color: T.ink,
            marginTop: 4,
            textTransform: 'capitalize',
        },
        bentoLabel: {
            fontFamily: 'Allo-Medium',
            fontSize: 12,
            color: T.textSecondary,
        },
        filterHeaderBar: {
            flexDirection: 'row',
            alignItems: 'center',
            justifyContent: 'space-between',
            marginBottom: 14,
            gap: 8,
        },
        filterPillsRow: {
            flexDirection: 'row',
            alignItems: 'center',
            gap: 6,
            flexWrap: 'wrap',
            flex: 1,
        },
        filterPill: {
            flexDirection: 'row',
            alignItems: 'center',
            gap: 6,
            paddingHorizontal: 12,
            paddingVertical: 7,
            borderRadius: 999,
            backgroundColor: T.card,
            borderWidth: 1,
            borderColor: T.borderLight,
        },
        filterPillActive: {
            backgroundColor: T.primarySolid,
            borderColor: T.primarySolid,
        },
        filterDot: {
            width: 6,
            height: 6,
            borderRadius: 3,
        },
        filterPillText: {
            fontFamily: 'Allo-Bold',
            fontSize: 12.5,
            color: T.textSecondary,
        },
        filterPillTextActive: {
            color: '#FFFFFF',
        },
        explainAllBtn: {
            flexDirection: 'row',
            alignItems: 'center',
            gap: 5,
            paddingHorizontal: 11,
            paddingVertical: 7,
            borderRadius: 999,
            backgroundColor: T.accentSubtle,
            borderWidth: 1,
            borderColor: T.accentBorder,
        },
        explainAllText: {
            fontFamily: 'Allo-Bold',
            fontSize: 12,
            color: T.accentInk,
        },
        emptyFilterCard: {
            backgroundColor: T.card,
            borderRadius: 24,
            borderCurve: 'continuous',
            padding: 28,
            alignItems: 'center',
            justifyContent: 'center',
            borderWidth: 1,
            borderColor: T.borderLight,
            gap: 8,
            marginBottom: 16,
        },
        emptyFilterTitle: {
            fontFamily: 'Allo-Bold',
            fontSize: 16,
            color: T.ink,
            marginTop: 4,
        },
        emptyFilterSub: {
            fontFamily: 'Allo-Medium',
            fontSize: 13.5,
            color: T.textSecondary,
            textAlign: 'center',
        },
        questionCard: {
            position: 'relative',
            overflow: 'hidden',
            backgroundColor: T.card,
            borderRadius: 24,
            borderCurve: 'continuous',
            padding: 18,
            paddingLeft: 22,
            borderWidth: 1,
            borderColor: T.borderLight,
            marginBottom: 14,
            gap: 12,
            ...T.cardShadow,
        },
        questionSpine: {
            position: 'absolute',
            left: 0,
            top: 0,
            bottom: 0,
            width: 4.5,
        },
        questionHeaderRow: {
            flexDirection: 'row',
            alignItems: 'center',
            justifyContent: 'space-between',
        },
        questionHeaderLeft: {
            flexDirection: 'row',
            alignItems: 'center',
            gap: 8,
        },
        qIndexBadge: {
            paddingHorizontal: 10,
            paddingVertical: 4,
            borderRadius: 9,
            borderCurve: 'continuous',
            backgroundColor: T.surfaceSubtle,
        },
        qIndexText: {
            fontFamily: 'Allo-Bold',
            fontSize: 11.5,
            color: T.ink,
            fontVariant: ['tabular-nums'],
        },
        statusPill: {
            flexDirection: 'row',
            alignItems: 'center',
            gap: 5,
            paddingHorizontal: 10,
            paddingVertical: 4,
            borderRadius: 999,
        },
        statusPillText: {
            fontFamily: 'Allo-Bold',
            fontSize: 11.5,
        },
        whyTogglePill: {
            flexDirection: 'row',
            alignItems: 'center',
            gap: 5,
            paddingHorizontal: 11,
            paddingVertical: 5,
            borderRadius: 999,
            backgroundColor: T.surfaceSubtle,
        },
        whyTogglePillActive: {
            backgroundColor: T.accentSubtle,
            borderWidth: 1,
            borderColor: T.accentBorder,
        },
        whyToggleText: {
            fontFamily: 'Allo-Bold',
            fontSize: 11.5,
            color: T.textSecondary,
        },
        whyToggleTextActive: {
            color: T.accentInk,
        },
        questionStemWrap: {
            width: '100%',
        },
        theoryAnswerBox: {
            backgroundColor: T.surfaceSubtle,
            borderRadius: 16,
            borderCurve: 'continuous',
            padding: 14,
            gap: 6,
            borderWidth: 1,
            borderColor: T.borderLight,
        },
        theoryAnswerLabel: {
            fontFamily: 'Allo-Bold',
            fontSize: 10.5,
            letterSpacing: 0.9,
            color: T.textMuted,
        },
        optionsList: {
            gap: 8,
        },
        optionRow: {
            flexDirection: 'row',
            alignItems: 'center',
            paddingHorizontal: 12,
            paddingVertical: 11,
            borderRadius: 15,
            borderCurve: 'continuous',
            borderWidth: 1.2,
            gap: 10,
        },
        optionLetterBadge: {
            width: 28,
            height: 28,
            borderRadius: 9,
            borderCurve: 'continuous',
            alignItems: 'center',
            justifyContent: 'center',
        },
        optionLetterText: {
            fontFamily: 'Allo-Bold',
            fontSize: 12.5,
        },
        optionContentCol: {
            flex: 1,
        },
        optionTagCorrect: {
            flexDirection: 'row',
            alignItems: 'center',
            gap: 3,
            paddingHorizontal: 8,
            paddingVertical: 3.5,
            borderRadius: 999,
            backgroundColor: T.success,
        },
        optionTagWrong: {
            paddingHorizontal: 8,
            paddingVertical: 3.5,
            borderRadius: 999,
            backgroundColor: T.destructive,
        },
        optionTagTextLight: {
            fontFamily: 'Allo-Bold',
            fontSize: 9.5,
            letterSpacing: 0.4,
            color: '#FFFFFF',
        },
        explanationBox: {
            backgroundColor: T.accentSubtle,
            borderRadius: 18,
            borderCurve: 'continuous',
            padding: 14,
            borderWidth: 1,
            borderColor: T.accentBorder,
            gap: 6,
        },
        explanationHeader: {
            flexDirection: 'row',
            alignItems: 'center',
            gap: 6,
        },
        explanationLabel: {
            fontFamily: 'Allo-Bold',
            fontSize: 10.5,
            letterSpacing: 0.8,
            color: T.accentInk,
        },
        bottomBlurBackdrop: {
            position: 'absolute',
            bottom: 0,
            left: 0,
            right: 0,
            overflow: 'hidden',
        },
        blurLayerFull: {
            position: 'absolute',
            left: 0,
            right: 0,
            bottom: 0,
            height: '100%',
        },
        blurLayerMid: {
            position: 'absolute',
            left: 0,
            right: 0,
            bottom: 0,
            height: '76%',
        },
        blurLayerBase: {
            position: 'absolute',
            left: 0,
            right: 0,
            bottom: 0,
            height: '54%',
        },
        bottomDock: {
            position: 'absolute',
            bottom: 0,
            left: 0,
            right: 0,
            paddingTop: 12,
            paddingHorizontal: 20,
        },
        dualDockRow: {
            flexDirection: 'row',
            gap: 12,
        },
        dockFlex: {
            flex: 1,
        },
        capsulePrimaryBase: {
            backgroundColor: T.primarySolid,
            borderRadius: 28,
            borderCurve: 'continuous',
            paddingBottom: 4,
            shadowColor: T.isDark ? '#000000' : '#101B54',
            shadowOffset: { width: 0, height: 8 },
            shadowOpacity: T.isDark ? 0.42 : 0.18,
            shadowRadius: 14,
            elevation: 6,
        },
        capsulePrimaryFace: {
            flexDirection: 'row',
            alignItems: 'center',
            justifyContent: 'center',
            gap: 8,
            height: 50,
            paddingHorizontal: 18,
            borderRadius: 26,
            borderCurve: 'continuous',
            backgroundColor: '#FFD500',
            borderWidth: 2,
            borderColor: T.primarySolid,
        },
        capsulePrimaryLabel: {
            fontFamily: 'Allo-Bold',
            fontSize: 15.5,
            lineHeight: 20,
            color: T.goldCtaText,
        },
        capsuleSecondaryBase: {
            backgroundColor: T.primarySolid,
            borderRadius: 28,
            borderCurve: 'continuous',
            paddingBottom: 4,
            shadowColor: T.isDark ? '#000000' : '#101B54',
            shadowOffset: { width: 0, height: 8 },
            shadowOpacity: T.isDark ? 0.36 : 0.14,
            shadowRadius: 14,
            elevation: 5,
        },
        capsuleSecondaryFace: {
            flexDirection: 'row',
            alignItems: 'center',
            justifyContent: 'center',
            gap: 8,
            height: 50,
            paddingHorizontal: 18,
            borderRadius: 26,
            borderCurve: 'continuous',
            backgroundColor: T.card,
            borderWidth: 2,
            borderColor: T.primarySolid,
        },
        capsuleSecondaryLabel: {
            fontFamily: 'Allo-Bold',
            fontSize: 15.5,
            lineHeight: 20,
            color: T.ink,
        },
        capsuleFacePressed: {
            transform: [{ translateY: 3 }],
        },
    });
