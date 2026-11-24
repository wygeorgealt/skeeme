import { useCallback, useMemo, useState } from 'react';
import {
    KeyboardAvoidingView,
    Platform,
    ScrollView,
    StyleSheet,
    View,
} from 'react-native';
import Animated, { FadeInDown } from 'react-native-reanimated';
import { useFocusEffect, useRouter } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import KeyIcon from '@/assets/icons/streamline-stickies-duo/Key--Streamline-Stickies.svg';
import {
    AuthBanner,
    AuthCapsuleButton,
    AuthField,
    AuthHeader,
    AuthHero,
} from '@/components/auth/AuthPrimitives';
import {
    useDashboardTheme,
    type DashboardTheme,
} from '@/components/dashboard/dashboardTokens';
import { Text } from '@/components/ui/Text';
import { api } from '@/lib/api';

export default function ForgotPasswordScreen() {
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

    const [email, setEmail] = useState('');
    const [isLoading, setIsLoading] = useState(false);
    const [error, setError] = useState('');

    const handleSend = async () => {
        if (!email.trim()) return setError('Please enter your email address.');
        setError('');
        setIsLoading(true);
        try {
            await api.post('otp/send', {
                email: email.trim().toLowerCase(),
                type: 'password_reset',
            });
            router.push({
                pathname: '/otp',
                params: {
                    email: email.trim().toLowerCase(),
                    type: 'password_reset',
                },
            });
        } catch (e: any) {
            const isNetworkOrServer = !e.response || e.response?.status >= 500;
            if (isNetworkOrServer) {
                setError(
                    "We couldn't send that right now. Check your connection and try again.",
                );
            } else {
                router.push({
                    pathname: '/otp',
                    params: {
                        email: email.trim().toLowerCase(),
                        type: 'password_reset',
                    },
                });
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
                            icon={<KeyIcon width={52} height={52} />}
                            title="Reset password"
                            subtitle="Enter your email and we'll send a 6-digit verification code."
                        />
                    </Animated.View>

                    <Animated.View
                        key={`field-${animKey}`}
                        entering={FadeInDown.delay(60).duration(360)}
                    >
                        <AuthField
                            label="Email"
                            value={email}
                            onChangeText={(t) => {
                                setEmail(t);
                                setError('');
                            }}
                            placeholder="you@example.com"
                            error={Boolean(error)}
                            keyboardType="email-address"
                            autoCapitalize="none"
                            autoCorrect={false}
                            autoComplete="email"
                            textContentType="emailAddress"
                            returnKeyType="done"
                            onSubmitEditing={() => void handleSend()}
                        />
                    </Animated.View>

                    {error ? (
                        <View style={s.bannerWrap}>
                            <AuthBanner variant="error">
                                <Text style={s.errorText}>{error}</Text>
                            </AuthBanner>
                        </View>
                    ) : null}

                    <Animated.View
                        key={`cta-${animKey}`}
                        entering={FadeInDown.delay(120).duration(360)}
                    >
                        <View style={s.ctaWrap}>
                            <AuthCapsuleButton
                                label="Send Reset Code"
                                onPress={() => void handleSend()}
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
        ctaWrap: {
            marginTop: 26,
        },
    });
