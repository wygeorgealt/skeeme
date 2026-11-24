import { useCallback, useEffect, useMemo, useState } from 'react';
import {
    KeyboardAvoidingView,
    Platform,
    ScrollView,
    StyleSheet,
    TouchableOpacity,
    View,
} from 'react-native';
import Animated, { FadeInDown } from 'react-native-reanimated';
import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import FaceIdIcon from '@/assets/icons/streamline-stickies-duo/Face-Id-1--Streamline-Stickies.svg';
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
import { saveOnboardingToAccount } from '@/lib/saveOnboardingToAccount';
import { useAuthStore } from '@/store/authStore';

export default function LoginScreen() {
    const T = useDashboardTheme();
    const s = useMemo(() => createStyles(T), [T]);
    const router = useRouter();
    const insets = useSafeAreaInsets();
    const { saveStudyPlan, reset_success } = useLocalSearchParams<{
        saveStudyPlan?: string;
        reset_success?: string;
    }>();
    const { login, storedEmail } = useAuthStore();
    const [animKey, setAnimKey] = useState(0);

    const [email, setEmail] = useState('');
    const [password, setPassword] = useState('');
    const [isLoading, setIsLoading] = useState(false);
    const [emailError, setEmailError] = useState('');
    const [passwordError, setPasswordError] = useState('');
    const [isNetworkError, setIsNetworkError] = useState(false);
    const [failedAttempts, setFailedAttempts] = useState(0);
    const [lockoutTimeLeft, setLockoutTimeLeft] = useState(0);

    useFocusEffect(
        useCallback(() => {
            setAnimKey((prev) => prev + 1);
        }, []),
    );

    useEffect(() => {
        if (storedEmail) setEmail(storedEmail);
    }, [storedEmail]);

    useEffect(() => {
        if (lockoutTimeLeft <= 0) return;
        const timer = setInterval(() => {
            setLockoutTimeLeft((prev) => {
                if (prev <= 1) {
                    clearInterval(timer);
                    return 0;
                }
                return prev - 1;
            });
        }, 1000);
        return () => clearInterval(timer);
    }, [lockoutTimeLeft]);

    const handleLogin = async () => {
        setEmailError('');
        setPasswordError('');
        setIsNetworkError(false);
        if (lockoutTimeLeft > 0) {
            return setPasswordError(
                `Too many failed attempts. Try again in ${lockoutTimeLeft} seconds.`,
            );
        }
        if (!email.trim()) return setEmailError('Please enter your email address.');
        if (!password) return setPasswordError('Please enter your password.');

        setIsLoading(true);
        try {
            const response = await api.post('login', {
                email: email.trim().toLowerCase(),
                password,
                device_name: `${Platform.OS}_app`,
            });
            const { token, user } = response.data;
            await login(user, token);
            if (saveStudyPlan === 'true') {
                try {
                    await saveOnboardingToAccount();
                } catch (error) {
                    setPasswordError(
                        error instanceof Error
                            ? error.message
                            : 'Could not save your study plan. Please try again.',
                    );
                    setIsNetworkError(true);
                    return;
                }
            }
            setFailedAttempts(0);
            setLockoutTimeLeft(0);
            router.replace(
                useAuthStore.getState().onboardingComplete
                    ? '/(drawer)/(tabs)'
                    : '/(onboarding)/name',
            );
        } catch (error: any) {
            const status = error.response?.status;

            if (status === 429) {
                setLockoutTimeLeft(60);
                setPasswordError('Too many attempts. Please wait 1 minute.');
                setFailedAttempts(0);
            } else {
                setFailedAttempts((prev) => {
                    const newAttempts = prev + 1;
                    if (newAttempts >= 5) {
                        setLockoutTimeLeft(60);
                        setPasswordError('Too many attempts. Please wait 1 minute.');
                        return 0;
                    }
                    return newAttempts;
                });

                if (status === 401 || status === 404 || status === 422) {
                    setPasswordError('Incorrect email or password.');
                } else if (status === 403) {
                    setPasswordError(
                        error.response?.data?.message ||
                            'Your account is not active yet. Please verify your email or contact support.',
                    );
                } else {
                    setIsNetworkError(true);
                    setPasswordError('Something went wrong. Check your connection.');
                }
            }
        } finally {
            setIsLoading(false);
        }
    };

    const errorMessage = emailError || passwordError;

    return (
        <View style={s.root}>
            <StatusBar style={T.statusBarStyle} />
            <KeyboardAvoidingView
                behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
                style={s.flex1}
            >
                <AuthHeader
                    accessibilityLabel="Back to welcome"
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
                            icon={<FaceIdIcon width={52} height={52} />}
                            title="Welcome back"
                            subtitle="Sign in to pick up where you left off."
                        />
                    </Animated.View>

                    {reset_success === 'true' ? (
                        <View style={s.bannerWrap}>
                            <AuthBanner variant="success">
                                <Text style={s.successText}>
                                    Password updated! Sign in with your new password.
                                </Text>
                            </AuthBanner>
                        </View>
                    ) : null}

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
                                placeholder="Enter your password"
                                error={Boolean(passwordError)}
                                autoComplete="password"
                                textContentType="password"
                                returnKeyType="done"
                                onSubmitEditing={() => void handleLogin()}
                            />
                        </View>

                        <View style={s.forgotRow}>
                            <TouchableOpacity
                                onPress={() => {
                                    void haptics.selectionAsync();
                                    router.push('/forgot-password');
                                }}
                                activeOpacity={0.7}
                                hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
                            >
                                <Text style={s.forgotLink}>Forgot password?</Text>
                            </TouchableOpacity>
                        </View>
                    </Animated.View>

                    {errorMessage ? (
                        <View style={s.bannerWrap}>
                            <AuthBanner variant="error">
                                <Text style={s.errorText}>{errorMessage}</Text>
                                {isNetworkError && !isLoading ? (
                                    <TouchableOpacity
                                        onPress={() => void handleLogin()}
                                        style={s.retryLinkWrap}
                                    >
                                        <Text style={s.retryLink}>Try again →</Text>
                                    </TouchableOpacity>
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
                                label="Sign In"
                                onPress={() => void handleLogin()}
                                loading={isLoading}
                                disabled={lockoutTimeLeft > 0}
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
                                router.push('/(onboarding)/name');
                            }}
                            activeOpacity={0.75}
                            style={s.switchRow}
                        >
                            <Text style={s.switchText}>
                                New to Skeeme?{' '}
                                <Text style={s.switchLink}>Create account</Text>
                            </Text>
                        </TouchableOpacity>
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
        forgotRow: {
            marginTop: 12,
            alignItems: 'flex-end',
            paddingRight: 4,
        },
        forgotLink: {
            fontFamily: 'Allo-Bold',
            fontSize: 13.5,
            color: T.primary,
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
        successText: {
            fontFamily: 'Allo-Medium',
            fontSize: 13.5,
            lineHeight: 19,
            color: T.isDark ? T.success : '#047857',
            textAlign: 'center',
        },
        retryLinkWrap: {
            marginTop: 8,
            alignItems: 'center',
        },
        retryLink: {
            fontFamily: 'Allo-Bold',
            fontSize: 13.5,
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
    });
