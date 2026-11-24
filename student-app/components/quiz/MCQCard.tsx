import React, { useEffect, useMemo } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import Animated, {
    FadeInDown,
    ZoomIn,
    useAnimatedStyle,
    useReducedMotion,
    useSharedValue,
    withSequence,
    withSpring,
    withTiming,
} from 'react-native-reanimated';
import * as ExpoHaptics from 'expo-haptics';
import { Check, X } from 'lucide-react-native';
import { Question } from './QuizTypes';
import { MathText } from '../ui/MathText';
import { Text } from '@/components/ui/Text';
import { useDashboardTheme, type DashboardTheme } from '@/components/dashboard/dashboardTokens';
import { haptics } from '@/lib/haptics';

const LETTERS = ['A', 'B', 'C', 'D', 'E', 'F'];

export function MCQCard({
    q,
    qi,
    onAnswer,
    selectedAnswer,
    quizFinished,
}: {
    q: Question;
    qi: number;
    onAnswer: (qi: number, opt: string) => void;
    selectedAnswer: string | undefined;
    quizFinished: boolean;
}) {
    const T = useDashboardTheme();
    const styles = useMemo(() => createStyles(T), [T]);
    const answered = selectedAnswer !== undefined;

    const handleSelectOption = (opt: string) => {
        if (answered || quizFinished) return;
        const correct = opt === q.correct_answer;
        void haptics.notificationAsync(
            correct
                ? ExpoHaptics.NotificationFeedbackType.Success
                : ExpoHaptics.NotificationFeedbackType.Error,
            true,
        );
        onAnswer(qi, opt);
    };

    return (
        <View style={styles.card}>
            {/* Question Stem */}
            <View style={styles.questionWrap}>
                <MathText
                    content={q.question_text || ''}
                    color={T.ink}
                    fontSize={18}
                    fontWeight="700"
                />
            </View>

            {/* Options */}
            <View style={styles.optionsList}>
                {(q.options || []).map((opt, oi) => (
                    <MCQOptionItem
                        key={`${qi}-${oi}`}
                        option={opt}
                        letter={LETTERS[oi] || String(oi + 1)}
                        answered={answered}
                        isSelected={selectedAnswer === opt}
                        isCorrectOpt={opt === q.correct_answer}
                        onPress={() => handleSelectOption(opt)}
                        T={T}
                        styles={styles}
                    />
                ))}
            </View>

            {/* Inline Explanation (reveals smoothly after answering if present) */}
            {answered && q.explanation ? (
                <Animated.View
                    entering={FadeInDown.duration(220)}
                    style={styles.explanationBox}
                >
                    <MathText
                        content={q.explanation}
                        color={T.textSecondary}
                        fontSize={14}
                    />
                </Animated.View>
            ) : null}
        </View>
    );
}

function MCQOptionItem({
    option,
    letter,
    answered,
    isSelected,
    isCorrectOpt,
    onPress,
    T,
    styles,
}: {
    option: string;
    letter: string;
    answered: boolean;
    isSelected: boolean;
    isCorrectOpt: boolean;
    onPress: () => void;
    T: DashboardTheme;
    styles: ReturnType<typeof createStyles>;
}) {
    const reduceMotion = useReducedMotion();
    const rowScale = useSharedValue(1);
    const rowTranslateX = useSharedValue(0);

    useEffect(() => {
        if (!answered || reduceMotion) return;
        if (isSelected && isCorrectOpt) {
            rowScale.value = withSequence(
                withTiming(1.025, { duration: 110 }),
                withSpring(1, { damping: 14, stiffness: 240 }),
            );
        } else if (isSelected && !isCorrectOpt) {
            rowTranslateX.value = withSequence(
                withTiming(-7, { duration: 55 }),
                withTiming(7, { duration: 55 }),
                withTiming(-4, { duration: 50 }),
                withTiming(0, { duration: 50 }),
            );
        }
    }, [answered, isSelected, isCorrectOpt, reduceMotion, rowScale, rowTranslateX]);

    const rowAnimatedStyle = useAnimatedStyle(() => ({
        transform: [
            { translateX: rowTranslateX.value },
            { scale: rowScale.value },
        ],
    }));

    const showSuccess = answered && isCorrectOpt;
    const showError = answered && isSelected && !isCorrectOpt;
    const showMuted = answered && !isCorrectOpt && !isSelected;

    const textColor = showSuccess
        ? T.success
        : showError
          ? T.destructive
          : T.ink;

    const badgeIconColor = T.isDark ? '#000000' : '#FFFFFF';

    return (
        <Animated.View style={rowAnimatedStyle}>
            <Pressable
                accessibilityRole="button"
                accessibilityState={{ selected: isSelected, disabled: answered }}
                disabled={answered}
                onPress={onPress}
            >
                {({ pressed }) => (
                    <View
                        style={[
                            styles.optionRow,
                            !answered && pressed && styles.optionRowPressed,
                            showSuccess && styles.optionRowSuccess,
                            showError && styles.optionRowError,
                            showMuted && styles.optionRowMuted,
                        ]}
                    >
                        {/* Left Badge: Letter -> Animated Green Check or Red X */}
                        {showSuccess ? (
                            <Animated.View
                                entering={ZoomIn.springify().damping(14).stiffness(260)}
                            >
                                <View style={[styles.badge, styles.badgeSuccess]}>
                                    <Check size={16} color={badgeIconColor} strokeWidth={3} />
                                </View>
                            </Animated.View>
                        ) : showError ? (
                            <Animated.View
                                entering={ZoomIn.springify().damping(14).stiffness(260)}
                            >
                                <View style={[styles.badge, styles.badgeError]}>
                                    <X size={16} color={badgeIconColor} strokeWidth={3} />
                                </View>
                            </Animated.View>
                        ) : (
                            <View style={styles.badge}>
                                <Text style={styles.badgeLetter}>{letter}</Text>
                            </View>
                        )}

                        <View style={styles.optionTextWrap}>
                            <MathText
                                content={option}
                                color={textColor}
                                fontSize={15.5}
                                fontWeight="600"
                            />
                        </View>
                    </View>
                )}
            </Pressable>
        </Animated.View>
    );
}

const createStyles = (T: DashboardTheme) =>
    StyleSheet.create({
        card: {
            backgroundColor: T.card,
            borderRadius: 28,
            borderCurve: 'continuous',
            padding: 20,
            borderWidth: 1,
            borderColor: T.borderLight,
            gap: 18,
            ...T.cardShadow,
        },
        questionWrap: {
            paddingHorizontal: 2,
        },
        optionsList: {
            gap: 12,
        },
        optionRow: {
            flexDirection: 'row',
            alignItems: 'center',
            paddingHorizontal: 14,
            paddingVertical: 14,
            borderRadius: T.radii.tile,
            borderCurve: 'continuous',
            backgroundColor: T.surface,
            borderWidth: 1.5,
            borderColor: T.borderLight,
            gap: 12,
        },
        optionRowPressed: {
            backgroundColor: T.primarySoft,
            borderColor: T.primary,
        },
        optionRowSuccess: {
            backgroundColor: T.successBg,
            borderColor: T.success,
        },
        optionRowError: {
            backgroundColor: T.destructiveBg,
            borderColor: T.destructive,
        },
        optionRowMuted: {
            opacity: 0.45,
        },
        badge: {
            width: 32,
            height: 32,
            borderRadius: 16,
            borderCurve: 'continuous',
            backgroundColor: T.card,
            borderWidth: 1,
            borderColor: T.borderLight,
            alignItems: 'center',
            justifyContent: 'center',
        },
        badgeSuccess: {
            backgroundColor: T.success,
            borderColor: T.success,
        },
        badgeError: {
            backgroundColor: T.destructive,
            borderColor: T.destructive,
        },
        badgeLetter: {
            fontFamily: 'Allo-Bold',
            fontSize: 13,
            color: T.ink,
        },
        optionTextWrap: {
            flex: 1,
        },
        explanationBox: {
            backgroundColor: T.surface,
            borderRadius: T.radii.control,
            borderCurve: 'continuous',
            padding: 14,
            borderWidth: 1,
            borderColor: T.borderLight,
        },
    });
