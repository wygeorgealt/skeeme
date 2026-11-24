import { useEffect, useState } from 'react';
import { AppState, StyleSheet, View } from 'react-native';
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
    if (hour >= 5 && hour < 17) return 'morning';
    if (hour >= 17 && hour < 18) return 'sunset';
    return 'night';
}

function currentPeriod() {
    return periodForHour(new Date().getHours());
}

export function useHomeSkyPeriod(): HomeSkyPeriod {
    const [period, setPeriod] = useState(currentPeriod);

    useEffect(() => {
        const refresh = () => setPeriod(currentPeriod());
        const timer = setInterval(refresh, 60_000);
        const subscription = AppState.addEventListener('change', (state) => {
            if (state === 'active') refresh();
        });

        return () => {
            clearInterval(timer);
            subscription.remove();
        };
    }, []);

    return period;
}

function RiveSky({ period }: { period: HomeSkyPeriod }) {
    const { riveFile, error } = useRiveFile(SKY_FILES[period]);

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

/** Full-screen Rive scene behind Home content; does not take part in layout. */
export function HomeWeatherBackground({ period }: { period: HomeSkyPeriod }) {
    return (
        <View pointerEvents="none" style={StyleSheet.absoluteFill}>
            <RiveSky key={period} period={period} />
        </View>
    );
}

const styles = StyleSheet.create({
    scene: { overflow: 'hidden' },
});

