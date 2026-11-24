import { useMemo, useState, type ComponentType } from 'react';
import {
    Pressable,
    ScrollView,
    StyleSheet,
    TouchableOpacity,
    View,
} from 'react-native';
import Animated from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';
import { useRouter } from 'expo-router';
import { ArrowLeft, Check } from 'lucide-react-native';
import SunIcon from '@/assets/icons/streamline-stickies-duo/Sun--Streamline-Stickies.svg';
import SunCloudIcon from '@/assets/icons/streamline-stickies-duo/Sun-Clound-Weather--Streamline-Stickies.svg';
import TimeIcon from '@/assets/icons/streamline-stickies-duo/Time--Streamline-Stickies.svg';
import DateTimeIcon from '@/assets/icons/streamline-stickies-duo/Date-Time-Setting--Streamline-Stickies.svg';
import OnOffIcon from '@/assets/icons/streamline-stickies-duo/On-Off-1--Streamline-Stickies.svg';
import { FloatingSaveCapsule } from '@/components/dashboard/FloatingSaveCapsule';
import { Text } from '@/components/ui/Text';
import { useAuthStore } from '@/store/authStore';
import { api } from '@/lib/api';
import {
    cancelDailyLearningReminder,
    scheduleDailyLearningReminder,
} from '@/lib/notifications';
import { haptics } from '@/lib/haptics';
import {
    useDashboardTheme,
    type DashboardTheme,
} from '@/components/dashboard/dashboardTokens';
import type { ReminderChoice } from '@/types';

interface ReminderWindowOption {
    id: ReminderChoice;
    label: string;
    timeDisplay: string;
    time24: string;
    icon: ComponentType<{ width?: number; height?: number }>;
}

const REMINDER_GRID_WINDOWS: ReminderWindowOption[] = [
    {
        id: 'morning',
        label: 'Morning',
        timeDisplay: '8:00 AM',
        time24: '08:00',
        icon: SunIcon,
    },
    {
        id: 'afternoon',
        label: 'Afternoon',
        timeDisplay: '1:00 PM',
        time24: '13:00',
        icon: SunCloudIcon,
    },
    {
        id: 'evening',
        label: 'Evening',
        timeDisplay: '7:00 PM',
        time24: '19:00',
        icon: TimeIcon,
    },
    {
        id: 'custom',
        label: 'Night-owl',
        timeDisplay: '9:00 PM',
        time24: '21:00',
        icon: DateTimeIcon,
    },
];

const REMINDER_OFF_OPTION: ReminderWindowOption = {
    id: 'none',
    label: 'No reminders for now',
    timeDisplay: 'Off',
    time24: '',
    icon: OnOffIcon,
};

const ALL_REMINDER_OPTIONS: ReminderWindowOption[] = [
    ...REMINDER_GRID_WINDOWS,
    REMINDER_OFF_OPTION,
];

function resolveInitialChoice(
    choice?: ReminderChoice,
    enabled?: boolean,
    time24?: string,
): ReminderChoice {
    if (enabled === false || choice === 'none') return 'none';
    if (time24 === '08:00') return 'morning';
    if (time24 === '13:00') return 'afternoon';
    if (time24 === '21:00') return 'custom';
    if (time24 === '19:00') return 'evening';
    if (choice && ['morning', 'afternoon', 'evening', 'custom'].includes(choice)) {
        return choice;
    }
    return 'evening';
}

export default function RemindersSettingsScreen() {
    const T = useDashboardTheme();
    const styles = useMemo(() => createStyles(T), [T]);
    const insets = useSafeAreaInsets();
    const router = useRouter();
    const user = useAuthStore((s) => s.user);
    const token = useAuthStore((s) => s.token);
    const onboardingData = useAuthStore((s) => s.onboardingData);
    const notificationsEnabled = useAuthStore((s) => s.notificationsEnabled);
    const setOnboardingData = useAuthStore((s) => s.setOnboardingData);
    const setNotificationsEnabled = useAuthStore((s) => s.setNotificationsEnabled);
    const updateUser = useAuthStore((s) => s.updateUser);

    const savedAnswers = user?.ai_preferences?.onboarding_answers;
    const initialChoice = resolveInitialChoice(
        savedAnswers?.reminder_choice ?? onboardingData?.reminder_choice,
        savedAnswers?.reminder_enabled ??
            onboardingData?.reminder_enabled ??
            (user ? notificationsEnabled : true),
        savedAnswers?.reminder_time ?? onboardingData?.reminder_time,
    );

    const [selectedChoice, setSelectedChoice] = useState<ReminderChoice>(initialChoice);
    const isDirty = selectedChoice !== initialChoice;

    const activeOption =
        ALL_REMINDER_OPTIONS.find((item) => item.id === selectedChoice) ??
        REMINDER_GRID_WINDOWS[2];
    const isEnabled = selectedChoice !== 'none';

    const goBack = () => {
        if (router.canGoBack()) {
            router.back();
        } else {
            router.replace('/(drawer)/(tabs)/profile' as any);
        }
    };

    const performSave = async () => {
        const nextTime24 = activeOption.time24;

        const nextAnswers = {
            learning_goals:
                savedAnswers?.learning_goals ??
                onboardingData?.learning_goals ??
                ['prepare_for_exams'],
            explanation_preference:
                savedAnswers?.explanation_preference ??
                onboardingData?.explanation_preference ??
                'simple',
            study_challenges:
                savedAnswers?.study_challenges ??
                onboardingData?.study_challenges ??
                ['understanding_concepts'],
            daily_goal:
                savedAnswers?.daily_goal ?? onboardingData?.daily_goal ?? '15',
            reminder_choice: selectedChoice,
            reminder_enabled: isEnabled,
            ...(nextTime24 ? { reminder_time: nextTime24 } : {}),
        };

        if (token) {
            await api.post('me/onboarding', {
                education_level: user?.ai_preferences?.education_level ?? '',
                field_of_study: user?.ai_preferences?.field_of_study ?? '',
                learning_style: nextAnswers.explanation_preference,
                onboarding_data: nextAnswers,
            });
        }

        try {
            if (isEnabled && nextTime24) {
                const [h, m] = nextTime24.split(':').map(Number);
                await scheduleDailyLearningReminder(h, m);
            } else {
                await cancelDailyLearningReminder();
            }
        } catch {
            // Continue updating app preference state even in simulator / unsupported env
        }

        await setNotificationsEnabled(isEnabled);
        await setOnboardingData({
            reminder_choice: selectedChoice,
            reminder_enabled: isEnabled,
            ...(nextTime24 ? { reminder_time: nextTime24 } : { reminder_time: undefined }),
        });

        if (user) {
            await updateUser({
                notifications_enabled: isEnabled,
                ai_preferences: {
                    ...user.ai_preferences,
                    onboarding_answers: nextAnswers,
                },
            });
        }
    };

    const isNoneSelected = selectedChoice === 'none';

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
                <Text style={styles.headerTitle}>Reminders</Text>
            </View>

            <ScrollView
                contentContainerStyle={[
                    styles.scrollContent,
                    { paddingBottom: Math.max(insets.bottom + 110, 130) },
                ]}
                showsVerticalScrollIndicator={false}
            >
                {/* Hero Schedule Summary Card */}
                <View style={styles.heroCard}>
                    <View style={styles.heroTopRow}>
                        <View
                            style={[
                                styles.heroIconWrap,
                                !isEnabled && styles.heroIconWrapPaused,
                            ]}
                        >
                            <DateTimeIcon width={36} height={36} />
                        </View>
                        <View style={styles.heroCopyCol}>
                            <View style={styles.heroValueRow}>
                                <Text style={styles.heroValue}>
                                    {isEnabled ? activeOption.timeDisplay : 'Paused'}
                                </Text>
                                <View
                                    style={[
                                        styles.statusBadge,
                                        !isEnabled && styles.statusBadgePaused,
                                    ]}
                                >
                                    <Text
                                        style={[
                                            styles.statusBadgeText,
                                            !isEnabled && styles.statusBadgeTextPaused,
                                        ]}
                                    >
                                        {isEnabled ? 'Active daily' : 'Off'}
                                    </Text>
                                </View>
                            </View>
                        </View>
                    </View>
                </View>

                <Text style={styles.sectionHeader}>DAILY REMINDER WINDOW</Text>

                {/* 2x2 Grid Time Windows */}
                <View style={styles.gridList}>
                    {REMINDER_GRID_WINDOWS.map(
                        ({ id, label, timeDisplay, icon: WindowIcon }) => {
                            const isSelected = selectedChoice === id;
                            return (
                                <Pressable
                                    key={id}
                                    accessibilityRole="radio"
                                    accessibilityState={{ checked: isSelected }}
                                    accessibilityLabel={`${label}, ${timeDisplay}`}
                                    onPress={() => {
                                        void haptics.selectionAsync();
                                        setSelectedChoice(id);
                                    }}
                                    style={[
                                        styles.gridCard,
                                        isSelected && styles.cardSelected,
                                    ]}
                                >
                                    {({ pressed }) => (
                                        <Animated.View
                                            style={[
                                                styles.gridCardInner,
                                                {
                                                    transform: [
                                                        { scale: pressed ? 0.98 : 1 },
                                                    ],
                                                    transitionProperty: 'transform',
                                                    transitionDuration: '120ms',
                                                    transitionTimingFunction: 'ease-out',
                                                },
                                            ]}
                                        >
                                            <View style={styles.gridTopRow}>
                                                <Animated.View
                                                    style={[
                                                        styles.optionIconWrap,
                                                        isSelected &&
                                                            styles.optionIconWrapSelected,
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
                                                    <WindowIcon width={32} height={32} />
                                                </Animated.View>

                                                <View
                                                    style={[
                                                        styles.radioCircle,
                                                        isSelected &&
                                                            styles.radioCircleSelected,
                                                    ]}
                                                >
                                                    {isSelected ? (
                                                        <Check
                                                            size={14}
                                                            color={T.accentInk}
                                                            strokeWidth={3}
                                                        />
                                                    ) : null}
                                                </View>
                                            </View>

                                            <View style={styles.gridBottomGroup}>
                                                <Text style={styles.gridTitle}>
                                                    {label}
                                                </Text>
                                                <View
                                                    style={[
                                                        styles.timeChip,
                                                        isSelected &&
                                                            styles.timeChipSelected,
                                                    ]}
                                                >
                                                    <Text
                                                        style={[
                                                            styles.timeChipText,
                                                            isSelected &&
                                                                styles.timeChipTextSelected,
                                                        ]}
                                                    >
                                                        {timeDisplay}
                                                    </Text>
                                                </View>
                                            </View>
                                        </Animated.View>
                                    )}
                                </Pressable>
                            );
                        },
                    )}
                </View>

                {/* Normal Full-Width Card for Pause Reminders */}
                <Pressable
                    accessibilityRole="radio"
                    accessibilityState={{ checked: isNoneSelected }}
                    accessibilityLabel={REMINDER_OFF_OPTION.label}
                    onPress={() => {
                        void haptics.selectionAsync();
                        setSelectedChoice('none');
                    }}
                    style={[
                        styles.optionCard,
                        isNoneSelected && styles.cardSelected,
                    ]}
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
                            <View style={styles.optionRow}>
                                <Animated.View
                                    style={[
                                        styles.optionIconWrap,
                                        isNoneSelected && styles.optionIconWrapSelected,
                                        {
                                            transform: [{ scale: pressed ? 0.92 : 1 }],
                                            transitionProperty: 'transform',
                                            transitionDuration: '120ms',
                                            transitionTimingFunction: 'ease-out',
                                        },
                                    ]}
                                >
                                    <OnOffIcon width={32} height={32} />
                                </Animated.View>

                                <Text style={styles.optionTitle}>
                                    {REMINDER_OFF_OPTION.label}
                                </Text>

                                <View
                                    style={[
                                        styles.radioCircle,
                                        isNoneSelected && styles.radioCircleSelected,
                                    ]}
                                >
                                    {isNoneSelected ? (
                                        <Check
                                            size={14}
                                            color={T.accentInk}
                                            strokeWidth={3}
                                        />
                                    ) : null}
                                </View>
                            </View>
                        </Animated.View>
                    )}
                </Pressable>
            </ScrollView>

            {/* Floating Dirty-State 3D Capsule + Full-Screen Faint Skeemy Loader */}
            <FloatingSaveCapsule
                visible={isDirty}
                label="Save reminder"
                loadingTitle="Locking in your study reminder..."
                onSave={performSave}
                onSuccess={goBack}
            />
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
        scrollContent: {
            paddingHorizontal: 20,
            paddingTop: 4,
        },
        heroCard: {
            backgroundColor: T.card,
            borderRadius: T.radii.card,
            borderCurve: 'continuous',
            padding: 20,
            borderWidth: 1,
            borderColor: T.borderLight,
            marginBottom: 24,
            ...T.cardShadow,
        },
        heroTopRow: {
            flexDirection: 'row',
            alignItems: 'center',
        },
        heroIconWrap: {
            width: 44,
            height: 44,
            backgroundColor: 'transparent',
            alignItems: 'center',
            justifyContent: 'center',
            marginRight: 12,
        },
        heroIconWrapPaused: {
            backgroundColor: 'transparent',
        },
        heroCopyCol: {
            flex: 1,
        },
        heroValueRow: {
            flexDirection: 'row',
            alignItems: 'center',
            gap: 12,
        },
        heroValue: {
            fontFamily: 'Allo-Bold',
            fontSize: 26,
            lineHeight: 32,
            color: T.ink,
            fontVariant: ['tabular-nums'],
        },
        statusBadge: {
            paddingHorizontal: 10,
            paddingVertical: 4,
            borderRadius: T.radii.chip,
            borderCurve: 'continuous',
            backgroundColor: T.surfaceSubtle,
        },
        statusBadgePaused: {
            backgroundColor: T.surfaceSubtle,
        },
        statusBadgeText: {
            fontFamily: 'Allo-Bold',
            fontSize: 11.5,
            color: T.primary,
        },
        statusBadgeTextPaused: {
            color: T.textSecondary,
        },
        sectionHeader: {
            fontFamily: 'Allo-Bold',
            fontSize: 12,
            letterSpacing: 0.6,
            color: T.textMuted,
            marginBottom: 8,
            marginLeft: 4,
        },
        gridList: {
            flexDirection: 'row',
            flexWrap: 'wrap',
            gap: 12,
            marginBottom: 12,
        },
        gridCard: {
            flexGrow: 1,
            flexBasis: '46%',
            minHeight: 136,
            backgroundColor: T.card,
            borderRadius: T.radii.tile,
            borderCurve: 'continuous',
            padding: 16,
            borderWidth: 1.5,
            borderColor: T.borderLight,
            ...T.cardShadow,
        },
        gridCardInner: {
            flex: 1,
            justifyContent: 'space-between',
        },
        gridTopRow: {
            width: '100%',
            flexDirection: 'row',
            alignItems: 'flex-start',
            justifyContent: 'space-between',
            marginBottom: 12,
        },
        gridBottomGroup: {
            gap: 6,
        },
        gridTitle: {
            fontFamily: 'Allo-Bold',
            fontSize: 15.5,
            lineHeight: 20,
            color: T.ink,
        },
        optionCard: {
            backgroundColor: T.card,
            borderRadius: T.radii.tile,
            borderCurve: 'continuous',
            padding: 16,
            borderWidth: 1.5,
            borderColor: T.borderLight,
            ...T.cardShadow,
        },
        cardSelected: {
            borderColor: T.primary,
            backgroundColor: T.card,
        },
        optionRow: {
            width: '100%',
            flexDirection: 'row',
            alignItems: 'center',
        },
        optionIconWrap: {
            width: 40,
            height: 40,
            backgroundColor: 'transparent',
            alignItems: 'center',
            justifyContent: 'center',
        },
        optionIconWrapSelected: {
            backgroundColor: 'transparent',
        },
        optionTitle: {
            flex: 1,
            marginLeft: 12,
            fontFamily: 'Allo-Bold',
            fontSize: 15.5,
            lineHeight: 20,
            color: T.ink,
        },
        timeChip: {
            alignSelf: 'flex-start',
            paddingHorizontal: 8,
            paddingVertical: 4,
            borderRadius: T.radii.chip,
            borderCurve: 'continuous',
            backgroundColor: T.surfaceSubtle,
        },
        timeChipSelected: {
            backgroundColor: T.accentSubtle,
        },
        timeChipText: {
            fontFamily: 'Allo-Bold',
            fontSize: 11.5,
            lineHeight: 15,
            color: T.primary,
            fontVariant: ['tabular-nums'],
        },
        timeChipTextSelected: {
            color: T.isDark ? T.accentInk : '#92400E',
        },
        radioCircle: {
            width: 24,
            height: 24,
            borderRadius: 12,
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
    });
