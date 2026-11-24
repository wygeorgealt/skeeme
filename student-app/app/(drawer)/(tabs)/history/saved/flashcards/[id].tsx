import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
    ActivityIndicator,
    Alert,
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
import { useLocalSearchParams, router } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';
import * as ExpoHaptics from 'expo-haptics';
import { ArrowLeft, ArrowRight, Check } from 'lucide-react-native';
import RecycleIcon from '@/assets/icons/streamline-stickies-duo/Recycle--Streamline-Stickies.svg';
import { Text } from '@/components/ui/Text';
import { formatMathPlainText } from '@/components/ui/MathText';
import { useDashboardTheme, type DashboardTheme } from '@/components/dashboard/dashboardTokens';
import { AnimatedMascot } from '@/components/AnimatedMascot';
import { haptics } from '@/lib/haptics';
import { getSavedDecks } from '@/lib/offlineSaved';

type SavedDeck = Awaited<ReturnType<typeof getSavedDecks>>[number];

export default function SavedFlashcardsOfflineScreen() {
    const T = useDashboardTheme();
    const styles = useMemo(() => createStyles(T), [T]);
    const { id } = useLocalSearchParams<{ id: string }>();
    const insets = useSafeAreaInsets();
    const { height: windowHeight } = useWindowDimensions();
    const reduceMotion = useReducedMotion();

    const [loading, setLoading] = useState(true);
    const [deck, setDeck] = useState<SavedDeck | null>(null);

    const [currentIndex, setCurrentIndex] = useState(0);
    const [isRevealed, setIsRevealed] = useState(false);
    const [isFinished, setIsFinished] = useState(false);
    const [nextPressed, setNextPressed] = useState(false);
    const [prevPressed, setPrevPressed] = useState(false);
    const [retakePressed, setRetakePressed] = useState(false);

    // 3D Y-axis card flip shared value (0 = front, 180 = back)
    const flipProgress = useSharedValue(0);
    // Card-to-card transition shared values
    const cardScale = useSharedValue(1);
    const cardTranslateX = useSharedValue(0);

    useEffect(() => {
        let mounted = true;
        (async () => {
            try {
                const all = await getSavedDecks();
                const found = all.find((d) => d.id === id);
                if (!mounted) return;
                setDeck(found ?? null);
            } catch {
                Alert.alert('Offline Error', 'Could not load saved deck from offline storage.');
            } finally {
                if (mounted) setLoading(false);
            }
        })();

        return () => {
            mounted = false;
        };
    }, [id]);

    useEffect(() => {
        setCurrentIndex(0);
        setIsRevealed(false);
        setIsFinished(false);
        flipProgress.value = 0;
        cardScale.value = 1;
        cardTranslateX.value = 0;
    }, [id, flipProgress, cardScale, cardTranslateX]);

    const cards = useMemo(() => deck?.cards ?? [], [deck]);
    const cardCount = cards.length;
    const card = cards[currentIndex];
    const remainingAfterCurrent = Math.max(0, cardCount - 1 - currentIndex);

    const heroCardHeight = useMemo(
        () => Math.min(Math.max(windowHeight * 0.52, 360), 450),
        [windowHeight],
    );

    const handleGoBack = useCallback(() => {
        if (router.canGoBack()) {
            router.back();
        } else {
            router.replace('/(drawer)/(tabs)/history' as any);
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

    const handleNext = useCallback(() => {
        if (!card) return;

        if (currentIndex >= cardCount - 1) {
            void haptics.notificationAsync(
                ExpoHaptics.NotificationFeedbackType.Success,
                true,
            );
            setIsFinished(true);
            return;
        }

        void haptics.selectionAsync();
        animateCardChange(1, currentIndex + 1);
    }, [card, currentIndex, cardCount, animateCardChange]);

    const handlePrev = useCallback(() => {
        if (currentIndex <= 0) return;
        void haptics.selectionAsync();
        animateCardChange(-1, currentIndex - 1);
    }, [currentIndex, animateCardChange]);

    const handleRestart = useCallback(() => {
        void haptics.selectionAsync();
        setIsFinished(false);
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

    if (loading) {
        return (
            <View style={[styles.centerRoot, { backgroundColor: T.surface }]}>
                <StatusBar style={T.statusBarStyle} />
                <ActivityIndicator size="small" color={T.primary} />
            </View>
        );
    }

    if (!deck || cardCount === 0) {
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
                        playbackKey="saved-deck-missing"
                    />
                    <Text style={styles.emptyTitle}>Saved deck not found</Text>
                    <Text style={styles.emptySub}>
                        This flashcard deck may have been removed from offline storage.
                    </Text>
                </View>
            </View>
        );
    }

    if (isFinished) {
        return (
            <View style={[styles.root, { backgroundColor: T.surface }]}>
                <StatusBar style={T.statusBarStyle} />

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
                            playbackKey={`offline-deck-done-${id}`}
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
                            accessibilityLabel="Done"
                            onPressIn={() => setNextPressed(true)}
                            onPressOut={() => setNextPressed(false)}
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
                                        nextPressed && styles.capsuleFacePressed,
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

    const progressPct = ((currentIndex + 1) / cardCount) * 100;
    const isLastCard = currentIndex === cardCount - 1;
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
                        {currentIndex + 1} / {cardCount}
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
                        onPressIn={() => setNextPressed(true)}
                        onPressOut={() => setNextPressed(false)}
                        onPress={handleNext}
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
        fillBox: {
            flex: 1,
            width: '100%',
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
