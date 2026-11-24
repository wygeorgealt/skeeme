import { type ComponentRef, useCallback, useMemo, useRef, useState } from 'react';
import {
    type NativeScrollEvent,
    type NativeSyntheticEvent,
    Pressable,
    ScrollView,
    StyleSheet,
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
    type SharedValue,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';
import { useRouter } from 'expo-router';
import { ArrowLeft } from 'lucide-react-native';
import TimeIcon from '@/assets/icons/streamline-stickies-duo/Time--Streamline-Stickies.svg';
import { dailyGoals } from '@/components/onboarding/onboardingContent';
import { FloatingSaveCapsule } from '@/components/dashboard/FloatingSaveCapsule';
import { Text } from '@/components/ui/Text';
import { useAuthStore } from '@/store/authStore';
import { api } from '@/lib/api';
import { haptics } from '@/lib/haptics';
import {
    useDashboardTheme,
    type DashboardTheme,
} from '@/components/dashboard/dashboardTokens';
import type { DailyGoal } from '@/types';

const ITEM_HEIGHT = 56;
const VISIBLE_ITEM_COUNT = 5;
const WHEEL_HEIGHT = ITEM_HEIGHT * VISIBLE_ITEM_COUNT;
const WHEEL_PADDING = (WHEEL_HEIGHT - ITEM_HEIGHT) / 2;

export default function DailyGoalsScreen() {
    const T = useDashboardTheme();
    const styles = useMemo(() => createStyles(T), [T]);
    const insets = useSafeAreaInsets();
    const router = useRouter();
    const user = useAuthStore((s) => s.user);
    const token = useAuthStore((s) => s.token);
    const onboardingData = useAuthStore((s) => s.onboardingData);
    const setOnboardingData = useAuthStore((s) => s.setOnboardingData);
    const updateUser = useAuthStore((s) => s.updateUser);

    const savedGoal =
        user?.ai_preferences?.onboarding_answers?.daily_goal ??
        onboardingData?.daily_goal;
    const initialGoal =
        dailyGoals.find(({ id }) => id === savedGoal)?.id ?? '15';

    const [selectedGoal, setSelectedGoal] = useState<DailyGoal>(initialGoal);
    const selectedGoalRef = useRef<DailyGoal>(initialGoal);
    const isDirty = selectedGoal !== initialGoal;

    const handleSelect = useCallback((id: DailyGoal) => {
        if (selectedGoalRef.current === id) return;
        selectedGoalRef.current = id;
        setSelectedGoal(id);
        void haptics.selectionAsync();
    }, []);

    const goBack = () => {
        if (router.canGoBack()) {
            router.back();
        } else {
            router.replace('/(drawer)/(tabs)/profile' as any);
        }
    };

    const performSave = async () => {
        const currentAnswers = user?.ai_preferences?.onboarding_answers;
        const nextAnswers = {
            learning_goals:
                currentAnswers?.learning_goals ??
                onboardingData?.learning_goals ??
                ['prepare_for_exams'],
            explanation_preference:
                currentAnswers?.explanation_preference ??
                onboardingData?.explanation_preference ??
                'simple',
            study_challenges:
                currentAnswers?.study_challenges ??
                onboardingData?.study_challenges ??
                ['understanding_concepts'],
            reminder_choice:
                currentAnswers?.reminder_choice ??
                onboardingData?.reminder_choice ??
                'evening',
            reminder_enabled:
                currentAnswers?.reminder_enabled ??
                onboardingData?.reminder_enabled ??
                true,
            ...(currentAnswers?.reminder_time || onboardingData?.reminder_time
                ? {
                      reminder_time:
                          currentAnswers?.reminder_time ??
                          onboardingData?.reminder_time,
                  }
                : {}),
            daily_goal: selectedGoal,
        };

        if (token) {
            await api.post('me/onboarding', {
                education_level: user?.ai_preferences?.education_level ?? '',
                field_of_study: user?.ai_preferences?.field_of_study ?? '',
                learning_style: nextAnswers.explanation_preference,
                onboarding_data: nextAnswers,
            });
        }

        await setOnboardingData({ daily_goal: selectedGoal });

        if (user) {
            await updateUser({
                ai_preferences: {
                    ...user.ai_preferences,
                    onboarding_answers: nextAnswers,
                },
            });
        }
    };

    return (
        <View style={[styles.root, { backgroundColor: T.surface }]}>
            <StatusBar style={T.statusBarStyle} />

            {/* Top Header */}
            <View style={[styles.header, { paddingTop: Math.max(insets.top, 16) + 6 }]}>
                <TouchableOpacity
                    activeOpacity={0.78}
                    accessibilityRole="button"
                    accessibilityLabel="Back"
                    onPress={goBack}
                    style={styles.backButton}
                >
                    <ArrowLeft size={20} color={T.ink} strokeWidth={2.5} />
                </TouchableOpacity>
                <Text style={styles.headerTitle}>Daily goals</Text>
            </View>

            <View
                style={[
                    styles.body,
                    { paddingBottom: Math.max(insets.bottom + 96, 112) },
                ]}
            >
                <View style={styles.cardTopBadge}>
                    <View style={styles.iconCircle}>
                        <TimeIcon width={32} height={32} />
                    </View>
                    <Text style={styles.promptText}>
                        How long can we study for?
                    </Text>
                </View>

                <View style={styles.wheelSection}>
                    <DailyGoalCarousel
                        selectedGoal={selectedGoal}
                        onSelect={handleSelect}
                        styles={styles}
                    />
                </View>
            </View>

            {/* Floating Dirty-State 3D Capsule + Full-Screen Faint Skeemy Loader */}
            <FloatingSaveCapsule
                visible={isDirty}
                label={`Save · ${selectedGoal} ${selectedGoal === '1' ? 'min' : 'mins'}`}
                loadingTitle="Setting your daily glow pace..."
                onSave={performSave}
                onSuccess={goBack}
            />
        </View>
    );
}

type DailyGoalsStyles = ReturnType<typeof createStyles>;

interface DailyGoalCarouselProps {
    selectedGoal: DailyGoal;
    onSelect: (id: DailyGoal) => void;
    styles: DailyGoalsStyles;
}

function DailyGoalCarousel({
    selectedGoal,
    onSelect,
    styles,
}: DailyGoalCarouselProps) {
    const reduceMotion = useReducedMotion();
    const selectedIndex = Math.max(
        0,
        dailyGoals.findIndex(({ id }) => id === selectedGoal),
    );
    const scrollY = useSharedValue(selectedIndex * ITEM_HEIGHT);
    const scrollRef = useRef<ComponentRef<typeof ScrollView>>(null);
    const didSetInitialOffset = useRef(false);

    const onScroll = useAnimatedScrollHandler({
        onScroll: (event) => {
            scrollY.set(event.contentOffset.y);
        },
    });

    const handleScrollEnd = ({
        nativeEvent,
    }: NativeSyntheticEvent<NativeScrollEvent>) => {
        const index = Math.max(
            0,
            Math.min(
                dailyGoals.length - 1,
                Math.round(nativeEvent.contentOffset.y / ITEM_HEIGHT),
            ),
        );
        onSelect(dailyGoals[index].id);
    };

    const handleLayout = () => {
        if (didSetInitialOffset.current) return;
        didSetInitialOffset.current = true;
        scrollRef.current?.scrollTo({
            x: 0,
            y: selectedIndex * ITEM_HEIGHT,
            animated: false,
        });
    };

    return (
        <Animated.ScrollView
            ref={scrollRef}
            style={styles.carousel}
            contentContainerStyle={styles.carouselContent}
            contentOffset={{ x: 0, y: selectedIndex * ITEM_HEIGHT }}
            onLayout={handleLayout}
            onScroll={onScroll}
            onMomentumScrollEnd={handleScrollEnd}
            onScrollEndDrag={handleScrollEnd}
            scrollEventThrottle={16}
            snapToInterval={ITEM_HEIGHT}
            snapToAlignment="start"
            decelerationRate="fast"
            showsVerticalScrollIndicator={false}
            bounces={false}
            overScrollMode="never"
        >
            {dailyGoals.map((option, index) => (
                <DailyGoalCarouselItem
                    key={option.id}
                    id={option.id}
                    index={index}
                    selected={selectedGoal === option.id}
                    scrollY={scrollY}
                    reduceMotion={reduceMotion}
                    styles={styles}
                    onPress={() => {
                        onSelect(option.id);
                        scrollRef.current?.scrollTo({
                            x: 0,
                            y: index * ITEM_HEIGHT,
                            animated: !reduceMotion,
                        });
                    }}
                />
            ))}
        </Animated.ScrollView>
    );
}

interface DailyGoalCarouselItemProps {
    id: DailyGoal;
    index: number;
    selected: boolean;
    scrollY: SharedValue<number>;
    reduceMotion: boolean;
    styles: DailyGoalsStyles;
    onPress: () => void;
}

function DailyGoalCarouselItem({
    id,
    index,
    selected,
    scrollY,
    reduceMotion,
    styles,
    onPress,
}: DailyGoalCarouselItemProps) {
    const rowStyle = useAnimatedStyle(() => {
        const distance = (index * ITEM_HEIGHT - scrollY.get()) / ITEM_HEIGHT;

        return {
            opacity: interpolate(
                distance,
                [-2, -1, 0, 1, 2],
                [0.12, 0.38, 1, 0.38, 0.12],
                Extrapolation.CLAMP,
            ),
            transform: [
                {
                    scale: reduceMotion
                        ? 1
                        : interpolate(
                              distance,
                              [-2, -1, 0, 1, 2],
                              [0.84, 0.92, 1, 0.92, 0.84],
                              Extrapolation.CLAMP,
                          ),
                },
            ],
        };
    });

    return (
        <Pressable
            accessibilityRole="button"
            accessibilityLabel={`${id} ${id === '1' ? 'minute' : 'minutes'}`}
            accessibilityState={{ selected }}
            onPress={onPress}
            style={styles.carouselItem}
        >
            <Animated.View style={rowStyle}>
                <View style={styles.carouselRow}>
                    <Text style={styles.carouselNumber}>
                        {id}
                        {selected ? (
                            <Text style={styles.carouselUnit}>
                                {` ${id === '1' ? 'minute' : 'minutes'}`}
                            </Text>
                        ) : null}
                    </Text>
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
        header: {
            flexDirection: 'row',
            alignItems: 'center',
            paddingHorizontal: 20,
            paddingBottom: 16,
            gap: 12,
        },
        backButton: {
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
        headerTitle: {
            fontFamily: 'Allo-Bold',
            fontSize: 23,
            lineHeight: 28,
            color: T.ink,
            letterSpacing: -0.4,
        },
        body: {
            flex: 1,
            paddingHorizontal: 20,
            justifyContent: 'center',
            alignItems: 'center',
        },
        cardTopBadge: {
            alignItems: 'center',
            gap: 8,
            marginBottom: 16,
        },
        iconCircle: {
            width: 44,
            height: 44,
            backgroundColor: 'transparent',
            alignItems: 'center',
            justifyContent: 'center',
        },
        promptText: {
            fontFamily: 'Allo-Bold',
            fontSize: 18,
            lineHeight: 23,
            color: T.ink,
            textAlign: 'center',
        },
        wheelSection: {
            width: '100%',
            height: WHEEL_HEIGHT,
            justifyContent: 'center',
            alignItems: 'center',
        },
        carousel: {
            height: WHEEL_HEIGHT,
            width: '100%',
            flexGrow: 0,
            flexShrink: 0,
        },
        carouselContent: {
            alignItems: 'stretch',
            paddingVertical: WHEEL_PADDING,
        },
        carouselItem: {
            height: ITEM_HEIGHT,
            width: '100%',
            alignItems: 'center',
            justifyContent: 'center',
        },
        carouselRow: {
            height: ITEM_HEIGHT,
            width: '100%',
            alignItems: 'center',
            justifyContent: 'center',
        },
        carouselNumber: {
            minWidth: 68,
            textAlign: 'center',
            fontFamily: 'Allo-Black',
            fontSize: 44,
            lineHeight: 52,
            color: T.ink,
            fontVariant: ['tabular-nums'],
        },
        carouselUnit: {
            fontFamily: 'Allo-Bold',
            fontSize: 19,
            lineHeight: 24,
            color: T.primary,
        },
    });
