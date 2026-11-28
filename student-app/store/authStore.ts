import { create } from 'zustand';
import { Platform, Appearance } from 'react-native';
import * as SecureStore from 'expo-secure-store';
import * as FileSystem from 'expo-file-system/legacy';

import { User, PricingConfig, OnboardingData } from '@/types';
import { posthog } from '@/lib/posthog';
import { generateUUID } from '@/lib/utils';

interface AuthState {
    user: User | null;
    token: string | null;
    isGuest: boolean;
    isLoading: boolean;
    login: (user: User, token: string) => Promise<void>;
    startGuestSession: (firstName?: string) => Promise<{ user: User; token: string }>;
    updateUser: (user: Partial<User>) => Promise<void>;
    logout: () => void;
    expireSession: () => Promise<void>;
    hydrate: () => Promise<void>;
    checkAuth: () => Promise<void>;
    theme: 'light' | 'dark' | 'system';
    setTheme: (theme: 'light' | 'dark' | 'system') => void;
    pricingConfig: PricingConfig | null;
    fetchPricingConfig: () => Promise<void>;
    // Onboarding
    onboardingStep: number;
    onboardingData: OnboardingData;
    storedEmail: string | null;
    onboardingComplete: boolean;
    onboardingJustCompleted: boolean;
    setOnboardingStep: (step: number) => Promise<void>;
    setOnboardingData: (data: Partial<OnboardingData>) => Promise<void>;
    completeOnboarding: () => Promise<void>;
    clearOnboardingJustCompleted: () => void;
    devReset: () => Promise<void>;
    // Daily plan limits
    showPlanLimitModal: boolean;
    planLimitFeature: 'scan' | 'quiz' | 'flashcard' | 'chat' | 'summary' | null;
    togglePlanLimitModal: (show: boolean, feature?: 'scan' | 'quiz' | 'flashcard' | 'chat' | 'summary' | null) => void;
    // Cooldown Modal
    showCooldownModal: boolean;
    toggleCooldownModal: (show: boolean) => void;
    // Haptics
    hapticsEnabled: boolean;
    setHapticsEnabled: (enabled: boolean) => Promise<void>;
    // Global Error
    globalError: string | null;
    setGlobalError: (error: string | null) => void;
    connectionState: 'online' | 'offline' | 'serverDown';
    setConnectionState: (state: 'online' | 'offline' | 'serverDown') => void;
    notificationsEnabled: boolean;
    setNotificationsEnabled: (enabled: boolean) => Promise<void>;
    // App Reviews
    shouldAskForReview: boolean;
    setShouldAskForReview: (ask: boolean) => void;
    showEnjoyReviewModal: boolean;
    toggleEnjoyReviewModal: (show: boolean) => void;
}

// P4: Static imports — the old code did `await import('expo-secure-store')` on
// every call, creating microtask overhead that compounds during hydration (10+ calls).
const secureStorage = {
    getItem: async (key: string): Promise<string | null> => {
        if (Platform.OS === 'web') return localStorage.getItem(key);
        return SecureStore.getItemAsync(key);
    },
    setItem: async (key: string, value: string): Promise<void> => {
        if (Platform.OS === 'web') {
            localStorage.setItem(key, value);
            return;
        }
        await SecureStore.setItemAsync(key, value);
    },
    deleteItem: async (key: string): Promise<void> => {
        if (Platform.OS === 'web') {
            localStorage.removeItem(key);
            return;
        }
        await SecureStore.deleteItemAsync(key);
    },
};

const standardStorage = {
    getItem: async (key: string): Promise<string | null> => {
        if (Platform.OS === 'web') return localStorage.getItem(key);
        try {
            const path = `${FileSystem.documentDirectory}${key}.json`;
            const info = await FileSystem.getInfoAsync(path);
            if (!info.exists) return null;
            return await FileSystem.readAsStringAsync(path);
        } catch (e) { return null; }
    },
    setItem: async (key: string, value: string): Promise<void> => {
        if (Platform.OS === 'web') {
            localStorage.setItem(key, value);
            return;
        }
        try {
            const path = `${FileSystem.documentDirectory}${key}.json`;
            await FileSystem.writeAsStringAsync(path, value);
        } catch (e) { /* ignore */ }
    },
    deleteItem: async (key: string): Promise<void> => {
        if (Platform.OS === 'web') {
            localStorage.removeItem(key);
            return;
        }
        try {
            const path = `${FileSystem.documentDirectory}${key}.json`;
            const info = await FileSystem.getInfoAsync(path);
            if (info.exists) await FileSystem.deleteAsync(path);
        } catch (e) { /* ignore */ }
    },
};

function hasCompletedOnboardingProfile(user: User | null | undefined, fallback = false): boolean {
    if (!user) return fallback;
    const savedAnswers = user.ai_preferences?.onboarding_answers;
    const hasStructuredAnswers =
        !!savedAnswers?.learning_goals?.length &&
        !!savedAnswers.explanation_preference &&
        !!savedAnswers.study_challenges?.length &&
        !!savedAnswers.daily_goal;
    const hasLegacyProfile =
        Boolean(user.ai_preferences?.learning_style) ||
        Boolean(user.ai_preferences?.education_level);
    return hasStructuredAnswers || hasLegacyProfile || fallback;
}

export const useAuthStore = create<AuthState>((set, get) => ({
    user: null,
    token: null,
    isGuest: false,
    isLoading: true,
    theme: 'system',
    pricingConfig: null,
    onboardingStep: 0,
    onboardingData: {},
    storedEmail: null,
    onboardingComplete: false,
    onboardingJustCompleted: false,
    showPlanLimitModal: false,
    planLimitFeature: null,
    showCooldownModal: false,
    hapticsEnabled: true,
    globalError: null,
    connectionState: 'online',
    notificationsEnabled: false,
    shouldAskForReview: false,
    showEnjoyReviewModal: false,

    // A backend outage can fail several requests at once. Keep the first modal in
    // place until the learner dismisses it instead of repeatedly replacing it.
    setGlobalError: (error) => set((state) => state.globalError && error ? state : { globalError: error }),
    setConnectionState: (connectionState) => set({ connectionState }),
    setShouldAskForReview: (ask) => set({ shouldAskForReview: ask }),
    toggleEnjoyReviewModal: (show) => set({ showEnjoyReviewModal: show }),

    fetchPricingConfig: async () => {
        try {
            // eslint-disable-next-line @typescript-eslint/no-var-requires
            const { api } = require('@/lib/api');
            const response = await api.get('system/pricing');
            set({ pricingConfig: response.data });
        } catch (e) {
            if (__DEV__) console.error('Failed to fetch pricing config', e);
        }
    },

    setOnboardingStep: async (step) => {
        set({ onboardingStep: step });
    },

    togglePlanLimitModal: (show, feature) => {
        set({
            showPlanLimitModal: show,
            planLimitFeature: show ? feature || null : null,
        });
    },

    toggleCooldownModal: (show) => {
        set({ showCooldownModal: show });
    },

    setOnboardingData: async (data) => {
        const current = get().onboardingData;
        const merged = { ...current, ...data };
        set({ onboardingData: merged });
    },

    completeOnboarding: async () => {
        set({ onboardingComplete: true, onboardingJustCompleted: true, onboardingStep: 0 });
        try {
            await standardStorage.setItem('onboarding_complete', 'true');
            await standardStorage.deleteItem('onboarding_step');
            await standardStorage.deleteItem('onboarding_data');
        } catch (e) {}
    },

    clearOnboardingJustCompleted: () => {
        set({ onboardingJustCompleted: false });
    },

    setHapticsEnabled: async (enabled: boolean) => {
        set({ hapticsEnabled: enabled });
        try {
            await standardStorage.setItem('haptics_enabled', String(enabled));
        } catch (e) {}
    },

    setNotificationsEnabled: async (enabled: boolean) => {
        set({ notificationsEnabled: enabled });
        try {
            await standardStorage.setItem('notifications_enabled', String(enabled));
        } catch (e) {}
    },

    devReset: async () => {
        set({
            user: null,
            token: null,
            isGuest: false,
            onboardingComplete: false,
            onboardingStep: 0,
            onboardingData: {},
            storedEmail: null,
            notificationsEnabled: false,
        });
        try {
            await standardStorage.deleteItem('onboarding_complete');
            await standardStorage.deleteItem('onboarding_step');
            await standardStorage.deleteItem('onboarding_data');
            await standardStorage.deleteItem('stored_email');
            await standardStorage.deleteItem('notifications_enabled');
            await standardStorage.deleteItem('auth_user');
            await secureStorage.deleteItem('auth_token');
            // eslint-disable-next-line @typescript-eslint/no-var-requires
            const { useGuestWalkthroughStore } = require('./guestWalkthroughStore');
            await useGuestWalkthroughStore.getState().resetWalkthrough();
        } catch (e) {}
    },

    startGuestSession: async (firstName?: string) => {
        let deviceId = await secureStorage.getItem('guest_device_id');
        if (!deviceId) {
            deviceId = generateUUID();
            await secureStorage.setItem('guest_device_id', deviceId);
        }
        // eslint-disable-next-line @typescript-eslint/no-var-requires
        const { api } = require('@/lib/api');
        const response = await api.post('guest', {
            device_id: deviceId,
            device_name: `${Platform.OS}_app_guest`,
            ...(firstName?.trim() ? { first_name: firstName.trim() } : {}),
        });
        const guestUser: User = {
            ...(response.data.user || {}),
            is_guest: true,
            plan_name: response.data.user?.plan_name || 'guest',
        };
        const guestToken: string = response.data.token;
        set({
            user: guestUser,
            token: guestToken,
            isGuest: true,
        });
        try {
            await secureStorage.setItem('auth_token', guestToken);
            await standardStorage.setItem('auth_user', JSON.stringify(guestUser));
        } catch (e) {
            if (__DEV__) console.error('Failed to persist guest session', e);
        }
        return { user: guestUser, token: guestToken };
    },

    login: async (user, token) => {
        const current = get();
        const isGuest = user.is_guest === true || user.plan_name === 'guest';
        const savedAnswers = user.ai_preferences?.onboarding_answers;
        const onboardingComplete = hasCompletedOnboardingProfile(
            user,
            current.isGuest ? current.onboardingComplete : false,
        );
        const localReminderChoice = current.onboardingData.reminder_enabled;
        const notificationsEnabled =
            typeof localReminderChoice === 'boolean'
                ? localReminderChoice
                : savedAnswers?.reminder_enabled === true;

        set({ user, token, isGuest, onboardingComplete, notificationsEnabled });
        try {
            await standardStorage.setItem('onboarding_complete', String(onboardingComplete));
            await standardStorage.setItem('notifications_enabled', String(notificationsEnabled));
            await secureStorage.setItem('auth_token', token);
            await standardStorage.setItem('auth_user', JSON.stringify(user));
            if (!isGuest) {
                try {
                    posthog.identify(String(user.id), {
                        email: user.email,
                        name: user.name,
                    });
                } catch (e) { /* ignore */ }
                try {
                    // eslint-disable-next-line @typescript-eslint/no-var-requires
                    const { useGuestWalkthroughStore } = require('./guestWalkthroughStore');
                    await useGuestWalkthroughStore.getState().completeWalkthrough();
                } catch (e) { /* ignore */ }
            }
        } catch (e) {
            if (__DEV__) console.error('Failed to save auth state', e);
        }

        // Hydrate full server profile (e.g., streak, preferences) right after login.
        void get().checkAuth();
    },

    updateUser: async (updatedFields) => {
        const currentUser = get().user;
        if (currentUser) {
            const newUser = { ...currentUser, ...updatedFields };
            const isGuest = newUser.is_guest === true || newUser.plan_name === 'guest';
            set({ user: newUser, isGuest });
            try {
                await standardStorage.setItem('auth_user', JSON.stringify(newUser));
            } catch (e) {
                if (__DEV__) console.error('Failed to update user', e);
            }
        }
    },

    logout: async () => {
        set({
            user: null,
            token: null,
            isGuest: false,
            notificationsEnabled: false,
            onboardingComplete: false,
            onboardingStep: 0,
            onboardingData: {},
        });
        try {
            await secureStorage.deleteItem('auth_token');
            await standardStorage.deleteItem('auth_user');
            await standardStorage.deleteItem('notifications_enabled');
            await standardStorage.deleteItem('onboarding_complete');
            await standardStorage.deleteItem('onboarding_step');
            await standardStorage.deleteItem('onboarding_data');
            try { posthog.reset(); } catch (e) { /* ignore */ }
            try {
                // eslint-disable-next-line @typescript-eslint/no-var-requires
                const { useGuestWalkthroughStore } = require('./guestWalkthroughStore');
                await useGuestWalkthroughStore.getState().resetWalkthrough();
            } catch (e) { /* ignore */ }
        } catch (e) {
            if (__DEV__) console.error('Failed to clear auth state', e);
        }
    },

    /**
     * Non-destructive session expiry (401 Unauthorized): clears the invalid
     * token/user while preserving storedEmail (for easy sign-in), onboarding
     * progress, and all locally saved notes/summaries/offline study items.
     */
    expireSession: async () => {
        const currentUser = get().user;
        const emailToKeep =
            currentUser?.email && !currentUser.is_guest ? currentUser.email : get().storedEmail;
        set({
            user: null,
            token: null,
            isGuest: false,
            ...(emailToKeep ? { storedEmail: emailToKeep } : {}),
        });
        try {
            if (emailToKeep) {
                await standardStorage.setItem('stored_email', emailToKeep);
            }
            await secureStorage.deleteItem('auth_token');
            await standardStorage.deleteItem('auth_user');
        } catch (e) {
            if (__DEV__) console.error('Failed to expire auth session', e);
        }
    },

    hydrate: async () => {
        try {
            const token = await secureStorage.getItem('auth_token');
            let userStr = await standardStorage.getItem('auth_user');
            
            // Migration check: If user not in standardStorage, check secureStorage
            if (token && !userStr) {
                userStr = await secureStorage.getItem('auth_user');
                if (userStr) {
                    await standardStorage.setItem('auth_user', userStr);
                    await secureStorage.deleteItem('auth_user');
                }
            }

            let themeStr = await standardStorage.getItem('app_theme') as 'light' | 'dark' | 'system' | null;
            if (!themeStr) {
                 themeStr = await secureStorage.getItem('app_theme') as any;
                 if (themeStr) {
                     await standardStorage.setItem('app_theme', themeStr);
                     await secureStorage.deleteItem('app_theme');
                 }
            }
            try {
                                const themeToApply = themeStr || 'system';
                if (themeToApply === 'system') {
                    Appearance.setColorScheme((Platform.OS === 'android' ? 'unspecified' : null) as any);
                } else {
                    Appearance.setColorScheme(themeToApply);
                }
            } catch (e) { /* ignore */ }

            // Always clear in-progress onboarding data & step on app launch/reload
            try {
                await standardStorage.deleteItem('onboarding_data');
                await standardStorage.deleteItem('onboarding_step');
            } catch (e) { /* ignore */ }

            if (token && userStr) {
                const haptics = await standardStorage.getItem('haptics_enabled');
                const user = JSON.parse(userStr);
                // Optimistically set user from cache for instant UI
                // Important: do NOT assume onboarding is complete just because we have a cached session.
                // Hydrate onboarding state from persisted onboarding flags so signup → onboarding flow is preserved.
                const obComplete = await standardStorage.getItem('onboarding_complete');
                const notificationPreference = await standardStorage.getItem('notifications_enabled');

                const isGuest = user.is_guest === true || user.plan_name === 'guest';
                set({
                    token,
                    user,
                    isGuest,
                    theme: themeStr || 'system',
                    hapticsEnabled: haptics === null ? true : haptics === 'true',
                    notificationsEnabled:
                        notificationPreference === null
                            ? user.ai_preferences?.onboarding_answers?.reminder_enabled === true
                            : notificationPreference === 'true',
                    onboardingComplete: obComplete === 'true',
                    onboardingStep: 0,
                    onboardingData: {},
                    isLoading: false,
                });

                if (!isGuest) {
                    try {
                        posthog.identify(String(user.id), {
                            email: user.email,
                            name: user.name,
                        });
                    } catch (e) { /* ignore */ }
                } else {
                    // eslint-disable-next-line @typescript-eslint/no-var-requires
                    const { DEV_RESET_WALKTHROUGH_ON_RELOAD } = require('./guestWalkthroughStore');
                    if (DEV_RESET_WALKTHROUGH_ON_RELOAD) {
                        // TEMPORARY DEV RESET: issue a fresh guest device/session on reload
                        // so the 1-trial guest quota resets while polishing the walkthrough.
                        try {
                            await secureStorage.deleteItem('guest_device_id');
                            await get().startGuestSession(user.name || undefined);
                            return;
                        } catch {
                            // Fall through to standard session validation if offline
                        }
                    }
                }

                // C5: Validate token in background — if expired, force logout
                try {
                    // eslint-disable-next-line @typescript-eslint/no-var-requires
                    const { apiStandard } = require('../lib/api');
                    const data = await apiStandard.get('me');
                    if (data && get().token) {
                        const refreshedUser = data.user || data;
                        const currentUser = get().user;
                        const mergedUser = { ...currentUser, ...refreshedUser };
                        const syncedIsGuest =
                            mergedUser.is_guest === true || mergedUser.plan_name === 'guest';
                        const syncedOnboardingComplete = hasCompletedOnboardingProfile(
                            mergedUser,
                            get().onboardingComplete,
                        );
                        set({
                            user: mergedUser,
                            isGuest: syncedIsGuest,
                            onboardingComplete: syncedOnboardingComplete,
                        });
                        await standardStorage.setItem('auth_user', JSON.stringify(mergedUser));
                        await standardStorage.setItem(
                            'onboarding_complete',
                            String(syncedOnboardingComplete),
                        );
                    }
                } catch (validateError: any) {
                    if (validateError?.response?.status === 401) {
                        // Token is expired/revoked — save email for pre-fill, clear session
                        const cachedUser = get().user;
                        if (cachedUser?.email && !cachedUser.is_guest) {
                            set({ storedEmail: cachedUser.email });
                            await standardStorage.setItem('stored_email', cachedUser.email);
                        }
                        set({ user: null, token: null, isGuest: false });
                        await secureStorage.deleteItem('auth_token');
                        await standardStorage.deleteItem('auth_user');
                        try { posthog.reset(); } catch (e) { /* ignore */ }
                    }
                    // Network errors are ignored — user keeps cached data
                }
            } else {
                // No session — check onboarding state
                const obComplete = await standardStorage.getItem('onboarding_complete');
                const savedEmail = await standardStorage.getItem('stored_email');
                const haptics = await standardStorage.getItem('haptics_enabled');
                const notificationPreference = await standardStorage.getItem('notifications_enabled');
 
                set({
                    theme: themeStr || 'system',
                    hapticsEnabled: haptics === null ? true : haptics === 'true',
                    notificationsEnabled: notificationPreference === 'true',
                    onboardingComplete: obComplete === 'true',
                    onboardingStep: 0,
                    onboardingData: {},
                    storedEmail: savedEmail || null,
                    isLoading: false,
                });
            }
        } catch (e) {
            if (__DEV__) console.error('Failed to hydrate auth state', e);
            set({ isLoading: false });
        }
    },

    checkAuth: async () => {
        if (!get().token) return;
        try {
            // Use lazy require() to avoid circular dependency without Metro async chunks
            // eslint-disable-next-line @typescript-eslint/no-var-requires
            const { apiStandard } = require('../lib/api');
            const data = await apiStandard.get('me');
            if (data && get().token) {
                const refreshedUser = data.user || data;
                const currentUser = get().user;
                const newUser = { ...currentUser, ...refreshedUser };
                const syncedIsGuest =
                    newUser.is_guest === true || newUser.plan_name === 'guest';
                const syncedOnboardingComplete = hasCompletedOnboardingProfile(
                    newUser,
                    get().onboardingComplete,
                );
                set({
                    user: newUser,
                    isGuest: syncedIsGuest,
                    onboardingComplete: syncedOnboardingComplete,
                });
                await standardStorage.setItem('auth_user', JSON.stringify(newUser));
                await standardStorage.setItem(
                    'onboarding_complete',
                    String(syncedOnboardingComplete),
                );
            }
        } catch (e) {
            if (__DEV__) console.error('Failed to refresh auth state', e);
        }
    },

    setTheme: async (theme) => {
        set({ theme });
        try {
            if (theme === 'system') {
                Appearance.setColorScheme((Platform.OS === 'android' ? 'unspecified' : null) as any);
            } else {
                Appearance.setColorScheme(theme);
            }
        } catch (e) {
            if (__DEV__) console.error('Failed to apply native color scheme', e);
        }
        try {
            await standardStorage.setItem('app_theme', theme);
        } catch (e) {
            if (__DEV__) console.error('Failed to save theme state', e);
        }
    },
}));
