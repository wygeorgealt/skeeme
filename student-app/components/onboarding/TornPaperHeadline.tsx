import { useEffect } from 'react';
import { Image, StyleSheet, View, useWindowDimensions } from 'react-native';
import Animated, {
    Easing,
    cancelAnimation,
    useAnimatedStyle,
    useSharedValue,
    withDelay,
    withSequence,
    withSpring,
    withTiming,
} from 'react-native-reanimated';
import { Text } from '@/components/ui/Text';

const RUMPLED_PAPER = require('@/assets/images/rumpled-paper.jpg');

const INK = '#0A2563';
const GOLD = '#FFDF00';

/**
 * One solid rumpled paper strip split into two seamless halves (including the
 * printed label). When `tearDelayMs` fires, it does a brief human-like tension
 * tug, then rips aggressively and asymmetrically apart to reveal the next layer.
 */
function TearablePaperSheet({
    label,
    w,
    h,
    fontFamily,
    active,
    reduceMotion,
    tearDelayMs,
    tiltDeg,
    dominantSide,
    flipTexture,
}: {
    label: string;
    w: number;
    h: number;
    fontFamily: string;
    active: boolean;
    reduceMotion: boolean;
    tearDelayMs: number;
    tiltDeg: number;
    dominantSide: 'left' | 'right';
    flipTexture?: boolean;
}) {
    // 0 = intact, 0.08 = taut tension tug before fibers snap, 1 = aggressively torn away
    const tear = useSharedValue(reduceMotion ? 1 : 0);

    useEffect(() => {
        if (reduceMotion) {
            tear.value = 1;
            return;
        }
        if (!active) return;

        tear.value = 0;
        tear.value = withDelay(
            tearDelayMs,
            withSequence(
                // 1. Human grip & tension tug (fibers strain briefly before ripping)
                withTiming(0.07, { duration: 75, easing: Easing.out(Easing.quad) }),
                withTiming(0.04, { duration: 45, easing: Easing.inOut(Easing.quad) }),
                // 2. Sudden aggressive rip apart
                withTiming(1, {
                    duration: 310,
                    easing: Easing.bezier(0.22, 0.9, 0.3, 1),
                }),
            ),
        );

        return () => cancelAnimation(tear);
    }, [active, reduceMotion, tearDelayMs, tear]);

    const halfW = w / 2;
    const isRightDom = dominantSide === 'right';

    const leftStyle = useAnimatedStyle(() => {
        const p = tear.value;
        // Asymmetric human rip: dominant hand yanks harder down & away,
        // stabilizing hand snaps back & slightly up.
        const dx = isRightDom ? -p * 96 : -p * 124;
        const dy = isRightDom ? -p * 8 + p * p * 18 : p * 26;
        const rot = tiltDeg + (isRightDom ? -p * 18 : -p * 26);
        const scale = 1 - p * 0.04;
        return {
            opacity: p >= 0.98 ? 0 : 1 - Math.max(0, (p - 0.45) / 0.55),
            transform: [
                { translateX: dx },
                { translateY: dy },
                { rotateZ: `${rot}deg` },
                { scale },
            ],
        };
    });

    const rightStyle = useAnimatedStyle(() => {
        const p = tear.value;
        const dx = isRightDom ? p * 124 : p * 96;
        const dy = isRightDom ? p * 26 : -p * 8 + p * p * 18;
        const rot = tiltDeg + (isRightDom ? p * 26 : p * 18);
        const scale = 1 - p * 0.04;
        return {
            opacity: p >= 0.98 ? 0 : 1 - Math.max(0, (p - 0.45) / 0.55),
            transform: [
                { translateX: dx },
                { translateY: dy },
                { rotateZ: `${rot}deg` },
                { scale },
            ],
        };
    });

    const wordSize = Math.max(22, Math.min(28, Math.floor(w / 11.4)));

    return (
        <View
            pointerEvents="none"
            style={[StyleSheet.absoluteFill, styles.sheetRow]}
        >
            {/* Left torn half */}
            <Animated.View
                style={[
                    styles.halfShadow,
                    { width: halfW, height: h },
                    leftStyle,
                ]}
            >
                <View style={[styles.halfClip, styles.leftClip, { width: halfW, height: h }]}>
                    <Image
                        source={RUMPLED_PAPER}
                        resizeMode="cover"
                        style={[
                            { width: w, height: h },
                            flipTexture && { transform: [{ scaleX: -1 }] },
                        ]}
                    />
                    <View style={[styles.labelFull, { width: w, height: h }]}>
                        <Text
                            numberOfLines={1}
                            style={[
                                styles.word,
                                { fontFamily, fontSize: wordSize, lineHeight: Math.round(wordSize * 1.2) },
                            ]}
                        >
                            {label}
                        </Text>
                    </View>
                </View>
            </Animated.View>

            {/* Right torn half */}
            <Animated.View
                style={[
                    styles.halfShadow,
                    { width: halfW, height: h },
                    rightStyle,
                ]}
            >
                <View style={[styles.halfClip, styles.rightClip, { width: halfW, height: h }]}>
                    <Image
                        source={RUMPLED_PAPER}
                        resizeMode="cover"
                        style={[
                            { width: w, height: h, marginLeft: -halfW },
                            flipTexture && { transform: [{ scaleX: -1 }] },
                        ]}
                    />
                    <View style={[styles.labelFull, { width: w, height: h, left: -halfW }]}>
                        <Text
                            numberOfLines={1}
                            style={[
                                styles.word,
                                { fontFamily, fontSize: wordSize, lineHeight: Math.round(wordSize * 1.2) },
                            ]}
                        >
                            {label}
                        </Text>
                    </View>
                </View>
            </Animated.View>
        </View>
    );
}

/**
 * Stacked solid rumpled-paper reveal under "Turn pages into":
 * QUIZZES tears open → reveals FLASHCARDS → tears open → reveals SUMMARIES →
 * tears open → lands cleanly and stays on BRIGHT IDEAS.
 */
export function TornPaperHeadline({
    active,
    reduceMotion,
    fontFamily,
}: {
    active: boolean;
    reduceMotion: boolean;
    fontFamily: string;
}) {
    const { width } = useWindowDimensions();
    // Wide enough to completely cover "BRIGHT IDEAS" edge-to-edge while keeping tight vertical spacing
    const w = Math.round(Math.min(width - 36, 356));
    const h = 50;
    const brightSize = Math.max(26, Math.min(38, Math.floor((w - 20) / 8.8)));

    const brightScale = useSharedValue(reduceMotion ? 1 : 0.94);

    useEffect(() => {
        if (reduceMotion) {
            brightScale.value = 1;
            return;
        }
        if (!active) return;

        brightScale.value = 0.94;
        // Subtle crisp settle right as SUMMARIES tears away
        brightScale.value = withDelay(
            3380,
            withSpring(1, { damping: 14, stiffness: 200 }),
        );
        return () => cancelAnimation(brightScale);
    }, [active, reduceMotion, brightScale]);

    const brightStyle = useAnimatedStyle(() => ({
        transform: [{ scale: brightScale.value }],
    }));

    return (
        <View style={[styles.stage, { width: w, height: h }]} accessibilityElementsHidden>
            {/* Permanent final layer: BRIGHT IDEAS */}
            <Animated.View style={[StyleSheet.absoluteFill, styles.center, brightStyle]}>
                <Text
                    numberOfLines={1}
                    style={[
                        styles.bright,
                        {
                            fontFamily,
                            fontSize: brightSize,
                            lineHeight: Math.round(brightSize * 1.2),
                        },
                    ]}
                >
                    BRIGHT IDEAS
                </Text>
            </Animated.View>

            {/* Stacked rumpled sheets (bottom-to-top z-order): SUMMARIES → FLASHCARDS → QUIZZES */}
            <TearablePaperSheet
                label="SUMMARIES"
                w={w}
                h={h}
                fontFamily={fontFamily}
                active={active}
                reduceMotion={reduceMotion}
                tearDelayMs={3250}
                tiltDeg={-0.8}
                dominantSide="right"
            />
            <TearablePaperSheet
                label="FLASHCARDS"
                w={w}
                h={h}
                fontFamily={fontFamily}
                active={active}
                reduceMotion={reduceMotion}
                tearDelayMs={2100}
                tiltDeg={0.9}
                dominantSide="left"
                flipTexture
            />
            <TearablePaperSheet
                label="QUIZZES"
                w={w}
                h={h}
                fontFamily={fontFamily}
                active={active}
                reduceMotion={reduceMotion}
                tearDelayMs={950}
                tiltDeg={-0.6}
                dominantSide="right"
            />
        </View>
    );
}

const styles = StyleSheet.create({
    stage: {
        position: 'relative',
        alignItems: 'center',
        justifyContent: 'center',
        overflow: 'visible',
    },
    center: {
        alignItems: 'center',
        justifyContent: 'center',
    },
    sheetRow: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'center',
        overflow: 'visible',
    },
    halfShadow: {
        shadowColor: '#001A4D',
        shadowOffset: { width: 0, height: 5 },
        shadowOpacity: 0.24,
        shadowRadius: 8,
        elevation: 5,
    },
    halfClip: {
        overflow: 'hidden',
        backgroundColor: '#F6F3EC',
    },
    leftClip: {
        borderTopLeftRadius: 6,
        borderBottomLeftRadius: 6,
        borderCurve: 'continuous',
    },
    rightClip: {
        borderTopRightRadius: 6,
        borderBottomRightRadius: 6,
        borderCurve: 'continuous',
    },
    labelFull: {
        position: 'absolute',
        top: 0,
        left: 0,
        alignItems: 'center',
        justifyContent: 'center',
    },
    word: {
        color: INK,
        textAlign: 'center',
        includeFontPadding: false,
    },
    bright: {
        color: GOLD,
        textAlign: 'center',
        includeFontPadding: false,
    },
});
