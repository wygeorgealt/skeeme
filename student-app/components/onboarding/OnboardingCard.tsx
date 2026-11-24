import React, { useState } from 'react';
import { Pressable, Text as RNText, View } from 'react-native';
import { useColorScheme } from '@/hooks/use-color-scheme';
import { Check } from 'lucide-react-native';
import { Text } from '@/components/ui/Text';
import { Colors } from '@/constants/theme';
import { DASHBOARD_THEME } from '@/components/dashboard/dashboardTokens';
import { onboardingStyles } from './onboardingStyles';

interface OnboardingCardProps {
    label: string;
    description?: string;
    isSelected: boolean;
    onPress: () => void;
    accessibilityRole?: 'checkbox' | 'radio';
    disabled?: boolean;
}

export function OnboardingCard({
    label,
    description,
    isSelected,
    onPress,
    accessibilityRole = 'radio',
    disabled = false,
}: OnboardingCardProps) {
    const isDark = useColorScheme() === 'dark';
    const C = Colors[isDark ? 'dark' : 'light'];
    const [pressed, setPressed] = useState(false);

    const baseColor = isSelected
        ? DASHBOARD_THEME.primary
        : isDark ? '#263042' : DASHBOARD_THEME.border;

    const faceBg = isSelected
        ? isDark ? '#11213D' : '#F2F7FF'
        : isDark ? '#161B22' : '#FFFFFF';

    const faceBorder = isSelected
        ? DASHBOARD_THEME.primary
        : isDark ? '#2A3446' : '#DCE5F2';

    return (
        <Pressable
            accessibilityLabel={description ? `${label}. ${description}` : label}
            accessibilityRole={accessibilityRole}
            accessibilityState={{ checked: isSelected, disabled }}
            disabled={disabled}
            onPressIn={() => setPressed(true)}
            onPressOut={() => setPressed(false)}
            onPress={onPress}
        >
            <View
                style={[
                    onboardingStyles.cardBase,
                    { backgroundColor: baseColor },
                    isSelected && onboardingStyles.cardSelected,
                ]}
            >
                <View
                    style={[
                        onboardingStyles.card,
                        {
                            backgroundColor: faceBg,
                            borderColor: faceBorder,
                        },
                        pressed && !disabled && onboardingStyles.cardPressed,
                    ]}
                >
                    <View style={onboardingStyles.cardTextWrap}>
                        <RNText
                            style={[
                                onboardingStyles.cardText,
                                { color: isDark ? '#F1F5F9' : DASHBOARD_THEME.ink },
                            ]}
                        >
                            {label}
                        </RNText>
                        {description ? (
                            <Text style={[onboardingStyles.cardSub, { color: C.textSecondary }]}>
                                {description}
                            </Text>
                        ) : null}
                    </View>

                    <View
                        style={[
                            onboardingStyles.checkCircle,
                            {
                                backgroundColor: isSelected
                                    ? DASHBOARD_THEME.primary
                                    : 'transparent',
                                borderColor: isSelected
                                    ? DASHBOARD_THEME.primary
                                    : isDark ? '#4B5563' : '#CBD5E1',
                            },
                        ]}
                    >
                        {isSelected ? (
                            <Check color={DASHBOARD_THEME.accent} size={13} strokeWidth={3.2} />
                        ) : null}
                    </View>
                </View>
            </View>
        </Pressable>
    );
}
