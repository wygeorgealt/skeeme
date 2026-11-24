import React, { useCallback, useEffect, useMemo, useRef, useState, type ComponentType } from 'react';
import {
    ActivityIndicator,
    type NativeScrollEvent,
    type NativeSyntheticEvent,
    Pressable,
    ScrollView,
    StyleSheet,
    type TextInput as RNTextInput,
    TouchableOpacity,
    View,
} from 'react-native';
import Animated, {
    Extrapolation,
    interpolate,
    useAnimatedScrollHandler,
    useAnimatedStyle,
    useReducedMotion,
    useSharedValue,
    withSequence,
    withSpring,
    withTiming,
    type SharedValue,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { router, useFocusEffect } from 'expo-router';
import { Check, Lock } from 'lucide-react-native';
import { useUpgradeFlowStore } from '@/store/upgradeFlowStore';
import PenIcon from '@/assets/icons/streamline-stickies-duo/Pen--Streamline-Stickies.svg';
import CloudDataTransferIcon from '@/assets/icons/streamline-stickies-duo/Cloud-Data-Transfer--Streamline-Stickies.svg';
import LibraryResearchIcon from '@/assets/icons/streamline-stickies-duo/Library-Research--Streamline-Stickies.svg';
import GraphBarIcon from '@/assets/icons/streamline-stickies-duo/Graph-Bar--Streamline-Stickies.svg';
import WandIcon from '@/assets/icons/streamline-stickies-duo/Wand--Streamline-Stickies.svg';
import HelpIcon from '@/assets/icons/streamline-stickies-duo/Help--Streamline-Stickies.svg';
import { FloatingSaveCapsule } from '@/components/dashboard/FloatingSaveCapsule';
import { useDashboardTheme, type DashboardTheme } from '@/components/dashboard/dashboardTokens';
import { Text } from '@/components/ui/Text';
import { TextInput } from '@/components/ui/TextInput';
import { haptics } from '@/lib/haptics';

export interface FlashcardGeneratePayload {
    topic?: string;
    count: number;
    contentFocus: string[];
    mode: 'topic' | 'file';
}

interface Props {
    onGenerate: (data: FlashcardGeneratePayload) => Promise<void>;
    onGenerateSuccess?: () => void;
    onPickFile?: () => Promise<void>;
    selectedFile?: { name: string; size?: number } | null;
    isExtracting?: boolean;
    onClearFile?: () => void;
    initialTopic?: string;
    maxCount?: number;
}

const FOCUS_OPTIONS: Array<{
    id: string;
    title: string;
    icon: ComponentType<{ width?: number; height?: number }>;
}> = [
    {
        id: 'concepts',
        title: 'Key concepts',
        icon: LibraryResearchIcon,
    },
    {
        id: 'formulas',
        title: 'Formulas',
        icon: GraphBarIcon,
    },
    {
        id: 'traps',
        title: 'Exam traps',
        icon: WandIcon,
    },
    {
        id: 'qa',
        title: 'Q&A drills',
        icon: HelpIcon,
    },
];

const CARD_STOPS: number[] = [5, 10, 15, 20, 30];

const WHEEL_ITEM_WIDTH = 76;
const WHEEL_VISIBLE_ITEMS = 3;
const WHEEL_CONTAINER_WIDTH = WHEEL_ITEM_WIDTH * WHEEL_VISIBLE_ITEMS;
const WHEEL_SIDE_PADDING = (WHEEL_CONTAINER_WIDTH - WHEEL_ITEM_WIDTH) / 2;

export function FlashcardEditor({
    onGenerate,
    onGenerateSuccess,
    onPickFile,
    selectedFile,
    isExtracting = false,
    onClearFile,
    initialTopic,
    maxCount = 10,
}: Props) {
    const T = useDashboardTheme();
    const styles = useMemo(() => createStyles(T), [T]);
    const insets = useSafeAreaInsets();
    const reduceMotion = useReducedMotion();

    const cardStops = useMemo(() => [...CARD_STOPS], []);

    const [mode, setMode] = useState<'topic' | 'file'>('topic');
    const [topic, setTopic] = useState(initialTopic || '');

    useEffect(() => {
        if (initialTopic && initialTopic.trim()) {
            setTopic(initialTopic);
            setMode('topic');
        }
    }, [initialTopic]);
    const [count, setCount] = useState(() => {
        const unlocked = cardStops.filter((n) => n <= maxCount);
        const preferred = Math.min(15, maxCount);
        return unlocked.includes(preferred)
            ? preferred
            : unlocked[unlocked.length - 1] ?? 10;
    });
    const [selectedFocus, setSelectedFocus] = useState<string>('concepts');

    const countRef = useRef(count);
    const inputRef = useRef<RNTextInput>(null);

    // After upgrading from a locked stop (15/20/30), auto-select the exact count tapped
    useFocusEffect(
        useCallback(() => {
            if (maxCount <= 10) return;
            const completed = useUpgradeFlowStore
                .getState()
                .consumeCompletedAction((a) => a.type === 'flashcard_length');
            if (
                completed &&
                completed.type === 'flashcard_length' &&
                completed.count <= maxCount
            ) {
                countRef.current = completed.count;
                setCount(completed.count);
            }
        }, [maxCount]),
    );

    // Autofocus the flashcard front smoothly after screen entrance
    useEffect(() => {
        if (mode !== 'topic') return;
        const timer = setTimeout(() => {
            inputRef.current?.focus();
        }, 220);
        return () => clearTimeout(timer);
    }, [mode]);

    // Physical 3D Deck Stack shared values
    const stackDepth = useSharedValue((count - 5) / 25);
    const deckPulse = useSharedValue(1);

    const triggerDeckBounce = useCallback(() => {
        if (reduceMotion) return;
        deckPulse.value = withSequence(
            withTiming(0.975, { duration: 85 }),
            withSpring(1, { damping: 14, stiffness: 260, mass: 0.7 }),
        );
    }, [deckPulse, reduceMotion]);

    useEffect(() => {
        const normalized = Math.max(0, Math.min(1, (count - 5) / 25));
        stackDepth.value = reduceMotion
            ? withTiming(normalized, { duration: 120 })
            : withSpring(normalized, { damping: 16, stiffness: 200, mass: 0.8 });
    }, [count, reduceMotion, stackDepth]);

    const backCardFarStyle = useAnimatedStyle(() => {
        const spread = stackDepth.value;
        return {
            flex: 1,
            transform: [
                { translateY: 10 + spread * 4 },
                { rotateZ: `${-3.2 - spread * 1.3}deg` },
                { scale: 0.96 },
            ],
        };
    });

    const backCardMidStyle = useAnimatedStyle(() => {
        const spread = stackDepth.value;
        return {
            flex: 1,
            transform: [
                { translateY: 5 + spread * 2 },
                { rotateZ: `${2.6 + spread * 1.1}deg` },
                { scale: 0.98 },
            ],
        };
    });

    const frontCardStyle = useAnimatedStyle(() => ({
        transform: [{ scale: deckPulse.value }],
    }));

    const handleSelectCount = useCallback(
        (nextCount: number) => {
            if (countRef.current === nextCount) return;
            countRef.current = nextCount;
            setCount(nextCount);
            void haptics.selectionAsync();
            triggerDeckBounce();
        },
        [triggerDeckBounce],
    );

    const selectFocus = (id: string) => {
        if (selectedFocus === id) return;
        void haptics.selectionAsync();
        triggerDeckBounce();
        setSelectedFocus(id);
    };

    const canGenerate =
        mode === 'topic' ? topic.trim().length > 0 : Boolean(selectedFile) && !isExtracting;

    const performGenerate = useCallback(async () => {
        await onGenerate({
            topic: mode === 'topic' ? topic : selectedFile?.name || '',
            count,
            contentFocus: [selectedFocus],
            mode,
        });
    }, [onGenerate, mode, topic, selectedFile, count, selectedFocus]);

    const isLongTopic = topic.length > 34;

    return (
        <View style={styles.root}>
            <ScrollView
                style={styles.scroll}
                contentContainerStyle={[
                    styles.scrollContent,
                    { paddingBottom: Math.max(insets.bottom, 16) + 116 },
                ]}
                showsVerticalScrollIndicator={false}
                keyboardShouldPersistTaps="handled"
            >
                {/* 1. Source Switcher above the Flashcard Stack */}
                <View style={styles.segmentedTrack}>
                    <Pressable
                        accessibilityRole="tab"
                        accessibilityState={{ selected: mode === 'topic' }}
                        onPress={() => {
                            void haptics.selectionAsync();
                            setMode('topic');
                            triggerDeckBounce();
                        }}
                        style={[
                            styles.segmentedTab,
                            mode === 'topic' && styles.segmentedTabActive,
                        ]}
                    >
                        <PenIcon width={17} height={17} />
                        <Text
                            style={[
                                styles.segmentedTabLabel,
                                mode === 'topic' && styles.segmentedTabLabelActive,
                            ]}
                        >
                            Topic
                        </Text>
                    </Pressable>

                    <Pressable
                        accessibilityRole="tab"
                        accessibilityState={{ selected: mode === 'file' }}
                        onPress={async () => {
                            void haptics.selectionAsync();
                            setMode('file');
                            triggerDeckBounce();
                            if (!selectedFile && onPickFile) await onPickFile();
                        }}
                        style={[
                            styles.segmentedTab,
                            mode === 'file' && styles.segmentedTabActive,
                        ]}
                    >
                        <CloudDataTransferIcon width={17} height={17} />
                        <Text
                            style={[
                                styles.segmentedTabLabel,
                                mode === 'file' && styles.segmentedTabLabelActive,
                            ]}
                        >
                            Upload
                        </Text>
                    </Pressable>
                </View>

                {/* 2. Physical 3D Flashcard Front — The Input IS the Flashcard */}
                <View style={styles.deckStage}>
                    <View pointerEvents="none" style={styles.stackCardSlot}>
                        <Animated.View style={backCardFarStyle}>
                            <View style={styles.stackBackCardFar} />
                        </Animated.View>
                    </View>
                    <View pointerEvents="none" style={styles.stackCardSlot}>
                        <Animated.View style={backCardMidStyle}>
                            <View style={styles.stackBackCardMid} />
                        </Animated.View>
                    </View>

                    <Animated.View style={frontCardStyle}>
                        <View style={styles.frontFlashcard}>
                            {mode === 'topic' ? (
                                <Pressable
                                    accessible={false}
                                    onPress={() => inputRef.current?.focus()}
                                    style={styles.flashcardFacePressable}
                                >
                                    <TextInput
                                        ref={inputRef}
                                        value={topic}
                                        onChangeText={setTopic}
                                        multiline
                                        blurOnSubmit
                                        returnKeyType="done"
                                        textAlign="center"
                                        textAlignVertical="center"
                                        selectionColor={T.primary}
                                        style={[
                                            styles.flashcardHeroInput,
                                            isLongTopic && styles.flashcardHeroInputCompact,
                                        ]}
                                    />
                                </Pressable>
                            ) : (
                                <Pressable
                                    accessibilityRole="button"
                                    accessibilityLabel="Upload PDF or notes"
                                    onPress={onPickFile}
                                    style={styles.flashcardFacePressable}
                                >
                                    {isExtracting ? (
                                        <ActivityIndicator
                                            size="small"
                                            color={T.primary}
                                        />
                                    ) : (
                                        <CloudDataTransferIcon width={42} height={42} />
                                    )}
                                    <Text numberOfLines={2} style={styles.uploadCardTitle}>
                                        {isExtracting
                                            ? 'Extracting document...'
                                            : selectedFile
                                              ? selectedFile.name
                                              : 'Tap to drop slides or notes'}
                                    </Text>
                                    {selectedFile && !isExtracting ? (
                                        <TouchableOpacity
                                            activeOpacity={0.75}
                                            accessibilityRole="button"
                                            accessibilityLabel="Remove selected file"
                                            onPress={() => {
                                                void haptics.selectionAsync();
                                                onClearFile?.();
                                                triggerDeckBounce();
                                            }}
                                            style={styles.removeFileBtn}
                                        >
                                            <Text style={styles.removeFileText}>Remove file</Text>
                                        </TouchableOpacity>
                                    ) : null}
                                </Pressable>
                            )}
                        </View>
                    </Animated.View>
                </View>

                {/* 3. Horizontal Tactile Snap Wheel for Card Count */}
                <View style={styles.wheelCard}>
                    <DeckCountCarousel
                        stops={cardStops}
                        selectedCount={count}
                        maxCount={maxCount}
                        onSelect={handleSelectCount}
                        onLockedPress={(lockedValue) => {
                            void haptics.selectionAsync();
                            useUpgradeFlowStore.getState().setPendingAction({
                                type: 'flashcard_length',
                                count: lockedValue,
                            });
                            router.push({
                                pathname: '/paywall' as any,
                                params: {
                                    placement: 'feature_gate_trigger',
                                    feature: 'flashcard_length',
                                    count: String(lockedValue),
                                },
                            });
                        }}
                        T={T}
                        styles={styles}
                    />
                </View>

                {/* 4. Single-Select 2x2 Bento Grid */}
                <View style={styles.bentoGrid}>
                    {FOCUS_OPTIONS.map(({ id, title, icon: FocusIcon }) => {
                        const isActive = selectedFocus === id;
                        return (
                            <Pressable
                                key={id}
                                accessibilityRole="radio"
                                accessibilityState={{ selected: isActive }}
                                onPress={() => selectFocus(id)}
                                style={styles.bentoPressable}
                            >
                                {({ pressed }) => (
                                    <Animated.View
                                        style={[
                                            styles.bentoTile,
                                            isActive && styles.bentoTileSelected,
                                            {
                                                transform: [{ scale: pressed ? 0.97 : 1 }],
                                                transitionProperty: 'transform',
                                                transitionDuration: '120ms',
                                                transitionTimingFunction: 'ease-out',
                                            },
                                        ]}
                                    >
                                        <View style={styles.bentoTopRow}>
                                            <View style={styles.bareBentoIcon}>
                                                <FocusIcon width={30} height={30} />
                                            </View>
                                            <View
                                                style={[
                                                    styles.radioCircle,
                                                    isActive && styles.radioCircleSelected,
                                                ]}
                                            >
                                                {isActive ? (
                                                    <Check
                                                        size={13}
                                                        color={T.accentInk}
                                                        strokeWidth={3}
                                                    />
                                                ) : null}
                                            </View>
                                        </View>

                                        <Text style={styles.bentoTitle}>{title}</Text>
                                    </Animated.View>
                                )}
                            </Pressable>
                        );
                    })}
                </View>
            </ScrollView>

            {/* 5. Appearing 3D Gold/Cobalt Floating Capsule + Full-Screen Skeemy Light-Up */}
            <FloatingSaveCapsule
                visible={canGenerate}
                label="Let's Go"
                loadingTitle={`Lighting up your ${count}-card deck...`}
                onSave={performGenerate}
                onSuccess={() => {
                    onGenerateSuccess?.();
                }}
            />
        </View>
    );
}

interface DeckCountCarouselProps {
    stops: number[];
    selectedCount: number;
    maxCount: number;
    onSelect: (count: number) => void;
    onLockedPress: (lockedValue: number) => void;
    T: DashboardTheme;
    styles: ReturnType<typeof createStyles>;
}

function DeckCountCarousel({
    stops,
    selectedCount,
    maxCount,
    onSelect,
    onLockedPress,
    T,
    styles,
}: DeckCountCarouselProps) {
    const reduceMotion = useReducedMotion();
    const selectedIndex = Math.max(0, stops.indexOf(selectedCount));
    const scrollX = useSharedValue(selectedIndex * WHEEL_ITEM_WIDTH);
    const scrollRef = useRef<ScrollView>(null);
    const didInitRef = useRef(false);

    const onScroll = useAnimatedScrollHandler({
        onScroll: (event) => {
            scrollX.set(event.contentOffset.x);
        },
    });

    const handleScrollEnd = ({
        nativeEvent,
    }: NativeSyntheticEvent<NativeScrollEvent>) => {
        const index = Math.max(
            0,
            Math.min(
                stops.length - 1,
                Math.round(nativeEvent.contentOffset.x / WHEEL_ITEM_WIDTH),
            ),
        );
        const landedValue = stops[index];
        if (landedValue > maxCount) {
            const fallbackIndex = Math.max(
                0,
                stops.reduce((acc, v, i) => (v <= maxCount ? i : acc), 0),
            );
            scrollRef.current?.scrollTo({
                x: fallbackIndex * WHEEL_ITEM_WIDTH,
                y: 0,
                animated: !reduceMotion,
            });
            onSelect(stops[fallbackIndex]);
            onLockedPress(landedValue);
            return;
        }
        onSelect(landedValue);
    };

    useEffect(() => {
        if (!didInitRef.current) return;
        scrollRef.current?.scrollTo({
            x: selectedIndex * WHEEL_ITEM_WIDTH,
            y: 0,
            animated: !reduceMotion,
        });
    }, [selectedIndex, reduceMotion]);

    const handleLayout = () => {
        if (didInitRef.current) return;
        didInitRef.current = true;
        scrollRef.current?.scrollTo({
            x: selectedIndex * WHEEL_ITEM_WIDTH,
            y: 0,
            animated: false,
        });
    };

    return (
        <View style={styles.wheelOuter}>
            <View pointerEvents="none" style={styles.wheelCenterHighlight} />
            <Animated.ScrollView
                ref={scrollRef}
                horizontal
                style={styles.wheelScroll}
                contentContainerStyle={styles.wheelScrollContent}
                contentOffset={{ x: selectedIndex * WHEEL_ITEM_WIDTH, y: 0 }}
                onLayout={handleLayout}
                onScroll={onScroll}
                onMomentumScrollEnd={handleScrollEnd}
                onScrollEndDrag={handleScrollEnd}
                scrollEventThrottle={16}
                snapToInterval={WHEEL_ITEM_WIDTH}
                snapToAlignment="start"
                decelerationRate="fast"
                showsHorizontalScrollIndicator={false}
                bounces={false}
                overScrollMode="never"
            >
                {stops.map((value, index) => {
                    const locked = value > maxCount;
                    return (
                        <DeckCountWheelItem
                            key={value}
                            value={value}
                            index={index}
                            selected={selectedCount === value}
                            locked={locked}
                            scrollX={scrollX}
                            reduceMotion={reduceMotion}
                            T={T}
                            styles={styles}
                            onPress={() => {
                                if (locked) {
                                    onLockedPress(value);
                                    return;
                                }
                                onSelect(value);
                                scrollRef.current?.scrollTo({
                                    x: index * WHEEL_ITEM_WIDTH,
                                    y: 0,
                                    animated: !reduceMotion,
                                });
                            }}
                        />
                    );
                })}
            </Animated.ScrollView>
        </View>
    );
}

interface DeckCountWheelItemProps {
    value: number;
    index: number;
    selected: boolean;
    locked: boolean;
    scrollX: SharedValue<number>;
    reduceMotion: boolean;
    T: DashboardTheme;
    styles: ReturnType<typeof createStyles>;
    onPress: () => void;
}

function DeckCountWheelItem({
    value,
    index,
    selected,
    locked,
    scrollX,
    reduceMotion,
    T,
    styles,
    onPress,
}: DeckCountWheelItemProps) {
    const itemAnimatedStyle = useAnimatedStyle(() => {
        const distance = (index * WHEEL_ITEM_WIDTH - scrollX.get()) / WHEEL_ITEM_WIDTH;
        return {
            opacity: interpolate(
                distance,
                [-2, -1, 0, 1, 2],
                [0.24, 0.52, 1, 0.52, 0.24],
                Extrapolation.CLAMP,
            ),
            transform: [
                {
                    scale: reduceMotion
                        ? 1
                        : interpolate(
                              distance,
                              [-2, -1, 0, 1, 2],
                              [0.8, 0.9, 1, 0.9, 0.8],
                              Extrapolation.CLAMP,
                          ),
                },
            ],
        };
    });

    return (
        <Pressable
            accessibilityRole="button"
            accessibilityLabel={
                locked
                    ? `${value} flashcards, Pro plan required`
                    : `${value} flashcards`
            }
            accessibilityState={{ selected }}
            onPress={onPress}
            style={styles.wheelItem}
        >
            <Animated.View style={itemAnimatedStyle}>
                <View style={styles.wheelItemInner}>
                    <View style={styles.wheelNumberWrap}>
                        <Text
                            style={[
                                styles.wheelNumber,
                                locked && styles.wheelNumberLocked,
                            ]}
                        >
                            {value}
                        </Text>
                        {locked ? (
                            <View style={styles.wheelLockBadge}>
                                <Lock
                                    size={11}
                                    color={T.accentInk}
                                    strokeWidth={2.7}
                                />
                            </View>
                        ) : null}
                    </View>
                    <View style={styles.wheelUnitWrap}>
                        <Text
                            style={[
                                styles.wheelUnit,
                                selected && styles.wheelUnitSelected,
                            ]}
                        >
                            cards
                        </Text>
                    </View>
                </View>
            </Animated.View>
        </Pressable>
    );
}

const createStyles = (T: DashboardTheme) =>
    StyleSheet.create({
        root: {
            flex: 1,
        },
        scroll: {
            flex: 1,
        },
        scrollContent: {
            paddingHorizontal: 20,
            paddingTop: 8,
            gap: 18,
        },
        segmentedTrack: {
            flexDirection: 'row',
            backgroundColor: T.surfaceSubtle,
            borderRadius: T.radii.control,
            borderCurve: 'continuous',
            padding: 4,
            gap: 4,
        },
        segmentedTab: {
            flex: 1,
            minHeight: 40,
            borderRadius: 12,
            borderCurve: 'continuous',
            flexDirection: 'row',
            alignItems: 'center',
            justifyContent: 'center',
            gap: 7,
        },
        segmentedTabActive: {
            backgroundColor: T.card,
            ...T.cardShadow,
        },
        segmentedTabLabel: {
            fontFamily: 'Allo-Bold',
            fontSize: 13.5,
            color: T.textSecondary,
        },
        segmentedTabLabelActive: {
            color: T.primary,
        },
        deckStage: {
            position: 'relative',
            marginBottom: 8,
        },
        stackCardSlot: {
            position: 'absolute',
            top: 0,
            right: 0,
            bottom: 0,
            left: 0,
        },
        stackBackCardFar: {
            flex: 1,
            borderRadius: 28,
            borderCurve: 'continuous',
            backgroundColor: T.accentSubtle,
            borderWidth: 1.5,
            borderColor: T.accentBorder,
        },
        stackBackCardMid: {
            flex: 1,
            borderRadius: 28,
            borderCurve: 'continuous',
            backgroundColor: T.isDark ? T.surfaceSubtle : '#FFFFFF',
            borderWidth: 1,
            borderColor: T.border,
            ...T.cardShadow,
        },
        frontFlashcard: {
            minHeight: 224,
            backgroundColor: T.card,
            borderRadius: 28,
            borderCurve: 'continuous',
            borderWidth: 1.5,
            borderColor: T.borderLight,
            ...T.cardShadowHover,
        },
        flashcardFacePressable: {
            flex: 1,
            minHeight: 224,
            paddingHorizontal: 24,
            paddingVertical: 28,
            alignItems: 'center',
            justifyContent: 'center',
            gap: 12,
        },
        flashcardHeroInput: {
            width: '100%',
            fontFamily: 'Allo-Black',
            fontSize: 28,
            lineHeight: 34,
            letterSpacing: -0.6,
            color: T.ink,
            textAlign: 'center',
            padding: 0,
        },
        flashcardHeroInputCompact: {
            fontSize: 22,
            lineHeight: 28,
            letterSpacing: -0.4,
        },
        uploadCardTitle: {
            fontFamily: 'Allo-Black',
            fontSize: 20,
            lineHeight: 26,
            letterSpacing: -0.3,
            color: T.ink,
            textAlign: 'center',
        },
        removeFileBtn: {
            marginTop: 4,
            paddingHorizontal: 14,
            paddingVertical: 6,
        },
        removeFileText: {
            fontFamily: 'Allo-Bold',
            fontSize: 13,
            color: T.destructive,
        },
        wheelCard: {
            backgroundColor: T.card,
            borderRadius: T.radii.card,
            borderCurve: 'continuous',
            paddingVertical: 16,
            paddingHorizontal: 14,
            borderWidth: 1,
            borderColor: T.borderLight,
            alignItems: 'center',
            ...T.cardShadow,
        },
        wheelOuter: {
            width: WHEEL_CONTAINER_WIDTH,
            height: 78,
            alignItems: 'center',
            justifyContent: 'center',
            position: 'relative',
        },
        wheelCenterHighlight: {
            position: 'absolute',
            width: WHEEL_ITEM_WIDTH + 6,
            height: 72,
            borderRadius: 18,
            borderCurve: 'continuous',
            backgroundColor: T.surface,
            borderWidth: 1.5,
            borderColor: T.primary,
        },
        wheelScroll: {
            width: WHEEL_CONTAINER_WIDTH,
            height: 78,
            flexGrow: 0,
        },
        wheelScrollContent: {
            paddingHorizontal: WHEEL_SIDE_PADDING,
            alignItems: 'center',
        },
        wheelItem: {
            width: WHEEL_ITEM_WIDTH,
            height: 78,
            alignItems: 'center',
            justifyContent: 'center',
        },
        wheelItemInner: {
            width: WHEEL_ITEM_WIDTH,
            alignItems: 'center',
            justifyContent: 'center',
        },
        wheelNumberWrap: {
            width: WHEEL_ITEM_WIDTH,
            alignItems: 'center',
            justifyContent: 'center',
            position: 'relative',
        },
        wheelNumber: {
            textAlign: 'center',
            fontFamily: 'Allo-Black',
            fontSize: 32,
            lineHeight: 36,
            color: T.ink,
            fontVariant: ['tabular-nums'],
        },
        wheelNumberLocked: {
            color: T.textSecondary,
        },
        wheelLockBadge: {
            position: 'absolute',
            top: -4,
            right: 6,
            width: 20,
            height: 20,
            borderRadius: 10,
            borderCurve: 'continuous',
            backgroundColor: T.accentSoft,
            borderWidth: 1,
            borderColor: T.isDark ? T.accentBorder : '#FFC21C',
            alignItems: 'center',
            justifyContent: 'center',
        },
        wheelUnitWrap: {
            width: WHEEL_ITEM_WIDTH,
            alignItems: 'center',
            justifyContent: 'center',
            marginTop: 2,
        },
        wheelUnit: {
            textAlign: 'center',
            fontFamily: 'Allo-Bold',
            fontSize: 11,
            lineHeight: 14,
            color: T.textMuted,
        },
        wheelUnitSelected: {
            color: T.primary,
        },
        bentoGrid: {
            flexDirection: 'row',
            flexWrap: 'wrap',
            gap: 12,
        },
        bentoPressable: {
            flexGrow: 1,
            flexBasis: '46%',
        },
        bentoTile: {
            minHeight: 112,
            backgroundColor: T.card,
            borderRadius: T.radii.tile,
            borderCurve: 'continuous',
            padding: 16,
            borderWidth: 1,
            borderColor: T.borderLight,
            justifyContent: 'space-between',
            ...T.cardShadow,
        },
        bentoTileSelected: {
            borderWidth: 1.5,
            borderColor: T.primary,
        },
        bentoTopRow: {
            flexDirection: 'row',
            alignItems: 'flex-start',
            justifyContent: 'space-between',
            marginBottom: 14,
        },
        bareBentoIcon: {
            width: 32,
            height: 32,
            backgroundColor: 'transparent',
            alignItems: 'center',
            justifyContent: 'center',
        },
        radioCircle: {
            width: 22,
            height: 22,
            borderRadius: 11,
            borderCurve: 'continuous',
            borderWidth: 1.5,
            borderColor: T.border,
            backgroundColor: T.surface,
            alignItems: 'center',
            justifyContent: 'center',
        },
        radioCircleSelected: {
            backgroundColor: T.accentSoft,
            borderColor: T.isDark ? T.accentBorder : '#FFC21C',
        },
        bentoTitle: {
            fontFamily: 'Allo-Bold',
            fontSize: 15,
            lineHeight: 20,
            color: T.ink,
        },
    });
