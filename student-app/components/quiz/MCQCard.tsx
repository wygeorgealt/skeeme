import React, { useEffect } from 'react';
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
import { DASHBOARD_THEME } from '@/components/dashboard/dashboardTokens';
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
                    color={DASHBOARD_THEME.ink}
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
                        color={DASHBOARD_THEME.textSecondary}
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
}: {
    option: string;
    letter: string;
    answered: boolean;
    isSelected: boolean;
    isCorrectOpt: boolean;
    onPress: () => void;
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
        ? '#047857'
        : showError
          ? '#B91C1C'
          : DASHBOARD_THEME.ink;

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
                                    <Check size={16} color="#FFFFFF" strokeWidth={3} />
                                </View>
                            </Animated.View>
                        ) : showError ? (
                            <Animated.View
                                entering={ZoomIn.springify().damping(14).stiffness(260)}
                            >
                                <View style={[styles.badge, styles.badgeError]}>
                                    <X size={16} color="#FFFFFF" strokeWidth={3} />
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

const styles = StyleSheet.create({
    card: {
        backgroundColor: DASHBOARD_THEME.card,
        borderRadius: 28,
        borderCurve: 'continuous',
        padding: 20,
        borderWidth: 1,
        borderColor: DASHBOARD_THEME.borderLight,
        gap: 18,
        ...DASHBOARD_THEME.cardShadow,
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
        borderRadius: DASHBOARD_THEME.radii.tile,
        borderCurve: 'continuous',
        backgroundColor: DASHBOARD_THEME.surface,
        borderWidth: 1.5,
        borderColor: DASHBOARD_THEME.borderLight,
        gap: 12,
    },
    optionRowPressed: {
        backgroundColor: DASHBOARD_THEME.surfaceSubtle,
        borderColor: DASHBOARD_THEME.primary,
    },
    optionRowSuccess: {
        backgroundColor: '#ECFDF5',
        borderColor: '#10B981',
    },
    optionRowError: {
        backgroundColor: '#FEF2F2',
        borderColor: '#EF4444',
    },
    optionRowMuted: {
        opacity: 0.45,
    },
    badge: {
        width: 32,
        height: 32,
        borderRadius: 16,
        borderCurve: 'continuous',
        backgroundColor: DASHBOARD_THEME.card,
        borderWidth: 1,
        borderColor: DASHBOARD_THEME.borderLight,
        alignItems: 'center',
        justifyContent: 'center',
    },
    badgeSuccess: {
        backgroundColor: '#10B981',
        borderColor: '#10B981',
    },
    badgeError: {
        backgroundColor: '#EF4444',
        borderColor: '#EF4444',
    },
    badgeLetter: {
        fontFamily: 'Allo-Bold',
        fontSize: 13,
        color: DASHBOARD_THEME.ink,
    },
    optionTextWrap: {
        flex: 1,
    },
    explanationBox: {
        backgroundColor: DASHBOARD_THEME.surface,
        borderRadius: DASHBOARD_THEME.radii.control,
        borderCurve: 'continuous',
        padding: 14,
        borderWidth: 1,
        borderColor: DASHBOARD_THEME.borderLight,
    },
});
