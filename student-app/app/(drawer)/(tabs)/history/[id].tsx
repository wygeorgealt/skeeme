import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
    ActivityIndicator,
    Alert,
    Platform,
    Pressable,
    ScrollView,
    StyleSheet,
    TouchableOpacity,
    View,
} from 'react-native';
import Animated, { FadeInDown, ZoomIn } from 'react-native-reanimated';
import { useLocalSearchParams, router } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';
import { useQuery } from '@tanstack/react-query';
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
import WandIcon from '@/assets/icons/streamline-stickies-duo/Wand--Streamline-Stickies.svg';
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

function HistoryQuestionCard({
    q,
    index,
    T,
    styles,
}: {
    q: QuizQuestionItem;
    index: number;
    T: DashboardTheme;
    styles: ReturnType<typeof createStyles>;
}) {
    const isTheory = q.type === 'essay' || q.type === 'theory';
    const [showExplanation, setShowExplanation] = useState(!q.is_correct);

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
        <View style={styles.questionCard}>
            {/* Header Row */}
            <View style={styles.questionHeaderRow}>
                <View style={styles.questionHeaderLeft}>
                    <View style={styles.qIndexBadge}>
                        <Text style={styles.qIndexText}>Q{index + 1}</Text>
                    </View>

                    <View style={[styles.statusPill, { backgroundColor: statusBg }]}>
                        {q.is_correct ? (
                            <ValidationIcon width={14} height={14} />
                        ) : (
                            <CancelIcon width={14} height={14} />
                        )}
                        <Text style={[styles.statusPillText, { color: statusColor }]}>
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
                            {showExplanation ? 'Hide' : 'Why'}
                        </Text>
                    </Pressable>
                ) : null}
            </View>

            {/* Question Stem */}
            <MathText
                content={q.question}
                color={T.ink}
                fontSize={15.5}
                fontWeight="700"
                containerStyle={{ width: '100%' }}
            />

            {/* Options / Theory Answer */}
            {isTheory ? (
                <View style={styles.theoryAnswerBox}>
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
                                    <View style={styles.optionIconDotCorrect}>
                                        <Check size={12} color="#FFFFFF" strokeWidth={3} />
                                    </View>
                                ) : null}
                            </View>
                        );
                    })}
                </View>
            )}

            {/* Explanation Box */}
            {q.explanation && showExplanation ? (
                <View style={styles.explanationBox}>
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

    const [isSharing, setIsSharing] = useState(false);
    const [isExporting, setIsExporting] = useState(false);
    const [reviewFilter, setReviewFilter] = useState<'all' | 'missed' | 'correct'>('all');
    const [cachedSession, setCachedSession] = useState<QuizSessionDetail | null>(null);
    const [retakePressed, setRetakePressed] = useState(false);

    const viewShotRef = useRef<View>(null);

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
                    <SkeletonLoader width={160} height={160} borderRadius={80} style={{ marginBottom: 24 }} />
                    {[1, 2, 3].map((i) => (
                        <SkeletonLoader
                            key={i}
                            width="100%"
                            height={104}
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

    const isHighScore = scorePct >= 75;
    const isMidScore = scorePct >= 50 && scorePct < 75;
    const mascotAnimation = isHighScore
        ? 'celebrates'
        : isMidScore
          ? 'encourages'
          : 'error';

    const allQuestions = (session.questions ?? []).map((q, index) => ({ q, index }));
    const filteredQuestions = allQuestions.filter(({ q }) => {
        if (reviewFilter === 'missed') return !q.is_correct;
        if (reviewFilter === 'correct') return q.is_correct;
        return true;
    });

    const filterTabs: Array<{
        key: 'all' | 'missed' | 'correct';
        label: string;
    }> = [
        { key: 'all', label: `All (${totalQ})` },
        { key: 'missed', label: `Missed (${missedQ})` },
        { key: 'correct', label: `Correct (${correctQ})` },
    ];

    const bottomFadeColors: readonly [string, string, string] = T.isDark
        ? ['rgba(0, 0, 0, 0)', 'rgba(0, 0, 0, 0.78)', '#000000']
        : ['rgba(247, 249, 252, 0)', 'rgba(247, 249, 252, 0.84)', '#F7F9FC'];

    return (
        <View style={[styles.root, { backgroundColor: T.surface }]}>
            <StatusBar style={T.statusBarStyle} />

            <ShareCard
                type="quiz"
                data={{ topic: cleanTopic, score_percentage: scorePct }}
                viewShotRef={viewShotRef}
            />

            {/* Minimal Top Bar */}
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
                style={styles.scroll}
                contentContainerStyle={[
                    styles.scrollContent,
                    { paddingBottom: Math.max(insets.bottom, 16) + 104 },
                ]}
                showsVerticalScrollIndicator={false}
            >
                {/* 1. Centralized Mascot Stage (No card box, no percentage clutter) */}
                <Animated.View
                    entering={ZoomIn.springify().damping(15).stiffness(170)}
                    style={styles.mascotCenterStage}
                >
                    <AnimatedMascot
                        size={208}
                        animation={mascotAnimation}
                        stopAfterMs={mascotAnimation === 'error' ? 4800 : undefined}
                        playbackKey={`report-${session.id}-${scorePct}`}
                    />
                </Animated.View>

                {/* 2. 3-Column Bento Strip */}
                <Animated.View
                    entering={FadeInDown.delay(60).springify().damping(16).stiffness(180)}
                >
                    <View style={styles.bentoRow}>
                        <View style={styles.bentoTile}>
                            <ValidationIcon width={24} height={24} />
                            <Text style={styles.bentoValue}>
                                {correctQ}
                                <Text style={styles.bentoValueDenom}>/{totalQ}</Text>
                            </Text>
                            <Text style={styles.bentoLabel}>Correct</Text>
                        </View>

                        <View style={styles.bentoTile}>
                            <CancelIcon width={24} height={24} />
                            <Text style={styles.bentoValue}>{missedQ}</Text>
                            <Text style={styles.bentoLabel}>Missed</Text>
                        </View>

                        <View style={styles.bentoTile}>
                            <EducationDegreeIcon width={24} height={24} />
                            <Text numberOfLines={1} style={styles.bentoValueCap}>
                                {session.difficulty || 'Medium'}
                            </Text>
                            <Text style={styles.bentoLabel}>Difficulty</Text>
                        </View>
                    </View>
                </Animated.View>

                {/* 3. Single-Row Segmented Filter Track */}
                <Animated.View
                    entering={FadeInDown.delay(110).springify().damping(16).stiffness(180)}
                >
                    <View style={styles.segmentedTrack}>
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
                                        styles.segmentedTab,
                                        active && styles.segmentedTabActive,
                                    ]}
                                >
                                    <Text
                                        numberOfLines={1}
                                        style={[
                                            styles.segmentedTabLabel,
                                            active && styles.segmentedTabLabelActive,
                                        ]}
                                    >
                                        {tab.label}
                                    </Text>
                                </Pressable>
                            );
                        })}
                    </View>
                </Animated.View>

                {/* 4. Question Cards */}
                {filteredQuestions.map(({ q, index }) => (
                    <HistoryQuestionCard
                        key={q.id || index}
                        q={q}
                        index={index}
                        T={T}
                        styles={styles}
                    />
                ))}
            </ScrollView>

            {/* Soft Bottom Fade + Centered 3D Tactile Retake Capsule (matches Reminders) */}
            <LinearGradient
                pointerEvents="none"
                colors={bottomFadeColors}
                locations={[0, 0.55, 1]}
                style={[
                    styles.bottomFade,
                    { height: Math.max(insets.bottom, 12) + 86 },
                ]}
            />
            <View
                pointerEvents="box-none"
                style={[
                    styles.floatingPositioner,
                    { bottom: Math.max(insets.bottom, 12) + 10 },
                ]}
            >
                <Pressable
                    accessibilityRole="button"
                    accessibilityLabel="Retake quiz"
                    onPressIn={() => setRetakePressed(true)}
                    onPressOut={() => setRetakePressed(false)}
                    onPress={() => {
                        void haptics.selectionAsync();
                        router.push({
                            pathname: '/(drawer)/generate',
                            params: { topic: session.topic },
                        });
                    }}
                >
                    <View style={styles.capsuleBase}>
                        <View
                            style={[
                                styles.capsuleFace,
                                retakePressed && styles.capsuleFacePressed,
                            ]}
                        >
                            <RecycleIcon width={20} height={20} />
                            <Text style={styles.capsuleLabel}>Retake Quiz</Text>
                        </View>
                    </View>
                </Pressable>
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
            paddingBottom: 8,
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
        },
        mascotCenterStage: {
            alignItems: 'center',
            justifyContent: 'center',
            paddingVertical: 8,
            marginBottom: 8,
        },
        bentoRow: {
            flexDirection: 'row',
            gap: 10,
            marginBottom: 16,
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
        segmentedTrack: {
            flexDirection: 'row',
            backgroundColor: T.surfaceSubtle,
            borderRadius: 16,
            borderCurve: 'continuous',
            padding: 4,
            marginBottom: 16,
        },
        segmentedTab: {
            flex: 1,
            height: 38,
            borderRadius: 12,
            borderCurve: 'continuous',
            alignItems: 'center',
            justifyContent: 'center',
            paddingHorizontal: 8,
        },
        segmentedTabActive: {
            backgroundColor: T.card,
            ...T.cardShadow,
        },
        segmentedTabLabel: {
            fontFamily: 'Allo-Bold',
            fontSize: 13,
            color: T.textSecondary,
        },
        segmentedTabLabelActive: {
            color: T.primary,
        },
        questionCard: {
            backgroundColor: T.card,
            borderRadius: 24,
            borderCurve: 'continuous',
            padding: 18,
            borderWidth: 1,
            borderColor: T.borderLight,
            marginBottom: 14,
            gap: 12,
            ...T.cardShadow,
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
        theoryAnswerBox: {
            backgroundColor: T.surfaceSubtle,
            borderRadius: 16,
            borderCurve: 'continuous',
            padding: 14,
            borderWidth: 1,
            borderColor: T.borderLight,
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
        optionIconDotCorrect: {
            width: 20,
            height: 20,
            borderRadius: 10,
            backgroundColor: T.success,
            alignItems: 'center',
            justifyContent: 'center',
        },
        explanationBox: {
            backgroundColor: T.accentSubtle,
            borderRadius: 18,
            borderCurve: 'continuous',
            padding: 14,
            borderWidth: 1,
            borderColor: T.accentBorder,
        },
        bottomFade: {
            position: 'absolute',
            left: 0,
            right: 0,
            bottom: 0,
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
        capsuleLabel: {
            fontFamily: 'Allo-Bold',
            fontSize: 15.5,
            lineHeight: 20,
            color: T.goldCtaText,
        },
    });
