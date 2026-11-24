import React, { useState } from 'react';
import { Pressable, StyleSheet, TouchableOpacity, View } from 'react-native';
import { useColorScheme } from '@/hooks/use-color-scheme';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Text } from '@/components/ui/Text';
import { Icon } from '@/components/ui/Icon';
import { Colors } from '@/constants/theme';
import { DASHBOARD_THEME } from '@/components/dashboard/dashboardTokens';
import { haptics } from '@/lib/haptics';

interface OnboardingFooterProps {
    onContinue: () => void;
    disabled?: boolean;
    loading?: boolean;
    label?: string;
    showArrow?: boolean;
    skipLabel?: string;
    onSkip?: () => void;
}

export function OnboardingFooter({
    onContinue,
    disabled = false,
    loading = false,
    label = 'Continue',
    showArrow = false,
    skipLabel,
    onSkip,
}: OnboardingFooterProps) {
    const insets = useSafeAreaInsets();
    const isDark = useColorScheme() === 'dark';
    const C = Colors[isDark ? 'dark' : 'light'];
    const isDisabled = disabled || loading;
    const [pressed, setPressed] = useState(false);

    return (
        <View
            style={[
                styles.footer,
                {
                    paddingBottom: Math.max(insets.bottom, 16) + 4,
                },
            ]}
        >
            {skipLabel && onSkip ? (
                <TouchableOpacity
                    accessibilityRole="button"
                    disabled={loading}
                    onPress={onSkip}
                    activeOpacity={0.7}
                    style={styles.skipButton}
                >
                    <Text style={[styles.skipText, { color: C.textSecondary }]}>{skipLabel}</Text>
                </TouchableOpacity>
            ) : null}

            <Pressable
                accessibilityRole="button"
                accessibilityLabel={loading ? 'Saving…' : label}
                accessibilityState={{ disabled: isDisabled }}
                disabled={isDisabled}
                onPressIn={() => setPressed(true)}
                onPressOut={() => setPressed(false)}
                onPress={() => {
                    void haptics.selectionAsync();
                    onContinue();
                }}
                style={[styles.capsuleWrap, isDisabled && styles.capsuleDisabled]}
            >
                <View style={[styles.capsuleBase, !isDisabled && styles.capsuleBaseShadow]}>
                    <View
                        style={[
                            styles.capsuleFace,
                            pressed && !isDisabled && styles.capsuleFacePressed,
                        ]}
                    >
                        <Text style={styles.continueText}>
                            {loading ? 'Saving…' : label}
                        </Text>
                        {showArrow && !loading ? (
                            <View
                                accessible={false}
                                importantForAccessibility="no"
                            >
                                <Icon name="ArrowRight" size={18} color={DASHBOARD_THEME.ink} />
                            </View>
                        ) : null}
                    </View>
                </View>
            </Pressable>
        </View>
    );
}

const styles = StyleSheet.create({
    footer: {
        paddingHorizontal: 20,
        paddingTop: 4,
        backgroundColor: 'transparent',
    },
    skipButton: {
        minHeight: 36,
        alignItems: 'center',
        justifyContent: 'center',
        marginBottom: 8,
    },
    skipText: {
        fontFamily: 'Allo-Bold',
        fontSize: 14,
    },
    capsuleWrap: {
        width: '100%',
    },
    capsuleDisabled: {
        opacity: 0.48,
    },
    capsuleBase: {
        width: '100%',
        backgroundColor: DASHBOARD_THEME.primary,
        borderRadius: 28,
        borderCurve: 'continuous',
        paddingBottom: 4,
    },
    capsuleBaseShadow: {
        shadowColor: DASHBOARD_THEME.ink,
        shadowOffset: { width: 0, height: 6 },
        shadowOpacity: 0.18,
        shadowRadius: 12,
        elevation: 6,
    },
    capsuleFace: {
        width: '100%',
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'center',
        gap: 8,
        height: 52,
        paddingHorizontal: 26,
        borderRadius: 26,
        borderCurve: 'continuous',
        backgroundColor: '#FFD500',
        borderWidth: 2,
        borderColor: DASHBOARD_THEME.primary,
    },
    capsuleFacePressed: {
        transform: [{ translateY: 3 }],
    },
    continueText: {
        fontFamily: 'Allo-Bold',
        fontSize: 17,
        lineHeight: 21,
        letterSpacing: -0.2,
        color: DASHBOARD_THEME.ink,
    },
});
