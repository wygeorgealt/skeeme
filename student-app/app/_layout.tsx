import { Text } from '@/components/ui/Text';
import { ALLO_FONT_ASSETS } from '@/components/ui/alloFontAssets';
import { DarkTheme, DefaultTheme, ThemeProvider } from 'expo-router/react-navigation';
import { Stack, useLocalSearchParams, useRouter, useSegments, ErrorBoundaryProps, SplashScreen, router } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import '../global.css';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useAuthStore } from '@/store/authStore';
import { useGuestWalkthroughStore } from '@/store/guestWalkthroughStore';
import { useUpgradeFlowStore } from '@/store/upgradeFlowStore';
import { isProUser } from '@/lib/plan';
import { appStorage } from '@/lib/storage';
import { QueryProvider, queryClient } from '@/components/QueryProvider';
import { useStudent } from '@/hooks/useStudent';
import { View, useColorScheme as useNativeColorScheme, LogBox, TouchableOpacity, TextStyle, Platform, AppState, Appearance } from 'react-native';
import { cssInterop, useColorScheme as useTailwindColorScheme } from 'nativewind';
import { useColorScheme } from '@/hooks/use-color-scheme';

// React Native 0.88 Appearance.setColorScheme compatibility fix (iOS + Android):
// In RN 0.88, Appearance.setColorScheme only resets to the OS color scheme when passed
// 'auto' or 'unspecified' — passing null (which nativewind / react-native-css-interop does
// for 'system') sets RN's internal cached appearance to null on iOS (breaking System dark
// mode across all screens) and throws IllegalArgumentException on Android.
{
  const originalSetColorScheme = Appearance.setColorScheme;
  Appearance.setColorScheme = (scheme: any) => {
    const safeScheme = !scheme || scheme === 'system' ? 'unspecified' : scheme;
    return originalSetColorScheme(safeScheme);
  };
}
import AnimatedSplash from '@/components/AnimatedSplash';
import Animated, { FadeOut } from 'react-native-reanimated';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { useFonts } from 'expo-font';
import { posthog, OptionalPostHogProvider } from '@/lib/posthog';
import { SuperwallProviderWrapper } from '@/lib/monetization';
import * as SystemUI from 'expo-system-ui';
import DangerTriangle from '@/assets/icons/pikaicons/troubleshoot.svg';
import Refresh from '@/assets/icons/pikaicons/arrow-down.svg';
import { initializeMonetization } from '@/lib/monetization';
import * as Application from 'expo-application';
import NetInfo from '@react-native-community/netinfo';
import { api, apiStandard, resetServiceFailureNotification } from '@/lib/api';
import { prefetchStudyGlow } from '@/lib/studyGlowRuntime';
import { useQuickActionHandler } from '@/lib/quickActions';
import * as Haptics from 'expo-haptics';



// Fix NativeWind v4 crash on Animated components
cssInterop(Animated.View, { className: 'style' });
cssInterop(Animated.Text, { className: 'style' });
cssInterop(Animated.ScrollView, { className: 'style' });


SplashScreen.preventAutoHideAsync();


export const unstable_settings = {
  anchor: '(drawer)',
};

function parseSemver(version: string) {
  const parts = (version || '').split('.').map((p) => parseInt(p, 10));
  return {
    major: parts[0] ?? 0,
    minor: parts[1] ?? 0,
    patch: parts[2] ?? 0,
  };
}

function isVersionLess(a: string, b: string) {
  const A = parseSemver(a);
  const B = parseSemver(b);

  if (A.major !== B.major) return A.major < B.major;
  if (A.minor !== B.minor) return A.minor < B.minor;
  return A.patch < B.patch;
}

export default function RootLayout() {
  const { hydrate, isLoading, user, isGuest, onboardingComplete, onboardingStep, onboardingData, storedEmail } = useAuthStore();
  const hydrateWalkthrough = useGuestWalkthroughStore((s) => s.hydrate);
  const [isAnimationFinished, setIsAnimationFinished] = useState(false);
  const finishSplashAnimation = useCallback(
    () => setIsAnimationFinished(true),
    [],
  );

  // Force-update modal state
  const [needsUpdate, setNeedsUpdate] = useState(false);
  const [updateMinVersion, setUpdateMinVersion] = useState<string | null>(null);
  const [checkingUpdate, setCheckingUpdate] = useState(false);

  const playStoreUrl = 'https://play.google.com/store/apps/details?id=com.skeeme.app';

  const [fontsLoaded] = useFonts({
    ...ALLO_FONT_ASSETS,
    'Bungee-Regular': require('@/assets/fonts/Bungee-Regular.ttf'),
    'ComicNeue-Bold': require('@/assets/fonts/ComicNeue-Bold.ttf'),
    BodoniModa: require('@/assets/fonts/BodoniModa[opsz,wght].ttf'),
    'Pacifico-Regular': require('@/assets/fonts/Pacifico-Regular.ttf'),
  });

  const segments = useSegments();
  const router = useRouter();
  const { saveStudyPlan } = useLocalSearchParams<{ saveStudyPlan?: string }>();

  const systemTheme = useNativeColorScheme();
  const { colorScheme: tailwindScheme, setColorScheme: setTailwindScheme } = useTailwindColorScheme();

  useEffect(() => {
    hydrate();
    void hydrateWalkthrough();
    prefetchStudyGlow();
  }, [hydrate, hydrateWalkthrough]);

  useQuickActionHandler(fontsLoaded && !isLoading, Boolean(user && onboardingComplete));

  // Initialize monetization SDK (Superwall when configured, otherwise RevenueCat).
  // Wait for auth hydration and only identify real authenticated user IDs —
  // never pass a shared 'anon' string or guest ID to Superwall/RevenueCat.
  useEffect(() => {
    if (isLoading) return;
    const authenticatedUserId = user && !isGuest ? user.id.toString() : undefined;
    initializeMonetization(authenticatedUserId);
  }, [isLoading, user?.id, isGuest]);

  useEffect(() => {
    if (isLoading) return;

    const publicRoutes = ['login', 'signup', '(onboarding)', 'welcome', 'forgot-password', 'otp', 'new-password'];
    const currentSegment = segments[0] as string;

    if (user) {
      if (!onboardingComplete) {
        if (
          currentSegment !== '(onboarding)' &&
          currentSegment !== 'paywall' &&
          !(currentSegment === 'login' && saveStudyPlan === 'true')
        ) {
          router.replace(
            onboardingData.onboarding_flow_completed
              ? '/(onboarding)/save-study-plan'
              : '/(onboarding)/name',
          );
        }
      } else if (isGuest) {
        // Guest users who finished personalization can explore the workspace AND
        // open signup / login / save-study-plan at any time to upgrade their account.
        const guestOnboardingScreensToSkip = [
          'auth-select',
          'name',
          'start',
          'explanation-preferences',
          'study-challenges',
          'daily-goal',
          'personalized-plan',
          'reminders',
        ];
        const isOldOnboardingStep =
          currentSegment === '(onboarding)' &&
          (!segments[1] || guestOnboardingScreensToSkip.includes(segments[1] as string));
        if (!currentSegment || isOldOnboardingStep) {
          router.replace('/(drawer)/(tabs)');
        }
      } else {
        // Allow all registered users (Free or Pro) to access the app after onboarding.
        const authOnlyOnboardingRoutes = [
          'auth-select',
          'name',
          'start',
          'explanation-preferences',
          'study-challenges',
          'daily-goal',
          'personalized-plan',
          'reminders',
          'save-study-plan',
        ];
        const returningToStudyPlan = currentSegment === 'login' && saveStudyPlan === 'true';
        const isAuthEntryRoute =
          (!returningToStudyPlan &&
            ['login', 'signup', 'welcome', 'forgot-password', 'otp', 'new-password'].includes(currentSegment)) ||
          (currentSegment === '(onboarding)' && (!segments[1] || authOnlyOnboardingRoutes.includes(segments[1] as string)));
        if (isAuthEntryRoute || !currentSegment) {
          router.replace('/(drawer)/(tabs)');
        }
      }
    } else {
      // Not logged in — start at auth-select (welcome screen), while allowing public auth routes and modals.
      const allowedLoggedOutSegments = [...publicRoutes, 'paywall', 'billing'];
      if (!allowedLoggedOutSegments.includes(currentSegment)) {
        router.replace('/(onboarding)/auth-select');
      }
    }
  }, [user, isGuest, isLoading, segments, router, onboardingComplete, onboardingStep, onboardingData, storedEmail, saveStudyPlan]);

  useEffect(() => {
    if (fontsLoaded && !isLoading) {
      SplashScreen.hideAsync().catch(() => {
        /* Ignore: "No native splash screen registered" occurs if hidden twice or not registered */
      });
    }
  }, [fontsLoaded, isLoading]);

  // Track page views in PostHog automatically
  useEffect(() => {
    if (segments.length > 0) {
      const currentRoute = segments.join('/');
      posthog.screen(currentRoute);
    }
  }, [segments]);

  const storeTheme = useAuthStore((s) => s.theme);
  const pendingPostSignupPaywall = useUpgradeFlowStore((s) => s.pendingPostSignupPaywall);
  const postSignupPaywallInFlightRef = useRef<string | null>(null);

  // Show onboarding_trigger paywall once right after a new free user completes save-study-plan signup
  useEffect(() => {
    if (!user) {
      postSignupPaywallInFlightRef.current = null;
      return;
    }
    if (!pendingPostSignupPaywall || isGuest || !onboardingComplete) return;
    if (segments[0] !== '(drawer)') return;

    if (isProUser(user, isGuest)) {
      useUpgradeFlowStore.getState().consumePostSignupPaywall();
      return;
    }

    const userId = String(user.id);
    if (postSignupPaywallInFlightRef.current === userId) return;
    postSignupPaywallInFlightRef.current = userId;

    const storageKey = `post_signup_paywall_shown_${user.id}`;
    void (async () => {
      try {
        const alreadyShown = await appStorage.getItem(storageKey);
        if (!useUpgradeFlowStore.getState().consumePostSignupPaywall()) {
          return;
        }
        if (alreadyShown) {
          return;
        }
        await appStorage.setItem(storageKey, 'true');
        router.push({
          pathname: '/paywall' as any,
          params: { fromOnboarding: 'true' },
        });
      } finally {
        postSignupPaywallInFlightRef.current = null;
      }
    })();
  }, [pendingPostSignupPaywall, user, isGuest, onboardingComplete, segments, router]);
  const effectiveScheme = useColorScheme();
  const isDark = effectiveScheme === 'dark';

  useEffect(() => {
    try {
      setTailwindScheme(storeTheme);
    } catch (e) {
      if (__DEV__) console.warn('[Theme] setTailwindScheme error:', e);
    }
  }, [storeTheme, setTailwindScheme]);

  // Match LIGHT_DASHBOARD_THEME.surface / DARK_DASHBOARD_THEME.surface so there is
  // never a mismatched strip behind the status bar or during screen transitions.
  const rootBg = isDark ? '#000000' : '#F7F9FC';

  // Force-update check (only once auth is hydrated)
  useEffect(() => {
    let cancelled = false;

    async function check() {
      if (isLoading) return;
      if (!user) return;
      if (checkingUpdate) return;

      setCheckingUpdate(true);
      try {
        const appVersion =
          Application.nativeApplicationVersion ||
          Application.nativeBuildVersion ||
          '0.0.0';

        const res = await apiStandard.get('system/app-version');
        const minVersion = res.data?.min_version;

        if (!minVersion) return;

        if (!cancelled && isVersionLess(String(appVersion), String(minVersion))) {
          setUpdateMinVersion(String(minVersion));
          setNeedsUpdate(true);
        }
      } catch (e) {
        // Ignore update-check failures; do not block.
      } finally {
        if (!cancelled) setCheckingUpdate(false);
      }
    }

    check();
    return () => {
      cancelled = true;
    };
  }, [isLoading, user?.id]);
  useEffect(() => {
    SystemUI.setBackgroundColorAsync(rootBg);
  }, [rootBg]);

  if (!fontsLoaded || isLoading) {
    return null;
  }

  return (
    <GestureHandlerRootView style={{ flex: 1, backgroundColor: rootBg }}>
      <View style={{ flex: 1, backgroundColor: rootBg }}>
        <OptionalPostHogProvider>
          <SuperwallProviderWrapper>
          <QueryProvider>
            <PollingSync user={user} />
            <ServiceHealthMonitor userId={user?.id ?? null} />
            <ThemeProvider value={{
              ...(isDark ? DarkTheme : DefaultTheme),
              colors: {
                ...(isDark ? DarkTheme.colors : DefaultTheme.colors),
                background: 'transparent',
                card: 'transparent',
              }
            }}>

              {/* High-Fidelity Animated Splash Overlay */}
              {!isAnimationFinished && (
                <View
                  pointerEvents="none"
                  style={{
                    position: 'absolute',
                    top: 0,
                    left: 0,
                    right: 0,
                    bottom: 0,
                    zIndex: 99999,
                  }}
                >
                  <AnimatedSplash onFinish={finishSplashAnimation} />
                </View>
              )}

              <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: rootBg } }}>
                <Stack.Screen name="(onboarding)" options={{ headerShown: false, animation: 'fade' }} />
                <Stack.Screen name="login" options={{ headerShown: false, animation: 'fade' }} />
                <Stack.Screen name="signup" options={{ headerShown: false, animation: 'fade' }} />
                <Stack.Screen name="forgot-password" options={{ headerShown: false, animation: 'slide_from_right' }} />
                <Stack.Screen name="otp" options={{ headerShown: false, animation: 'slide_from_right' }} />
                <Stack.Screen name="new-password" options={{ headerShown: false, animation: 'slide_from_right' }} />
                <Stack.Screen name="(drawer)" options={{ headerShown: false, animation: 'fade', headerTransparent: true, contentStyle: { backgroundColor: 'transparent' } }} />
                <Stack.Screen
                  name="paywall"
                  options={{
                    headerShown: false,
                    presentation: 'transparentModal',
                    animation: 'fade',
                    contentStyle: { backgroundColor: 'transparent' },
                  }}
                />
                <Stack.Screen name="billing" options={{ headerShown: false, animation: 'slide_from_right' }} />

                <Stack.Screen name="+not-found" />
              </Stack>

              {/* Force-update overlay */}
              {needsUpdate && (
                <View
                  style={{
                    position: 'absolute',
                    top: 0,
                    left: 0,
                    right: 0,
                    bottom: 0,
                    zIndex: 999999,
                    backgroundColor: tailwindScheme === 'dark' ? 'rgba(0,0,0,0.6)' : 'rgba(0,0,0,0.35)',
                    justifyContent: 'center',
                    alignItems: 'center',
                    padding: 24,
                  }}
                >
                  <View
                    style={{
                      width: '100%',
                      maxWidth: 440,
                      backgroundColor: tailwindScheme === 'dark' ? '#0f172a' : '#ffffff',
                      borderRadius: 20,
                      padding: 20,
                      borderWidth: 1,
                      borderColor: tailwindScheme === 'dark' ? 'rgba(255,255,255,0.08)' : 'rgba(0,0,0,0.06)',
                    }}
                  >
                    <Text style={{ fontSize: 18, fontWeight: '900', textAlign: 'center' }}>
                      App update needed
                    </Text>
                    <Text
                      style={{
                        marginTop: 10,
                        fontSize: 14,
                        fontWeight: '600',
                        color: tailwindScheme === 'dark' ? '#CBD5E1' : '#475569',
                        textAlign: 'center',
                        lineHeight: 20,
                      }}
                    >
                      To keep everything working properly, please update Skeeme to continue.
                    </Text>

                    <TouchableOpacity
                      activeOpacity={0.9}
                      onPress={() => {
                        try {
                          // eslint-disable-next-line @typescript-eslint/no-var-requires
                          const Linking = require('expo-linking');
                          Linking.openURL('https://play.google.com/store/apps/details?id=com.skeeme.app');
                        } catch (e) {
                          // ignore
                        }
                      }}
                      style={{
                        marginTop: 16,
                        backgroundColor: '#007AFF',
                        borderRadius: 14,
                        paddingVertical: 14,
                        paddingHorizontal: 16,
                        alignItems: 'center',
                      }}
                    >
                      <Text style={{ color: '#fff', fontWeight: '900' }}>Update to continue</Text>
                    </TouchableOpacity>
                  </View>
                </View>
              )}

              {/* Global Modals */}
              <PlanLimitModalWrapper />
              <CooldownModalWrapper />
              <EnjoyReviewModalWrapper />

              <StatusBar style={isDark ? 'light' : 'dark'} />
            </ThemeProvider>
          </QueryProvider>
        </SuperwallProviderWrapper>
        </OptionalPostHogProvider>
      </View>
    </GestureHandlerRootView>
  );
}

// Polling component that syncs user data and runs inside QueryProvider context
function PollingSync({ user }: { user: { id: number } | null }) {
  const { refetch } = useStudent();

  useEffect(() => {
    if (!user) return;

    // 1. Listen for AppState changes (Sync instantly when app returns to foreground)
    const subscription = AppState.addEventListener('change', (nextAppState) => {
      if (nextAppState === 'active') {
        refetch();
      }
    });

    // 2. Poll every 30 seconds to keep account and subscription state synced.
    const interval = setInterval(() => {
      refetch();
    }, 30000);

    // Initial check on mount
    refetch();

    return () => {
      subscription.remove();
      clearInterval(interval);
    };
  }, [user?.id, refetch]);

  return null;
}

function ServiceHealthMonitor({ userId }: { userId: number | null }) {
  const connectionState = useAuthStore((state) => state.connectionState);
  const setConnectionState = useAuthStore((state) => state.setConnectionState);
  const setGlobalError = useAuthStore((state) => state.setGlobalError);

  useEffect(() => {
    let cancelled = false;
    let retryTimer: ReturnType<typeof setTimeout> | null = null;
    let attempt = 0;

    const clearTimer = () => {
      if (retryTimer) {
        clearTimeout(retryTimer);
        retryTimer = null;
      }
    };

    const scheduleNextProbe = () => {
      clearTimer();
      if (cancelled || AppState.currentState !== 'active') return;
      // Exponential backoff capped at 15s (3s -> 6s -> 12s -> 15s) while degraded/offline
      const delayMs = Math.min(3000 * Math.pow(2, attempt), 15000);
      attempt = Math.min(attempt + 1, 4);
      retryTimer = setTimeout(() => {
        void probe();
      }, delayMs);
    };

    const probe = async () => {
      if (cancelled) return;
      try {
        await api.get('system/app-version', {
          timeout: 5000,
          skipGlobalError: true,
          noRetry: true,
        } as any);
        if (cancelled) return;
        attempt = 0;
        clearTimer();
        const wasDisconnected = useAuthStore.getState().connectionState !== 'online';
        setConnectionState('online');
        setGlobalError(null);
        if (wasDisconnected) {
          void queryClient.refetchQueries({ type: 'active' });
        }
      } catch {
        if (!cancelled && useAuthStore.getState().connectionState !== 'online') {
          scheduleNextProbe();
        }
      }
    };

    if (connectionState !== 'online') {
      scheduleNextProbe();
    } else if (userId) {
      void probe();
    }

    const appSub = AppState.addEventListener('change', (state) => {
      if (state === 'active') {
        attempt = 0;
        void probe();
      } else {
        clearTimer();
      }
    });

    const unsubscribeNet = NetInfo.addEventListener((state) => {
      if (state.isConnected !== false) {
        attempt = 0;
        void probe();
      }
    });

    return () => {
      cancelled = true;
      clearTimer();
      appSub.remove();
      unsubscribeNet();
    };
  }, [userId, connectionState, setConnectionState, setGlobalError]);
  return null;
}

function PlanLimitModalWrapper() {
  const { showPlanLimitModal, planLimitFeature, togglePlanLimitModal } = useAuthStore();
  const PlanLimitModal = require('@/components/PlanLimitModal').default;

  return (
    <PlanLimitModal
      visible={showPlanLimitModal}
      onDismiss={() => togglePlanLimitModal(false)}
      featureAttempted={planLimitFeature || 'scan'}
    />
  );
}

function CooldownModalWrapper() {
  const { showCooldownModal, toggleCooldownModal } = useAuthStore();
  const CooldownModal = require('@/components/CooldownModal').default;

  return (
    <CooldownModal
      visible={showCooldownModal}
      onDismiss={() => toggleCooldownModal(false)}
    />
  );
}

function GlobalErrorModalWrapper() {
  const { globalError, setGlobalError, setConnectionState } = useAuthStore();
  const [retrying, setRetrying] = useState(false);
  const GlobalErrorModal = require('@/components/GlobalErrorModal').default;

  const handleDismiss = () => {
    resetServiceFailureNotification();
    setGlobalError(null);
  };

  const retry = async () => {
    setRetrying(true);
    try {
      // Apple TN3151: always attempt the real health check instead of pre-flight blocking
      // on NetInfo.isInternetReachable === false.
      await api.get('system/app-version', { timeout: 5000, skipGlobalError: true } as any);
      resetServiceFailureNotification();
      setConnectionState('online');
      setGlobalError(null);
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    } catch {
      const netState = await NetInfo.fetch().catch(() => null);
      if (netState?.isConnected === false) {
        setConnectionState('offline');
        setGlobalError(null);
      }
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error);
    } finally {
      setRetrying(false);
    }
  };

  return (
    <GlobalErrorModal
      visible={globalError !== null}
      error={globalError}
      onDismiss={handleDismiss}
      onRetry={retry}
      retrying={retrying}
    />
  );
}

function EnjoyReviewModalWrapper() {
  const { showEnjoyReviewModal, toggleEnjoyReviewModal } = useAuthStore();
  const EnjoyReviewModal = require('@/components/EnjoyReviewModal').default;

  return (
    <EnjoyReviewModal
      visible={showEnjoyReviewModal}
      onDismiss={() => toggleEnjoyReviewModal(false)}
    />
  );
}

export function ErrorBoundary({ error, retry }: ErrorBoundaryProps) {
  console.error("ErrorBoundary caught error:", error?.message, error?.stack);
  const colorScheme = useNativeColorScheme();
  const isDark = colorScheme === 'dark';

  return (
    <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24, backgroundColor: isDark ? '#0f0f11' : '#fafafa' }}>
      <DangerTriangle width={48} height={48} color="#ef4444" />
      <Text style={{ fontSize: 20, fontWeight: '900', color: isDark ? 'white' : '#0f172a', marginTop: 20, marginBottom: 8, textAlign: 'center' }}>
        Something went wrong.
      </Text>
      <Text style={{ fontSize: 14, color: '#64748b', marginBottom: 24, textAlign: 'center' }}>
        {__DEV__ && error?.message
          ? error.message
          : "We ran into an unexpected hiccup. Tap Try Again to reload."}
      </Text>
      <TouchableOpacity
        onPress={retry}
        style={{ backgroundColor: isDark ? 'white' : '#0f172a', paddingHorizontal: 24, paddingVertical: 16, borderRadius: 12, flexDirection: 'row', alignItems: 'center', width: '100%', justifyContent: 'center' }}
      >
        <Refresh width={18} height={18} color={isDark ? '#0f172a' : 'white'} />
        <Text style={{ color: isDark ? '#0f172a' : 'white', fontWeight: 'bold', marginLeft: 8 }}>Try Again</Text>
      </TouchableOpacity>

      <TouchableOpacity
        onPress={() => {
          // Use a hard link or router push to get them to help
          try {
            // If the error is deep, we might need a reset or specific path
            router.replace('/(drawer)/support');
          } catch (e) {
            // Fallback for extreme cases
            retry();
          }
        }}
        style={{ marginTop: 16, paddingVertical: 12 }}
      >
        <Text style={{ color: isDark ? '#94a3b8' : '#64748b', fontWeight: '600', fontSize: 15 }}>
          Need help? <Text style={{ color: '#007AFF' }}>Contact Support</Text>
        </Text>
      </TouchableOpacity>
    </View>
  );
}
