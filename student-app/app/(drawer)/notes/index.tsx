import React, { useCallback, useMemo, useState } from 'react';
import {
    Alert,
    Image,
    Modal,
    Pressable,
    ScrollView,
    StyleSheet,
    TouchableOpacity,
    View,
} from 'react-native';
import Animated from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';
import { useFocusEffect, useRouter } from 'expo-router';
import { ArrowLeft, Check, Plus, Search, X } from 'lucide-react-native';
import PenIcon from '@/assets/icons/streamline-stickies-duo/Pen--Streamline-Stickies.svg';
import SortIcon from '@/assets/icons/streamline-stickies-duo/Sort--Streamline-Stickies.svg';
import CloudDataTransferIcon from '@/assets/icons/streamline-stickies-duo/Cloud-Data-Transfer--Streamline-Stickies.svg';
import CancelIcon from '@/assets/icons/streamline-stickies-duo/Cancel-2--Streamline-Stickies.svg';
import { useDashboardTheme, type DashboardTheme } from '@/components/dashboard/dashboardTokens';
import { Glass } from '@/components/ui/Glass';
import { Text } from '@/components/ui/Text';
import { TextInput } from '@/components/ui/TextInput';
import { haptics } from '@/lib/haptics';
import {
    countWords,
    deleteNote,
    formatRelativeNoteDate,
    getStoredNotes,
    type StudyNote,
} from '@/lib/notesService';

const SKEEMY_NOTES_EMPTY = require('@/assets/mascot/skeemy-notes-empty.png');

type NoteSortOption = 'updated' | 'created' | 'title';

const SORT_OPTIONS: { id: NoteSortOption; label: string }[] = [
    { id: 'updated', label: 'Date edited' },
    { id: 'created', label: 'Date created' },
    { id: 'title', label: 'Title' },
];

export default function NotesListScreen() {
    const T = useDashboardTheme();
    const styles = useMemo(() => createStyles(T), [T]);
    const insets = useSafeAreaInsets();
    const router = useRouter();
    const [notes, setNotes] = useState<StudyNote[]>([]);
    const [searchQuery, setSearchQuery] = useState('');
    const [sortBy, setSortBy] = useState<NoteSortOption>('updated');
    const [sortMenuOpen, setSortMenuOpen] = useState(false);
    const [ctaPressed, setCtaPressed] = useState(false);

    const loadNotes = useCallback(async () => {
        const stored = await getStoredNotes();
        setNotes(stored);
    }, []);

    useFocusEffect(
        useCallback(() => {
            void loadNotes();
        }, [loadNotes]),
    );

    const handleGoBack = () => {
        if (router.canGoBack()) {
            router.back();
        } else {
            router.replace('/(drawer)/(tabs)' as any);
        }
    };

    const handleNewNote = () => {
        void haptics.selectionAsync();
        router.push('/(drawer)/notes/new' as any);
    };

    const handleConfirmDelete = (note: StudyNote) => {
        void haptics.selectionAsync();
        Alert.alert(
            'Delete note',
            `Delete "${note.title || 'Untitled note'}"? This cannot be undone.`,
            [
                { text: 'Cancel', style: 'cancel' },
                {
                    text: 'Delete',
                    style: 'destructive',
                    onPress: async () => {
                        await deleteNote(note.id);
                        await loadNotes();
                    },
                },
            ],
        );
    };

    const filteredNotes = useMemo(() => {
        const q = searchQuery.trim().toLowerCase();
        const matching = !q
            ? [...notes]
            : notes.filter(
                  (n) =>
                      n.title.toLowerCase().includes(q) ||
                      n.body.toLowerCase().includes(q) ||
                      n.documents.some((d) => d.name.toLowerCase().includes(q)),
              );

        return matching.sort((a, b) => {
            if (sortBy === 'title') {
                return (a.title.trim() || 'Untitled note').localeCompare(
                    b.title.trim() || 'Untitled note',
                    undefined,
                    { sensitivity: 'base' },
                );
            }
            if (sortBy === 'created') {
                return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
            }
            return new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime();
        });
    }, [notes, searchQuery, sortBy]);

    const activeSortLabel =
        SORT_OPTIONS.find((opt) => opt.id === sortBy)?.label ?? 'Date edited';

    return (
        <View style={[styles.root, { backgroundColor: T.surface }]}>
            <StatusBar style={T.statusBarStyle} />

            {/* Top Header */}
            <View style={[styles.header, { paddingTop: Math.max(insets.top, 16) + 6 }]}>
                <View style={styles.headerLeft}>
                    <TouchableOpacity
                        activeOpacity={0.78}
                        accessibilityRole="button"
                        accessibilityLabel="Back"
                        onPress={handleGoBack}
                        style={styles.backButton}
                    >
                        <ArrowLeft size={20} color={T.ink} strokeWidth={2.5} />
                    </TouchableOpacity>
                    <Text style={styles.headerTitle}>Notes</Text>
                </View>

                {notes.length > 0 ? (
                    <TouchableOpacity
                        activeOpacity={0.78}
                        accessibilityRole="button"
                        accessibilityLabel={`Sort notes, currently ${activeSortLabel}`}
                        onPress={() => {
                            void haptics.selectionAsync();
                            setSortMenuOpen(true);
                        }}
                        style={styles.backButton}
                    >
                        <SortIcon width={22} height={22} />
                    </TouchableOpacity>
                ) : null}
            </View>

            {/* Search Bar */}
            {notes.length > 0 ? (
                <View style={styles.searchWrap}>
                    <View style={styles.searchBar}>
                        <Search
                            size={17}
                            color={T.textMuted}
                            strokeWidth={2.2}
                        />
                        <TextInput
                            placeholder="Search ideas, notes, docs..."
                            placeholderTextColor={T.textMuted}
                            value={searchQuery}
                            onChangeText={setSearchQuery}
                            style={styles.searchInput}
                        />
                        {searchQuery.length > 0 ? (
                            <TouchableOpacity
                                activeOpacity={0.7}
                                accessibilityRole="button"
                                accessibilityLabel="Clear search"
                                onPress={() => setSearchQuery('')}
                                style={styles.clearSearchBtn}
                            >
                                <X
                                    size={15}
                                    color={T.textMuted}
                                    strokeWidth={2.4}
                                />
                            </TouchableOpacity>
                        ) : null}
                    </View>
                </View>
            ) : null}

            <ScrollView
                style={styles.scroll}
                contentContainerStyle={[
                    styles.scrollContent,
                    filteredNotes.length === 0 && styles.scrollContentEmpty,
                    { paddingBottom: Math.max(insets.bottom, 20) + 96 },
                ]}
                showsVerticalScrollIndicator={false}
                keyboardShouldPersistTaps="handled"
            >
                {filteredNotes.length === 0 ? (
                    <View style={styles.emptyState}>
                        <Image
                            source={SKEEMY_NOTES_EMPTY}
                            style={styles.emptyMascot}
                            resizeMode="contain"
                        />
                        <Text style={styles.emptyTitle}>
                            {searchQuery.trim()
                                ? 'No matching notes'
                                : 'Organize your study ideas'}
                        </Text>
                        <Text style={styles.emptyBody}>
                            {searchQuery.trim()
                                ? 'Try a different keyword or create a fresh note.'
                                : 'Capture notes, attach documents, and turn them into summaries, flashcards, or quizzes.'}
                        </Text>

                        {!searchQuery.trim() ? (
                            <Pressable
                                accessibilityRole="button"
                                accessibilityLabel="Create your first note"
                                onPressIn={() => setCtaPressed(true)}
                                onPressOut={() => setCtaPressed(false)}
                                onPress={handleNewNote}
                                style={styles.emptyCtaWrap}
                            >
                                <View style={styles.capsuleBase}>
                                    <View
                                        style={[
                                            styles.capsuleFace,
                                            ctaPressed && styles.capsuleFacePressed,
                                        ]}
                                    >
                                        <Plus
                                            size={17}
                                            color={T.goldCtaText}
                                            strokeWidth={2.8}
                                        />
                                        <Text style={styles.capsuleLabel}>New note</Text>
                                    </View>
                                </View>
                            </Pressable>
                        ) : null}
                    </View>
                ) : (
                    <View style={styles.bentoGrid}>
                        {filteredNotes.map((note) => {
                            const words = countWords(note.body);
                            const coverImage = note.images[0];
                            const firstDoc = note.documents[0];
                            return (
                                <Pressable
                                    key={note.id}
                                    accessibilityRole="button"
                                    accessibilityLabel={`Open note ${note.title || 'Untitled note'}`}
                                    onPress={() => {
                                        void haptics.selectionAsync();
                                        router.push(`/(drawer)/notes/${note.id}` as any);
                                    }}
                                    onLongPress={() => handleConfirmDelete(note)}
                                    style={styles.gridCell}
                                >
                                    {({ pressed }) => (
                                        <Animated.View
                                            style={[
                                                styles.noteCard,
                                                {
                                                    transform: [{ scale: pressed ? 0.975 : 1 }],
                                                    transitionProperty: 'transform',
                                                    transitionDuration: '120ms',
                                                    transitionTimingFunction: 'ease-out',
                                                },
                                            ]}
                                        >
                                            {coverImage ? (
                                                <Image
                                                    source={{ uri: coverImage.uri }}
                                                    style={styles.cardThumb}
                                                    resizeMode="cover"
                                                />
                                            ) : null}

                                            <View style={styles.cardBody}>
                                                <View style={styles.cardTopRow}>
                                                    <Text
                                                        numberOfLines={2}
                                                        style={styles.cardTitle}
                                                    >
                                                        {note.title.trim() || 'Untitled note'}
                                                    </Text>
                                                    <TouchableOpacity
                                                        activeOpacity={0.7}
                                                        accessibilityRole="button"
                                                        accessibilityLabel="Delete note"
                                                        onPress={() => handleConfirmDelete(note)}
                                                        style={styles.cardDeleteBtn}
                                                    >
                                                        <CancelIcon width={18} height={18} />
                                                    </TouchableOpacity>
                                                </View>

                                                {note.body.trim() ? (
                                                    <Text
                                                        numberOfLines={coverImage ? 1 : 4}
                                                        style={styles.cardSnippet}
                                                    >
                                                        {note.body.trim()}
                                                    </Text>
                                                ) : null}

                                                {firstDoc ? (
                                                    <View style={styles.docBadge}>
                                                        <CloudDataTransferIcon
                                                            width={14}
                                                            height={14}
                                                        />
                                                        <Text
                                                            numberOfLines={1}
                                                            style={styles.docBadgeText}
                                                        >
                                                            {firstDoc.name}
                                                        </Text>
                                                    </View>
                                                ) : null}

                                                <View style={styles.cardFooter}>
                                                    <Text style={styles.cardMeta}>
                                                        {words} {words === 1 ? 'word' : 'words'}
                                                    </Text>
                                                    <Text style={styles.cardMeta}>
                                                        {formatRelativeNoteDate(note.updatedAt)}
                                                    </Text>
                                                </View>
                                            </View>
                                        </Animated.View>
                                    )}
                                </Pressable>
                            );
                        })}
                    </View>
                )}
            </ScrollView>

            {/* Bottom Floating New Note Button (hidden in empty state) */}
            {notes.length > 0 ? (
                <View
                    pointerEvents="box-none"
                    style={[
                        styles.floatingFabWrap,
                        { bottom: Math.max(insets.bottom, 16) + 8 },
                    ]}
                >
                    <Pressable
                        accessibilityRole="button"
                        accessibilityLabel="Create new note"
                        onPressIn={() => setCtaPressed(true)}
                        onPressOut={() => setCtaPressed(false)}
                        onPress={handleNewNote}
                    >
                        <View style={styles.capsuleBase}>
                            <View
                                style={[
                                    styles.fabFace,
                                    ctaPressed && styles.capsuleFacePressed,
                                ]}
                            >
                                <PenIcon width={22} height={22} />
                                <Text style={styles.capsuleLabel}>New</Text>
                            </View>
                        </View>
                    </Pressable>
                </View>
            ) : null}
            {/* Sort By Dropdown Modal */}
            <Modal
                visible={sortMenuOpen}
                transparent
                animationType="fade"
                statusBarTranslucent
                onRequestClose={() => setSortMenuOpen(false)}
            >
                <View style={styles.sortModalOverlay}>
                    <Pressable
                        accessibilityRole="button"
                        accessibilityLabel="Close sort menu"
                        onPress={() => setSortMenuOpen(false)}
                        style={StyleSheet.absoluteFill}
                    />
                    <Glass
                        glassEffectStyle="regular"
                        interactive
                        fallbackColor={T.glassFallback}
                        style={[
                            styles.sortMenuCard,
                            { top: Math.max(insets.top, 16) + 56 },
                        ]}
                    >
                        {SORT_OPTIONS.map((option, idx) => {
                            const selected = sortBy === option.id;
                            return (
                                <View key={option.id}>
                                    <TouchableOpacity
                                        activeOpacity={0.75}
                                        accessibilityRole="radio"
                                        accessibilityState={{ checked: selected }}
                                        onPress={() => {
                                            void haptics.selectionAsync();
                                            setSortBy(option.id);
                                            setSortMenuOpen(false);
                                        }}
                                        style={styles.sortMenuItem}
                                    >
                                        <Text
                                            style={[
                                                styles.sortMenuItemText,
                                                selected && styles.sortMenuItemTextActive,
                                            ]}
                                        >
                                            {option.label}
                                        </Text>
                                        {selected ? (
                                            <Check
                                                size={16}
                                                color={T.primary}
                                                strokeWidth={2.7}
                                            />
                                        ) : null}
                                    </TouchableOpacity>
                                    {idx < SORT_OPTIONS.length - 1 ? (
                                        <View style={styles.sortMenuDivider} />
                                    ) : null}
                                </View>
                            );
                        })}
                    </Glass>
                </View>
            </Modal>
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
            paddingBottom: 14,
            gap: 12,
        },
        headerLeft: {
            flexDirection: 'row',
            alignItems: 'center',
            gap: 12,
        },
        sortPillBtn: {
            flexDirection: 'row',
            alignItems: 'center',
            gap: 6,
            height: 36,
            paddingHorizontal: 13,
            borderRadius: T.radii.pill,
            borderCurve: 'continuous',
            backgroundColor: T.card,
            borderWidth: 1,
            borderColor: T.borderLight,
            ...T.cardShadow,
        },
        sortPillText: {
            fontFamily: 'Allo-Bold',
            fontSize: 13,
            color: T.ink,
        },
        sortModalOverlay: {
            flex: 1,
        },
        sortMenuCard: {
            position: 'absolute',
            right: 20,
            width: 184,
            borderRadius: 20,
            borderCurve: 'continuous',
            overflow: 'hidden',
            borderWidth: StyleSheet.hairlineWidth,
            borderColor: T.glassBorder,
        },
        sortMenuItem: {
            flexDirection: 'row',
            alignItems: 'center',
            justifyContent: 'space-between',
            paddingHorizontal: 16,
            height: 46,
        },
        sortMenuItemText: {
            fontFamily: 'Allo-Medium',
            fontSize: 14.5,
            color: T.ink,
        },
        sortMenuItemTextActive: {
            fontFamily: 'Allo-Bold',
            color: T.primary,
        },
        sortMenuDivider: {
            height: StyleSheet.hairlineWidth,
            backgroundColor: T.borderLight,
            marginHorizontal: 12,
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
        headerTitle: {
            fontFamily: 'Allo-Bold',
            fontSize: 22,
            lineHeight: 27,
            letterSpacing: -0.4,
            color: T.ink,
        },
        floatingFabWrap: {
            position: 'absolute',
            right: 20,
            zIndex: 30,
        },
        fabFace: {
            flexDirection: 'row',
            alignItems: 'center',
            justifyContent: 'center',
            gap: 8,
            height: 50,
            paddingHorizontal: 20,
            borderRadius: 26,
            borderCurve: 'continuous',
            backgroundColor: '#FFD500',
            borderWidth: 2,
            borderColor: T.primarySolid,
        },
        searchWrap: {
            paddingHorizontal: 20,
            marginBottom: 14,
        },
        searchBar: {
            flexDirection: 'row',
            alignItems: 'center',
            gap: 10,
            height: 48,
            paddingHorizontal: 16,
            borderRadius: T.radii.pill,
            borderCurve: 'continuous',
            backgroundColor: T.card,
            borderWidth: 1,
            borderColor: T.borderLight,
            ...T.cardShadow,
        },
        searchInput: {
            flex: 1,
            paddingTop: 0,
            paddingBottom: 0,
            marginTop: -3,
            fontFamily: 'Allo-Medium',
            fontSize: 15,
            lineHeight: 20,
            color: T.ink,
        },
        clearSearchBtn: {
            width: 28,
            height: 28,
            borderRadius: 14,
            backgroundColor: T.surfaceSubtle,
            alignItems: 'center',
            justifyContent: 'center',
        },
        scroll: {
            flex: 1,
        },
        scrollContent: {
            paddingHorizontal: 20,
            paddingTop: 4,
        },
        scrollContentEmpty: {
            flexGrow: 1,
            justifyContent: 'center',
        },
        emptyState: {
            alignItems: 'center',
            justifyContent: 'center',
            paddingHorizontal: 24,
            gap: 10,
            marginBottom: 40,
        },
        emptyMascot: {
            width: 200,
            height: 200,
        },
        emptyTitle: {
            fontFamily: 'Allo-Black',
            fontSize: 22,
            lineHeight: 27,
            letterSpacing: -0.4,
            color: T.ink,
            textAlign: 'center',
            marginTop: 6,
        },
        emptyBody: {
            fontFamily: 'Allo-Medium',
            fontSize: 14.5,
            lineHeight: 21,
            color: T.textSecondary,
            textAlign: 'center',
            maxWidth: 290,
        },
        emptyCtaWrap: {
            marginTop: 14,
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
            flexDirection: 'row',
            alignItems: 'center',
            justifyContent: 'center',
            gap: 8,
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
            fontSize: 16,
            color: T.goldCtaText,
        },
        bentoGrid: {
            flexDirection: 'row',
            flexWrap: 'wrap',
            justifyContent: 'space-between',
            rowGap: 12,
        },
        gridCell: {
            width: '48.2%',
        },
        noteCard: {
            backgroundColor: T.card,
            borderRadius: T.radii.tile,
            borderCurve: 'continuous',
            borderWidth: 1,
            borderColor: T.borderLight,
            overflow: 'hidden',
            height: 196,
            ...T.cardShadow,
        },
        cardThumb: {
            width: '100%',
            height: 68,
            backgroundColor: T.surfaceSubtle,
        },
        cardBody: {
            padding: 14,
            gap: 8,
            flex: 1,
            justifyContent: 'space-between',
        },
        cardTopRow: {
            flexDirection: 'row',
            alignItems: 'flex-start',
            justifyContent: 'space-between',
            gap: 6,
        },
        cardTitle: {
            flex: 1,
            fontFamily: 'Allo-Bold',
            fontSize: 15,
            lineHeight: 20,
            color: T.ink,
        },
        cardDeleteBtn: {
            width: 24,
            height: 24,
            alignItems: 'center',
            justifyContent: 'center',
        },
        cardSnippet: {
            fontFamily: 'Allo-Medium',
            fontSize: 12.5,
            lineHeight: 18,
            color: T.textSecondary,
        },
        docBadge: {
            flexDirection: 'row',
            alignItems: 'center',
            gap: 5,
            paddingHorizontal: 8,
            paddingVertical: 4,
            borderRadius: T.radii.chip,
            borderCurve: 'continuous',
            backgroundColor: T.surface,
            borderWidth: 1,
            borderColor: T.borderLight,
        },
        docBadgeText: {
            flex: 1,
            fontFamily: 'Allo-Bold',
            fontSize: 11,
            color: T.ink,
        },
        cardFooter: {
            flexDirection: 'row',
            alignItems: 'center',
            justifyContent: 'space-between',
            paddingTop: 6,
            borderTopWidth: StyleSheet.hairlineWidth,
            borderTopColor: T.borderLight,
        },
        cardMeta: {
            fontFamily: 'Allo-Medium',
            fontSize: 11,
            color: T.textMuted,
            fontVariant: ['tabular-nums'],
        },
    });
