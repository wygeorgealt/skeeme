import { useCallback, useMemo, useState } from 'react';
import { RefreshControl, ScrollView, StyleSheet, TextInput, TouchableOpacity, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';
import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { Text } from '@/components/ui/Text';
import { Search, BookOpen, Layers, CheckCircle2, FileText, ArrowRight, Lock } from 'lucide-react-native';
import {
    useDashboardTheme,
    type DashboardTheme,
} from '@/components/dashboard/dashboardTokens';
import { useTabBarScroll } from '@/components/ui/TabBarScrollContext';
import { useAuthStore } from '@/store/authStore';
import { api } from '@/lib/api';
import { getStoredNotes } from '@/lib/notesService';
import { getStoredSummaries } from '@/lib/summaryService';
import { getSavedDecks, getSavedQuizzes } from '@/lib/offlineSaved';
import { formatTopicTitle } from '@/lib/formatTopicTitle';

type FilterType = 'all' | 'notes' | 'summaries' | 'flashcards' | 'quizzes';

const FREE_RECENT_HISTORY_LIMIT = 5;

function isFilterType(value: unknown): value is FilterType {
    return value === 'all' || value === 'notes' || value === 'summaries' ||
        value === 'flashcards' || value === 'quizzes';
}

interface LibraryItem {
    id: string;
    title: string;
    type: 'notes' | 'summaries' | 'flashcards' | 'quizzes';
    typeLabel: string;
    metadata: string;
    date: string;
    timestamp: number;
    route: string;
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

function formatRelativeDate(epochMs: number): string {
    if (!epochMs || !Number.isFinite(epochMs)) return 'Recently';
    const diffMs = Date.now() - epochMs;
    const dayMs = 1000 * 60 * 60 * 24;
    if (diffMs < dayMs) return 'Today';
    if (diffMs < dayMs * 2) return 'Yesterday';
    const days = Math.floor(diffMs / dayMs);
    if (days < 7) return `${days} days ago`;
    return new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric' }).format(
        new Date(epochMs),
    );
}

export default function LibraryScreen() {
    const T = useDashboardTheme();
    const styles = useMemo(() => createStyles(T), [T]);
    const insets = useSafeAreaInsets();
    const router = useRouter();
    const token = useAuthStore((s) => s.token);
    const user = useAuthStore((s) => s.user);
    const isGuest = useAuthStore((s) => s.isGuest);
    const isPro =
        !isGuest &&
        (user?.plan_name === 'pro' ||
            user?.plan_name === 'max' ||
            user?.is_premium === true);
    const { filter } = useLocalSearchParams<{ filter?: string }>();
    const [selectedFilter, setSelectedFilter] = useState<FilterType>('all');
    const activeFilter = isFilterType(filter) ? filter : selectedFilter;
    const [searchQuery, setSearchQuery] = useState('');
    const [items, setItems] = useState<LibraryItem[]>([]);
    const [refreshing, setRefreshing] = useState(false);
    const handleScroll = useTabBarScroll('library');

    const loadLibrary = useCallback(async () => {
        const collected: LibraryItem[] = [];

        try {
            const notes = await getStoredNotes();
            for (const n of notes) {
                const ts = parseTimestamp(n.updatedAt || n.createdAt) || Date.now();
                const words = n.body?.trim() ? n.body.trim().split(/\s+/).length : 0;
                collected.push({
                    id: `note-${n.id}`,
                    title: formatTopicTitle(n.title || 'Untitled note'),
                    type: 'notes',
                    typeLabel: 'Notes',
                    metadata: words > 0 ? `${words} words` : 'Study note',
                    date: formatRelativeDate(ts),
                    timestamp: ts,
                    route: `/(drawer)/notes/${n.id}`,
                });
            }
        } catch {
            // Ignore local note load failure
        }

        try {
            const summaries = await getStoredSummaries();
            for (const s of summaries) {
                const ts = s.createdAt || Date.now();
                const pts = Array.isArray(s.keyPoints) ? s.keyPoints.length : 0;
                collected.push({
                    id: `summary-${s.id}`,
                    title: formatTopicTitle(s.title || 'Study summary'),
                    type: 'summaries',
                    typeLabel: 'Summary',
                    metadata: pts > 0 ? `${pts} key points` : 'Study summary',
                    date: formatRelativeDate(ts),
                    timestamp: ts,
                    route: `/(drawer)/summary?summaryId=${encodeURIComponent(s.id)}`,
                });
            }
        } catch {
            // Ignore local summary load failure
        }

        try {
            const savedQuizzes = await getSavedQuizzes();
            for (const q of savedQuizzes) {
                const ts = Date.parse(q.saved_at) || Date.now();
                const qCount = Array.isArray(q.questions) ? q.questions.length : 0;
                const pct =
                    typeof q.percentage === 'number'
                        ? `${Math.round(q.percentage)}% score`
                        : 'Practice quiz';
                collected.push({
                    id: `quiz-local-${q.id}`,
                    title: formatTopicTitle(q.topic || 'Practice quiz'),
                    type: 'quizzes',
                    typeLabel: 'Quiz',
                    metadata: qCount > 0 ? `${pct} · ${qCount} questions` : pct,
                    date: formatRelativeDate(ts),
                    timestamp: ts,
                    route: `/(drawer)/(tabs)/history/saved/quiz/${q.id}`,
                });
            }
        } catch {
            // Ignore local quiz load failure
        }

        try {
            const savedDecks = await getSavedDecks();
            for (const d of savedDecks) {
                const ts = Date.parse(d.saved_at) || Date.now();
                const cCount = Array.isArray(d.cards) ? d.cards.length : 0;
                collected.push({
                    id: `deck-local-${d.id}`,
                    title: formatTopicTitle(d.title || 'Flashcard deck'),
                    type: 'flashcards',
                    typeLabel: 'Flashcards',
                    metadata: cCount > 0 ? `${cCount} cards` : 'Flashcard deck',
                    date: formatRelativeDate(ts),
                    timestamp: ts,
                    route: `/(drawer)/(tabs)/history/saved/flashcards/${d.id}`,
                });
            }
        } catch {
            // Ignore local deck load failure
        }

        if (token) {
            const [quizRes, deckRes] = await Promise.all([
                api.get('quizzes/history', { skipGlobalError: true } as any).catch(() => null),
                api.get('flashcards/decks', { skipGlobalError: true } as any).catch(() => null),
            ]);

            const remoteQuizzes = Array.isArray(quizRes?.data)
                ? quizRes.data
                : quizRes?.data?.data ?? [];
            for (const rq of remoteQuizzes) {
                const idStr = String(rq.id);
                if (collected.some((item) => item.id === `quiz-local-${idStr}`)) continue;
                const ts = parseTimestamp(rq.created_at) || Date.now();
                const pct =
                    typeof rq.score_percentage === 'number'
                        ? `${Math.round(rq.score_percentage)}% score`
                        : 'Quiz';
                const qCount = rq.total_questions ?? 0;
                collected.push({
                    id: `quiz-remote-${idStr}`,
                    title: formatTopicTitle(rq.topic || 'Quiz session'),
                    type: 'quizzes',
                    typeLabel: 'Quiz',
                    metadata: qCount > 0 ? `${pct} · ${qCount} questions` : pct,
                    date: formatRelativeDate(ts),
                    timestamp: ts,
                    route: `/(drawer)/(tabs)/history/${idStr}`,
                });
            }

            const remoteDecks = Array.isArray(deckRes?.data)
                ? deckRes.data
                : deckRes?.data?.data ?? [];
            for (const rd of remoteDecks) {
                const idStr = String(rd.id);
                if (collected.some((item) => item.id === `deck-local-${idStr}`)) continue;
                const ts = parseTimestamp(rd.created_at) || Date.now();
                const count = rd.flashcards_count ?? rd.cards?.length ?? 0;
                collected.push({
                    id: `deck-remote-${idStr}`,
                    title: formatTopicTitle(rd.title || 'Flashcard deck'),
                    type: 'flashcards',
                    typeLabel: 'Flashcards',
                    metadata: count > 0 ? `${count} cards` : 'Flashcard deck',
                    date: formatRelativeDate(ts),
                    timestamp: ts,
                    route: `/(drawer)/flashcards/${idStr}`,
                });
            }
        }

        collected.sort((a, b) => b.timestamp - a.timestamp);
        setItems(collected);
    }, [token]);

    useFocusEffect(
        useCallback(() => {
            void loadLibrary();
        }, [loadLibrary]),
    );

    const onRefresh = useCallback(async () => {
        setRefreshing(true);
        await loadLibrary();
        setRefreshing(false);
    }, [loadLibrary]);

    const filters: { id: FilterType; label: string }[] = [
        { id: 'all', label: 'All' },
        { id: 'notes', label: 'Notes' },
        { id: 'summaries', label: 'Summaries' },
        { id: 'flashcards', label: 'Flashcards' },
        { id: 'quizzes', label: 'Quizzes' },
    ];

    const filteredItems = useMemo(() => {
        const q = searchQuery.trim().toLowerCase();
        return items.filter((item) => {
            const matchesFilter = activeFilter === 'all' || item.type === activeFilter;
            const matchesSearch =
                !q ||
                item.title.toLowerCase().includes(q) ||
                item.metadata.toLowerCase().includes(q);
            return matchesFilter && matchesSearch;
        });
    }, [items, activeFilter, searchQuery]);

    // Free users can always revisit their notes and their 5 most recent AI study items;
    // older AI study history (summaries, quizzes, flashcards) unlocks with Pro.
    const unlockedHistoryIds = useMemo(() => {
        const set = new Set<string>();
        let count = 0;
        for (const item of items) {
            if (item.type === 'notes') continue;
            if (count < FREE_RECENT_HISTORY_LIMIT) {
                set.add(item.id);
                count += 1;
            }
        }
        return set;
    }, [items]);

    const getTypeIcon = (type: LibraryItem['type']) => {
        switch (type) {
            case 'notes':
                return <FileText size={18} color={T.primary} strokeWidth={2.2} />;
            case 'summaries':
                return (
                    <BookOpen
                        size={18}
                        color={T.isDark ? '#4ADE80' : '#15803D'}
                        strokeWidth={2.2}
                    />
                );
            case 'flashcards':
                return (
                    <Layers
                        size={18}
                        color={T.isDark ? '#E879F9' : '#A21CAF'}
                        strokeWidth={2.2}
                    />
                );
            case 'quizzes':
                return (
                    <CheckCircle2
                        size={18}
                        color={T.isDark ? '#FBBF24' : '#B45309'}
                        strokeWidth={2.2}
                    />
                );
        }
    };

    return (
        <View style={[styles.root, { backgroundColor: T.surface }]}>
            <StatusBar style={T.statusBarStyle} />

            <View style={[styles.header, { paddingTop: Math.max(insets.top, 16) + 8 }]}>
                <Text style={styles.headerTitle}>Library</Text>
                <Text style={styles.headerSubtitle}>
                    All your notes, uploads, summaries, and quizzes in one place.
                </Text>

                {/* Search Bar */}
                <View style={styles.searchBar}>
                    <Search size={18} color={T.textSecondary} />
                    <TextInput
                        style={styles.searchInput}
                        placeholder="Search your library..."
                        placeholderTextColor={T.textMuted}
                        value={searchQuery}
                        onChangeText={setSearchQuery}
                    />
                </View>

                {/* Filter Pills */}
                <ScrollView
                    horizontal
                    showsHorizontalScrollIndicator={false}
                    contentContainerStyle={styles.filterList}
                >
                    {filters.map((f) => {
                        const isActive = activeFilter === f.id;
                        return (
                            <TouchableOpacity
                                key={f.id}
                                activeOpacity={0.75}
                                onPress={() => {
                                    setSelectedFilter(f.id);
                                    if (isFilterType(filter)) router.setParams({ filter: '' });
                                }}
                                style={[styles.filterPill, isActive && styles.filterPillActive]}
                            >
                                <Text
                                    style={[
                                        styles.filterPillText,
                                        isActive && styles.filterPillTextActive,
                                    ]}
                                >
                                    {f.label}
                                </Text>
                            </TouchableOpacity>
                        );
                    })}
                </ScrollView>
            </View>

            {/* Content List */}
            <ScrollView
                contentContainerStyle={[
                    styles.contentList,
                    { paddingBottom: Math.max(insets.bottom + 100, 120) },
                ]}
                showsVerticalScrollIndicator={false}
                onScroll={handleScroll}
                scrollEventThrottle={16}
                refreshControl={
                    <RefreshControl
                        refreshing={refreshing}
                        onRefresh={onRefresh}
                        tintColor={T.primary}
                    />
                }
            >
                {filteredItems.length === 0 ? (
                    <View style={styles.emptyWrap}>
                        <Text style={styles.emptyTitle}>Nothing here yet</Text>
                        <Text style={styles.emptySubtitle}>
                            {searchQuery.trim()
                                ? 'Try a different search term or filter.'
                                : 'Tap + to create notes, summaries, quizzes, or flashcard decks.'}
                        </Text>
                    </View>
                ) : (
                    filteredItems.map((item) => {
                        const isLocked =
                            !isPro &&
                            item.type !== 'notes' &&
                            !unlockedHistoryIds.has(item.id);

                        return (
                            <TouchableOpacity
                                key={item.id}
                                activeOpacity={0.8}
                                onPress={() => {
                                    if (isLocked) {
                                        if (isGuest) {
                                            router.push(
                                                '/(onboarding)/save-study-plan?reason=upgrade' as any,
                                            );
                                        } else {
                                            router.push({
                                                pathname: '/paywall' as any,
                                                params: {
                                                    placement: 'feature_gate_trigger',
                                                    feature: 'history',
                                                },
                                            });
                                        }
                                        return;
                                    }
                                    router.push(item.route as any);
                                }}
                                style={[styles.card, isLocked && styles.cardLocked]}
                            >
                                <View style={styles.cardHeader}>
                                    <View style={styles.iconCircle}>{getTypeIcon(item.type)}</View>
                                    <View style={styles.tagWrap}>
                                        <Text style={styles.tagText}>{item.typeLabel}</Text>
                                    </View>
                                    <Text style={styles.dateText}>{item.date}</Text>
                                </View>

                                <Text style={styles.itemTitle}>{item.title}</Text>
                                <Text style={styles.itemMeta}>{item.metadata}</Text>

                                <View style={styles.cardFooter}>
                                    {isLocked ? (
                                        <>
                                            <Lock size={13} color={T.primary} strokeWidth={2.5} />
                                            <Text style={styles.openText}>Pro</Text>
                                        </>
                                    ) : (
                                        <>
                                            <Text style={styles.openText}>Open</Text>
                                            <ArrowRight
                                                size={14}
                                                color={T.primary}
                                                strokeWidth={2.5}
                                            />
                                        </>
                                    )}
                                </View>
                            </TouchableOpacity>
                        );
                    })
                )}
            </ScrollView>
        </View>
    );
}

const createStyles = (T: DashboardTheme) =>
    StyleSheet.create({
        root: {
            flex: 1,
        },
        header: {
            backgroundColor: T.card,
            paddingHorizontal: 20,
            paddingBottom: 14,
            borderBottomWidth: 1,
            borderBottomColor: T.borderLight,
        },
        headerTitle: {
            fontFamily: 'Allo-Bold',
            fontSize: 26,
            color: T.text,
            letterSpacing: -0.4,
        },
        headerSubtitle: {
            fontFamily: 'Allo-Regular',
            fontSize: 13.5,
            color: T.textSecondary,
            marginTop: 4,
            marginBottom: 16,
        },
        searchBar: {
            flexDirection: 'row',
            alignItems: 'center',
            backgroundColor: T.surfaceSubtle,
            borderRadius: 12,
            paddingHorizontal: 12,
            height: 42,
            borderWidth: 1,
            borderColor: T.borderLight,
            marginBottom: 14,
            gap: 8,
        },
        searchInput: {
            flex: 1,
            fontFamily: 'Allo-Regular',
            fontSize: 14,
            color: T.text,
            paddingVertical: 0,
        },
        filterList: {
            gap: 8,
        },
        filterPill: {
            paddingHorizontal: 14,
            paddingVertical: 6,
            borderRadius: 20,
            backgroundColor: T.surfaceSubtle,
        },
        filterPillActive: {
            backgroundColor: T.primarySolid,
        },
        filterPillText: {
            fontFamily: 'Allo-Medium',
            fontSize: 13,
            color: T.textSecondary,
        },
        filterPillTextActive: {
            fontFamily: 'Allo-Bold',
            color: '#FFFFFF',
        },
        contentList: {
            padding: 20,
            gap: 12,
        },
        card: {
            backgroundColor: T.card,
            borderRadius: 18,
            padding: 16,
            borderWidth: 1,
            borderColor: T.borderLight,
            ...T.cardShadow,
        },
        cardLocked: {
            opacity: 0.72,
        },
        cardHeader: {
            flexDirection: 'row',
            alignItems: 'center',
            marginBottom: 10,
        },
        iconCircle: {
            width: 30,
            height: 30,
            backgroundColor: 'transparent',
            alignItems: 'center',
            justifyContent: 'center',
            marginRight: 8,
        },
        tagWrap: {
            paddingHorizontal: 8,
            paddingVertical: 2,
            borderRadius: 6,
            backgroundColor: T.surfaceSubtle,
            marginRight: 'auto',
        },
        tagText: {
            fontFamily: 'Allo-Bold',
            fontSize: 11,
            color: T.text,
        },
        dateText: {
            fontFamily: 'Allo-Regular',
            fontSize: 12,
            color: T.textMuted,
        },
        itemTitle: {
            fontFamily: 'Allo-Bold',
            fontSize: 16,
            color: T.text,
            lineHeight: 21,
        },
        itemMeta: {
            fontFamily: 'Allo-Regular',
            fontSize: 13,
            color: T.textSecondary,
            marginTop: 3,
            marginBottom: 12,
        },
        cardFooter: {
            flexDirection: 'row',
            alignItems: 'center',
            gap: 4,
            marginTop: 'auto',
        },
        openText: {
            fontFamily: 'Allo-Bold',
            fontSize: 13,
            color: T.primary,
        },
        emptyWrap: {
            alignItems: 'center',
            justifyContent: 'center',
            paddingVertical: 48,
            paddingHorizontal: 24,
        },
        emptyTitle: {
            fontFamily: 'Allo-Bold',
            fontSize: 17,
            color: T.ink,
            marginBottom: 6,
        },
        emptySubtitle: {
            fontFamily: 'Allo-Medium',
            fontSize: 13.5,
            color: T.textSecondary,
            textAlign: 'center',
            lineHeight: 20,
        },
    });
