import { Stack } from 'expo-router';
import { AppState, type AppStateStatus } from 'react-native';
import { useEffect } from 'react';
import { useAuthStore } from '@/store/authStore';
import { registerForPushNotificationsAsync } from '@/lib/notifications';

export const unstable_settings = {
    initialRouteName: '(tabs)',
};

export default function DrawerLayout() {
    const user = useAuthStore((s) => s.user);
    const token = useAuthStore((s) => s.token);
    const notificationsEnabled = useAuthStore((s) => s.notificationsEnabled);
    const onboardingJustCompleted = useAuthStore((s) => s.onboardingJustCompleted);
    const clearOnboardingJustCompleted = useAuthStore((s) => s.clearOnboardingJustCompleted);

    useEffect(() => {
        if (!onboardingJustCompleted) return;

        const timer = setTimeout(clearOnboardingJustCompleted, 2000);
        return () => clearTimeout(timer);
    }, [onboardingJustCompleted, clearOnboardingJustCompleted]);

    useEffect(() => {
        const handleAppState = (nextAppState: AppStateStatus) => {
            if (nextAppState === 'active') {
                useAuthStore.getState().checkAuth().catch(() => {});
            }
        };

        const subscription = AppState.addEventListener('change', handleAppState);
        return () => subscription.remove();
    }, []);

    useEffect(() => {
        const timer = setTimeout(() => {
            if (token && user?.id && notificationsEnabled) {
                registerForPushNotificationsAsync(token).catch(() => {});
            }
        }, 500);
        return () => clearTimeout(timer);
    }, [token, user?.id, notificationsEnabled]);

    return (
        <>
            <Stack screenOptions={{ headerShown: false }}>
                <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
                <Stack.Screen
                    name="settings"
                    options={{
                        headerShown: false,
                        presentation: 'transparentModal',
                        animation: 'fade',
                        contentStyle: { backgroundColor: 'transparent' },
                    }}
                />
                <Stack.Screen
                    name="support"
                    options={{
                        headerShown: false,
                        presentation: 'transparentModal',
                        animation: 'fade',
                        contentStyle: { backgroundColor: 'transparent' },
                    }}
                />
            </Stack>
        </>
    );
}
