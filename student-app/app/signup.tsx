import { useCallback, useMemo, useState } from 'react';
import {
    KeyboardAvoidingView,
    Platform,
    ScrollView,
    StyleSheet,
    TouchableOpacity,
    View,
} from 'react-native';
import Animated, { FadeInDown } from 'react-native-reanimated';
import { useFocusEffect, useRouter } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import WandIcon from '@/assets/icons/streamline-stickies-duo/Wand--Streamline-Stickies.svg';
import {
    AuthBanner,
    AuthCapsuleButton,
    AuthField,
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
import { haptics } from '@/lib/haptics';
import { openLegalLink, PRIVACY_URL, TERMS_URL } from '@/lib/legalLinks';
import { getCompletedOnboardingAnswers } from '@/lib/onboardingAnswers';
import { isPostHogEnabled, posthog } from '@/lib/posthog';
import { useAuthStore } from '@/store/authStore';

export default function SignupScreen() {
    const T = useDashboardTheme();
    const s = useMemo(() => createStyles(T), [T]);
    const [animKey, setAnimKey] = useState(0);

    useFocusEffect(
        useCallback(() => {
            setAnimKey((prev) => prev + 1);
        }, []),
    );

    const router = useRouter();
    const insets = useSafeAreaInsets();
    const { onboardingData } = useAuthStore();

    const [email, setEmail] = useState('');
    const [password, setPassword] = useState('');
    const [isLoading, setIsLoading] = useState(false);
    const [emailError, setEmailError] = useState('');
    const [passwordError, setPasswordError] = useState('');

    const getPasswordStrength = () => {
        const warnColor = T.isDark ? '#FBBF24' : '#F59E0B';
        if (!password) return { label: '', color: 'transparent', pct: 0 };
        if (password.length < 8) {
            return { label: 'Too weak', color: T.destructive, pct: 20 };
        }
        if (password.length < 10) {
            return { label: 'Weak', color: warnColor, pct: 40 };
        }
        const hasUpper = /[A-Z]/.test(password);
        const hasNumber = /[0-9]/.test(password);
        const hasSpecial = /[^A-Za-z0-9]/.test(password);
        const score = [hasUpper, hasNumber, hasSpecial].filter(Boolean).length;
        if (score === 3 && password.length >= 10) {
            return { label: 'Strong', color: T.primary, pct: 100 };
        }
        if (score >= 2) return { label: 'Good', color: warnColor, pct: 70 };
        return { label: 'Fair', color: warnColor, pct: 50 };
    };
    const strength = getPasswordStrength();

    const handleSignup = async () => {
        setEmailError('');
        setPasswordError('');
        const onboardingAnswers = getCompletedOnboardingAnswers(onboardingData);
        if (onboardingData.onboarding_flow_completed && !onboardingAnswers) {
            setPasswordError(
                'Please finish the onboarding questions before creating your account.',
            );
            return;
        }

        let hasError = false;
        if (!email.trim() || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
            setEmailError('Please enter a valid email.');
            hasError = true;
        }

        const hasUpper = /[A-Z]/.test(password);
        const hasNumber = /[0-9]/.test(password);
        const hasSpecial = /[^A-Za-z0-9]/.test(password);
        if (!password || password.length < 10 || !hasUpper || !hasNumber || !hasSpecial) {
            setPasswordError(
                'Password must be at least 10 characters and include an uppercase letter, number, and symbol.',
            );
            hasError = true;
        }
        if (hasError) return;

        setIsLoading(true);
        try {
            await api.post('register', {
                email: email.trim().toLowerCase(),
                password,
                password_confirmation: password,
                device_name: `${Platform.OS}_app`,
                ...(onboardingData.first_name && {
                    name: onboardingData.first_name,
                    first_name: onboardingData.first_name,
                }),
                ...(onboardingData?.education_level && {
                    education_level: onboardingData.education_level,
                }),
                ...(onboardingData?.field_of_study && {
                    field_of_study: onboardingData.field_of_study,
                }),
                ...((onboardingData?.learning_style || onboardingData?.explanation_preference) && {
                    learning_style:
                        onboardingData.learning_style || onboardingData.explanation_preference,
                }),
                ...(onboardingAnswers && { onboarding_data: onboardingAnswers }),
                ...(onboardingData?.dob_month && { dob_month: onboardingData.dob_month }),
                ...(onboardingData?.dob_year && { dob_year: onboardingData.dob_year }),
                ...(onboardingData?.age && { age: onboardingData.age }),
            });
            if (isPostHogEnabled) {
                posthog.capture('account_created');
            }
            router.replace({
                pathname: '/otp',
                params: { email: email.trim().toLowerCase(), type: 'verification' },
            });
        } catch (error: any) {
            const status = error.response?.status;
            const errors = error.response?.data?.errors || {};
            if (status === 422) {
                if (errors.email) {
                    const emailMsg: string = errors.email[0] || '';
                    if (
                        emailMsg.toLowerCase().includes('already') ||
                        emailMsg.toLowerCase().includes('taken')
                    ) {
                        setEmailError('exists');
                    } else if (emailMsg.toLowerCase().includes('valid')) {
                        setEmailError('Please enter a valid email address.');
                    } else {
                        setEmailError(emailMsg);
                    }
                }
                if (errors.password) setPasswordError(errors.password[0]);
            } else if (!error.response) {
                setPasswordError('No internet connection. Check your network and try again.');
            } else {
                setPasswordError('Something went wrong. Please try again.');
            }
        } finally {
            setIsLoading(false);
        }
    };

    const hasValidationError = Boolean(emailError || passwordError);

    return (
        <View style={s.root}>
            <StatusBar style={T.statusBarStyle} />
            <KeyboardAvoidingView
                behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
                style={s.flex1}
            >
                <AuthHeader
                    onBack={() =>
                        router.canGoBack()
                            ? router.back()
                            : router.replace('/(onboarding)/auth-select')
                    }
                />

                <ScrollView
                    contentContainerStyle={[
                        s.scrollContent,
                        { paddingBottom: Math.max(insets.bottom + 24, 40) },
                    ]}
                    keyboardShouldPersistTaps="handled"
                    showsVerticalScrollIndicator={false}
                >
                    <Animated.View
                        key={`hero-${animKey}`}
                        entering={FadeInDown.duration(360)}
                    >
                        <AuthHero
                            icon={<WandIcon width={52} height={52} />}
                            title="Create account"
                            subtitle="Save your notes, quizzes, and study rhythm."
                        />
                    </Animated.View>

                    <Animated.View
                        key={`fields-${animKey}`}
                        entering={FadeInDown.delay(60).duration(360)}
                    >
                        <View style={s.fieldsStack}>
                            <AuthField
                                label="Email"
                                value={email}
                                onChangeText={(t) => {
                                    setEmail(t);
                                    setEmailError('');
                                }}
                                placeholder="you@example.com"
                                error={Boolean(emailError)}
                                keyboardType="email-address"
                                autoCapitalize="none"
                                autoCorrect={false}
                                autoComplete="email"
                                textContentType="emailAddress"
                                returnKeyType="next"
                            />

                            <AuthPasswordField
                                label="Password"
                                value={password}
                                onChangeText={(t) => {
                                    setPassword(t);
                                    setPasswordError('');
                                }}
                                placeholder="10+ chars, uppercase, number & symbol"
                                error={Boolean(passwordError)}
                                autoComplete="new-password"
                                textContentType="newPassword"
                                returnKeyType="done"
                                onSubmitEditing={() => void handleSignup()}
                            />
                        </View>

                        {password.length > 0 && !hasValidationError ? (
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

                    {hasValidationError ? (
                        <View style={s.bannerWrap}>
                            <AuthBanner variant="error">
                                {emailError === 'exists' ? (
                                    <Text style={s.errorText}>
                                        An account with this email already exists.{' '}
                                        <Text
                                            onPress={() => router.push('/login')}
                                            style={s.inlineLink}
                                        >
                                            Log in →
                                        </Text>
                                    </Text>
                                ) : emailError ? (
                                    <Text style={s.errorText}>{emailError}</Text>
                                ) : null}
                                {passwordError ? (
                                    <Text style={s.errorText}>{passwordError}</Text>
                                ) : null}
                            </AuthBanner>
                        </View>
                    ) : null}

                    <Animated.View
                        key={`cta-${animKey}`}
                        entering={FadeInDown.delay(120).duration(360)}
                    >
                        <View style={s.ctaWrap}>
                            <AuthCapsuleButton
                                label="Create Account"
                                onPress={() => void handleSignup()}
                                loading={isLoading}
                            />
                        </View>
                    </Animated.View>

                    <Animated.View
                        key={`footer-${animKey}`}
                        entering={FadeInDown.delay(170).duration(360)}
                    >
                        <TouchableOpacity
                            onPress={() => {
                                void haptics.selectionAsync();
                                router.push('/login');
                            }}
                            activeOpacity={0.75}
                            style={s.switchRow}
                        >
                            <Text style={s.switchText}>
                                Already have an account?{' '}
                                <Text style={s.switchLink}>Log in</Text>
                            </Text>
                        </TouchableOpacity>

                        <Text style={s.terms}>
                            By creating an account you agree to our{' '}
                            <Text
                                style={s.legalLink}
                                onPress={() => openLegalLink(TERMS_URL)}
                            >
                                Terms of Service
                            </Text>
                            {' '}and confirm you have read our{' '}
                            <Text
                                style={s.legalLink}
                                onPress={() => openLegalLink(PRIVACY_URL)}
                            >
                                Privacy Policy
                            </Text>
                            .
                        </Text>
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
        inlineLink: {
            fontFamily: 'Allo-Bold',
            color: T.primary,
        },
        ctaWrap: {
            marginTop: 26,
        },
        switchRow: {
            marginTop: 22,
            minHeight: 44,
            alignItems: 'center',
            justifyContent: 'center',
        },
        switchText: {
            fontFamily: 'Allo-Medium',
            fontSize: 14.5,
            color: T.textSecondary,
        },
        switchLink: {
            fontFamily: 'Allo-Bold',
            color: T.primary,
        },
        terms: {
            fontFamily: 'Allo-Medium',
            fontSize: 12,
            lineHeight: 18,
            color: T.textMuted,
            textAlign: 'center',
            marginTop: 16,
            paddingHorizontal: 14,
        },
        legalLink: {
            fontFamily: 'Allo-Bold',
            color: T.primary,
        },
    });
