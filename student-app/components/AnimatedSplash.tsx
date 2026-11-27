import React, { useEffect, useState } from 'react';
import { Dimensions, Image, StyleSheet, View, useWindowDimensions } from 'react-native';
import Animated, {
    Easing,
    useAnimatedStyle,
    useReducedMotion,
    useSharedValue,
    withDelay,
    withSequence,
    withSpring,
    withTiming,
} from 'react-native-reanimated';
import { StatusBar } from 'expo-status-bar';

let splashCompletedState = false;
const splashListeners = new Set<() => void>();

function markSplashCompleted() {
    if (splashCompletedState) return;
    splashCompletedState = true;
    splashListeners.forEach((listener) => listener());
}

/**
 * Returns true once the initial AnimatedSplash overlay has finished and started revealing the app.
 */
export function useSplashCompleted(): boolean {
    const [completed, setCompleted] = useState(splashCompletedState);

    useEffect(() => {
        if (splashCompletedState) {
            setCompleted(true);
            return;
        }
        const handleDone = () => setCompleted(true);
        splashListeners.add(handleDone);
        return () => {
            splashListeners.delete(handleDone);
        };
    }, []);

    return completed;
}

interface AnimatedSplashProps {
    onFinish: () => void;
}

const SKEEMY_YELLOW = '#FBE930';

/**
 * Full-bleed Skeemy Yellow app-icon splash that seamlessly continues the native launch
 * storyboard, pops playfully, and zooms forward into the Welcome / Home screen.
 *
 * NOTE (Reanimated 4 / Fabric): Never mix static layout styles (`flex: 1`, `width`, `height`)
 * on the same `<Animated.View>` as a `useAnimatedStyle` hook — keep layout on plain `<View>`
 * wrappers so the container never collapses to `y = 0` behind the Dynamic Island.
 */
export default function AnimatedSplash({ onFinish }: AnimatedSplashProps) {
    const reduceMotion = useReducedMotion();
    const { width, height } = useWindowDimensions();
    const screen = Dimensions.get('screen');
    const stageWidth = Math.max(width, screen.width);
    const stageHeight = Math.max(height, screen.height);

    const faceScale = useSharedValue(1);
    const faceOpacity = useSharedValue(1);
    const backdropOpacity = useSharedValue(1);

    useEffect(() => {
        if (reduceMotion) {
            backdropOpacity.value = withDelay(
                350,
                withTiming(0, { duration: 260, easing: Easing.out(Easing.quad) }),
            );
            const revealTimer = setTimeout(() => {
                markSplashCompleted();
            }, 320);
            const doneTimer = setTimeout(() => {
                onFinish();
            }, 640);
            return () => {
                clearTimeout(revealTimer);
                clearTimeout(doneTimer);
            };
        }

        // 1. Hold briefly on the full-yellow icon screen -> playful spring pop -> Spark Zoom forward
        faceScale.value = withSequence(
            withDelay(
                180,
                withTiming(0.9, { duration: 130, easing: Easing.out(Easing.quad) }),
            ),
            withSpring(1.12, { damping: 11, stiffness: 240, mass: 0.75 }),
            withDelay(
                180,
                withTiming(5.8, {
                    duration: 520,
                    easing: Easing.in(Easing.cubic),
                }),
            ),
        );

        // 2. Fade the zooming face and dissolve the yellow backdrop into Welcome / Home
        faceOpacity.value = withDelay(
            820,
            withTiming(0, { duration: 340, easing: Easing.in(Easing.quad) }),
        );
        backdropOpacity.value = withDelay(
            840,
            withTiming(0, { duration: 400, easing: Easing.out(Easing.cubic) }),
        );

        // Trigger Welcome screen entrance right as the yellow splash begins opening
        const revealTimer = setTimeout(() => {
            markSplashCompleted();
        }, 900);

        const doneTimer = setTimeout(() => {
            onFinish();
        }, 1260);

        return () => {
            clearTimeout(revealTimer);
            clearTimeout(doneTimer);
        };
    }, [backdropOpacity, faceOpacity, faceScale, onFinish, reduceMotion]);

    const backdropAnimatedStyle = useAnimatedStyle(() => ({
        opacity: backdropOpacity.value,
    }));

    const faceAnimatedStyle = useAnimatedStyle(() => ({
        opacity: faceOpacity.value,
        transform: [{ scale: faceScale.value }],
    }));

    return (
        <View
            pointerEvents="none"
            style={[styles.outer, { width: stageWidth, height: stageHeight }]}
        >
            <StatusBar style="dark" />
            <Animated.View style={backdropAnimatedStyle}>
                <View
                    style={[
                        styles.yellowStage,
                        { width: stageWidth, height: stageHeight },
                    ]}
                >
                    <Animated.View style={faceAnimatedStyle}>
                        <View style={styles.faceWrap}>
                            <Image
                                source={require('@/assets/images/splash-icon.png')}
                                style={styles.face}
                                resizeMode="contain"
                                accessibilityLabel="Skeeme"
                            />
                        </View>
                    </Animated.View>
                </View>
            </Animated.View>
        </View>
    );
}

const styles = StyleSheet.create({
    outer: {
        position: 'absolute',
        top: 0,
        left: 0,
        right: 0,
        bottom: 0,
        overflow: 'hidden',
    },
    yellowStage: {
        backgroundColor: SKEEMY_YELLOW,
        alignItems: 'center',
        justifyContent: 'center',
        overflow: 'hidden',
    },
    faceWrap: {
        width: 150,
        height: 150,
        alignItems: 'center',
        justifyContent: 'center',
    },
    face: {
        width: 150,
        height: 150,
    },
});
