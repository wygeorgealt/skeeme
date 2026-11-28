import { useEffect, useState } from 'react';
import { AppState, StyleSheet, View } from 'react-native';
import Animated, {
    Easing,
    useAnimatedStyle,
    useReducedMotion,
    useSharedValue,
    withTiming,
} from 'react-native-reanimated';
import { DataBindMode, Fit, RiveView, useRiveFile } from '@rive-app/react-native';

export type HomeSkyPeriod = 'morning' | 'sunset' | 'night';

export const HOME_SKY_COLORS: Record<HomeSkyPeriod, string> = {
    morning: '#B8DFFF',
    sunset: '#F6B0AA',
    night: '#25395A',
};

const SKY_FILES: Record<HomeSkyPeriod, number> = {
    morning: require('@/assets/weather/morning-sky.riv'),
    sunset: require('@/assets/weather/sunset-sky.riv'),
    night: require('@/assets/weather/night-sky.riv'),
};

function periodForHour(hour: number): HomeSkyPeriod {
    if (hour >= 5 && hour < 16) return 'morning';
    if (hour >= 16 && hour < 18) return 'sunset';
    return 'night';
}

function currentPeriod(): HomeSkyPeriod {
    return periodForHour(new Date().getHours());
}

/** Milliseconds until the next sky boundary (5:00, 16:00, or 18:00 local time). */
function msUntilNextPeriodBoundary(now: Date = new Date()): number {
    const next = new Date(now);
    const hour = now.getHours();
    if (hour < 5) {
        next.setHours(5, 0, 0, 0);
    } else if (hour < 16) {
        next.setHours(16, 0, 0, 0);
    } else if (hour < 18) {
        next.setHours(18, 0, 0, 0);
    } else {
        next.setDate(next.getDate() + 1);
        next.setHours(5, 0, 0, 0);
    }
    return Math.max(1000, next.getTime() - now.getTime() + 250);
}

export function useHomeSkyPeriod(): HomeSkyPeriod {
    const [period, setPeriod] = useState<HomeSkyPeriod>(currentPeriod);

    useEffect(() => {
        let timer: ReturnType<typeof setTimeout> | null = null;

        const scheduleNext = () => {
            if (timer) clearTimeout(timer);
            timer = setTimeout(() => {
                setPeriod(currentPeriod());
                scheduleNext();
            }, msUntilNextPeriodBoundary());
        };

        const refresh = () => {
            setPeriod(currentPeriod());
            scheduleNext();
        };

        scheduleNext();
        const subscription = AppState.addEventListener('change', (state) => {
            if (state === 'active') refresh();
        });

        return () => {
            if (timer) clearTimeout(timer);
            subscription.remove();
        };
    }, []);

    return period;
}

function RiveSky({
    period,
    onReady,
}: {
    period: HomeSkyPeriod;
    onReady?: () => void;
}) {
    const { riveFile, error } = useRiveFile(SKY_FILES[period]);

    useEffect(() => {
        if (riveFile) {
            onReady?.();
        }
    }, [riveFile, onReady]);

    useEffect(() => {
        if (error && __DEV__) console.warn(`[HomeWeatherBackground] Could not load the ${period} Rive scene.`, error);
    }, [error, period]);

    return (
        <View pointerEvents="none" style={[StyleSheet.absoluteFill, styles.scene]}>
            {riveFile ? (
                <RiveView
                    file={riveFile}
                    stateMachineName="State Machine 1"
                    // These ambient sky files use a state machine only; they do
                    // not author a View Model. Disable the runtime's default
                    // automatic data-binding lookup to avoid its false error.
                    dataBind={DataBindMode.None}
                    // An ambient background does not need display-rate rendering.
                    // This leaves more GPU time for Skeemy's foreground animation.
                    frameRate={15}
                    autoPlay
                    fit={Fit.Cover}
                    style={StyleSheet.absoluteFill}
                    onError={(riveError) => {
                        if (__DEV__) console.warn(`[HomeWeatherBackground] Rive playback failed (${period}).`, riveError.message);
                    }}
                />
            ) : null}
        </View>
    );
}

/**
 * Full-screen Rive scene behind Home content; does not take part in layout.
 * Cross-fades smoothly if the sky period changes while the app is open
 * (e.g. day -> evening at 4 PM or evening -> night at 6 PM) without flashing.
 */
export function HomeWeatherBackground({ period }: { period: HomeSkyPeriod }) {
    const reduceMotion = useReducedMotion();
    const [activePeriod, setActivePeriod] = useState<HomeSkyPeriod>(period);
    const [incomingPeriod, setIncomingPeriod] = useState<HomeSkyPeriod | null>(null);
    const [incomingReady, setIncomingReady] = useState(false);
    const incomingOpacity = useSharedValue(0);

    useEffect(() => {
        if (period === activePeriod) {
            setIncomingPeriod(null);
            setIncomingReady(false);
            incomingOpacity.value = 0;
            return;
        }
        setIncomingPeriod(period);
        setIncomingReady(false);
        incomingOpacity.value = 0;
    }, [period, activePeriod, incomingOpacity]);

    useEffect(() => {
        if (!incomingPeriod || !incomingReady) return;
        const duration = reduceMotion ? 0 : 900;
        incomingOpacity.value = withTiming(1, {
            duration,
            easing: Easing.inOut(Easing.cubic),
        });
        const settleTimer = setTimeout(() => {
            setActivePeriod(incomingPeriod);
            setIncomingPeriod(null);
            setIncomingReady(false);
            incomingOpacity.value = 0;
        }, duration + 60);
        return () => clearTimeout(settleTimer);
    }, [incomingPeriod, incomingReady, reduceMotion, incomingOpacity]);

    const incomingStyle = useAnimatedStyle(() => ({
        opacity: incomingOpacity.value,
    }));

    return (
        <View pointerEvents="none" style={StyleSheet.absoluteFill}>
            <RiveSky key={activePeriod} period={activePeriod} />
            {incomingPeriod ? (
                <Animated.View style={[StyleSheet.absoluteFill, incomingStyle]}>
                    <RiveSky
                        key={incomingPeriod}
                        period={incomingPeriod}
                        onReady={() => setIncomingReady(true)}
                    />
                </Animated.View>
            ) : null}
        </View>
    );
}

const styles = StyleSheet.create({
    scene: { overflow: 'hidden' },
});

