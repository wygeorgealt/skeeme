import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
    Alert,
    Platform,
    Pressable,
    ScrollView,
    StyleSheet,
    TouchableOpacity,
    View,
    useWindowDimensions,
} from 'react-native';
import Animated, {
    FadeInDown,
    ZoomIn,
    interpolate,
    useAnimatedStyle,
    useReducedMotion,
    useSharedValue,
    withSequence,
    withSpring,
    withTiming,
} from 'react-native-reanimated';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';
import * as SecureStore from 'expo-secure-store';
import * as ExpoHaptics from 'expo-haptics';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowLeft, ArrowRight, Check } from 'lucide-react-native';
import RecycleIcon from '@/assets/icons/streamline-stickies-duo/Recycle--Streamline-Stickies.svg';
import { Text } from '@/components/ui/Text';
import { formatMathPlainText } from '@/components/ui/MathText';
import { useDashboardTheme, type DashboardTheme } from '@/components/dashboard/dashboardTokens';
import { AnimatedMascot } from '@/components/AnimatedMascot';
import { SkeemyGenerationState } from '@/components/ui/SkeemyGenerationState';
import {
    OFFLINE_ERROR_MESSAGE,
    api,
    checkIsOffline,
    getFriendlyErrorMessage,
    isCurrentlyOffline,
    isNetworkUnavailableError,
} from '@/lib/api';
import { createDeckFromTopic } from '@/lib/flashcardsService';
import { streamFlashcardGenerate } from '@/lib/aiStream';
import { haptics } from '@/lib/haptics';
import { markGenerationSuccess } from '@/lib/storeReview';
import { celebrateDailyBrightnessCompletion } from '@/lib/dailyBrightness';
import { recordDailyGlowEvent } from '@/lib/dailyGlowTasks';
import { useAuthStore } from '@/store/authStore';
import { useGuestWalkthroughStore } from '@/store/guestWalkthroughStore';
import type { Flashcard as Card } from '@/types';

const storage = {
    getItem: async (key: string) => {
        try {
            if (Platform.OS === 'web') return localStorage.getItem(key);
            return await SecureStore.getItemAsync(key);
        } catch {
            return null;
        }
    },
    setItem: async (key: string, value: string) => {
        try {
            if (Platform.OS === 'web') {
                localStorage.setItem(key, value);
            } else {
                await SecureStore.setItemAsync(key, value);
            }
        } catch {
            /* ignore */
        }
    },
};

function parsePartialCardsJson(json: string): Card[] | null {
    try {
        let testJson = json.trim();
        testJson = testJson.replace(/```(?:json)?|```/g, '').trim();
        if (!testJson.endsWith(']') && !testJson.endsWith('}')) {
            if (testJson.startsWith('[')) {
                const lastObjEnd = testJson.lastIndexOf('}');
                if (lastObjEnd !== -1) testJson = testJson.substring(0, lastObjEnd + 1) + ']';
                else testJson += ']';
            } else if (testJson.includes('"front"')) {
                const lastObjEnd = testJson.lastIndexOf('}');
                if (lastObjEnd !== -1) testJson = testJson.substring(0, lastObjEnd + 1) + ']}';
                else testJson += ']}';
            }
        }
        const parsed = JSON.parse(testJson);
        return Array.isArray(parsed) ? parsed : parsed.cards || parsed.flashcards || null;
    } catch {
        return null;
    }
}

export default function FlashcardDeckDetailScreen() {
    const { id, autoStart, topic, card_count, difficulty, extraction_id } =
        useLocalSearchParams<{
            id: string;
            autoStart?: string;
            topic?: string;
            card_count?: string;
            difficulty?: string;
            extraction_id?: string;
        }>();

    const T = useDashboardTheme();
    const styles = useMemo(() => createStyles(T), [T]);
    const insets = useSafeAreaInsets();
    const { height: windowHeight } = useWindowDimensions();
    const reduceMotion = useReducedMotion();
    const queryClient = useQueryClient();

    const isGuest = useAuthStore((s) => s.isGuest);
    const updateUser = useAuthStore((s) => s.updateUser);

    const [cachedDeck, setCachedDeck] = useState<any>(null);
    const [streamingCards, setStreamingCards] = useState<Card[]>([]);
    const [isGenerating, setIsGenerating] = useState(
        autoStart === 'true' && !isCurrentlyOffline() && id !== 'offline',
    );
    const [minLoaderDone, setMinLoaderDone] = useState(
        autoStart !== 'true' || isCurrentlyOffline() || id === 'offline',
    );
    const [generationError, setGenerationError] = useState<string | null>(
        autoStart === 'true' && (isCurrentlyOffline() || id === 'offline')
            ? OFFLINE_ERROR_MESSAGE
            : null,
    );

    const [currentIndex, setCurrentIndex] = useState(0);
    const [isRevealed, setIsRevealed] = useState(false);
    const [isComplete, setIsComplete] = useState(false);
    const [isSavingSession, setIsSavingSession] = useState(false);

    const [nextPressed, setNextPressed] = useState(false);
    const [prevPressed, setPrevPressed] = useState(false);
    const [retakePressed, setRetakePressed] = useState(false);

    const esRef = useRef<{ close: () => void } | null>(null);
    const activeDeckIdRef = useRef<string>(String(id || ''));
    const noteContentRef = useRef<string | null>(null);
    const minLoaderTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

    // 3D Y-axis card flip shared value (0 = front, 180 = back)
    const flipProgress = useSharedValue(0);
    // Card-to-card transition shared values
    const cardScale = useSharedValue(1);
    const cardTranslateX = useSharedValue(0);

    const { data: remoteDeck, isLoading, error, refetch } = useQuery({
        queryKey: ['deck', id],
        enabled: Boolean(id) && id !== 'offline',
        queryFn: async () => {
            const res = await api.get(`flashcards/decks/${id}`);
            const raw = res.data?.data || res.data?.deck || res.data;
            if (!raw) return null;
            const normalized = {
                ...raw,
                flashcards: raw.flashcards || raw.cards || res.data?.cards || [],
            };
            await storage.setItem(`cache_deck_detail_${id}`, JSON.stringify(normalized));
            return normalized;
        },
        staleTime: 5000,
    });

    useEffect(() => {
        let mounted = true;
        storage.getItem(`cache_deck_detail_${id}`).then((cached) => {
            if (mounted && cached) {
                try {
                    setCachedDeck(JSON.parse(cached));
                } catch {
                    /* ignore */
                }
            }
        });
        return () => {
            mounted = false;
        };
    }, [id]);

    const deck = useMemo(() => remoteDeck || cachedDeck, [remoteDeck, cachedDeck]);

    const cards: Card[] = useMemo(() => {
        const base: Card[] = deck?.flashcards || deck?.cards || [];
        const streaming = streamingCards.filter(
            (sc) => !base.some((bc) => bc.front === sc.front),
        );
        return [...base, ...streaming];
    }, [deck?.flashcards, deck?.cards, streamingCards]);

    const decodedTitle = deck?.title
        ? decodeURIComponent(deck.title).replace(/\.pdf$|\.docx?$|\.txt$|\.md$/i, '')
        : '';

    const saveGeneratedFlashcards = useCallback(
        async (generatedCards: Card[]) => {
            const targetId = activeDeckIdRef.current || String(id || '');
            if (!targetId || targetId === 'offline' || generatedCards.length === 0) return;
            await api.post(`flashcards/decks/${targetId}/cards`, { cards: generatedCards });
        },
        [id],
    );

    const handleStreamComplete = useCallback(
        async (fullJson: string) => {
            const parsed = parsePartialCardsJson(fullJson);
            if (!parsed || !Array.isArray(parsed) || parsed.length === 0) {
                setIsGenerating(false);
                setGenerationError('Unable to build your flashcards. Please try again.');
                return;
            }

            setStreamingCards(parsed);

            try {
                await saveGeneratedFlashcards(parsed);
                const createdFromNote = Boolean(noteContentRef.current);
                noteContentRef.current = null;
                queryClient.invalidateQueries({ queryKey: ['deck', id] });
                await refetch();
                markGenerationSuccess('flashcard').catch(() => {});
                void recordDailyGlowEvent({
                    type: 'flashcard_deck_created',
                    fromNote: createdFromNote,
                    fromFile: Boolean(extraction_id),
                });
                if (useAuthStore.getState().isGuest) {
                    void useGuestWalkthroughStore.getState().advanceTo('trial_used');
                }
                queryClient.invalidateQueries({ queryKey: ['student', 'me'] });
            } catch (err) {
                if (__DEV__) console.warn('Failed to save streamed flashcards:', err);
                setGenerationError('Unable to save your generated flashcards. Please try again.');
            } finally {
                setIsGenerating(false);
            }
        },
        [id, queryClient, refetch, saveGeneratedFlashcards],
    );

    const startLiveGeneration = useCallback(async () => {
        // Check offline BEFORE showing the thumbs-up loading mascot so offline users
        // immediately see the red sad mascot with a clear network error message.
        if (await checkIsOffline()) {
            setIsGenerating(false);
            setMinLoaderDone(true);
            setGenerationError(OFFLINE_ERROR_MESSAGE);
            void haptics.notificationAsync(
                ExpoHaptics.NotificationFeedbackType.Error,
                true,
            );
            return;
        }

        const resolvedTopic =
            (topic as string) ||
            decodedTitle ||
            (extraction_id ? 'Document Flashcards' : 'General Study');
        const resolvedCount = parseInt(card_count as string, 10) || 5;

        const pendingNoteContent =
            useGuestWalkthroughStore.getState().consumeFlashcardNoteContent(String(id)) ??
            noteContentRef.current;
        if (pendingNoteContent) {
            noteContentRef.current = pendingNoteContent;
        }

        let targetDeckId = activeDeckIdRef.current || String(id || '');
        if (!targetDeckId || targetDeckId === 'offline') {
            try {
                const created = await createDeckFromTopic(resolvedTopic, resolvedCount);
                if (!created?.id) {
                    setIsGenerating(false);
                    setMinLoaderDone(true);
                    setGenerationError(
                        'Could not create a flashcard deck right now. Please try again.',
                    );
                    return;
                }
                targetDeckId = String(created.id);
                activeDeckIdRef.current = targetDeckId;
            } catch (err) {
                setIsGenerating(false);
                setMinLoaderDone(true);
                setGenerationError(
                    isNetworkUnavailableError(err)
                        ? OFFLINE_ERROR_MESSAGE
                        : 'Could not start flashcard generation. Please try again.',
                );
                return;
            }
        }

        setGenerationError(null);
        setIsGenerating(true);
        if (minLoaderTimerRef.current) {
            clearTimeout(minLoaderTimerRef.current);
            minLoaderTimerRef.current = null;
        }
        if (reduceMotion) {
            setMinLoaderDone(true);
        } else {
            setMinLoaderDone(false);
            minLoaderTimerRef.current = setTimeout(() => {
                setMinLoaderDone(true);
                minLoaderTimerRef.current = null;
            }, 5200);
        }
        let accumulatedJson = '';

        const cleanup = streamFlashcardGenerate(
            {
                deck_id: targetDeckId,
                topic: resolvedTopic,
                card_count: resolvedCount,
                difficulty: (difficulty as string) || 'medium',
                extraction_id: (extraction_id as string) || null,
                content: pendingNoteContent || undefined,
            },
            {
                onToken: (token) => {
                    accumulatedJson += token;
                    const partial = parsePartialCardsJson(accumulatedJson);
                    if (partial && Array.isArray(partial)) {
                        setStreamingCards(partial);
                    }
                },
                onComplete: (fullText) => {
                    void handleStreamComplete(fullText || accumulatedJson);
                },
                onError: (errMsg, isDailyLimitReached) => {
                    setIsGenerating(false);
                    setMinLoaderDone(true);
                    if (isDailyLimitReached) {
                        if (autoStart === 'true' && targetDeckId !== 'offline') {
                            api.delete(`/flashcards/decks/${targetDeckId}`).catch(() => {});
                        }
                        return;
                    }
                    setGenerationError(
                        isNetworkUnavailableError(errMsg)
                            ? OFFLINE_ERROR_MESSAGE
                            : errMsg === 'non_educational'
                              ? 'Skeemy flashcards are for study subjects like maths, science, history, languages, and exam prep.'
                              : errMsg === 'incomplete_response'
                                ? 'The AI returned an incomplete deck. Please try again.'
                                : getFriendlyErrorMessage(
                                      errMsg,
                                      'Could not generate flashcards right now. Please try again.',
                                  ),
                    );
                },
            },
        );

        esRef.current = { close: cleanup };
    }, [
        id,
        topic,
        decodedTitle,
        extraction_id,
        card_count,
        difficulty,
        autoStart,
        reduceMotion,
        handleStreamComplete,
    ]);

    useFocusEffect(
        useCallback(() => {
            setIsComplete(false);
        }, []),
    );

    useEffect(() => {
        setCurrentIndex(0);
        setIsRevealed(false);
        setIsComplete(false);
        setCachedDeck(null);
        setStreamingCards([]);
        setGenerationError(null);
        setIsGenerating(autoStart === 'true');
        flipProgress.value = 0;
        cardScale.value = 1;
        cardTranslateX.value = 0;
    }, [id, autoStart, flipProgress, cardScale, cardTranslateX]);

    useEffect(() => {
        if (autoStart === 'true' && id) {
            startLiveGeneration();
        }
        return () => {
            esRef.current?.close();
            if (minLoaderTimerRef.current) {
                clearTimeout(minLoaderTimerRef.current);
                minLoaderTimerRef.current = null;
            }
        };
    }, [id, autoStart]);

    const saveFlashcardSession = useCallback(async () => {
        if (!deck) return;
        setIsSavingSession(true);
        try {
            const res = await api.post('flashcards/history', {
                flashcard_deck_id: Number(id),
                cards_count: cards.length,
            });
            celebrateDailyBrightnessCompletion(res.data);

            const streak = res.data?.streak;
            if (
                streak &&
                typeof streak.current_streak === 'number' &&
                typeof streak.longest_streak === 'number'
            ) {
                await updateUser({ streak });
            }
            queryClient.invalidateQueries({ queryKey: ['student', 'me'] });
            queryClient.invalidateQueries({ queryKey: ['flashcard-session-history'] });
        } catch (err) {
            if (__DEV__) console.warn('Failed to save flashcard session:', err);
        } finally {
            setIsSavingSession(false);
        }
    }, [id, deck, cards.length, queryClient, updateUser]);

    const cardCount = cards.length;
    const card = cards[currentIndex];
    const remainingAfterCurrent = Math.max(0, cardCount - 1 - currentIndex);

    const heroCardHeight = useMemo(
        () => Math.min(Math.max(windowHeight * 0.52, 360), 450),
        [windowHeight],
    );

    const handleGoBack = useCallback(() => {
        if (
            autoStart === 'true' &&
            !isGenerating &&
            cardCount > 0 &&
            useAuthStore.getState().isGuest
        ) {
            router.replace('/(onboarding)/save-study-plan?reason=trial_complete' as any);
            return;
        }
        if (router.canGoBack()) {
            router.back();
        } else {
            router.replace('/(drawer)/(tabs)' as any);
        }
    }, [autoStart, isGenerating, cardCount]);

    const handleFinishAction = useCallback(() => {
        void haptics.selectionAsync();
        if (useAuthStore.getState().isGuest) {
            router.replace('/(onboarding)/save-study-plan?reason=trial_complete' as any);
            return;
        }
        if (router.canGoBack()) {
            router.back();
        } else {
            router.replace('/(drawer)/(tabs)' as any);
        }
    }, []);

    const handleFlip = useCallback(() => {
        if (!card) return;
        void haptics.selectionAsync();
        const nextRevealed = !isRevealed;
        setIsRevealed(nextRevealed);

        if (reduceMotion) {
            flipProgress.value = withTiming(nextRevealed ? 180 : 0, { duration: 140 });
            return;
        }

        cardScale.value = withSequence(
            withTiming(0.965, { duration: 110 }),
            withSpring(1, { damping: 16, stiffness: 220 }),
        );
        flipProgress.value = withSpring(nextRevealed ? 180 : 0, {
            damping: 17,
            stiffness: 150,
            mass: 0.9,
        });
    }, [card, isRevealed, reduceMotion, flipProgress, cardScale]);

    const animateCardChange = useCallback(
        (direction: 1 | -1, nextIdx: number) => {
            setIsRevealed(false);
            flipProgress.value = 0;
            setCurrentIndex(nextIdx);

            if (reduceMotion) return;

            cardTranslateX.value = direction * 36;
            cardScale.value = 0.94;
            cardTranslateX.value = withSpring(0, { damping: 18, stiffness: 220 });
            cardScale.value = withSpring(1, { damping: 16, stiffness: 210 });
        },
        [reduceMotion, flipProgress, cardTranslateX, cardScale],
    );

    const handleNext = useCallback(async () => {
        if (!card || isSavingSession) return;

        if (currentIndex >= cardCount - 1) {
            if (isGenerating) return;
            void haptics.notificationAsync(
                ExpoHaptics.NotificationFeedbackType.Success,
                true,
            );
            await saveFlashcardSession();
            void recordDailyGlowEvent({
                type: 'flashcards_reviewed',
                cardCount: cards.length,
                knownCount: cards.length,
                fromHistory: autoStart !== 'true',
            });
            setIsComplete(true);
            return;
        }

        void haptics.selectionAsync();
        animateCardChange(1, currentIndex + 1);
    }, [
        card,
        isSavingSession,
        currentIndex,
        cardCount,
        isGenerating,
        saveFlashcardSession,
        animateCardChange,
    ]);

    const handlePrev = useCallback(() => {
        if (currentIndex <= 0) return;
        void haptics.selectionAsync();
        animateCardChange(-1, currentIndex - 1);
    }, [currentIndex, animateCardChange]);

    const handleRestart = useCallback(() => {
        void haptics.selectionAsync();
        setIsComplete(false);
        animateCardChange(-1, 0);
    }, [animateCardChange]);

    const stageTransitionStyle = useAnimatedStyle(() => ({
        transform: [
            { translateX: cardTranslateX.value },
            { scale: cardScale.value },
        ],
    }));

    const frontFaceAnimStyle = useAnimatedStyle(() => {
        const rotateY = interpolate(flipProgress.value, [0, 180], [0, 180]);
        const opacity = interpolate(flipProgress.value, [0, 88, 92, 180], [1, 1, 0, 0]);
        return {
            opacity,
            transform: [{ perspective: 1400 }, { rotateY: `${rotateY}deg` }],
        };
    });

    const backFaceAnimStyle = useAnimatedStyle(() => {
        const rotateY = interpolate(flipProgress.value, [0, 180], [180, 360]);
        const opacity = interpolate(flipProgress.value, [0, 88, 92, 180], [0, 0, 1, 1]);
        return {
            opacity,
            transform: [{ perspective: 1400 }, { rotateY: `${rotateY}deg` }],
        };
    });

    const frontText = useMemo(() => formatMathPlainText(card?.front ?? ''), [card?.front]);
    const backText = useMemo(() => formatMathPlainText(card?.back ?? ''), [card?.back]);

    const frontFontSize = useMemo(() => {
        const len = frontText.length;
        if (len > 180) return 19;
        if (len > 110) return 22;
        if (len > 60) return 25;
        return 28;
    }, [frontText.length]);

    const backFontSize = useMemo(() => {
        const len = backText.length;
        if (len > 220) return 17.5;
        if (len > 130) return 20;
        if (len > 70) return 22.5;
        return 25;
    }, [backText.length]);

    // ── ERROR & LOADING STATES (THUMBS-UP & RED SAD MASCOT) ────────────────────
    if (generationError && cardCount === 0) {
        return (
            <SkeemyGenerationState
                phase="error"
                errorMessage={generationError}
                onRetry={() => {
                    void startLiveGeneration();
                }}
                onBack={() => {
                    const targetDeckId = activeDeckIdRef.current || String(id || '');
                    if (autoStart === 'true' && targetDeckId && targetDeckId !== 'offline') {
                        api.delete(`/flashcards/decks/${targetDeckId}`).catch(() => {});
                    }
                    if (router.canGoBack()) router.back();
                    else router.replace('/(drawer)/(tabs)' as any);
                }}
            />
        );
    }

    if ((isGenerating || isLoading) && (cardCount === 0 || !minLoaderDone)) {
        return (
            <SkeemyGenerationState
                phase="loading"
                loadingTitle="Lighting up your flashcards..."
            />
        );
    }

    if (!minLoaderDone && cardCount > 0) {
        return (
            <SkeemyGenerationState
                phase="loading"
                loadingTitle="Lighting up your flashcards..."
            />
        );
    }

    if (error && !deck) {
        return (
            <SkeemyGenerationState
                phase="error"
                errorTitle="Deck Unavailable"
                errorMessage="We couldn't load this flashcard deck. It may have been removed or your connection was interrupted."
                onRetry={() => void refetch()}
                onBack={handleGoBack}
            />
        );
    }

    if (cardCount === 0) {
        return (
            <SkeemyGenerationState
                phase="error"
                errorTitle="No cards in this deck"
                errorMessage="This deck doesn't have any study cards yet."
                onRetry={
                    id && (decodedTitle || topic) ? startLiveGeneration : undefined
                }
                onBack={handleGoBack}
            />
        );
    }

    // ── COMPLETION SCREEN ──────────────────────────────────────────────────────
    if (isComplete) {
        return (
            <View style={[styles.root, { backgroundColor: T.surface }]}>
                <StatusBar style={T.statusBarStyle} />

                <View style={[styles.headerBar, { paddingTop: Math.max(insets.top, 16) + 6 }]}>
                    <TouchableOpacity
                        activeOpacity={0.78}
                        accessibilityRole="button"
                        accessibilityLabel="Back"
                        onPress={handleFinishAction}
                        style={styles.backButton}
                    >
                        <ArrowLeft size={20} color={T.ink} strokeWidth={2.5} />
                    </TouchableOpacity>
                </View>

                <ScrollView
                    contentContainerStyle={[
                        styles.resultScroll,
                        { paddingBottom: Math.max(insets.bottom, 20) + 116 },
                    ]}
                    showsVerticalScrollIndicator={false}
                >
                    <Animated.View
                        entering={ZoomIn.springify().damping(15).stiffness(170)}
                        style={styles.heroStageWrap}
                    >
                        <AnimatedMascot
                            size={224}
                            animation="celebrates"
                            playbackKey={`live-deck-done-${id}`}
                        />
                    </Animated.View>

                    <Animated.View
                        entering={FadeInDown.delay(70).springify().damping(16).stiffness(180)}
                    >
                        <View style={styles.scoreBlock}>
                            <Text style={styles.resultScore}>Well done!</Text>
                            <Text style={styles.resultSubcopy}>
                                {cardCount === 1
                                    ? 'Flashcard reviewed and lit up.'
                                    : 'All flashcards reviewed and lit up.'}
                            </Text>
                        </View>
                    </Animated.View>
                </ScrollView>

                <Animated.View
                    entering={FadeInDown.delay(150).springify().damping(16).stiffness(180)}
                    style={[
                        styles.resultBottomDock,
                        { paddingBottom: Math.max(insets.bottom, 16) + 8 },
                    ]}
                >
                    <View style={styles.resultDockRow}>
                        <Pressable
                            accessibilityRole="button"
                            accessibilityLabel="Review deck again"
                            onPressIn={() => setRetakePressed(true)}
                            onPressOut={() => setRetakePressed(false)}
                            onPress={handleRestart}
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
                                    <Text style={styles.secondaryCapsuleLabel}>Again</Text>
                                </View>
                            </View>
                        </Pressable>

                        <Pressable
                            accessibilityRole="button"
                            accessibilityLabel={isGuest ? 'Save and create free account' : 'Done'}
                            onPressIn={() => setNextPressed(true)}
                            onPressOut={() => setNextPressed(false)}
                            onPress={handleFinishAction}
                            style={styles.dockBtnFlexPrimary}
                        >
                            <View style={styles.capsuleBase}>
                                <View
                                    style={[
                                        styles.capsuleFace,
                                        nextPressed && styles.capsuleFacePressed,
                                    ]}
                                >
                                    <View style={styles.checkBadge}>
                                        <Check size={14} color="#FFD500" strokeWidth={3.2} />
                                    </View>
                                    <Text style={styles.capsuleLabel}>
                                        {isGuest ? 'Save & Sign Up' : 'Done'}
                                    </Text>
                                </View>
                            </View>
                        </Pressable>
                    </View>
                </Animated.View>
            </View>
        );
    }

    // ── PHYSICAL 3D FANNED FLASHCARD STUDY STAGE ───────────────────────────────
    const expectedTotal = Math.max(cardCount, parseInt(card_count as string, 10) || cardCount);
    const displayTotal = isGenerating ? expectedTotal : cardCount;
    const progressPct = ((currentIndex + 1) / Math.max(1, displayTotal)) * 100;
    const isLastCard = !isGenerating && currentIndex === cardCount - 1;
    const canGoPrev = currentIndex > 0;

    return (
        <View style={[styles.root, { backgroundColor: T.surface }]}>
            <StatusBar style={T.statusBarStyle} />

            {/* Clean Top Bar: Circular Back + Compact Progress Track + Counter Pill */}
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
                        {currentIndex + 1} / {displayTotal}
                    </Text>
                </View>
            </View>

            {/* Physical 3D Fanned Flashcard Stage */}
            <View style={styles.stageContainer}>
                <View style={[styles.deckStackBox, { height: heroCardHeight + 28 }]}>
                    {/* Far Fanned Card (Warm Gold Tint) */}
                    {remainingAfterCurrent >= 2 ? (
                        <View
                            pointerEvents="none"
                            style={[
                                styles.fannedCardFar,
                                {
                                    height: heroCardHeight,
                                    transform: [
                                        { translateY: 18 },
                                        { scale: 0.91 },
                                        { rotateZ: '2.8deg' },
                                    ],
                                },
                            ]}
                        />
                    ) : null}

                    {/* Near Fanned Card (Cool Alabaster Tint) */}
                    {remainingAfterCurrent >= 1 ? (
                        <View
                            pointerEvents="none"
                            style={[
                                styles.fannedCardNear,
                                {
                                    height: heroCardHeight,
                                    transform: [
                                        { translateY: 9 },
                                        { scale: 0.955 },
                                        { rotateZ: '-2deg' },
                                    ],
                                },
                            ]}
                        />
                    ) : null}

                    {/* Active 3D Flipping Flashcard: Every Animated.View has ONLY its useAnimatedStyle */}
                    <View style={[styles.activeCardSlot, { height: heroCardHeight }]}>
                        <Animated.View style={stageTransitionStyle}>
                            <Pressable
                                accessibilityRole="button"
                                accessibilityLabel={
                                    isRevealed
                                        ? 'Answer side. Tap card to flip to question.'
                                        : 'Question side. Tap card to flip to answer.'
                                }
                                onPress={handleFlip}
                                style={{ height: heroCardHeight, width: '100%' }}
                            >
                                {/* FRONT FACE (Question) */}
                                <View
                                    pointerEvents={isRevealed ? 'none' : 'auto'}
                                    style={[styles.faceAbsolute, { height: heroCardHeight }]}
                                >
                                    <Animated.View style={frontFaceAnimStyle}>
                                        <View
                                            style={[
                                                styles.cardFrontSurface,
                                                { height: heroCardHeight },
                                            ]}
                                        >
                                            <View style={styles.cardBodyCenter}>
                                                <Text
                                                    style={[
                                                        styles.cardFrontText,
                                                        {
                                                            fontSize: frontFontSize,
                                                            lineHeight: Math.round(
                                                                frontFontSize * 1.28,
                                                            ),
                                                        },
                                                    ]}
                                                >
                                                    {frontText}
                                                </Text>
                                            </View>
                                        </View>
                                    </Animated.View>
                                </View>

                                {/* BACK FACE (Answer — Illuminated Warm Gold Stage) */}
                                <View
                                    pointerEvents={isRevealed ? 'auto' : 'none'}
                                    style={[styles.faceAbsolute, { height: heroCardHeight }]}
                                >
                                    <Animated.View style={backFaceAnimStyle}>
                                        <View
                                            style={[
                                                styles.cardBackSurface,
                                                { height: heroCardHeight },
                                            ]}
                                        >
                                            <View style={styles.cardBodyCenter}>
                                                <Text
                                                    style={[
                                                        styles.cardBackText,
                                                        {
                                                            fontSize: backFontSize,
                                                            lineHeight: Math.round(
                                                                backFontSize * 1.32,
                                                            ),
                                                        },
                                                    ]}
                                                >
                                                    {backText}
                                                </Text>
                                            </View>
                                        </View>
                                    </Animated.View>
                                </View>
                            </Pressable>
                        </Animated.View>
                    </View>
                </View>
            </View>

            {/* Bottom Dual 3D Tactile Capsule Dock: Back + Next/Finish */}
            <View
                style={[
                    styles.bottomControlsBar,
                    { paddingBottom: Math.max(insets.bottom, 16) + 10 },
                ]}
            >
                <View style={styles.resultDockRow}>
                    {/* 3D Back Capsule */}
                    <Pressable
                        accessibilityRole="button"
                        accessibilityLabel="Previous card"
                        disabled={!canGoPrev}
                        onPressIn={() => setPrevPressed(true)}
                        onPressOut={() => setPrevPressed(false)}
                        onPress={handlePrev}
                        style={[
                            styles.dockBtnFlexSecondary,
                            !canGoPrev && styles.dockBtnDisabled,
                        ]}
                    >
                        <View style={styles.capsuleBase}>
                            <View
                                style={[
                                    styles.secondaryCapsuleFace,
                                    prevPressed && canGoPrev && styles.capsuleFacePressed,
                                ]}
                            >
                                <View style={styles.backIconBadge}>
                                    <ArrowLeft size={14} color="#FFFFFF" strokeWidth={3} />
                                </View>
                                <Text style={styles.secondaryCapsuleLabel}>Back</Text>
                            </View>
                        </View>
                    </Pressable>

                    {/* 3D Next / Finish Capsule */}
                    <Pressable
                        accessibilityRole="button"
                        accessibilityLabel={isLastCard ? 'Finish deck' : 'Next card'}
                        disabled={isSavingSession || (isGenerating && currentIndex >= cardCount - 1)}
                        onPressIn={() => setNextPressed(true)}
                        onPressOut={() => setNextPressed(false)}
                        onPress={() => void handleNext()}
                        style={[
                            styles.dockBtnFlexPrimary,
                            isGenerating &&
                                currentIndex >= cardCount - 1 &&
                                styles.dockBtnDisabled,
                        ]}
                    >
                        <View style={styles.capsuleBase}>
                            <View
                                style={[
                                    styles.capsuleFace,
                                    nextPressed && styles.capsuleFacePressed,
                                ]}
                            >
                                <View style={styles.checkBadge}>
                                    {isLastCard ? (
                                        <Check size={14} color="#FFD500" strokeWidth={3.2} />
                                    ) : (
                                        <ArrowRight size={14} color="#FFD500" strokeWidth={3} />
                                    )}
                                </View>
                                <Text style={styles.capsuleLabel}>
                                    {isLastCard ? 'Finish' : 'Next'}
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
        stageContainer: {
            flex: 1,
            alignItems: 'center',
            justifyContent: 'center',
            paddingHorizontal: 22,
            paddingBottom: 16,
        },
        deckStackBox: {
            width: '100%',
            position: 'relative',
            alignItems: 'center',
            justifyContent: 'flex-start',
        },
        fannedCardFar: {
            position: 'absolute',
            top: 0,
            width: '92%',
            borderRadius: 32,
            borderCurve: 'continuous',
            backgroundColor: T.isDark ? T.accentSubtle : '#FFF7D6',
            borderWidth: 1.5,
            borderColor: T.isDark ? T.accentBorder : '#F3DC86',
        },
        fannedCardNear: {
            position: 'absolute',
            top: 0,
            width: '96%',
            borderRadius: 32,
            borderCurve: 'continuous',
            backgroundColor: T.isDark ? T.surfaceSubtle : '#EDF2FA',
            borderWidth: 1.5,
            borderColor: T.isDark ? T.border : '#D9E3F2',
        },
        activeCardSlot: {
            position: 'absolute',
            top: 0,
            left: 0,
            right: 0,
        },
        faceAbsolute: {
            position: 'absolute',
            top: 0,
            right: 0,
            bottom: 0,
            left: 0,
        },
        cardFrontSurface: {
            width: '100%',
            backgroundColor: T.card,
            borderRadius: 32,
            borderCurve: 'continuous',
            padding: 28,
            borderWidth: 1.5,
            borderColor: T.borderLight,
            alignItems: 'center',
            justifyContent: 'center',
            ...T.cardShadowHover,
        },
        cardBackSurface: {
            width: '100%',
            backgroundColor: T.isDark ? '#1A170D' : '#FFFDF5',
            borderRadius: 32,
            borderCurve: 'continuous',
            padding: 28,
            borderWidth: 2,
            borderColor: T.accentBorder,
            alignItems: 'center',
            justifyContent: 'center',
            ...T.cardShadowHover,
        },
        cardBodyCenter: {
            flex: 1,
            width: '100%',
            alignItems: 'center',
            justifyContent: 'center',
            paddingHorizontal: 6,
        },
        cardFrontText: {
            fontFamily: 'Allo-Black',
            color: T.ink,
            textAlign: 'center',
            letterSpacing: -0.5,
        },
        cardBackText: {
            fontFamily: 'Allo-Bold',
            color: T.ink,
            textAlign: 'center',
            letterSpacing: -0.3,
        },
        bottomControlsBar: {
            paddingHorizontal: 22,
            paddingTop: 8,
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
            paddingHorizontal: 24,
            borderRadius: 26,
            borderCurve: 'continuous',
            backgroundColor: '#FFD500',
            borderWidth: 2,
            borderColor: T.primarySolid,
        },
        secondaryCapsuleFace: {
            flexDirection: 'row',
            alignItems: 'center',
            justifyContent: 'center',
            gap: 10,
            height: 50,
            paddingHorizontal: 22,
            borderRadius: 26,
            borderCurve: 'continuous',
            backgroundColor: T.card,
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
        backIconBadge: {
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
            fontSize: 38,
            lineHeight: 44,
            letterSpacing: -1,
            textAlign: 'center',
            color: T.ink,
        },
        resultSubcopy: {
            fontFamily: 'Allo-Medium',
            fontSize: 14.5,
            lineHeight: 20,
            color: T.textSecondary,
            textAlign: 'center',
            marginTop: 6,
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
        dockBtnDisabled: {
            opacity: 0.42,
        },
    });
