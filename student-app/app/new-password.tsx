import { useEffect, useMemo, useState } from 'react';
import {
    KeyboardAvoidingView,
    Platform,
    ScrollView,
    StyleSheet,
    TouchableOpacity,
    View,
} from 'react-native';
import Animated, { FadeInDown } from 'react-native-reanimated';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import KeyIcon from '@/assets/icons/streamline-stickies-duo/Key--Streamline-Stickies.svg';
import {
    AuthBanner,
    AuthCapsuleButton,
    AuthHeader,
    AuthHero,
    AuthPasswordField,
} from '@/components/auth/AuthPrimitives';
import {
    useDashboardTheme,
    type DashboardTheme,
} from '@/components/dashboard/dashboardTokens';
import { Text } from '@/components/ui/Text';
import { api } from '@/lib/api';

export default function NewPasswordScreen() {
    const T = useDashboardTheme();
    const s = useMemo(() => createStyles(T), [T]);
    const router = useRouter();
    const insets = useSafeAreaInsets();
    const { email, token } = useLocalSearchParams<{ email: string; token: string }>();

    const [password, setPassword] = useState('');
    const [confirmPassword, setConfirmPassword] = useState('');
    const [isLoading, setIsLoading] = useState(false);
    const [errorMsg, setErrorMsg] = useState('');

    useEffect(() => {
        if (!email || !token) {
            router.replace('/login');
        }
    }, [email, token, router]);

    if (!email || !token) {
        return null;
    }

    const clearErrors = () => setErrorMsg('');

    const getPasswordStrength = (): { label: string; color: string; pct: number } => {
        const warnColor = T.isDark ? '#FBBF24' : '#F59E0B';
        if (!password) return { label: '', color: 'transparent', pct: 0 };
        if (password.length < 6) {
            return { label: 'Too weak', color: T.destructive, pct: 20 };
        }
        if (password.length < 8) return { label: 'Weak', color: warnColor, pct: 40 };

        const hasUpper = /[A-Z]/.test(password);
        const hasNumber = /[0-9]/.test(password);
        const hasSpecial = /[^A-Za-z0-9]/.test(password);
        const score = [hasUpper, hasNumber, hasSpecial].filter(Boolean).length;

        if (score >= 2 && password.length >= 10) {
            return { label: 'Strong', color: T.primary, pct: 100 };
        }
        if (score >= 1) return { label: 'Good', color: warnColor, pct: 70 };
        return { label: 'Fair', color: warnColor, pct: 50 };
    };
    const strength = getPasswordStrength();

    const handleReset = async () => {
        clearErrors();
        if (password.length < 8) {
            return setErrorMsg('Password must be at least 8 characters.');
        }
        if (password !== confirmPassword) {
            return setErrorMsg('Passwords do not match.');
        }

        setIsLoading(true);
        try {
            await api.post('auth/reset-password', {
                email,
                token,
                password,
                password_confirmation: confirmPassword,
            });
            router.replace('/login?reset_success=true');
        } catch (error: any) {
            const msg: string = error.response?.data?.message || '';
            const isExpired =
                msg.toLowerCase().includes('expired') ||
                msg.toLowerCase().includes('invalid') ||
                error.response?.status === 422;
            if (isExpired) {
                setErrorMsg('This reset link has expired. Please request a new one.');
            } else {
                setErrorMsg(msg || 'Something went wrong. Please try again.');
            }
        } finally {
            setIsLoading(false);
        }
    };

    return (
        <View style={s.root}>
            <StatusBar style={T.statusBarStyle} />
            <KeyboardAvoidingView
                behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
                style={s.flex1}
            >
                <AuthHeader
                    accessibilityLabel="Back to sign in"
                    onBack={() => router.replace('/login')}
                />

                <ScrollView
                    contentContainerStyle={[
                        s.scrollContent,
                        { paddingBottom: Math.max(insets.bottom + 24, 40) },
                    ]}
                    keyboardShouldPersistTaps="handled"
                    showsVerticalScrollIndicator={false}
                >
                    <Animated.View entering={FadeInDown.duration(360)}>
                        <AuthHero
                            icon={<KeyIcon width={52} height={52} />}
                            title="New password"
                            subtitle="Choose a strong password to keep your account safe."
                        />
                    </Animated.View>

                    <Animated.View entering={FadeInDown.delay(60).duration(360)}>
                        <View style={s.fieldsStack}>
                            <AuthPasswordField
                                label="New password"
                                value={password}
                                onChangeText={(t) => {
                                    setPassword(t);
                                    clearErrors();
                                }}
                                placeholder="At least 8 characters"
                                error={Boolean(errorMsg)}
                                autoComplete="new-password"
                                textContentType="newPassword"
                                returnKeyType="next"
                            />

                            <AuthPasswordField
                                label="Confirm password"
                                value={confirmPassword}
                                onChangeText={(t) => {
                                    setConfirmPassword(t);
                                    clearErrors();
                                }}
                                placeholder="Re-enter your password"
                                error={Boolean(errorMsg)}
                                autoComplete="new-password"
                                textContentType="newPassword"
                                returnKeyType="done"
                                onSubmitEditing={() => void handleReset()}
                            />
                        </View>

                        {password.length > 0 ? (
                            <View style={s.strengthArea}>
                                <View style={s.strengthTrack}>
                                    <View
                                        style={[
                                            s.strengthFill,
                                            {
                                                width: `${strength.pct}%`,
                                                backgroundColor: strength.color,
                                            },
                                        ]}
                                    />
                                </View>
                                <Text style={[s.strengthLabel, { color: strength.color }]}>
                                    {strength.label}
                                </Text>
                            </View>
                        ) : null}
                    </Animated.View>

                    {errorMsg ? (
                        <View style={s.bannerWrap}>
                            <AuthBanner variant="error">
                                <Text style={s.errorText}>{errorMsg}</Text>
                                {errorMsg.includes('expired') ? (
                                    <TouchableOpacity
                                        onPress={() => router.replace('/forgot-password')}
                                        style={s.expiredLinkWrap}
                                    >
                                        <Text style={s.expiredLink}>
                                            Request a new code →
                                        </Text>
                                    </TouchableOpacity>
                                ) : null}
                            </AuthBanner>
                        </View>
                    ) : null}

                    <Animated.View entering={FadeInDown.delay(120).duration(360)}>
                        <View style={s.ctaWrap}>
                            <AuthCapsuleButton
                                label="Reset Password"
                                onPress={() => void handleReset()}
                                loading={isLoading}
                            />
                        </View>
                    </Animated.View>
                </ScrollView>
            </KeyboardAvoidingView>
        </View>
    );
}

const createStyles = (T: DashboardTheme) =>
    StyleSheet.create({
        root: {
            flex: 1,
            backgroundColor: T.surface,
        },
        flex1: {
            flex: 1,
        },
        scrollContent: {
            paddingHorizontal: 22,
            paddingTop: 18,
        },
        fieldsStack: {
            gap: 16,
        },
        strengthArea: {
            marginTop: 12,
            paddingHorizontal: 4,
            flexDirection: 'row',
            alignItems: 'center',
            gap: 10,
        },
        strengthTrack: {
            flex: 1,
            height: 7,
            borderRadius: 4,
            borderCurve: 'continuous',
            backgroundColor: T.borderLight,
            borderWidth: 1,
            borderColor: T.border,
            overflow: 'hidden',
        },
        strengthFill: {
            height: '100%',
            borderRadius: 4,
        },
        strengthLabel: {
            fontFamily: 'Allo-Bold',
            fontSize: 11.5,
            letterSpacing: 0.5,
            textTransform: 'uppercase',
        },
        bannerWrap: {
            marginTop: 16,
        },
        errorText: {
            fontFamily: 'Allo-Medium',
            fontSize: 13.5,
            lineHeight: 19,
            color: T.destructive,
            textAlign: 'center',
        },
        expiredLinkWrap: {
            marginTop: 8,
            alignItems: 'center',
        },
        expiredLink: {
            fontFamily: 'Allo-Bold',
            fontSize: 13.5,
            color: T.primary,
        },
        ctaWrap: {
            marginTop: 26,
        },
    });
