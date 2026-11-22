import { useEffect } from 'react';
import { AccessibilityInfo, StyleSheet, View } from 'react-native';
import Animated, {
    Easing,
    cancelAnimation,
    useAnimatedStyle,
    useReducedMotion,
    useSharedValue,
    withDelay,
    withRepeat,
    withSequence,
    withTiming,
} from 'react-native-reanimated';
import Svg, { Defs, LinearGradient, Path, Stop } from 'react-native-svg';
import { useCreateHintStore } from '@/store/createHintStore';

const VISIBLE_MS = 2400;
const BUTTON_SIZE = 56;
let lastConsumedHintKey = 0;

const ARROW_PATH =
    'M13.5 4C13.5 2.89543 14.3954 2 15.5 2H20.5C21.6046 2 22.5 2.89543 22.5 4V18H27.8C29.4865 18 30.3982 19.9746 29.3184 21.2703L19.5368 33.0082C18.7369 33.9681 17.2631 33.9681 16.4632 33.0082L6.68158 21.2703C5.60184 19.9746 6.51352 18 8.19999 18H13.5V4Z';

/**
 * Animated downward arrow that appears above the Create (+) button
 * and bounces toward it for ~2.5 seconds.
 */
export function CreateButtonHint({ suppressed }: { suppressed: boolean }) {
    const hintKey = useCreateHintStore((s) => s.hintKey);
    const reduceMotion = useReducedMotion();
    const opacity = useSharedValue(0);
    const bounce = useSharedValue(0);

    useEffect(() => {
        if (hintKey === 0 || hintKey === lastConsumedHintKey || suppressed) return;
        lastConsumedHintKey = hintKey;

        cancelAnimation(opacity);
        cancelAnimation(bounce);
        bounce.value = 0;

        opacity.value = withSequence(
            withTiming(1, { duration: 160 }),
            withDelay(VISIBLE_MS, withTiming(0, { duration: 220 })),
        );

        if (!reduceMotion) {
            bounce.value = withRepeat(
                withSequence(
                    withTiming(-12, { duration: 280, easing: Easing.out(Easing.quad) }),
                    withTiming(2, { duration: 280, easing: Easing.in(Easing.quad) }),
                ),
                4,
                false,
            );
        }

        AccessibilityInfo.announceForAccessibility('Tap the plus button to create.');
    }, [hintKey, reduceMotion, opacity, bounce]);

    useEffect(() => {
        if (!suppressed) return;
        cancelAnimation(opacity);
        opacity.value = withTiming(0, { duration: 120 });
    }, [suppressed, opacity]);

    const arrowStyle = useAnimatedStyle(() => ({
        opacity: opacity.value,
        transform: [
            { translateY: bounce.value },
            { scale: 0.85 + opacity.value * 0.15 },
        ],
    }));

    return (
        <View pointerEvents="none" style={styles.arrowPositioner}>
            <Animated.View style={arrowStyle}>
                <Svg width={36} height={40} viewBox="0 0 36 40" fill="none">
                    <Defs>
                        <LinearGradient id="mg" x1="12%" y1="6%" x2="88%" y2="94%">
                            <Stop offset="0%" stopColor="#FFFDF2" />
                            <Stop offset="18%" stopColor="#FFF199" />
                            <Stop offset="48%" stopColor="#FFE033" />
                            <Stop offset="78%" stopColor="#F7B200" />
                            <Stop offset="100%" stopColor="#C97E00" />
                        </LinearGradient>
                        <LinearGradient id="mb" x1="4" y1="2" x2="32" y2="38" gradientUnits="userSpaceOnUse">
                            <Stop offset="0%" stopColor="#3388FF" />
                            <Stop offset="45%" stopColor="#0B5ED7" />
                            <Stop offset="100%" stopColor="#052A6B" />
                        </LinearGradient>
                        <LinearGradient id="ms" x1="4" y1="2" x2="32" y2="38" gradientUnits="userSpaceOnUse">
                            <Stop offset="0%" stopColor="#2274E8" />
                            <Stop offset="52%" stopColor="#0848A3" />
                            <Stop offset="100%" stopColor="#042359" />
                        </LinearGradient>
                    </Defs>
                    {/* 3D matte cobalt offset base */}
                    <Path
                        d={ARROW_PATH}
                        transform="translate(0, 2.5)"
                        fill="url(#mb)"
                        stroke="url(#ms)"
                        strokeWidth={1.75}
                        strokeLinecap="round"
                        strokeLinejoin="round"
                    />
                    {/* Foreground 3D matte gold arrow body */}
                    <Path
                        d={ARROW_PATH}
                        fill="url(#mg)"
                        stroke="url(#ms)"
                        strokeWidth={1.75}
                        strokeLinecap="round"
                        strokeLinejoin="round"
                    />
                </Svg>
            </Animated.View>
        </View>
    );
}

const styles = StyleSheet.create({
    arrowPositioner: {
        position: 'absolute',
        bottom: BUTTON_SIZE + 8,
        left: -10,
        right: -10,
        alignItems: 'center',
        justifyContent: 'center',
        zIndex: 30,
    },
});
