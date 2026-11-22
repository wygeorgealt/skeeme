import React, { useState, type ReactNode } from 'react';
import {
    ActivityIndicator,
    Pressable,
    StyleSheet,
    TextInput as RNTextInput,
    TouchableOpacity,
    View,
    type TextInputProps,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ArrowLeft, Eye, EyeOff } from 'lucide-react-native';
import { Text } from '@/components/ui/Text';
import { DASHBOARD_THEME } from '@/components/dashboard/dashboardTokens';
import { haptics } from '@/lib/haptics';

interface AuthHeaderProps {
    onBack: () => void;
    accessibilityLabel?: string;
}

export function AuthHeader({
    onBack,
    accessibilityLabel = 'Go back',
}: AuthHeaderProps) {
    const insets = useSafeAreaInsets();
    return (
        <View style={[styles.header, { paddingTop: Math.max(insets.top, 16) + 6 }]}>
            <TouchableOpacity
                activeOpacity={0.78}
                accessibilityRole="button"
                accessibilityLabel={accessibilityLabel}
                onPress={() => {
                    void haptics.selectionAsync();
                    onBack();
                }}
                style={styles.backButton}
                hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
            >
                <ArrowLeft size={20} color={DASHBOARD_THEME.ink} strokeWidth={2.5} />
            </TouchableOpacity>
        </View>
    );
}

interface AuthHeroProps {
    icon?: ReactNode;
    title: string;
    subtitle: ReactNode;
}

export function AuthHero({ icon, title, subtitle }: AuthHeroProps) {
    return (
        <View style={styles.hero}>
            {icon ? <View style={styles.heroIconWrap}>{icon}</View> : null}
            <Text style={styles.heroTitle}>{title}</Text>
            {typeof subtitle === 'string' ? (
                <Text style={styles.heroSubtitle}>{subtitle}</Text>
            ) : (
                subtitle
            )}
        </View>
    );
}

interface AuthFieldProps extends Omit<TextInputProps, 'style'> {
    label: string;
    error?: boolean;
    rightAccessory?: ReactNode;
}

export function AuthField({
    label,
    error = false,
    rightAccessory,
    onFocus,
    onBlur,
    ...inputProps
}: AuthFieldProps) {
    const [focused, setFocused] = useState(false);

    const baseColor = error
        ? DASHBOARD_THEME.destructive
        : focused
          ? DASHBOARD_THEME.primary
          : DASHBOARD_THEME.border;

    const borderColor = error
        ? DASHBOARD_THEME.destructive
        : focused
          ? DASHBOARD_THEME.primary
          : '#DCE5F2';

    const faceBg = focused && !error ? '#F7FAFF' : '#FFFFFF';

    return (
        <View style={styles.fieldGroup}>
            <Text style={styles.fieldLabel}>{label}</Text>
            <View style={[styles.fieldBase, { backgroundColor: baseColor }]}>
                <View
                    style={[
                        styles.fieldFace,
                        { backgroundColor: faceBg, borderColor },
                    ]}
                >
                    <RNTextInput
                        {...inputProps}
                        placeholderTextColor={DASHBOARD_THEME.textMuted}
                        onFocus={(e) => {
                            setFocused(true);
                            onFocus?.(e);
                        }}
                        onBlur={(e) => {
                            setFocused(false);
                            onBlur?.(e);
                        }}
                        style={styles.fieldInput}
                    />
                    {rightAccessory}
                </View>
            </View>
        </View>
    );
}

interface AuthPasswordFieldProps {
    label: string;
    value: string;
    onChangeText: (text: string) => void;
    placeholder?: string;
    error?: boolean;
    autoComplete?: TextInputProps['autoComplete'];
    textContentType?: TextInputProps['textContentType'];
    returnKeyType?: TextInputProps['returnKeyType'];
    onSubmitEditing?: TextInputProps['onSubmitEditing'];
}

export function AuthPasswordField({
    label,
    value,
    onChangeText,
    placeholder = 'Enter your password',
    error = false,
    autoComplete,
    textContentType,
    returnKeyType,
    onSubmitEditing,
}: AuthPasswordFieldProps) {
    const [visible, setVisible] = useState(false);

    return (
        <AuthField
            label={label}
            value={value}
            onChangeText={onChangeText}
            placeholder={placeholder}
            error={error}
            secureTextEntry={!visible}
            autoCapitalize="none"
            autoCorrect={false}
            autoComplete={autoComplete}
            textContentType={textContentType}
            returnKeyType={returnKeyType}
            onSubmitEditing={onSubmitEditing}
            rightAccessory={
                <TouchableOpacity
                    accessibilityRole="button"
                    accessibilityLabel={visible ? 'Hide password' : 'Show password'}
                    activeOpacity={0.7}
                    onPress={() => {
                        void haptics.selectionAsync();
                        setVisible((prev) => !prev);
                    }}
                    hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}
                    style={styles.eyeButton}
                >
                    {visible ? (
                        <EyeOff size={19} color={DASHBOARD_THEME.textSecondary} strokeWidth={2.2} />
                    ) : (
                        <Eye size={19} color={DASHBOARD_THEME.textSecondary} strokeWidth={2.2} />
                    )}
                </TouchableOpacity>
            }
        />
    );
}

interface AuthCapsuleButtonProps {
    label: string;
    onPress: () => void;
    loading?: boolean;
    disabled?: boolean;
}

export function AuthCapsuleButton({
    label,
    onPress,
    loading = false,
    disabled = false,
}: AuthCapsuleButtonProps) {
    const [pressed, setPressed] = useState(false);
    const isDisabled = disabled || loading;

    return (
        <Pressable
            accessibilityRole="button"
            accessibilityLabel={label}
            accessibilityState={{ disabled: isDisabled, busy: loading }}
            disabled={isDisabled}
            onPressIn={() => setPressed(true)}
            onPressOut={() => setPressed(false)}
            onPress={() => {
                void haptics.selectionAsync();
                onPress();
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
                    {loading ? (
                        <ActivityIndicator size="small" color={DASHBOARD_THEME.ink} />
                    ) : (
                        <Text style={styles.capsuleLabel}>{label}</Text>
                    )}
                </View>
            </View>
        </Pressable>
    );
}

interface AuthBannerProps {
    variant: 'error' | 'success';
    children: ReactNode;
}

export function AuthBanner({ variant, children }: AuthBannerProps) {
    const isError = variant === 'error';
    return (
        <View
            style={[
                styles.banner,
                isError ? styles.bannerError : styles.bannerSuccess,
            ]}
        >
            {children}
        </View>
    );
}

const styles = StyleSheet.create({
    header: {
        paddingHorizontal: 20,
        paddingBottom: 8,
        flexDirection: 'row',
        alignItems: 'center',
    },
    backButton: {
        width: 44,
        height: 44,
        borderRadius: 22,
        borderCurve: 'continuous',
        backgroundColor: DASHBOARD_THEME.card,
        borderWidth: 1,
        borderColor: DASHBOARD_THEME.borderLight,
        alignItems: 'center',
        justifyContent: 'center',
        ...DASHBOARD_THEME.cardShadow,
    },
    hero: {
        alignItems: 'center',
        marginBottom: 28,
    },
    heroIconWrap: {
        marginBottom: 14,
        alignItems: 'center',
        justifyContent: 'center',
    },
    heroTitle: {
        fontFamily: 'Allo-Black',
        fontSize: 28,
        lineHeight: 34,
        letterSpacing: -0.5,
        color: DASHBOARD_THEME.ink,
        textAlign: 'center',
        marginBottom: 8,
    },
    heroSubtitle: {
        fontFamily: 'Allo-Medium',
        fontSize: 15,
        lineHeight: 22,
        color: DASHBOARD_THEME.textSecondary,
        textAlign: 'center',
        paddingHorizontal: 8,
    },
    fieldGroup: {
        width: '100%',
    },
    fieldLabel: {
        fontFamily: 'Allo-Bold',
        fontSize: 11.5,
        lineHeight: 15,
        letterSpacing: 0.7,
        color: DASHBOARD_THEME.textMuted,
        textTransform: 'uppercase',
        marginBottom: 7,
        marginLeft: 4,
    },
    fieldBase: {
        width: '100%',
        borderRadius: 20,
        borderCurve: 'continuous',
        paddingBottom: 3,
        shadowColor: DASHBOARD_THEME.ink,
        shadowOffset: { width: 0, height: 3 },
        shadowOpacity: 0.05,
        shadowRadius: 8,
        elevation: 2,
    },
    fieldFace: {
        width: '100%',
        minHeight: 54,
        borderRadius: 18,
        borderCurve: 'continuous',
        borderWidth: 1.75,
        paddingHorizontal: 16,
        flexDirection: 'row',
        alignItems: 'center',
        gap: 10,
    },
    fieldInput: {
        flex: 1,
        height: 50,
        fontFamily: 'Allo-Medium',
        fontSize: 16,
        color: DASHBOARD_THEME.ink,
        paddingVertical: 0,
    },
    eyeButton: {
        paddingLeft: 4,
        alignItems: 'center',
        justifyContent: 'center',
    },
    capsuleWrap: {
        width: '100%',
    },
    capsuleDisabled: {
        opacity: 0.55,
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
        height: 52,
        borderRadius: 26,
        borderCurve: 'continuous',
        backgroundColor: '#FFD500',
        borderWidth: 2,
        borderColor: DASHBOARD_THEME.primary,
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'center',
        paddingHorizontal: 24,
    },
    capsuleFacePressed: {
        transform: [{ translateY: 3 }],
    },
    capsuleLabel: {
        fontFamily: 'Allo-Bold',
        fontSize: 17,
        lineHeight: 21,
        letterSpacing: -0.2,
        color: DASHBOARD_THEME.ink,
    },
    banner: {
        width: '100%',
        borderRadius: 16,
        borderCurve: 'continuous',
        borderWidth: 1.5,
        paddingHorizontal: 14,
        paddingVertical: 12,
    },
    bannerError: {
        backgroundColor: '#FEF2F2',
        borderColor: '#FECACA',
    },
    bannerSuccess: {
        backgroundColor: '#ECFDF5',
        borderColor: '#A7F3D0',
    },
});
