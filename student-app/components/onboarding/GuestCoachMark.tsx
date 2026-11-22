import { useEffect } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, {
    Easing,
    cancelAnimation,
    useAnimatedStyle,
    useReducedMotion,
    useSharedValue,
    withRepeat,
    withSequence,
    withTiming,
} from 'react-native-reanimated';
import Svg, { Defs, LinearGradient, Path, Stop } from 'react-native-svg';
import { DASHBOARD_THEME } from '@/components/dashboard/dashboardTokens';
import { Text } from '@/components/ui/Text';

const ARROW_PATH =
    'M13.5 4C13.5 2.89543 14.3954 2 15.5 2H20.5C21.6046 2 22.5 2.89543 22.5 4V18H27.8C29.4865 18 30.3982 19.9746 29.3184 21.2703L19.5368 33.0082C18.7369 33.9681 17.2631 33.9681 16.4632 33.0082L6.68158 21.2703C5.60184 19.9746 6.51352 18 8.19999 18H13.5V4Z';

interface GuestCoachMarkProps {
    message: string;
    sublabel?: string;
    direction?: 'down' | 'up' | 'right' | 'left';
    compact?: boolean;
    align?: 'center' | 'right' | 'left';
    arrowOffset?: number;
}

/**
 * Reusable tactile coach-mark callout + bouncing 3D matte gold/cobalt arrow
 * used during the progressive sign-up guided walkthrough.
 */
export function GuestCoachMark({
    message,
    sublabel,
    direction = 'down',
    compact = false,
    align = 'center',
    arrowOffset = 12,
}: GuestCoachMarkProps) {
    const reduceMotion = useReducedMotion();
    const bounce = useSharedValue(0);

    useEffect(() => {
        cancelAnimation(bounce);
        bounce.value = 0;
        if (reduceMotion) return;

        bounce.value = withRepeat(
            withSequence(
                withTiming(-7, { duration: 420, easing: Easing.out(Easing.quad) }),
                withTiming(1, { duration: 420, easing: Easing.in(Easing.quad) }),
            ),
            -1,
            false,
        );
        return () => cancelAnimation(bounce);
    }, [bounce, reduceMotion]);

    const arrowAnimStyle = useAnimatedStyle(() => {
        if (direction === 'left') {
            return { transform: [{ translateX: bounce.value }] };
        }
        if (direction === 'right') {
            return { transform: [{ translateX: -bounce.value }] };
        }
        if (direction === 'up') {
            return { transform: [{ translateY: -bounce.value }] };
        }
        return { transform: [{ translateY: bounce.value }] };
    });

    const arrowRotation =
        direction === 'up'
            ? '180deg'
            : direction === 'right'
              ? '-90deg'
              : direction === 'left'
                ? '90deg'
                : '0deg';

    const arrowOffsetStyle =
        align === 'right'
            ? { marginRight: arrowOffset }
            : align === 'left'
              ? { marginLeft: arrowOffset }
              : undefined;

    const arrowEl = (
        <View style={arrowOffsetStyle}>
            <Animated.View style={arrowAnimStyle}>
                <View style={{ transform: [{ rotate: arrowRotation }] }}>
                    <Svg width={compact ? 26 : 32} height={compact ? 28 : 36} viewBox="0 0 36 40" fill="none">
                        <Defs>
                            <LinearGradient id="cmg" x1="12%" y1="6%" x2="88%" y2="94%">
                                <Stop offset="0%" stopColor="#FFFDF2" />
                                <Stop offset="18%" stopColor="#FFF199" />
                                <Stop offset="48%" stopColor="#FFE033" />
                                <Stop offset="78%" stopColor="#F7B200" />
                                <Stop offset="100%" stopColor="#C97E00" />
                            </LinearGradient>
                            <LinearGradient id="cmb" x1="4" y1="2" x2="32" y2="38" gradientUnits="userSpaceOnUse">
                                <Stop offset="0%" stopColor="#3388FF" />
                                <Stop offset="45%" stopColor="#0B5ED7" />
                                <Stop offset="100%" stopColor="#052A6B" />
                            </LinearGradient>
                            <LinearGradient id="cms" x1="4" y1="2" x2="32" y2="38" gradientUnits="userSpaceOnUse">
                                <Stop offset="0%" stopColor="#2274E8" />
                                <Stop offset="52%" stopColor="#0848A3" />
                                <Stop offset="100%" stopColor="#042359" />
                            </LinearGradient>
                        </Defs>
                        <Path
                            d={ARROW_PATH}
                            transform="translate(0, 2.5)"
                            fill="url(#cmb)"
                            stroke="url(#cms)"
                            strokeWidth={1.75}
                            strokeLinecap="round"
                            strokeLinejoin="round"
                        />
                        <Path
                            d={ARROW_PATH}
                            fill="url(#cmg)"
                            stroke="url(#cms)"
                            strokeWidth={1.75}
                            strokeLinecap="round"
                            strokeLinejoin="round"
                        />
                    </Svg>
                </View>
            </Animated.View>
        </View>
    );

    const pillEl = (
        <View style={styles.pillBase}>
            <View style={[styles.pillFace, compact && styles.pillFaceCompact]}>
                <Text style={[styles.message, compact && styles.messageCompact]}>
                    {message}
                </Text>
                {sublabel ? <Text style={styles.sublabel}>{sublabel}</Text> : null}
            </View>
        </View>
    );

    if (direction === 'left') {
        return (
            <View pointerEvents="none" style={styles.rowWrap}>
                {arrowEl}
                {pillEl}
            </View>
        );
    }

    if (direction === 'right') {
        return (
            <View pointerEvents="none" style={styles.rowWrap}>
                {pillEl}
                {arrowEl}
            </View>
        );
    }

    const colAlignStyle =
        align === 'right'
            ? styles.colAlignRight
            : align === 'left'
              ? styles.colAlignLeft
              : styles.colAlignCenter;

    if (direction === 'up') {
        return (
            <View pointerEvents="none" style={[styles.colWrap, colAlignStyle]}>
                {arrowEl}
                {pillEl}
            </View>
        );
    }

    return (
        <View pointerEvents="none" style={[styles.colWrap, colAlignStyle]}>
            {pillEl}
            {arrowEl}
        </View>
    );
}

const styles = StyleSheet.create({
    colWrap: {
        justifyContent: 'center',
        gap: 8,
    },
    colAlignCenter: {
        alignItems: 'center',
    },
    colAlignRight: {
        alignItems: 'flex-end',
    },
    colAlignLeft: {
        alignItems: 'flex-start',
    },
    rowWrap: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'center',
        gap: 8,
    },
    pillBase: {
        backgroundColor: '#042A66',
        borderRadius: 20,
        borderCurve: 'continuous',
        paddingBottom: 3.5,
        shadowColor: DASHBOARD_THEME.ink,
        shadowOffset: { width: 0, height: 8 },
        shadowOpacity: 0.28,
        shadowRadius: 16,
        elevation: 8,
    },
    pillFace: {
        backgroundColor: DASHBOARD_THEME.ink,
        borderRadius: 18,
        borderCurve: 'continuous',
        borderWidth: 2,
        borderColor: DASHBOARD_THEME.accent,
        paddingHorizontal: 18,
        paddingVertical: 11,
        minWidth: 168,
        maxWidth: 288,
    },
    pillFaceCompact: {
        paddingHorizontal: 16,
        paddingVertical: 9,
        minWidth: 156,
        maxWidth: 260,
    },
    message: {
        fontFamily: 'Allo-Bold',
        fontSize: 15,
        lineHeight: 20,
        color: '#FFFFFF',
        textAlign: 'center',
    },
    messageCompact: {
        fontSize: 14,
        lineHeight: 19,
    },
    sublabel: {
        fontFamily: 'Allo-Medium',
        fontSize: 12.5,
        lineHeight: 17,
        color: DASHBOARD_THEME.accentSoft,
        textAlign: 'center',
        marginTop: 3,
    },
});
