import { useCallback, useEffect, useRef, useState } from 'react';
import {
    Pressable,
    View,
    StyleSheet,
    useWindowDimensions,
} from 'react-native';
import Animated, {
    cancelAnimation,
    useAnimatedStyle,
    useReducedMotion,
    useSharedValue,
    withDelay,
    withSequence,
    withSpring,
    withTiming,
} from 'react-native-reanimated';
import { useFocusEffect, useRouter } from 'expo-router';
import { useAuthStore } from '@/store/authStore';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';
import { haptics } from '@/lib/haptics';
import { posthog } from '@/lib/posthog';
import { resetOnboardingEntrances } from '@/components/onboarding/useOnboardingEntrance';
import { Colors } from '@/constants/theme';
import { AnimatedMascot } from '@/components/AnimatedMascot';
import { useSplashCompleted } from '@/components/AnimatedSplash';
import { Text } from '@/components/ui/Text';
import { TornPaperHeadline } from '@/components/onboarding/TornPaperHeadline';

const headlineTheme = {
    backgroundColor: '#0057B8',
    textColor: '#FFDF00',
    fontFamily: 'Bungee-Regular',
    statusBarStyle: 'light' as const,
};

export default function AuthSelectScreen() {
    const router = useRouter();
    const insets = useSafeAreaInsets();
    const { setOnboardingStep } = useAuthStore();
    const reduceMotion = useReducedMotion();
    const splashCompleted = useSplashCompleted();
    const [ctaPressed, setCtaPressed] = useState(false);
    const [isScreenFocused, setIsScreenFocused] = useState(true);

    // 1. Mascot top-drop shared values
    const mascotY = useSharedValue(reduceMotion ? 0 : -220);
    const mascotScale = useSharedValue(reduceMotion ? 1 : 0.84);
    const mascotOpacity = useSharedValue(reduceMotion ? 1 : 0);

    // 2. "Turn pages into" wrinkle/unfurl shared values
    const introY = useSharedValue(reduceMotion ? 0 : 24);
    const introRotate = useSharedValue(reduceMotion ? 0 : -5.5);
    const introScaleX = useSharedValue(reduceMotion ? 1 : 0.84);
    const introScaleY = useSharedValue(reduceMotion ? 1 : 1.16);
    const introOpacity = useSharedValue(reduceMotion ? 1 : 0);

    // 3. "BRIGHT IDEAS" counter-wrinkle shared values
    const emphasisY = useSharedValue(reduceMotion ? 0 : 30);
    const emphasisRotate = useSharedValue(reduceMotion ? 0 : 6);
    const emphasisScaleX = useSharedValue(reduceMotion ? 1 : 0.78);
    const emphasisScaleY = useSharedValue(reduceMotion ? 1 : 1.2);
    const emphasisOpacity = useSharedValue(reduceMotion ? 1 : 0);

    // 4. CTA button & login link entrance shared values
    const ctaY = useSharedValue(reduceMotion ? 0 : 36);
    const ctaScale = useSharedValue(reduceMotion ? 1 : 0.92);
    const ctaOpacity = useSharedValue(reduceMotion ? 1 : 0);

    const promptY = useSharedValue(reduceMotion ? 0 : 20);
    const promptOpacity = useSharedValue(reduceMotion ? 1 : 0);

    const runWelcomeEntrance = useCallback(() => {
        if (reduceMotion) {
            mascotY.value = 0;
            mascotScale.value = 1;
            mascotOpacity.value = 1;
            introY.value = 0;
            introRotate.value = 0;
            introScaleX.value = 1;
            introScaleY.value = 1;
            introOpacity.value = 1;
            emphasisY.value = 0;
            emphasisRotate.value = 0;
            emphasisScaleX.value = 1;
            emphasisScaleY.value = 1;
            emphasisOpacity.value = 1;
            ctaY.value = 0;
            ctaScale.value = 1;
            ctaOpacity.value = 1;
            promptY.value = 0;
            promptOpacity.value = 1;
            return;
        }

        // Reset to pre-drop / pre-wrinkle positions
        mascotY.value = -220;
        mascotScale.value = 0.84;
        mascotOpacity.value = 0;

        introY.value = 24;
        introRotate.value = -5.5;
        introScaleX.value = 0.84;
        introScaleY.value = 1.16;
        introOpacity.value = 0;

        emphasisY.value = 30;
        emphasisRotate.value = 6;
        emphasisScaleX.value = 0.78;
        emphasisScaleY.value = 1.2;
        emphasisOpacity.value = 0;

        ctaY.value = 36;
        ctaScale.value = 0.92;
        ctaOpacity.value = 0;

        promptY.value = 20;
        promptOpacity.value = 0;

        // 1. Mascot drops from the top with a lively spring bounce
        mascotOpacity.value = withTiming(1, { duration: 220 });
        mascotY.value = withSpring(0, {
            damping: 12,
            stiffness: 155,
            mass: 0.9,
        });
        mascotScale.value = withSequence(
            withTiming(1.04, { duration: 260 }),
            withSpring(1, { damping: 12, stiffness: 180 }),
        );

        // 2. "Turn pages into" wrinkles/unfurls in
        introOpacity.value = withDelay(120, withTiming(1, { duration: 180 }));
        introY.value = withDelay(
            120,
            withSpring(0, { damping: 14, stiffness: 190 }),
        );
        introRotate.value = withDelay(
            120,
            withSequence(
                withTiming(2.2, { duration: 130 }),
                withTiming(-0.9, { duration: 110 }),
                withSpring(0, { damping: 14, stiffness: 220 }),
            ),
        );
        introScaleX.value = withDelay(
            120,
            withSequence(
                withTiming(1.06, { duration: 130 }),
                withTiming(0.97, { duration: 110 }),
                withSpring(1, { damping: 14, stiffness: 220 }),
            ),
        );
        introScaleY.value = withDelay(
            120,
            withSequence(
                withTiming(0.94, { duration: 130 }),
                withTiming(1.02, { duration: 110 }),
                withSpring(1, { damping: 14, stiffness: 220 }),
            ),
        );

        // 3. "BRIGHT IDEAS" counter-wrinkles/snaps in
        emphasisOpacity.value = withDelay(220, withTiming(1, { duration: 180 }));
        emphasisY.value = withDelay(
            220,
            withSpring(0, { damping: 13, stiffness: 185 }),
        );
        emphasisRotate.value = withDelay(
            220,
            withSequence(
                withTiming(-2.8, { duration: 135 }),
                withTiming(1.2, { duration: 115 }),
                withSpring(0, { damping: 13, stiffness: 210 }),
            ),
        );
        emphasisScaleX.value = withDelay(
            220,
            withSequence(
                withTiming(1.08, { duration: 135 }),
                withTiming(0.96, { duration: 115 }),
                withSpring(1, { damping: 13, stiffness: 210 }),
            ),
        );
        emphasisScaleY.value = withDelay(
            220,
            withSequence(
                withTiming(0.92, { duration: 135 }),
                withTiming(1.03, { duration: 115 }),
                withSpring(1, { damping: 13, stiffness: 210 }),
            ),
        );

        // 4. CTA button & login link spring up
        ctaOpacity.value = withDelay(340, withTiming(1, { duration: 220 }));
        ctaY.value = withDelay(
            340,
            withSpring(0, { damping: 15, stiffness: 190 }),
        );
        ctaScale.value = withDelay(
            340,
            withSpring(1, { damping: 14, stiffness: 190 }),
        );

        promptOpacity.value = withDelay(430, withTiming(1, { duration: 220 }));
        promptY.value = withDelay(
            430,
            withSpring(0, { damping: 16, stiffness: 190 }),
        );
    }, [
        reduceMotion,
        mascotY,
        mascotScale,
        mascotOpacity,
        introY,
        introRotate,
        introScaleX,
        introScaleY,
        introOpacity,
        emphasisY,
        emphasisRotate,
        emphasisScaleX,
        emphasisScaleY,
        emphasisOpacity,
        ctaY,
        ctaScale,
        ctaOpacity,
        promptY,
        promptOpacity,
    ]);

    useEffect(() => {
        setOnboardingStep(1);
    }, [setOnboardingStep]);

    // Trigger right when the splash screen finishes
    useEffect(() => {
        if (!splashCompleted) return;
        runWelcomeEntrance();
    }, [splashCompleted, runWelcomeEntrance]);

    // Also replay when returning to the welcome screen after splash is already done
    useFocusEffect(
        useCallback(() => {
            setIsScreenFocused(true);
            if (splashCompleted) {
                runWelcomeEntrance();
            }
            return () => {
                setIsScreenFocused(false);
            };
        }, [splashCompleted, runWelcomeEntrance]),
    );

    const mascotAnimStyle = useAnimatedStyle(() => ({
        opacity: mascotOpacity.value,
        transform: [
            { translateY: mascotY.value },
            { scale: mascotScale.value },
        ],
    }));

    const introAnimStyle = useAnimatedStyle(() => ({
        opacity: introOpacity.value,
        transform: [
            { translateY: introY.value },
            { rotateZ: `${introRotate.value}deg` },
            { scaleX: introScaleX.value },
            { scaleY: introScaleY.value },
        ],
    }));

    const emphasisAnimStyle = useAnimatedStyle(() => ({
        opacity: emphasisOpacity.value,
        transform: [
            { translateY: emphasisY.value },
            { rotateZ: `${emphasisRotate.value}deg` },
            { scaleX: emphasisScaleX.value },
            { scaleY: emphasisScaleY.value },
        ],
    }));

    const ctaAnimStyle = useAnimatedStyle(() => ({
        opacity: ctaOpacity.value,
        transform: [
            { translateY: ctaY.value },
            { scale: ctaScale.value },
        ],
    }));

    const promptAnimStyle = useAnimatedStyle(() => ({
        opacity: promptOpacity.value,
        transform: [{ translateY: promptY.value }],
    }));

    const handleGetStarted = () => {
        haptics.selectionAsync();
        posthog.capture('onboarding_started');
        resetOnboardingEntrances();
        router.push('/(onboarding)/name');
    };

    const handleDevSaveStudyPlan = () => {
        haptics.selectionAsync();
        router.push({
            pathname: '/(onboarding)/save-study-plan',
            params: { devPreview: 'true' },
        });
    };

    const handleLogin = () => {
        haptics.selectionAsync();
        router.push('/login');
    };

    return (
        <View
            style={[
                styles.container,
                { backgroundColor: headlineTheme.backgroundColor },
            ]}
        >
            <StatusBar style={headlineTheme.statusBarStyle} />
            <View
                style={[
                    styles.content,
                    {
                        paddingTop: Math.max(insets.top, 16),
                        paddingBottom: Math.max(insets.bottom + 16, 28),
                    },
                ]}
            >
                <View style={styles.mascotStage}>
                    <Animated.View style={mascotAnimStyle}>
                        <AnimatedMascot animation="enthusiastic-scribbles" />
                    </Animated.View>
                </View>

                <View style={styles.actions}>
                    <View
                        style={styles.headline}
                        accessible
                        accessibilityRole="header"
                        accessibilityLabel="Turn pages into. Bright ideas."
                    >
                        <Animated.View style={introAnimStyle}>
                            <Text
                                style={[
                                    styles.headlineIntro,
                                    { color: headlineTheme.textColor },
                                ]}
                            >
                                Turn pages into
                            </Text>
                        </Animated.View>

                        <Animated.View style={emphasisAnimStyle}>
                            <View
                                style={[
                                    styles.headlineHighlight,
                                    {
                                        backgroundColor:
                                            headlineTheme.backgroundColor,
                                    },
                                ]}
                            >
                                <TornPaperHeadline
                                    active={splashCompleted && isScreenFocused}
                                    reduceMotion={Boolean(reduceMotion)}
                                    fontFamily={headlineTheme.fontFamily}
                                />
                            </View>
                        </Animated.View>
                    </View>

                    <View style={styles.ctaOuterWrap}>
                        <Animated.View style={ctaAnimStyle}>
                            <Pressable
                                accessibilityRole="button"
                                accessibilityLabel="Get started"
                                onPressIn={() => setCtaPressed(true)}
                                onPressOut={() => setCtaPressed(false)}
                                onPress={handleGetStarted}
                                style={styles.ctaPressable}
                            >
                                <View style={styles.ctaCapsuleBase}>
                                    <View
                                        style={[
                                            styles.ctaCapsuleFace,
                                            ctaPressed && styles.ctaCapsuleFacePressed,
                                        ]}
                                    >
                                        <Text
                                            style={[
                                                styles.buttonText,
                                                { color: headlineTheme.backgroundColor },
                                            ]}
                                        >
                                            Get started
                                        </Text>
                                    </View>
                                </View>
                            </Pressable>
                        </Animated.View>
                    </View>

                    {__DEV__ ? (
                        <Pressable
                            accessibilityRole="button"
                            accessibilityHint="Opens the save screen without completing onboarding."
                            onPress={handleDevSaveStudyPlan}
                            style={({ pressed }) => [
                                styles.devShortcut,
                                pressed ? styles.devShortcutPressed : null,
                            ]}
                        />
                    ) : null}

                    <Animated.View style={promptAnimStyle}>
                        <View style={styles.accountPrompt}>
                            <Text
                                style={[
                                    styles.accountPromptText,
                                    { color: headlineTheme.textColor },
                                ]}
                            >
                                Not New?
                            </Text>
                            <Pressable
                                accessibilityRole="link"
                                onPress={handleLogin}
                                style={styles.loginLinkTarget}
                            >
                                <Text
                                    style={[
                                        styles.loginLink,
                                        { color: headlineTheme.textColor },
                                    ]}
                                >
                                    Log in
                                </Text>
                            </Pressable>
                        </View>
                    </Animated.View>
                </View>
            </View>
        </View>
    );
}

const styles = StyleSheet.create({
    container: {
        flex: 1,
        backgroundColor: '#FFFFFF',
    },
    content: {
        flex: 1,
        paddingHorizontal: 24,
        justifyContent: 'flex-end',
    },
    mascotStage: {
        flex: 1,
        minHeight: 260,
        alignItems: 'center',
        justifyContent: 'center',
    },
    actions: {
        width: '100%',
        alignItems: 'center',
    },
    headline: {
        width: '100%',
        alignItems: 'center',
        marginBottom: 28,
    },
    headlineIntro: {
        fontFamily: 'Allo-Bold',
        color: '#007AFF',
        fontSize: 32,
        lineHeight: 38,
        textAlign: 'center',
    },
    headlineHighlight: {
        alignSelf: 'center',
        maxWidth: '100%',
        marginTop: 2,
        paddingHorizontal: 0,
        paddingVertical: 0,
        backgroundColor: '#FFDF00',
        borderRadius: 4,
        overflow: 'visible',
    },
    kineticRow: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'center',
        overflow: 'visible',
    },
    headlineEmphasis: {
        fontFamily: 'Allo-Black',
        includeFontPadding: false,
        color: '#003B95',
        fontSize: 40,
        lineHeight: 48,
        textAlign: 'center',
    },
    ctaOuterWrap: {
        width: '68%',
        maxWidth: 248,
        alignSelf: 'center',
    },
    ctaPressable: {
        width: '100%',
    },
    ctaCapsuleBase: {
        width: '100%',
        backgroundColor: '#C99E00',
        borderRadius: 30,
        borderCurve: 'continuous',
        paddingBottom: 5,
        shadowColor: '#002255',
        shadowOffset: { width: 0, height: 8 },
        shadowOpacity: 0.28,
        shadowRadius: 14,
        elevation: 6,
    },
    ctaCapsuleFace: {
        width: '100%',
        height: 54,
        borderRadius: 27,
        borderCurve: 'continuous',
        backgroundColor: '#FFDF00',
        borderWidth: 1.5,
        borderColor: '#E5B800',
        alignItems: 'center',
        justifyContent: 'center',
        paddingHorizontal: 28,
    },
    ctaCapsuleFacePressed: {
        transform: [{ translateY: 3.5 }],
    },
    buttonText: {
        fontFamily: 'Allo-Black',
        fontSize: 18,
        lineHeight: 22,
        letterSpacing: -0.2,
    },
    devShortcut: {
        minHeight: 44,
        marginTop: 10,
        paddingHorizontal: 16,
        alignItems: 'center',
        justifyContent: 'center',
        borderWidth: 1,
        borderRadius: 22,
        borderColor: '#FFDF00',
        backgroundColor: 'rgba(255, 223, 0, 0.08)',
    },
    devShortcutPressed: {
        opacity: 0.72,
    },
    accountPrompt: {
        marginTop: 16,
        flexDirection: 'row',
        flexWrap: 'wrap',
        alignItems: 'center',
        justifyContent: 'center',
        columnGap: 4,
    },
    accountPromptText: {
        fontFamily: 'Allo-Regular',
        color: Colors.light.textSecondary,
        fontSize: 15,
        lineHeight: 22,
    },
    loginLinkTarget: {
        minWidth: 44,
        minHeight: 44,
        alignItems: 'center',
        justifyContent: 'center',
    },
    loginLink: {
        fontFamily: 'Allo-Bold',
        color: Colors.light.primaryText,
        fontWeight: '700',
    },
});
