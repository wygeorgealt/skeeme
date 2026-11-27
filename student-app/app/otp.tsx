import { type ComponentRef, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
    Keyboard,
    KeyboardAvoidingView,
    Platform,
    ScrollView,
    StyleSheet,
    TextInput as RNTextInput,
    TouchableOpacity,
    View,
} from 'react-native';
import Animated, { FadeInDown } from 'react-native-reanimated';
import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import ViewMailIcon from '@/assets/icons/streamline-stickies-duo/View-Mail--Streamline-Stickies.svg';
import {
    AuthBanner,
    AuthCapsuleButton,
    AuthHeader,
    AuthHero,
} from '@/components/auth/AuthPrimitives';
import {
    useDashboardTheme,
    type DashboardTheme,
} from '@/components/dashboard/dashboardTokens';
import { Text } from '@/components/ui/Text';
import { api } from '@/lib/api';
import { haptics } from '@/lib/haptics';
import { useAuthStore } from '@/store/authStore';
import { useUpgradeFlowStore } from '@/store/upgradeFlowStore';

export default function OtpScreen() {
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
    const { email, type } = useLocalSearchParams<{
        email: string;
        type: 'verification' | 'password_reset';
    }>();

    const [code, setCode] = useState(['', '', '', '', '', '']);
    const [isLoading, setIsLoading] = useState(false);
    const [errorMsg, setErrorMsg] = useState('');
    const [countdown, setCountdown] = useState(60);
    const [resendSuccess, setResendSuccess] = useState('');
    const [focusedIndex, setFocusedIndex] = useState(0);

    const inputs = useRef<Array<ComponentRef<typeof RNTextInput> | null>>([]);

    useEffect(() => {
        if (!email || !type) {
            router.replace('/login');
        }
    }, [email, type, router]);

    useEffect(() => {
        let timer: ReturnType<typeof setTimeout>;
        if (countdown > 0) {
            timer = setTimeout(() => setCountdown(countdown - 1), 1000);
        }
        return () => clearTimeout(timer);
    }, [countdown]);

    const handleChange = (text: string, index: number) => {
        setErrorMsg('');

        if (text.length > 1) {
            const pastedCode = text.replace(/[^0-9]/g, '').slice(0, 6).split('');
            if (pastedCode.length === 6) {
                setCode(pastedCode);
                Keyboard.dismiss();
                void verifyCode(pastedCode.join(''));
            }
            return;
        }

        const clean = text.replace(/[^0-9]/g, '');
        const newCode = [...code];
        newCode[index] = clean;
        setCode(newCode);

        if (clean && index < 5) {
            inputs.current[index + 1]?.focus();
        }

        if (newCode.every((char) => char !== '') && index === 5) {
            Keyboard.dismiss();
            void verifyCode(newCode.join(''));
        }
    };

    const handleKeyPress = (e: any, index: number) => {
        if (e.nativeEvent.key === 'Backspace' && !code[index] && index > 0) {
            inputs.current[index - 1]?.focus();
            const newCode = [...code];
            newCode[index - 1] = '';
            setCode(newCode);
        }
    };

    const verifyCode = async (fullCode: string) => {
        setIsLoading(true);
        setErrorMsg('');
        try {
            const res = await api.post('otp/verify', { email, type, code: fullCode });
            const token = res.data.token;

            if (type === 'verification') {
                const verifyRes = await api.post('auth/verify-account', {
                    email,
                    token,
                    device_name: `${Platform.OS}_app`,
                });

                const { user: authedUser, token: authToken } = verifyRes.data;
                const isFreeUser =
                    !authedUser?.is_premium &&
                    (!authedUser?.plan_name || authedUser.plan_name === 'free');
                if (isFreeUser) {
                    useUpgradeFlowStore.getState().requestPostSignupPaywall();
                }
                const { login } = useAuthStore.getState();
                await login(authedUser, authToken);
                router.replace(
                    useAuthStore.getState().onboardingComplete
                        ? '/(drawer)/(tabs)'
                        : '/(onboarding)/name',
                );
            } else {
                router.replace(
                    `/new-password?email=${encodeURIComponent(email)}&token=${encodeURIComponent(token)}`,
                );
            }
        } catch (error: any) {
            const msg = error.response?.data?.message || 'Verification failed. Please try again.';
            setErrorMsg(msg);

            if (msg.includes('Too many') || msg.includes('expired')) {
                setCode(['', '', '', '', '', '']);
                inputs.current[0]?.focus();
                setCountdown(0);
            }
        } finally {
            setIsLoading(false);
        }
    };

    const handleResend = async () => {
        if (countdown > 0 || isLoading) return;
        void haptics.selectionAsync();
        setIsLoading(true);
        setErrorMsg('');
        setResendSuccess('');
        setCode(['', '', '', '', '', '']);
        inputs.current[0]?.focus();

        try {
            await api.post('otp/resend', { email, type });
            setCountdown(60);
            setResendSuccess('A new code has been sent.');
            setTimeout(() => setResendSuccess(''), 3000);
        } catch (error: any) {
            if (error.response?.status === 429) {
                setCountdown(error.response.data.cooldown || 60);
            } else if (!error.response) {
                setErrorMsg('No internet connection. Check your network and try again.');
            } else {
                setErrorMsg("Couldn't resend the code. Please try again.");
            }
        } finally {
            setIsLoading(false);
        }
    };

    const handleVerifyPress = () => {
        const fullCode = code.join('');
        if (fullCode.length < 6) {
            setErrorMsg('Enter all 6 digits.');
            return;
        }
        void verifyCode(fullCode);
    };

    return (
        <View style={s.root}>
            <StatusBar style={T.statusBarStyle} />
            <KeyboardAvoidingView
                behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
                style={s.flex1}
            >
                <AuthHeader onBack={() => router.back()} />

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
                            icon={<ViewMailIcon width={56} height={56} />}
                            title="Check your email"
                            subtitle={
                                <Text style={s.subtitleText}>
                                    We sent a 6-digit code to{' '}
                                    <Text style={s.subtitleEmail}>{email}</Text>.
                                </Text>
                            }
                        />
                    </Animated.View>

                    <Animated.View
                        key={`otp-${animKey}`}
                        entering={FadeInDown.delay(60).duration(360)}
                    >
                        <Text style={s.otpLabel}>VERIFICATION CODE</Text>
                        <View style={s.otpRow}>
                            {code.map((digit, index) => {
                                const isFocused = focusedIndex === index;
                                const isFilled = digit.length > 0;
                                const isHighlighted = isFocused || isFilled;
                                const baseColor = errorMsg
                                    ? T.destructive
                                    : isHighlighted
                                      ? T.primary
                                      : T.border;
                                const borderColor = errorMsg
                                    ? T.destructive
                                    : isHighlighted
                                      ? T.primary
                                      : T.isDark
                                        ? T.border
                                        : '#DCE5F2';
                                const faceBg =
                                    isFocused && !errorMsg
                                        ? T.isDark
                                            ? T.cardElevated
                                            : '#F2F7FF'
                                        : isFilled && !errorMsg
                                          ? T.isDark
                                              ? T.surfaceSubtle
                                              : '#F7FAFF'
                                          : T.card;

                                return (
                                    <View
                                        key={index}
                                        style={[s.otpBase, { backgroundColor: baseColor }]}
                                    >
                                        <View
                                            style={[
                                                s.otpFace,
                                                { backgroundColor: faceBg, borderColor },
                                            ]}
                                        >
                                            <RNTextInput
                                                ref={(el) => {
                                                    inputs.current[index] = el;
                                                }}
                                                value={digit}
                                                onChangeText={(t) => handleChange(t, index)}
                                                onKeyPress={(e) => handleKeyPress(e, index)}
                                                onFocus={() => setFocusedIndex(index)}
                                                keyboardType="number-pad"
                                                textContentType="oneTimeCode"
                                                maxLength={6}
                                                selectTextOnFocus
                                                style={s.otpInput}
                                                accessibilityLabel={`Digit ${index + 1}`}
                                            />
                                        </View>
                                    </View>
                                );
                            })}
                        </View>
                    </Animated.View>

                    {errorMsg ? (
                        <View style={s.bannerWrap}>
                            <AuthBanner variant="error">
                                <Text style={s.errorText}>{errorMsg}</Text>
                            </AuthBanner>
                        </View>
                    ) : null}

                    {resendSuccess ? (
                        <View style={s.bannerWrap}>
                            <AuthBanner variant="success">
                                <Text style={s.successText}>{resendSuccess}</Text>
                            </AuthBanner>
                        </View>
                    ) : null}

                    <Animated.View
                        key={`cta-${animKey}`}
                        entering={FadeInDown.delay(120).duration(360)}
                    >
                        <View style={s.ctaWrap}>
                            <AuthCapsuleButton
                                label="Verify Code"
                                onPress={handleVerifyPress}
                                loading={isLoading}
                            />
                        </View>

                        <View style={s.resendContainer}>
                            <Text style={s.resendText}>Didn&apos;t receive the code?</Text>
                            <TouchableOpacity
                                onPress={() => void handleResend()}
                                disabled={countdown > 0 || isLoading}
                                activeOpacity={0.7}
                                style={s.resendButton}
                            >
                                <Text
                                    style={[
                                        s.resendLink,
                                        countdown > 0 && s.resendLinkDisabled,
                                    ]}
                                >
                                    {countdown > 0
                                        ? `Resend code in ${countdown}s`
                                        : 'Resend code'}
                                </Text>
                            </TouchableOpacity>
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
        subtitleText: {
            fontFamily: 'Allo-Medium',
            fontSize: 15,
            lineHeight: 22,
            color: T.textSecondary,
            textAlign: 'center',
            paddingHorizontal: 8,
        },
        subtitleEmail: {
            fontFamily: 'Allo-Bold',
            color: T.ink,
        },
        otpLabel: {
            fontFamily: 'Allo-Bold',
            fontSize: 11.5,
            lineHeight: 15,
            letterSpacing: 0.7,
            color: T.textMuted,
            marginBottom: 10,
            textAlign: 'center',
        },
        otpRow: {
            flexDirection: 'row',
            justifyContent: 'space-between',
            width: '100%',
            gap: 8,
        },
        otpBase: {
            flex: 1,
            borderRadius: 18,
            borderCurve: 'continuous',
            paddingBottom: 3,
            shadowColor: T.isDark ? '#000000' : '#101B54',
            shadowOffset: { width: 0, height: 3 },
            shadowOpacity: T.isDark ? 0.28 : 0.06,
            shadowRadius: 6,
            elevation: 2,
        },
        otpFace: {
            width: '100%',
            height: 58,
            borderRadius: 16,
            borderCurve: 'continuous',
            borderWidth: 1.75,
            alignItems: 'center',
            justifyContent: 'center',
        },
        otpInput: {
            width: '100%',
            height: '100%',
            textAlign: 'center',
            fontFamily: 'Allo-Black',
            fontSize: 23,
            color: T.ink,
            fontVariant: ['tabular-nums'],
            paddingVertical: 0,
        },
        bannerWrap: {
            marginTop: 18,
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
        ctaWrap: {
            marginTop: 28,
        },
        resendContainer: {
            alignItems: 'center',
            marginTop: 22,
        },
        resendText: {
            fontFamily: 'Allo-Medium',
            fontSize: 13.5,
            color: T.textSecondary,
            marginBottom: 4,
        },
        resendButton: {
            minHeight: 36,
            alignItems: 'center',
            justifyContent: 'center',
        },
        resendLink: {
            fontFamily: 'Allo-Bold',
            fontSize: 14.5,
            color: T.primary,
            fontVariant: ['tabular-nums'],
        },
        resendLinkDisabled: {
            color: T.textMuted,
        },
    });
