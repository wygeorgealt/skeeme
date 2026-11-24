import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
    ActivityIndicator,
    type NativeScrollEvent,
    type NativeSyntheticEvent,
    Pressable,
    ScrollView,
    StyleSheet,
    Switch,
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
import TimeIcon from '@/assets/icons/streamline-stickies-duo/Time--Streamline-Stickies.svg';
import PlantIcon from '@/assets/icons/streamline-stickies-duo/Plant-1--Streamline-Stickies.svg';
import SunIcon from '@/assets/icons/streamline-stickies-duo/Sun--Streamline-Stickies.svg';
import RocketIcon from '@/assets/icons/streamline-stickies-duo/Rocket-Launch-Chart--Streamline-Stickies.svg';
import { useDashboardTheme, type DashboardTheme } from '@/components/dashboard/dashboardTokens';
import { Text } from '@/components/ui/Text';
import { TextInput } from '@/components/ui/TextInput';
import { haptics } from '@/lib/haptics';
import type { Difficulty, QuizMode } from '@/components/quiz/QuizTypes';

const QUESTION_STOPS: number[] = [5, 10, 15, 20, 30];
const TIMER_PRESETS: number[] = [5, 15, 25, 45, 60];

const WHEEL_ITEM_WIDTH = 76;
const WHEEL_VISIBLE_ITEMS = 3;
const WHEEL_CONTAINER_WIDTH = WHEEL_ITEM_WIDTH * WHEEL_VISIBLE_ITEMS;
const WHEEL_SIDE_PADDING = (WHEEL_CONTAINER_WIDTH - WHEEL_ITEM_WIDTH) / 2;

const DIFFICULTY_OPTIONS: Array<{
    key: Difficulty;
    label: string;
    icon: typeof PlantIcon;
}> = [
    { key: 'easy', label: 'Easy', icon: PlantIcon },
    { key: 'medium', label: 'Medium', icon: SunIcon },
    { key: 'hard', label: 'Hard', icon: RocketIcon },
];

export interface QuizSetupViewProps {
    mode: QuizMode;
    setMode: (mode: QuizMode) => void;
    topic: string;
    setTopic: (topic: string) => void;
    selectedFile: { name: string; size?: number } | null;
    onClearFile: () => void;
    onPickFile: () => void;
    isProcessingFile: boolean;
    isExtracting: boolean;
    questionCount: string;
    setQuestionCount: (count: string) => void;
    maxCount: number;
    difficulty: Difficulty;
    setDifficulty: (difficulty: Difficulty) => void;
    timerEnabled: boolean;
    setTimerEnabled: (enabled: boolean) => void;
    timerMinutes: string;
    setTimerMinutes: (minutes: string) => void;
    canGenerate: boolean;
    isLoading: boolean;
    onGenerate: () => void;
}

export function QuizSetupView({
    mode,
    setMode,
    topic,
    setTopic,
    selectedFile,
    onClearFile,
    onPickFile,
    isProcessingFile,
    isExtracting,
    questionCount,
    setQuestionCount,
    maxCount,
    difficulty,
    setDifficulty,
    timerEnabled,
    setTimerEnabled,
    timerMinutes,
    setTimerMinutes,
    canGenerate,
    isLoading,
    onGenerate,
}: QuizSetupViewProps) {
    const T = useDashboardTheme();
    const styles = useMemo(() => createStyles(T), [T]);
    const insets = useSafeAreaInsets();
    const reduceMotion = useReducedMotion();

    const stops = useMemo(() => [...QUESTION_STOPS], []);
    const numericCount = parseInt(questionCount, 10) || 10;
    const numericTimer = parseInt(timerMinutes, 10) || 10;
    const countRef = useRef(numericCount);
    const inputRef = useRef<RNTextInput>(null);
    const [capsulePressed, setCapsulePressed] = useState(false);

    // Sync countRef if external state updates
    useEffect(() => {
        countRef.current = numericCount;
    }, [numericCount]);

    // After upgrading from a locked stop (15/20/30), auto-select the exact count tapped
    useFocusEffect(
        useCallback(() => {
            if (maxCount <= 10) return;
            const completed = useUpgradeFlowStore
                .getState()
                .consumeCompletedAction((a) => a.type === 'quiz_length');
            if (completed && completed.type === 'quiz_length' && completed.count <= maxCount) {
                countRef.current = completed.count;
                setQuestionCount(String(completed.count));
            }
        }, [maxCount, setQuestionCount]),
    );

    // Autofocus the quiz card front smoothly after screen entrance
    useEffect(() => {
        if (mode !== 'topic') return;
        const timer = setTimeout(() => {
            inputRef.current?.focus();
        }, 220);
        return () => clearTimeout(timer);
    }, [mode]);

    // Physical 3D Card Stack animations
    const stackDepth = useSharedValue((numericCount - 5) / 25);
    const deckPulse = useSharedValue(1);

    const triggerDeckBounce = useCallback(() => {
        if (reduceMotion) return;
        deckPulse.value = withSequence(
            withTiming(0.975, { duration: 85 }),
            withSpring(1, { damping: 14, stiffness: 260, mass: 0.7 }),
        );
    }, [deckPulse, reduceMotion]);

    useEffect(() => {
        const normalized = Math.max(0, Math.min(1, (numericCount - 5) / 25));
        stackDepth.value = reduceMotion
            ? withTiming(normalized, { duration: 120 })
            : withSpring(normalized, { damping: 16, stiffness: 200, mass: 0.8 });
    }, [numericCount, reduceMotion, stackDepth]);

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

    // Floating 3D Gold/Cobalt Capsule entrance (matches FloatingSaveCapsule)
    const capsuleVisible = canGenerate && !isLoading;
    const capsuleProgress = useSharedValue(capsuleVisible ? 1 : 0);

    useEffect(() => {
        capsuleProgress.value = reduceMotion
            ? withTiming(capsuleVisible ? 1 : 0, { duration: 150 })
            : withSpring(capsuleVisible ? 1 : 0, {
                  damping: 18,
                  stiffness: 240,
                  mass: 0.8,
              });
    }, [capsuleVisible, reduceMotion, capsuleProgress]);

    const capsuleAnimatedStyle = useAnimatedStyle(() => ({
        opacity: capsuleProgress.value,
        transform: [
            { translateY: (1 - capsuleProgress.value) * 76 },
            { scale: 0.9 + capsuleProgress.value * 0.1 },
        ],
    }));

    const handleSelectCount = useCallback(
        (nextCount: number) => {
            if (countRef.current === nextCount) return;
            countRef.current = nextCount;
            setQuestionCount(String(nextCount));
            void haptics.selectionAsync();
            triggerDeckBounce();
        },
        [setQuestionCount, triggerDeckBounce],
    );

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
                {/* 1. Source Switcher above the Quiz Card Stack */}
                <View style={styles.segmentedTrack}>
                    <Pressable
                        accessibilityRole="tab"
                        accessibilityState={{ selected: mode === 'topic' }}
                        onPress={() => {
                            void haptics.selectionAsync();
                            setMode('topic');
                            onClearFile();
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
                        onPress={() => {
                            void haptics.selectionAsync();
                            setMode('file');
                            triggerDeckBounce();
                            if (!selectedFile) onPickFile();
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

                {/* 2. Physical 3D Card Front — The Input IS the Quiz Card */}
                <View style={styles.deckStage}>
                    <View pointerEvents="none" style={StyleSheet.absoluteFill}>
                        <Animated.View style={backCardFarStyle}>
                            <View style={styles.stackBackCardFar} />
                        </Animated.View>
                    </View>
                    <View pointerEvents="none" style={StyleSheet.absoluteFill}>
                        <Animated.View style={backCardMidStyle}>
                            <View style={styles.stackBackCardMid} />
                        </Animated.View>
                    </View>

                    <Animated.View style={frontCardStyle}>
                        <View style={styles.frontCard}>
                            {mode === 'topic' ? (
                                <Pressable
                                    accessible={false}
                                    onPress={() => inputRef.current?.focus()}
                                    style={styles.cardFacePressable}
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
                                        placeholderTextColor={T.textMuted}
                                        selectionColor={T.primary}
                                        style={[
                                            styles.heroInput,
                                            isLongTopic && styles.heroInputCompact,
                                        ]}
                                    />
                                </Pressable>
                            ) : (
                                <Pressable
                                    accessibilityRole="button"
                                    accessibilityLabel="Upload PDF or notes"
                                    onPress={onPickFile}
                                    disabled={isProcessingFile}
                                    style={styles.cardFacePressable}
                                >
                                    {isProcessingFile || isExtracting ? (
                                        <ActivityIndicator
                                            size="small"
                                            color={T.primary}
                                        />
                                    ) : (
                                        <CloudDataTransferIcon width={42} height={42} />
                                    )}
                                    <Text numberOfLines={2} style={styles.uploadCardTitle}>
                                        {isProcessingFile
                                            ? 'Analyzing document...'
                                            : isExtracting
                                              ? 'Extracting document...'
                                              : selectedFile
                                                ? selectedFile.name
                                                : 'Tap to drop slides or notes'}
                                    </Text>
                                    {selectedFile && !isProcessingFile && !isExtracting ? (
                                        <TouchableOpacity
                                            activeOpacity={0.75}
                                            accessibilityRole="button"
                                            accessibilityLabel="Remove selected file"
                                            onPress={() => {
                                                void haptics.selectionAsync();
                                                onClearFile();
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

                {/* 3. Horizontal Tactile Snap Wheel for Question Count */}
                <View style={styles.wheelCard}>
                    <QuizCountCarousel
                        stops={stops}
                        selectedCount={numericCount}
                        maxCount={maxCount}
                        onSelect={handleSelectCount}
                        onLockedPress={(lockedValue) => {
                            void haptics.selectionAsync();
                            useUpgradeFlowStore.getState().setPendingAction({
                                type: 'quiz_length',
                                count: lockedValue,
                            });
                            router.push({
                                pathname: '/paywall' as any,
                                params: {
                                    placement: 'feature_gate_trigger',
                                    feature: 'quiz_length',
                                    count: String(lockedValue),
                                },
                            });
                        }}
                        T={T}
                        styles={styles}
                    />
                </View>

                {/* 4. 3-Column Difficulty Tiles */}
                <View style={styles.difficultyRow}>
                    {DIFFICULTY_OPTIONS.map(({ key, label, icon: DiffIcon }) => {
                        const isActive = difficulty === key;
                        return (
                            <Pressable
                                key={key}
                                accessibilityRole="radio"
                                accessibilityState={{ selected: isActive }}
                                onPress={() => {
                                    void haptics.selectionAsync();
                                    setDifficulty(key);
                                    triggerDeckBounce();
                                }}
                                style={styles.difficultyPressable}
                            >
                                {({ pressed }) => (
                                    <Animated.View
                                        style={[
                                            styles.difficultyTile,
                                            isActive && styles.difficultyTileSelected,
                                            {
                                                transform: [{ scale: pressed ? 0.97 : 1 }],
                                                transitionProperty: 'transform',
                                                transitionDuration: '120ms',
                                                transitionTimingFunction: 'ease-out',
                                            },
                                        ]}
                                    >
                                        <View style={styles.difficultyTopRow}>
                                            <DiffIcon width={28} height={28} />
                                            <View
                                                style={[
                                                    styles.radioCircle,
                                                    isActive && styles.radioCircleSelected,
                                                ]}
                                            >
                                                {isActive ? (
                                                    <Check
                                                        size={12}
                                                        color={T.accentInk}
                                                        strokeWidth={3}
                                                    />
                                                ) : null}
                                            </View>
                                        </View>
                                        <Text style={styles.difficultyLabel}>{label}</Text>
                                    </Animated.View>
                                )}
                            </Pressable>
                        );
                    })}
                </View>

                {/* 5. Compact Quiz Timer Card */}
                <View style={styles.timerCard}>
                    <View style={styles.timerHeaderRow}>
                        <View style={styles.timerTitleGroup}>
                            <TimeIcon width={26} height={26} />
                            <Text style={styles.timerTitle}>Timed quiz</Text>
                        </View>
                        <Switch
                            value={timerEnabled}
                            onValueChange={(next) => {
                                void haptics.selectionAsync();
                                setTimerEnabled(next);
                            }}
                            trackColor={{
                                false: T.border,
                                true: T.primarySolid,
                            }}
                            thumbColor="#FFFFFF"
                            ios_backgroundColor={T.border}
                        />
                    </View>

                    {timerEnabled ? (
                        <View style={styles.timerPresetsRow}>
                            {TIMER_PRESETS.map((val) => {
                                const isSelected = numericTimer === val;
                                return (
                                    <Pressable
                                        key={val}
                                        accessibilityRole="button"
                                        accessibilityState={{ selected: isSelected }}
                                        onPress={() => {
                                            void haptics.selectionAsync();
                                            setTimerMinutes(String(val));
                                        }}
                                        style={[
                                            styles.timerPill,
                                            isSelected && styles.timerPillSelected,
                                        ]}
                                    >
                                        <Text
                                            style={[
                                                styles.timerPillText,
                                                isSelected && styles.timerPillTextSelected,
                                            ]}
                                        >
                                            {val}m
                                        </Text>
                                    </Pressable>
                                );
                            })}
                        </View>
                    ) : null}
                </View>
            </ScrollView>

            {/* 6. Appearing 3D Gold/Cobalt Floating Capsule */}
            <View
                pointerEvents={capsuleVisible ? 'box-none' : 'none'}
                style={[
                    styles.floatingPositioner,
                    { bottom: Math.max(insets.bottom, 16) + 8 },
                ]}
            >
                <Animated.View style={capsuleAnimatedStyle}>
                    <Pressable
                        accessibilityRole="button"
                        accessibilityLabel="Let's Go"
                        disabled={!capsuleVisible}
                        onPressIn={() => setCapsulePressed(true)}
                        onPressOut={() => setCapsulePressed(false)}
                        onPress={() => {
                            void haptics.selectionAsync();
                            onGenerate();
                        }}
                    >
                        <View style={styles.capsuleBase}>
                            <View
                                style={[
                                    styles.capsuleFace,
                                    capsulePressed && styles.capsuleFacePressed,
                                ]}
                            >
                                <View style={styles.checkBadge}>
                                    <Check
                                        size={14}
                                        color="#FFD500"
                                        strokeWidth={3.2}
                                    />
                                </View>
                                <Text style={styles.capsuleLabel}>Let&apos;s Go</Text>
                            </View>
                        </View>
                    </Pressable>
                </Animated.View>
            </View>
        </View>
    );
}

interface QuizCountCarouselProps {
    stops: number[];
    selectedCount: number;
    maxCount: number;
    onSelect: (count: number) => void;
    onLockedPress: (lockedValue: number) => void;
    T: DashboardTheme;
    styles: ReturnType<typeof createStyles>;
}

function QuizCountCarousel({
    stops,
    selectedCount,
    maxCount,
    onSelect,
    onLockedPress,
    T,
    styles,
}: QuizCountCarouselProps) {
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
                        <QuizCountWheelItem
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

interface QuizCountWheelItemProps {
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

function QuizCountWheelItem({
    value,
    index,
    selected,
    locked,
    scrollX,
    reduceMotion,
    T,
    styles,
    onPress,
}: QuizCountWheelItemProps) {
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
                    ? `${value} questions, Pro plan required`
                    : `${value} questions`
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
                            questions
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
            backgroundColor: T.cardElevated,
            borderWidth: 1,
            borderColor: T.border,
            ...T.cardShadow,
        },
        frontCard: {
            minHeight: 210,
            backgroundColor: T.card,
            borderRadius: 28,
            borderCurve: 'continuous',
            borderWidth: 1.5,
            borderColor: T.borderLight,
            ...T.cardShadowHover,
        },
        cardFacePressable: {
            flex: 1,
            minHeight: 210,
            paddingHorizontal: 24,
            paddingVertical: 26,
            alignItems: 'center',
            justifyContent: 'center',
            gap: 12,
        },
        heroInput: {
            width: '100%',
            fontFamily: 'Allo-Black',
            fontSize: 28,
            lineHeight: 34,
            letterSpacing: -0.6,
            color: T.ink,
            textAlign: 'center',
            padding: 0,
        },
        heroInputCompact: {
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
            borderColor: T.accentBorder,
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
            fontSize: 10.5,
            lineHeight: 14,
            color: T.textMuted,
        },
        wheelUnitSelected: {
            color: T.primary,
        },
        difficultyRow: {
            flexDirection: 'row',
            gap: 10,
        },
        difficultyPressable: {
            flex: 1,
        },
        difficultyTile: {
            backgroundColor: T.card,
            borderRadius: T.radii.tile,
            borderCurve: 'continuous',
            borderWidth: 1,
            borderColor: T.borderLight,
            padding: 14,
            minHeight: 92,
            justifyContent: 'space-between',
            ...T.cardShadow,
        },
        difficultyTileSelected: {
            borderWidth: 1.5,
            borderColor: T.primary,
        },
        difficultyTopRow: {
            flexDirection: 'row',
            alignItems: 'flex-start',
            justifyContent: 'space-between',
            marginBottom: 10,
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
            borderColor: T.accentBorder,
        },
        difficultyLabel: {
            fontFamily: 'Allo-Bold',
            fontSize: 14.5,
            lineHeight: 19,
            color: T.ink,
        },
        timerCard: {
            backgroundColor: T.card,
            borderRadius: T.radii.card,
            borderCurve: 'continuous',
            paddingHorizontal: 18,
            paddingVertical: 14,
            borderWidth: 1,
            borderColor: T.borderLight,
            ...T.cardShadow,
        },
        timerHeaderRow: {
            flexDirection: 'row',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 12,
        },
        timerTitleGroup: {
            flexDirection: 'row',
            alignItems: 'center',
            gap: 12,
        },
        timerTitle: {
            fontFamily: 'Allo-Bold',
            fontSize: 15.5,
            lineHeight: 20,
            color: T.ink,
        },
        timerPresetsRow: {
            flexDirection: 'row',
            gap: 8,
            marginTop: 14,
            paddingTop: 14,
            borderTopWidth: StyleSheet.hairlineWidth,
            borderTopColor: T.borderLight,
        },
        timerPill: {
            flex: 1,
            minHeight: 38,
            borderRadius: 12,
            borderCurve: 'continuous',
            alignItems: 'center',
            justifyContent: 'center',
            backgroundColor: T.surface,
            borderWidth: 1,
            borderColor: T.borderLight,
        },
        timerPillSelected: {
            backgroundColor: T.primarySolid,
            borderColor: T.primarySolid,
        },
        timerPillText: {
            fontFamily: 'Allo-Bold',
            fontSize: 13.5,
            color: T.ink,
            fontVariant: ['tabular-nums'],
        },
        timerPillTextSelected: {
            color: '#FFFFFF',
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
        checkBadge: {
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
            fontVariant: ['tabular-nums'],
        },
    });
