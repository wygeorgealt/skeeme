import { useCallback, useMemo, useState, type ComponentType } from 'react';
import {
    Pressable,
    RefreshControl,
    ScrollView,
    StyleSheet,
    TextInput,
    TouchableOpacity,
    View,
} from 'react-native';
import Animated from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';
import { useFocusEffect, useRouter } from 'expo-router';
import { ArrowLeft, ChevronRight, Search, X } from 'lucide-react-native';
import PenIcon from '@/assets/icons/streamline-stickies-duo/Pen--Streamline-Stickies.svg';
import EducationDegreeIcon from '@/assets/icons/streamline-stickies-duo/Education-Degree--Streamline-Stickies.svg';
import LibraryResearchIcon from '@/assets/icons/streamline-stickies-duo/Library-Research--Streamline-Stickies.svg';
import { AnimatedMascot } from '@/components/AnimatedMascot';
import { Text } from '@/components/ui/Text';
import { useAuthStore } from '@/store/authStore';
import { api } from '@/lib/api';
import { getStoredSummaries } from '@/lib/summaryService';
import { getStoredNotes } from '@/lib/notesService';
import { getSavedDecks, getSavedQuizzes } from '@/lib/offlineSaved';
import { formatTopicTitle } from '@/lib/formatTopicTitle';
import { haptics } from '@/lib/haptics';
import {
    useDashboardTheme,
    type DashboardTheme,
} from '@/components/dashboard/dashboardTokens';
import { useTabBarScroll } from '@/components/ui/TabBarScrollContext';

type ItemCategory = 'notes' | 'quizzes' | 'flashcards';

interface StudyHistoryItem {
    id: string;
    category: ItemCategory;
    title: string;
    metaDetail: string;
    dateLabel: string;
    timestamp: number;
    route: string;
}

function parseApiTimestamp(raw: unknown): number {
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

const CATEGORY_TILES: Array<{
    id: ItemCategory;
    label: string;
    icon: ComponentType<{ width?: number; height?: number }>;
}> = [
    { id: 'notes', label: 'Notes', icon: PenIcon },
    { id: 'quizzes', label: 'Quizzes', icon: EducationDegreeIcon },
    { id: 'flashcards', label: 'Flashcards', icon: LibraryResearchIcon },
];

const CATEGORY_ICONS: Record<
    ItemCategory,
    ComponentType<{ width?: number; height?: number }>
> = {
    notes: PenIcon,
    quizzes: EducationDegreeIcon,
    flashcards: LibraryResearchIcon,
};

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

export default function StudyHistoryDashboard() {
    const T = useDashboardTheme();
    const styles = useMemo(() => createStyles(T), [T]);
    const insets = useSafeAreaInsets();
    const router = useRouter();
    const token = useAuthStore((s) => s.token);
    const handleScroll = useTabBarScroll('profile');

    const [activeCategory, setActiveCategory] = useState<ItemCategory | null>(null);
    const [searchVisible, setSearchVisible] = useState(false);
    const [searchQuery, setSearchQuery] = useState('');
    const [refreshing, setRefreshing] = useState(false);
    const [liveItems, setLiveItems] = useState<StudyHistoryItem[]>([]);

    const loadHistory = useCallback(async () => {
        const collected: StudyHistoryItem[] = [];

        try {
            const notes = await getStoredNotes();
            for (const n of notes) {
                const ts = parseApiTimestamp(n.updatedAt || n.createdAt) || Date.now();
                const words = n.body?.trim() ? n.body.trim().split(/\s+/).length : 0;
                collected.push({
                    id: `written-note-${n.id}`,
                    category: 'notes',
                    title: formatTopicTitle(n.title || 'Untitled note'),
                    metaDetail: words > 0 ? `${words} words` : 'Study note',
                    dateLabel: formatRelativeDate(ts),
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
                    id: `note-${s.id}`,
                    category: 'notes',
                    title: formatTopicTitle(s.title || 'Study summary'),
                    metaDetail: pts > 0 ? `${pts} key points` : 'Study summary',
                    dateLabel: formatRelativeDate(ts),
                    timestamp: ts,
                    route: '/(drawer)/summary',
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
                        : 'Quiz';
                collected.push({
                    id: `quiz-local-${q.id}`,
                    category: 'quizzes',
                    title: formatTopicTitle(q.topic || 'Practice quiz'),
                    metaDetail:
                        qCount > 0 ? `${pct} · ${qCount} questions` : pct,
                    dateLabel: formatRelativeDate(ts),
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
                    category: 'flashcards',
                    title: formatTopicTitle(d.title || 'Flashcard deck'),
                    metaDetail:
                        cCount > 0 ? `${cCount} cards` : 'Flashcard deck',
                    dateLabel: formatRelativeDate(ts),
                    timestamp: ts,
                    route: `/(drawer)/(tabs)/history/saved/flashcards/${d.id}`,
                });
            }
        } catch {
            // Ignore local deck load failure
        }

        if (token) {
            try {
                const quizRes = await api.get('quizzes/history');
                const remoteQuizzes = Array.isArray(quizRes.data)
                    ? quizRes.data
                    : quizRes.data?.data ?? [];
                for (const rq of remoteQuizzes) {
                    const idStr = String(rq.id);
                    if (collected.some((item) => item.id === `quiz-local-${idStr}`)) continue;
                    const ts = parseApiTimestamp(rq.created_at) || Date.now();
                    const pct =
                        typeof rq.score_percentage === 'number'
                            ? `${Math.round(rq.score_percentage)}% score`
                            : 'Quiz';
                    const qCount = rq.total_questions ?? 0;
                    collected.push({
                        id: `quiz-remote-${idStr}`,
                        category: 'quizzes',
                        title: formatTopicTitle(rq.topic || 'Quiz session'),
                        metaDetail:
                            qCount > 0 ? `${pct} · ${qCount} questions` : pct,
                        dateLabel: formatRelativeDate(ts),
                        timestamp: ts,
                        route: `/(drawer)/(tabs)/history/${idStr}`,
                    });
                }
            } catch {
                // Offline fallback
            }

            try {
                const deckRes = await api.get('flashcards/decks');
                const remoteDecks = Array.isArray(deckRes.data)
                    ? deckRes.data
                    : deckRes.data?.data ?? [];
                for (const rd of remoteDecks) {
                    const idStr = String(rd.id);
                    if (collected.some((item) => item.id === `deck-local-${idStr}`)) continue;
                    const ts = parseApiTimestamp(rd.created_at) || Date.now();
                    const count = rd.flashcards_count ?? rd.cards?.length ?? 0;
                    collected.push({
                        id: `deck-remote-${idStr}`,
                        category: 'flashcards',
                        title: formatTopicTitle(rd.title || 'Flashcard deck'),
                        metaDetail:
                            count > 0 ? `${count} cards` : 'Flashcard deck',
                        dateLabel: formatRelativeDate(ts),
                        timestamp: ts,
                        route: `/(drawer)/flashcards/${idStr}`,
                    });
                }
            } catch {
                // Offline fallback
            }
        }

        collected.sort((a, b) => b.timestamp - a.timestamp);
        setLiveItems(collected);
    }, [token]);

    useFocusEffect(
        useCallback(() => {
            void loadHistory();
        }, [loadHistory]),
    );

    const onRefresh = useCallback(async () => {
        setRefreshing(true);
        await loadHistory();
        setRefreshing(false);
    }, [loadHistory]);

    const items = liveItems;

    const counts: Record<ItemCategory, number> = useMemo(() => {
        return {
            notes: items.filter((i) => i.category === 'notes').length,
            quizzes: items.filter((i) => i.category === 'quizzes').length,
            flashcards: items.filter((i) => i.category === 'flashcards').length,
        };
    }, [items]);

    const filteredItems = useMemo(() => {
        const q = searchQuery.trim().toLowerCase();
        return items.filter((item) => {
            const matchesCategory =
                activeCategory === null || item.category === activeCategory;
            const matchesQuery =
                !q ||
                item.title.toLowerCase().includes(q) ||
                item.metaDetail.toLowerCase().includes(q);
            return matchesCategory && matchesQuery;
        });
    }, [items, activeCategory, searchQuery]);

    // Group items into RECENT (within 7 days) and EARLIER for Idea 2's clean grouped list
    const sections = useMemo(() => {
        const sevenDaysMs = 1000 * 60 * 60 * 24 * 7;
        const now = Date.now();
        const recent: StudyHistoryItem[] = [];
        const earlier: StudyHistoryItem[] = [];

        for (const item of filteredItems) {
            if (now - item.timestamp <= sevenDaysMs) {
                recent.push(item);
            } else {
                earlier.push(item);
            }
        }

        const groups: Array<{ title: string; data: StudyHistoryItem[] }> = [];
        if (recent.length > 0 && earlier.length > 0) {
            groups.push({ title: 'THIS WEEK', data: recent });
            groups.push({ title: 'EARLIER', data: earlier });
        } else if (filteredItems.length > 0) {
            groups.push({
                title:
                    activeCategory === 'notes'
                        ? 'SAVED NOTES'
                        : activeCategory === 'quizzes'
                        ? 'COMPLETED QUIZZES'
                        : activeCategory === 'flashcards'
                        ? 'FLASHCARD DECKS'
                        : 'ALL ACTIVITY',
                data: filteredItems,
            });
        }
        return groups;
    }, [filteredItems, activeCategory]);

    const goBack = () => {
        if (router.canGoBack()) {
            router.back();
        } else {
            router.replace('/(drawer)/(tabs)/profile' as any);
        }
    };

    const toggleSearch = () => {
        void haptics.selectionAsync();
        if (searchVisible) {
            setSearchQuery('');
            setSearchVisible(false);
        } else {
            setSearchVisible(true);
        }
    };

    return (
        <View style={[styles.root, { backgroundColor: T.surface }]}>
            <StatusBar style={T.statusBarStyle} />

            {/* Top Header with Back Button + Compact Search Trigger */}
            <View style={[styles.header, { paddingTop: Math.max(insets.top, 16) + 6 }]}>
                <TouchableOpacity
                    activeOpacity={0.78}
                    accessibilityRole="button"
                    accessibilityLabel="Back"
                    onPress={goBack}
                    style={styles.circleButton}
                >
                    <ArrowLeft size={20} color={T.ink} strokeWidth={2.5} />
                </TouchableOpacity>

                <Text style={styles.headerTitle}>Study history</Text>

                <TouchableOpacity
                    activeOpacity={0.78}
                    accessibilityRole="button"
                    accessibilityLabel={searchVisible ? 'Close search' : 'Search study history'}
                    onPress={toggleSearch}
                    style={[
                        styles.circleButton,
                        searchVisible && styles.circleButtonActive,
                    ]}
                >
                    {searchVisible ? (
                        <X size={19} color={T.accentInk} strokeWidth={2.5} />
                    ) : (
                        <Search size={19} color={T.ink} strokeWidth={2.4} />
                    )}
                </TouchableOpacity>
            </View>

            <ScrollView
                contentContainerStyle={[
                    styles.scrollContent,
                    { paddingBottom: Math.max(insets.bottom + 110, 130) },
                ]}
                showsVerticalScrollIndicator={false}
                keyboardShouldPersistTaps="handled"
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
                {/* Expandable Search Bar (Only when search icon is tapped) */}
                {searchVisible ? (
                    <View style={styles.searchCard}>
                        <Search
                            size={17}
                            color={T.textSecondary}
                            strokeWidth={2.3}
                        />
                        <TextInput
                            autoFocus
                            value={searchQuery}
                            onChangeText={setSearchQuery}
                            placeholder="Search topics, notes, or decks..."
                            placeholderTextColor={T.textMuted}
                            returnKeyType="search"
                            clearButtonMode="while-editing"
                            autoCorrect={false}
                            autoCapitalize="none"
                            style={styles.searchInput}
                        />
                    </View>
                ) : null}

                {/* Idea 1: 3 Tappable Category Counter Tiles (Stats + Filter in One Row) */}
                <View style={styles.tilesRow}>
                    {CATEGORY_TILES.map(({ id, label, icon: TileIcon }) => {
                        const isSelected = activeCategory === id;
                        const count = counts[id];
                        return (
                            <Pressable
                                key={id}
                                accessibilityRole="tab"
                                accessibilityState={{ selected: isSelected }}
                                accessibilityLabel={`${label}: ${count}. Tap to filter.`}
                                onPress={() => {
                                    void haptics.selectionAsync();
                                    setActiveCategory((current) =>
                                        current === id ? null : id,
                                    );
                                }}
                                style={[
                                    styles.categoryTile,
                                    isSelected && styles.categoryTileSelected,
                                ]}
                            >
                                {({ pressed }) => (
                                    <Animated.View
                                        style={[
                                            styles.tileInner,
                                            {
                                                transform: [{ scale: pressed ? 0.98 : 1 }],
                                                transitionProperty: 'transform',
                                                transitionDuration: '120ms',
                                                transitionTimingFunction: 'ease-out',
                                            },
                                        ]}
                                    >
                                        <View style={styles.tileTopRow}>
                                            <Animated.View
                                                style={[
                                                    styles.tileIconWrap,
                                                    isSelected &&
                                                        styles.tileIconWrapSelected,
                                                    {
                                                        transform: [
                                                            {
                                                                scale: pressed
                                                                    ? 0.92
                                                                    : 1,
                                                            },
                                                        ],
                                                        transitionProperty:
                                                            'transform',
                                                        transitionDuration: '120ms',
                                                        transitionTimingFunction:
                                                            'ease-out',
                                                    },
                                                ]}
                                            >
                                                <TileIcon width={28} height={28} />
                                            </Animated.View>
                                            <Text
                                                style={[
                                                    styles.tileCount,
                                                    isSelected &&
                                                        styles.tileCountSelected,
                                                ]}
                                            >
                                                {count}
                                            </Text>
                                        </View>
                                        <Text
                                            style={[
                                                styles.tileLabel,
                                                isSelected &&
                                                    styles.tileLabelSelected,
                                            ]}
                                        >
                                            {label}
                                        </Text>
                                    </Animated.View>
                                )}
                            </Pressable>
                        );
                    })}
                </View>

                {/* Empty State Mascot when no category card has been picked */}
                {activeCategory === null && !searchQuery.trim() ? (
                    <View style={styles.mascotEmptyStage}>
                        <AnimatedMascot size={236} animation="reading" />
                    </View>
                ) : sections.length === 0 ? (
                    <View style={styles.emptyCard}>
                        <Text style={styles.emptyTitle}>No matching items</Text>
                        <Text style={styles.emptySubtitle}>
                            Try another category or clear your search filter.
                        </Text>
                    </View>
                ) : (
                    sections.map((section) => (
                        <View key={section.title} style={styles.sectionBlock}>
                            <Text style={styles.sectionHeader}>{section.title}</Text>
                            <View style={styles.groupCard}>
                                {section.data.map((item, idx) => {
                                    const ItemIcon = CATEGORY_ICONS[item.category];
                                    const isLast = idx === section.data.length - 1;
                                    return (
                                        <View key={item.id}>
                                            <Pressable
                                                accessibilityRole="button"
                                                accessibilityLabel={`${item.title}, ${item.metaDetail}, ${item.dateLabel}`}
                                                onPress={() => {
                                                    void haptics.selectionAsync();
                                                    router.push(item.route as any);
                                                }}
                                                style={styles.groupRowPressable}
                                            >
                                                {({ pressed }) => (
                                                    <View
                                                        style={[
                                                            styles.groupRow,
                                                            pressed && styles.groupRowPressed,
                                                        ]}
                                                    >
                                                        <Animated.View
                                                            style={[
                                                                styles.rowIconWrap,
                                                                {
                                                                    transform: [
                                                                        {
                                                                            scale: pressed
                                                                                ? 0.92
                                                                                : 1,
                                                                        },
                                                                    ],
                                                                    transitionProperty:
                                                                        'transform',
                                                                    transitionDuration:
                                                                        '120ms',
                                                                    transitionTimingFunction:
                                                                        'ease-out',
                                                                },
                                                            ]}
                                                        >
                                                            <ItemIcon
                                                                width={28}
                                                                height={28}
                                                            />
                                                        </Animated.View>

                                                        <View style={styles.rowCopyCol}>
                                                            <Text
                                                                numberOfLines={2}
                                                                style={styles.rowTitle}
                                                            >
                                                                {item.title}
                                                            </Text>
                                                            <Text
                                                                numberOfLines={1}
                                                                style={styles.rowMeta}
                                                            >
                                                                {item.metaDetail} ·{' '}
                                                                {item.dateLabel}
                                                            </Text>
                                                        </View>

                                                        <ChevronRight
                                                            size={18}
                                                            color={T.textMuted}
                                                            strokeWidth={2.3}
                                                        />
                                                    </View>
                                                )}
                                            </Pressable>
                                            {!isLast ? (
                                                <View style={styles.rowDivider} />
                                            ) : null}
                                        </View>
                                    );
                                })}
                            </View>
                        </View>
                    ))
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
            flexDirection: 'row',
            alignItems: 'center',
            justifyContent: 'space-between',
            paddingHorizontal: 20,
            paddingBottom: 16,
            gap: 12,
        },
        circleButton: {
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
        circleButtonActive: {
            backgroundColor: T.accentSubtle,
            borderColor: T.accentBorder,
        },
        headerTitle: {
            flex: 1,
            fontFamily: 'Allo-Bold',
            fontSize: 23,
            lineHeight: 28,
            color: T.ink,
            letterSpacing: -0.4,
        },
        scrollContent: {
            flexGrow: 1,
            paddingHorizontal: 20,
            paddingTop: 4,
        },
        mascotEmptyStage: {
            alignItems: 'center',
            justifyContent: 'flex-start',
            paddingTop: 24,
            opacity: 0.28,
        },
        readingMascot: {
            width: 236,
            height: 236,
        },
        searchCard: {
            flexDirection: 'row',
            alignItems: 'center',
            backgroundColor: T.card,
            borderRadius: T.radii.control,
            borderCurve: 'continuous',
            paddingHorizontal: 16,
            height: 48,
            borderWidth: 1,
            borderColor: T.borderLight,
            marginBottom: 16,
            gap: 10,
            ...T.cardShadow,
        },
        searchInput: {
            flex: 1,
            fontFamily: 'Allo-Medium',
            fontSize: 14,
            color: T.ink,
            paddingVertical: 0,
        },
        tilesRow: {
            flexDirection: 'row',
            gap: 10,
            marginBottom: 24,
        },
        categoryTile: {
            flex: 1,
            backgroundColor: T.card,
            borderRadius: T.radii.tile,
            borderCurve: 'continuous',
            padding: 12,
            borderWidth: 1.5,
            borderColor: T.borderLight,
            ...T.cardShadow,
        },
        categoryTileSelected: {
            borderColor: T.primary,
            backgroundColor: T.card,
        },
        tileInner: {
            gap: 10,
        },
        tileTopRow: {
            flexDirection: 'row',
            alignItems: 'center',
            justifyContent: 'space-between',
        },
        tileIconWrap: {
            width: 36,
            height: 36,
            backgroundColor: 'transparent',
            alignItems: 'center',
            justifyContent: 'center',
        },
        tileIconWrapSelected: {
            backgroundColor: 'transparent',
        },
        tileCount: {
            fontFamily: 'Allo-Bold',
            fontSize: 18,
            lineHeight: 22,
            color: T.ink,
            fontVariant: ['tabular-nums'],
        },
        tileCountSelected: {
            color: T.primary,
        },
        tileLabel: {
            fontFamily: 'Allo-Bold',
            fontSize: 13.5,
            lineHeight: 17,
            color: T.textSecondary,
        },
        tileLabelSelected: {
            color: T.ink,
        },
        sectionBlock: {
            marginBottom: 24,
        },
        sectionHeader: {
            fontFamily: 'Allo-Bold',
            fontSize: 12,
            letterSpacing: 0.6,
            color: T.textMuted,
            marginBottom: 8,
            marginLeft: 4,
        },
        groupCard: {
            backgroundColor: T.card,
            borderRadius: T.radii.card,
            borderCurve: 'continuous',
            borderWidth: 1,
            borderColor: T.borderLight,
            overflow: 'hidden',
            ...T.cardShadow,
        },
        groupRowPressable: {
            width: '100%',
        },
        groupRow: {
            width: '100%',
            flexDirection: 'row',
            alignItems: 'center',
            paddingHorizontal: 16,
            paddingVertical: 14,
            minHeight: 64,
        },
        groupRowPressed: {
            backgroundColor: T.rowHighlight,
        },
        rowIconWrap: {
            width: 36,
            height: 36,
            backgroundColor: 'transparent',
            alignItems: 'center',
            justifyContent: 'center',
            marginRight: 12,
        },
        rowCopyCol: {
            flex: 1,
            paddingRight: 10,
        },
        rowTitle: {
            fontFamily: 'Allo-Bold',
            fontSize: 15.5,
            lineHeight: 20,
            color: T.ink,
        },
        rowMeta: {
            fontFamily: 'Allo-Medium',
            fontSize: 12.5,
            lineHeight: 16,
            color: T.textSecondary,
            marginTop: 2,
            fontVariant: ['tabular-nums'],
        },
        rowDivider: {
            height: StyleSheet.hairlineWidth,
            backgroundColor: T.borderLight,
            marginLeft: 64,
            marginRight: 16,
        },
        emptyCard: {
            backgroundColor: T.card,
            borderRadius: T.radii.card,
            borderCurve: 'continuous',
            padding: 28,
            alignItems: 'center',
            borderWidth: 1,
            borderColor: T.borderLight,
            ...T.cardShadow,
        },
        emptyTitle: {
            fontFamily: 'Allo-Bold',
            fontSize: 16,
            color: T.ink,
        },
        emptySubtitle: {
            fontFamily: 'Allo-Medium',
            fontSize: 13,
            color: T.textSecondary,
            textAlign: 'center',
            marginTop: 4,
        },
    });
