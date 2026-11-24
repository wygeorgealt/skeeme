import { StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';
import { useStudent } from '@/hooks/useStudent';
import { LearningPlanOverview } from '@/components/dashboard/LearningPlanOverview';
import { DailyBrightnessSection } from '@/components/dashboard/DailyBrightnessSection';
import { useHomeSkyPeriod } from '@/components/dashboard/HomeWeatherBackground';

export default function HomeDashboard() {
    const insets = useSafeAreaInsets();
    const skyPeriod = useHomeSkyPeriod();
    useStudent();

    return (
        <View style={styles.root}>
            <StatusBar style={skyPeriod === 'night' ? 'light' : 'dark'} />

            <View style={[styles.content, { paddingTop: Math.max(insets.top, 16) }]}>
                <LearningPlanOverview />
                <DailyBrightnessSection />
            </View>

        </View>
    );
}

const styles = StyleSheet.create({
    root: {
        flex: 1,
        backgroundColor: 'transparent',
    },
    content: {
        flex: 1,
        backgroundColor: 'transparent',
    },
});
