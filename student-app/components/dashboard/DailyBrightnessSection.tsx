import { useCallback, useEffect, useMemo, useState, type ComponentType } from 'react';
import { Dimensions, Pressable, StyleSheet, View, useWindowDimensions } from 'react-native';
import Animated from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useFocusEffect, useRouter } from 'expo-router';
import { useQuery } from '@tanstack/react-query';
import { ArrowRight } from 'lucide-react-native';
import PenIcon from '@/assets/icons/streamline-stickies-duo/Pen--Streamline-Stickies.svg';
import EducationDegreeIcon from '@/assets/icons/streamline-stickies-duo/Education-Degree--Streamline-Stickies.svg';
import LibraryResearchIcon from '@/assets/icons/streamline-stickies-duo/Library-Research--Streamline-Stickies.svg';
import DrawerInboxIcon from '@/assets/icons/streamline-stickies-duo/Drawer-Inbox--Streamline-Stickies.svg';
import ValidationIcon from '@/assets/icons/streamline-stickies-duo/Validation-1--Streamline-Stickies.svg';
import { api, apiStandard } from '@/lib/api';
import { DAILY_BRIGHTNESS_QUERY_KEY } from '@/lib/dailyBrightness';
import {
    dashboardMascotMode,
    normalizeDailyBrightnessSnapshot,
    skeemyGlowWhisper,
    type DailyBrightnessCategory,
    type DailyBrightnessSnapshot,
} from '@/lib/dailyBrightnessModel';
import {
    getLocalDateKey,
    getOrSelectDailyGlowTasks,
    type DailyGlowBucket,
    type DailyGlowTask,
} from '@/lib/dailyGlowTasks';
import { isProUser } from '@/lib/plan';
import { getStoredNotes } from '@/lib/notesService';
import { getStoredSummaries } from '@/lib/summaryService';
import { getSavedDecks, getSavedQuizzes } from '@/lib/offlineSaved';
import { formatTopicTitle } from '@/lib/formatTopicTitle';
import StudyGlowMascot from '@/components/StudyGlowMascot';
import { Text } from '@/components/ui/Text';
import { useAuthStore } from '@/store/authStore';
import { useCreateHintStore } from '@/store/createHintStore';
import { haptics } from '@/lib/haptics';
import { useDashboardTheme, type DashboardTheme } from './dashboardTokens';

const ACTIVITY_META: Record<
    DailyGlowBucket,
    { label: string; icon: ComponentType<{ width?: number; height?: number }> }
> = {
    notes: { label: 'Create a note', icon: PenIcon },
    summaries: { label: 'Generate an AI summary', icon: LibraryResearchIcon },
    quizzes: { label: 'Complete a quiz', icon: EducationDegreeIcon },
    flashcards: { label: 'Review flashcards', icon: DrawerInboxIcon },
};

interface RecentResumeItem {
    title: string;
    subtitle: string;
    category: DailyBrightnessCategory;
    route: string;
    timestamp: number;
}

function parseTimestamp(raw: unknown): number {
    if (!raw) return 0;
    if (typeof raw === 'number') return Number.isFinite(raw) ? raw : 0;
    if (typeof raw === 'string') {
        const parsed = Date.parse(raw);
        return Number.isFinite(parsed) ? parsed : 0;
    }
    if (typeof raw === 'object' && raw !== null) {
        const obj = raw as { Valid?: boolean; Time?: string };
        if (obj.Valid && typeof obj.Time === 'string') {
            const parsed = Date.parse(obj.Time);
            return Number.isFinite(parsed) ? parsed : 0;
        }
    }
    return 0;
}

async function loadLatestResumeItem(token: string | null): Promise<RecentResumeItem | null> {
    const candidates: RecentResumeItem[] = [];

    try {
        const notes = await getStoredNotes();
        if (notes.length > 0) {
            const latest = notes[0];
            candidates.push({
                title: formatTopicTitle(latest.title || 'Study note'),
                subtitle: 'Notes · Recently edited',
                category: 'notes',
                route: `/(drawer)/notes/${latest.id}`,
                timestamp: parseTimestamp(latest.updatedAt || latest.createdAt),
            });
        }
    } catch {
        // Ignore local read failure
    }

    try {
        const summaries = await getStoredSummaries();
        if (summaries.length > 0) {
            const latest = summaries[0];
            const pointsCount = Array.isArray(latest.keyPoints) ? latest.keyPoints.length : 0;
            candidates.push({
                title: formatTopicTitle(latest.title || 'Study summary'),
                subtitle: pointsCount > 0 ? `Summary · ${pointsCount} key points` : 'Summary · Recently saved',
                category: 'summaries',
                route: `/(drawer)/summary?summaryId=${encodeURIComponent(latest.id)}`,
                timestamp: latest.createdAt || 0,
            });
        }
    } catch {
        // Ignore local read failure
    }

    try {
        const decks = await getSavedDecks();
        if (decks.length > 0) {
            const latest = decks[0];
            const cardCount = Array.isArray(latest.cards) ? latest.cards.length : 0;
            candidates.push({
                title: formatTopicTitle(latest.title || 'Flashcard deck'),
                subtitle: cardCount > 0 ? `Flashcards · ${cardCount} cards` : 'Flashcards · Saved deck',
                category: 'flashcards',
                route: `/(drawer)/(tabs)/history/saved/flashcards/${latest.id}`,
                timestamp: Date.parse(latest.saved_at) || 0,
            });
        }
    } catch {
        // Ignore local read failure
    }

    try {
        const quizzes = await getSavedQuizzes();
        if (quizzes.length > 0) {
            const latest = quizzes[0];
            const questionCount = Array.isArray(latest.questions) ? latest.questions.length : 0;
            candidates.push({
                title: formatTopicTitle(latest.topic || 'Practice quiz'),
                subtitle:
                    questionCount > 0
                        ? `Quiz · ${questionCount} questions`
                        : 'Quiz · Saved session',
                category: 'quizzes',
                route: `/(drawer)/(tabs)/history/saved/quiz/${latest.id}`,
                timestamp: Date.parse(latest.saved_at) || 0,
            });
        }
    } catch {
        // Ignore local read failure
    }

    if (token) {
        try {
            const [quizRes, deckRes] = await Promise.all([
                api.get('quizzes/history', { skipGlobalError: true } as any).catch(() => null),
                api.get('flashcards/decks', { skipGlobalError: true } as any).catch(() => null),
            ]);
            const remoteQuizzes = Array.isArray(quizRes?.data)
                ? quizRes.data
                : quizRes?.data?.data ?? [];
            if (remoteQuizzes.length > 0) {
                const rq = remoteQuizzes[0];
                const qCount = rq.total_questions ?? 0;
                candidates.push({
                    title: formatTopicTitle(rq.topic || 'Quiz session'),
                    subtitle: qCount > 0 ? `Quiz · ${qCount} questions` : 'Quiz · Recent session',
                    category: 'quizzes',
                    route: `/(drawer)/(tabs)/history/${rq.id}`,
                    timestamp: parseTimestamp(rq.created_at),
                });
            }
            const remoteDecks = Array.isArray(deckRes?.data)
                ? deckRes.data
                : deckRes?.data?.data ?? [];
            if (remoteDecks.length > 0) {
                const rd = remoteDecks[0];
                const cCount = rd.flashcards_count ?? rd.cards?.length ?? 0;
                candidates.push({
                    title: formatTopicTitle(rd.title || 'Flashcard deck'),
                    subtitle: cCount > 0 ? `Flashcards · ${cCount} cards` : 'Flashcards · Deck',
                    category: 'flashcards',
                    route: `/(drawer)/flashcards/${rd.id}`,
                    timestamp: parseTimestamp(rd.created_at),
                });
            }
        } catch {
            // Keep local candidates if backend is unreachable
        }
    }

    if (candidates.length === 0) return null;
    candidates.sort((a, b) => b.timestamp - a.timestamp);
    return candidates[0];
}

export function DailyBrightnessSection() {
    const T = useDashboardTheme();
    const styles = useMemo(() => createStyles(T), [T]);
    const { width, height } = useWindowDimensions();
    const insets = useSafeAreaInsets();
    const router = useRouter();
    const token = useAuthStore((state) => state.token);
    const user = useAuthStore((state) => state.user);
    const isGuest = useAuthStore((state) => state.isGuest);
    const userName = user?.name;
    const showCreateHint = useCreateHintStore((state) => state.showCreateHint);
    const [resumeItem, setResumeItem] = useState<RecentResumeItem | null>(null);
    const [dailyTasks, setDailyTasks] = useState<DailyGlowTask[]>([]);
    const [localCompletedTaskIds, setLocalCompletedTaskIds] = useState<string[]>([]);

    const { data, refetch } = useQuery({
        queryKey: DAILY_BRIGHTNESS_QUERY_KEY,
        queryFn: async () =>
            normalizeDailyBrightnessSnapshot(
                await apiStandard.get<DailyBrightnessSnapshot>('daily-brightness'),
            ),
        staleTime: 0,
        retry: 1,
        enabled: !!token,
    });

    const loadDailyTasks = useCallback(async () => {
        const userId = user?.id ? String(user.id) : isGuest ? 'guest' : 'anon';
        const dateKey = getLocalDateKey();
        const isPro = isProUser(user, isGuest);
        const [notes, summaries, quizzes, decks] = await Promise.all([
            getStoredNotes().catch(() => []),
            getStoredSummaries().catch(() => []),
            getSavedQuizzes().catch(() => []),
            getSavedDecks().catch(() => []),
        ]);
        const result = await getOrSelectDailyGlowTasks({
            userId,
            dateKey,
            isPro,
            noteCount: notes.length,
            summaryCount: summaries.length,
            quizCount: quizzes.length,
            deckCount: decks.length,
        });
        setDailyTasks(result.tasks);
        setLocalCompletedTaskIds(result.completedTaskIds);
    }, [user, isGuest]);

    const completedTaskIdSet = useMemo(() => {
        const set = new Set<string>(localCompletedTaskIds);
        for (const id of data?.completed_task_ids ?? []) {
            set.add(id);
        }
        return set;
    }, [localCompletedTaskIds, data?.completed_task_ids]);

    const isTaskDone = useCallback(
        (task: DailyGlowTask) => completedTaskIdSet.has(task.id),
        [completedTaskIdSet],
    );

    const orderedTasks = useMemo(() => {
        if (dailyTasks.length === 0) return [];
        const done = dailyTasks.filter((t) => isTaskDone(t));
        const pending = dailyTasks.filter((t) => !isTaskDone(t));
        return [...done, ...pending];
    }, [dailyTasks, isTaskDone]);

    const taskDoneCount = orderedTasks.filter((t) => isTaskDone(t)).length;
    const count = Math.min(
        3,
        orderedTasks.length > 0 ? taskDoneCount : Math.max(0, data?.completed_count ?? 0),
    );
    const firstName = userName ? userName.trim().split(/\s+/)[0] : undefined;
    const whisper = skeemyGlowWhisper(count, firstName);

    const screen = Dimensions.get('screen');
    const viewportWidth = Math.max(width, screen.width);
    const viewportHeight = Math.max(height, screen.height);
    const cardHeight = 368;
    const availableMascotHeight = viewportHeight - insets.top - 48 - 10 - cardHeight - 20;
    const mascotSize = Math.min(
        315,
        Math.max(185, Math.min(viewportWidth * 0.8, availableMascotHeight)),
    );

    const mascotMode = dashboardMascotMode(count) ?? 'idle';
    const [mascotSyncToken, setMascotSyncToken] = useState(0);

    useFocusEffect(
        useCallback(() => {
            setMascotSyncToken((n) => n + 1);
            if (token) void refetch();
            void loadDailyTasks();
            void loadLatestResumeItem(token).then(setResumeItem);
        }, [refetch, token, loadDailyTasks]),
    );

    useEffect(() => {
        if (!data?.next_reset_at) return;
        const remaining = Date.parse(data.next_reset_at) - Date.now();
        const timer = setTimeout(() => {
            void refetch();
            void loadDailyTasks();
        }, Math.max(0, remaining + 300));
        return () => clearTimeout(timer);
    }, [data?.next_reset_at, refetch, loadDailyTasks]);

    const ResumeIcon = resumeItem ? ACTIVITY_META[resumeItem.category].icon : LibraryResearchIcon;

    return (
        <View style={styles.container}>
            <View style={[styles.mascotStage, { height: mascotSize + 20 }]}>
                <StudyGlowMascot
                    size={mascotSize}
                    autoRead={false}
                    mode={mascotMode}
                    syncToken={mascotSyncToken}
                />
            </View>

            <View style={styles.card}>
                {/* 1. Header & Dynamic Skeemy Story Whisper */}
                <View style={styles.cardHeader}>
                    <View style={styles.titleGroup}>
                        <View style={styles.headingGroup}>
                            <Text style={styles.title}>Your Daily Glow</Text>
                            <Text numberOfLines={2} style={styles.whisper}>
                                {whisper}
                            </Text>
                        </View>
                    </View>
                    <View
                        style={styles.countPill}
                        accessibilityLabel={`${count} of 3 activities completed`}
                    >
                        <Text style={styles.count}>{count} / 3</Text>
                    </View>
                </View>

                {/* 3. Paired 1-to-1 Progress Segment + Activity Columns */}
                <View
                    style={styles.activities}
                    accessibilityLabel={`Daily progress ${count} of 3`}
                >
                    {orderedTasks.map((task) => {
                        const meta = ACTIVITY_META[task.bucket];
                        const Icon = meta.icon;
                        const isComplete = isTaskDone(task);
                        return (
                            <Pressable
                                key={task.id}
                                accessibilityRole="button"
                                accessibilityLabel={`${task.label}, ${isComplete ? 'completed' : 'not completed'}`}
                                accessibilityHint="Points to the plus button where you can start this activity"
                                onPress={() => {
                                    void haptics.selectionAsync();
                                    showCreateHint();
                                }}
                                style={styles.activity}
                            >
                                {({ pressed }) => (
                                    <View style={styles.activityColumnInner}>
                                        <View
                                            style={[
                                                styles.progressSegment,
                                                isComplete && styles.progressSegmentCompleteWrap,
                                            ]}
                                        >
                                            <View
                                                style={[
                                                    styles.progressFill,
                                                    isComplete && styles.progressSegmentComplete,
                                                ]}
                                            />
                                        </View>

                                        <Animated.View
                                            style={[
                                                styles.activityIcon,
                                                isComplete && styles.activityIconComplete,
                                                {
                                                    transform: [{ scale: pressed ? 0.92 : 1 }],
                                                    transitionProperty: 'transform',
                                                    transitionDuration: '120ms',
                                                    transitionTimingFunction: 'ease-out',
                                                },
                                            ]}
                                        >
                                            {isComplete ? (
                                                <ValidationIcon width={34} height={34} />
                                            ) : (
                                                <Icon width={34} height={34} />
                                            )}
                                        </Animated.View>
                                        <Text
                                            numberOfLines={2}
                                            style={[
                                                styles.activityLabel,
                                                isComplete && styles.activityLabelComplete,
                                            ]}
                                        >
                                            {task.label}
                                        </Text>
                                    </View>
                                )}
                            </Pressable>
                        );
                    })}
                </View>

                {/* 2. One-Tap "Pick Up Where You Left Off" / Library Continuity Strip */}
                <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={
                        resumeItem
                            ? `Continue ${resumeItem.title}`
                            : 'Open your study library'
                    }
                    onPress={() => {
                        void haptics.selectionAsync();
                        router.push(
                            (resumeItem ? resumeItem.route : '/(drawer)/(tabs)/library') as any,
                        );
                    }}
                    style={styles.resumeStrip}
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
                            <View style={styles.resumeRow}>
                                <View style={styles.resumeIconCircle}>
                                    <ResumeIcon width={26} height={26} />
                                </View>
                                <View style={styles.resumeTextCol}>
                                    <Text numberOfLines={1} style={styles.resumeTitle}>
                                        {resumeItem ? resumeItem.title : 'Your study library'}
                                    </Text>
                                </View>
                                <View style={styles.resumeActionPill}>
                                    <Text style={styles.resumeActionText}>
                                        {resumeItem ? 'Resume' : 'Open'}
                                    </Text>
                                    <ArrowRight size={14} color={T.goldCtaText} strokeWidth={2.6} />
                                </View>
                            </View>
                        </Animated.View>
                    )}
                </Pressable>
            </View>
        </View>
    );
}

const createStyles = (T: DashboardTheme) =>
    StyleSheet.create({
        container: { flex: 1, marginTop: 8 },
        mascotStage: {
            width: '100%',
            alignItems: 'center',
            justifyContent: 'center',
            paddingHorizontal: 20,
        },
        card: {
            flex: 1,
            minHeight: 260,
            paddingHorizontal: 24,
            paddingTop: 24,
            paddingBottom: 112,
            borderTopLeftRadius: T.radii.sheet,
            borderTopRightRadius: T.radii.sheet,
            borderCurve: 'continuous',
            backgroundColor: T.isDark ? '#000000' : T.card,
            borderWidth: 1,
            borderBottomWidth: 0,
            borderColor: T.isDark ? T.borderLight : T.card,
            ...T.cardShadow,
        },
        cardHeader: {
            flexDirection: 'row',
            alignItems: 'flex-start',
            justifyContent: 'space-between',
        },
        titleGroup: {
            flex: 1,
            flexDirection: 'row',
            alignItems: 'center',
            paddingRight: 12,
        },
        headingGroup: {
            flex: 1,
            gap: 4,
        },
        title: {
            fontFamily: 'Allo-Bold',
            fontSize: 20,
            lineHeight: 25,
            color: T.ink,
            letterSpacing: -0.35,
        },
        whisper: {
            fontFamily: 'Allo-Medium',
            fontSize: 13,
            lineHeight: 18,
            color: T.textSecondary,
        },
        countPill: {
            minWidth: 72,
            alignItems: 'center',
            justifyContent: 'center',
            paddingHorizontal: 12,
            paddingVertical: 8,
            borderRadius: T.radii.control,
            borderCurve: 'continuous',
            backgroundColor: T.goldCtaBg,
        },
        count: {
            fontFamily: 'Allo-Bold',
            fontSize: 18,
            lineHeight: 22,
            color: T.goldCtaText,
            fontVariant: ['tabular-nums'],
        },
        activities: {
            flexDirection: 'row',
            gap: 8,
            marginTop: 16,
        },
        activity: {
            flex: 1,
        },
        activityColumnInner: {
            width: '100%',
            alignItems: 'center',
            justifyContent: 'flex-start',
        },
        progressSegment: {
            width: '100%',
            height: 12,
            overflow: 'hidden',
            borderRadius: 6,
            borderCurve: 'continuous',
            backgroundColor: T.borderLight,
            marginBottom: 12,
        },
        progressSegmentCompleteWrap: {
            backgroundColor: T.accentSubtle,
        },
        progressFill: {
            width: '100%',
            height: '100%',
            borderRadius: 6,
            borderCurve: 'continuous',
            backgroundColor: 'transparent',
        },
        progressSegmentComplete: {
            backgroundColor: '#FFC21C',
        },
        activityIcon: {
            position: 'relative',
            width: 56,
            height: 56,
            alignItems: 'center',
            justifyContent: 'center',
            backgroundColor: 'transparent',
            marginBottom: 4,
        },
        activityIconComplete: {
            backgroundColor: 'transparent',
        },
        activityLabel: {
            minHeight: 32,
            paddingHorizontal: 4,
            textAlign: 'center',
            fontFamily: 'Allo-Bold',
            fontSize: 12,
            lineHeight: 16,
            color: T.ink,
        },
        activityLabelComplete: {
            color: T.primary,
        },
        resumeStrip: {
            marginTop: 12,
            paddingHorizontal: 12,
            paddingVertical: 12,
            borderRadius: T.radii.tile,
            borderCurve: 'continuous',
            backgroundColor: T.isDark ? T.card : T.surface,
            borderWidth: 1,
            borderColor: T.borderLight,
        },
        resumeRow: {
            width: '100%',
            flexDirection: 'row',
            alignItems: 'center',
        },
        resumeIconCircle: {
            width: 36,
            height: 36,
            backgroundColor: 'transparent',
            alignItems: 'center',
            justifyContent: 'center',
            marginRight: 12,
        },
        resumeTextCol: {
            flex: 1,
            paddingRight: 8,
        },
        resumeTitle: {
            fontFamily: 'Allo-Bold',
            fontSize: 14,
            lineHeight: 18,
            color: T.ink,
        },
        resumeActionPill: {
            flexDirection: 'row',
            alignItems: 'center',
            gap: 4,
            paddingHorizontal: 12,
            paddingVertical: 8,
            borderRadius: 14,
            borderCurve: 'continuous',
            backgroundColor: T.goldCtaBg,
        },
        resumeActionText: {
            fontFamily: 'Allo-Bold',
            fontSize: 12.5,
            lineHeight: 16,
            color: T.goldCtaText,
        },
    });
