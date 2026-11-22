import React, { useCallback, useState } from 'react';
import {
    Alert,
    Image,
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
import { ArrowLeft, Plus, Search, X } from 'lucide-react-native';
import PenIcon from '@/assets/icons/streamline-stickies-duo/Pen--Streamline-Stickies.svg';
import CloudDataTransferIcon from '@/assets/icons/streamline-stickies-duo/Cloud-Data-Transfer--Streamline-Stickies.svg';
import CancelIcon from '@/assets/icons/streamline-stickies-duo/Cancel-2--Streamline-Stickies.svg';
import { DASHBOARD_THEME } from '@/components/dashboard/dashboardTokens';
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

export default function NotesListScreen() {
    const insets = useSafeAreaInsets();
    const router = useRouter();
    const [notes, setNotes] = useState<StudyNote[]>([]);
    const [searchQuery, setSearchQuery] = useState('');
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

    const filteredNotes = notes.filter((n) => {
        const q = searchQuery.trim().toLowerCase();
        if (!q) return true;
        return (
            n.title.toLowerCase().includes(q) ||
            n.body.toLowerCase().includes(q) ||
            n.documents.some((d) => d.name.toLowerCase().includes(q))
        );
    });

    return (
        <View style={[styles.root, { backgroundColor: DASHBOARD_THEME.surface }]}>
            <StatusBar style="dark" />

            {/* Top Header */}
            <View style={[styles.header, { paddingTop: Math.max(insets.top, 16) + 6 }]}>
                <TouchableOpacity
                    activeOpacity={0.78}
                    accessibilityRole="button"
                    accessibilityLabel="Back"
                    onPress={handleGoBack}
                    style={styles.backButton}
                >
                    <ArrowLeft size={20} color={DASHBOARD_THEME.ink} strokeWidth={2.5} />
                </TouchableOpacity>
                <Text style={styles.headerTitle}>Notes</Text>
            </View>

            {/* Search Bar */}
            {notes.length > 0 ? (
                <View style={styles.searchWrap}>
                    <View style={styles.searchBar}>
                        <Search
                            size={17}
                            color={DASHBOARD_THEME.textMuted}
                            strokeWidth={2.2}
                        />
                        <TextInput
                            placeholder="Search ideas, notes, docs..."
                            placeholderTextColor={DASHBOARD_THEME.textMuted}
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
                                    color={DASHBOARD_THEME.textMuted}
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
                                            color={DASHBOARD_THEME.ink}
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
                                                        numberOfLines={coverImage ? 2 : 4}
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
        </View>
    );
}

const styles = StyleSheet.create({
    root: {
        flex: 1,
    },
    header: {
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
        backgroundColor: DASHBOARD_THEME.card,
        borderWidth: 1,
        borderColor: DASHBOARD_THEME.borderLight,
        alignItems: 'center',
        justifyContent: 'center',
        ...DASHBOARD_THEME.cardShadow,
    },
    headerTitle: {
        flex: 1,
        fontFamily: 'Allo-Bold',
        fontSize: 22,
        lineHeight: 27,
        letterSpacing: -0.4,
        color: DASHBOARD_THEME.ink,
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
        borderColor: '#0755B5',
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
        borderRadius: DASHBOARD_THEME.radii.pill,
        borderCurve: 'continuous',
        backgroundColor: DASHBOARD_THEME.card,
        borderWidth: 1,
        borderColor: DASHBOARD_THEME.borderLight,
        ...DASHBOARD_THEME.cardShadow,
    },
    searchInput: {
        flex: 1,
        paddingTop: 0,
        paddingBottom: 0,
        marginTop: -3,
        fontFamily: 'Allo-Medium',
        fontSize: 15,
        lineHeight: 20,
        color: DASHBOARD_THEME.ink,
    },
    clearSearchBtn: {
        width: 28,
        height: 28,
        borderRadius: 14,
        backgroundColor: DASHBOARD_THEME.surfaceSubtle,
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
        color: DASHBOARD_THEME.ink,
        textAlign: 'center',
        marginTop: 6,
    },
    emptyBody: {
        fontFamily: 'Allo-Medium',
        fontSize: 14.5,
        lineHeight: 21,
        color: DASHBOARD_THEME.textSecondary,
        textAlign: 'center',
        maxWidth: 290,
    },
    emptyCtaWrap: {
        marginTop: 14,
    },
    capsuleBase: {
        backgroundColor: '#0755B5',
        borderRadius: 28,
        borderCurve: 'continuous',
        paddingBottom: 4,
        shadowColor: '#101B54',
        shadowOffset: { width: 0, height: 6 },
        shadowOpacity: 0.16,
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
        borderColor: '#0755B5',
    },
    capsuleFacePressed: {
        transform: [{ translateY: 3 }],
    },
    capsuleLabel: {
        fontFamily: 'Allo-Bold',
        fontSize: 16,
        color: DASHBOARD_THEME.ink,
    },
    bentoGrid: {
        flexDirection: 'row',
        flexWrap: 'wrap',
        gap: 12,
    },
    gridCell: {
        width: '48%',
        flexGrow: 1,
    },
    noteCard: {
        backgroundColor: DASHBOARD_THEME.card,
        borderRadius: DASHBOARD_THEME.radii.tile,
        borderCurve: 'continuous',
        borderWidth: 1,
        borderColor: DASHBOARD_THEME.borderLight,
        overflow: 'hidden',
        minHeight: 150,
        ...DASHBOARD_THEME.cardShadow,
    },
    cardThumb: {
        width: '100%',
        height: 92,
        backgroundColor: DASHBOARD_THEME.surfaceSubtle,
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
        color: DASHBOARD_THEME.ink,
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
        color: DASHBOARD_THEME.textSecondary,
    },
    docBadge: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 5,
        paddingHorizontal: 8,
        paddingVertical: 4,
        borderRadius: DASHBOARD_THEME.radii.chip,
        borderCurve: 'continuous',
        backgroundColor: DASHBOARD_THEME.surface,
        borderWidth: 1,
        borderColor: DASHBOARD_THEME.borderLight,
    },
    docBadgeText: {
        flex: 1,
        fontFamily: 'Allo-Bold',
        fontSize: 11,
        color: DASHBOARD_THEME.ink,
    },
    cardFooter: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
        paddingTop: 6,
        borderTopWidth: StyleSheet.hairlineWidth,
        borderTopColor: DASHBOARD_THEME.borderLight,
    },
    cardMeta: {
        fontFamily: 'Allo-Medium',
        fontSize: 11,
        color: DASHBOARD_THEME.textMuted,
        fontVariant: ['tabular-nums'],
    },
});
