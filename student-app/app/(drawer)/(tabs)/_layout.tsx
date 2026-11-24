import { useCallback, useState } from 'react';
import { Tabs, usePathname } from 'expo-router';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { BlurView } from 'expo-blur';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Animated from 'react-native-reanimated';
import { ArrowUp, Plus } from 'lucide-react-native';
import AppWindowIcon from '@/assets/icons/streamline-stickies-duo/App-Window--Streamline-Stickies.svg';
import FaceIdIcon from '@/assets/icons/streamline-stickies-duo/Face-Id-1--Streamline-Stickies.svg';
import { DASHBOARD_THEME, useDashboardTheme } from '@/components/dashboard/dashboardTokens';
import { CreateBottomSheet } from '@/components/dashboard/CreateBottomSheet';
import { CreateButtonHint } from '@/components/dashboard/CreateButtonHint';
import { GuestCoachMark } from '@/components/onboarding/GuestCoachMark';
import { Glass } from '@/components/ui/Glass';
import { haptics } from '@/lib/haptics';
import { useAuthStore } from '@/store/authStore';
import { useGuestWalkthroughStore } from '@/store/guestWalkthroughStore';
import {
    TabBarScrollProvider,
    type PrimaryTabRoute,
} from '@/components/ui/TabBarScrollContext';
import { HomeWeatherBackground, HOME_SKY_COLORS, useHomeSkyPeriod } from '@/components/dashboard/HomeWeatherBackground';

const primaryTabs = [
    { name: 'index', title: 'Home', icon: 'home' },
    { name: 'profile', title: 'Profile', icon: 'profile' },
] as const;

export default function MainTabsLayout() {
    const safeInsets = useSafeAreaInsets();
    const theme = useDashboardTheme();
    const [createVisible, setCreateVisible] = useState(false);
    const [scrolledTabs, setScrolledTabs] = useState<Partial<Record<PrimaryTabRoute, boolean>>>({});
    const skyPeriod = useHomeSkyPeriod();
    const pathname = usePathname();
    const isGuest = useAuthStore((s) => s.isGuest);
    const walkthroughStep = useGuestWalkthroughStore((s) => s.step);
    const advanceWalkthrough = useGuestWalkthroughStore((s) => s.advanceTo);
    const hideTabBar =
        typeof pathname === 'string' &&
        pathname.includes('/history/') &&
        !pathname.endsWith('/history');
    const isOnHomeTab =
        !pathname ||
        pathname === '/' ||
        pathname === '/index' ||
        pathname === '/(drawer)/(tabs)' ||
        pathname === '/(drawer)/(tabs)/index';
    const showPlusSpotlight =
        isGuest &&
        walkthroughStep === 'tap_plus' &&
        isOnHomeTab &&
        !createVisible &&
        !hideTabBar;

    const handleScrollChange = useCallback(
        (route: PrimaryTabRoute, isScrolled: boolean) => {
            setScrolledTabs((current) =>
                current[route] === isScrolled ? current : { ...current, [route]: isScrolled },
            );
        },
        [],
    );

    return (
        <View style={[styles.screen, { backgroundColor: HOME_SKY_COLORS[skyPeriod] }]}>
            <HomeWeatherBackground period={skyPeriod} />
            <TabBarScrollProvider onScrollChange={handleScrollChange}>
            <Tabs
                screenOptions={{
                    headerShown: false,
                    animation: 'fade',
                    sceneStyle: { backgroundColor: 'transparent' },
                    tabBarStyle: { backgroundColor: 'transparent', borderTopWidth: 0 },
                }}
                tabBar={({ state, descriptors, emitter, navigateToTab, insets }) => {
                    if (hideTabBar) return null;
                    const activeRoute = state.routes[state.index]?.name;
                    const showBlur = primaryTabs.some(
                        ({ name }) => name === activeRoute && scrolledTabs[name],
                    );

                    return (
                        <View pointerEvents="box-none" style={styles.tabBar}>
                            {activeRoute === 'index' ? (
                                <View
                                    pointerEvents="none"
                                    style={[
                                        styles.navbarBackdrop,
                                        { backgroundColor: theme.isDark ? '#000000' : theme.card },
                                    ]}
                                />
                            ) : null}
                            <View
                                style={[
                                    styles.tabBarContent,
                                    {
                                        paddingBottom: Math.max(insets.bottom, 12),
                                        paddingLeft: Math.max(insets.left, 20),
                                        paddingRight: Math.max(insets.right, 20),
                                    },
                                ]}
                            >
                                <View style={styles.pillWrap}>
                                    <Glass
                                        glassEffectStyle="clear"
                                        interactive
                                        fallbackColor={
                                            showBlur
                                                ? theme.glassTabScrolledFallback
                                                : theme.glassTabFallback
                                        }
                                        style={[
                                            styles.pill,
                                            {
                                                borderColor: showBlur
                                                    ? theme.glassBorderScrolled
                                                    : theme.glassBorder,
                                            },
                                        ]}
                                    >
                                        <View style={styles.tabGroup}>
                                            {primaryTabs.map(({ name, title, icon }) => {
                                                const route = state.routes.find((item) => item.name === name);
                                                if (!route) return null;

                                                const focused = state.routes[state.index]?.key === route.key;
                                                const color = focused ? theme.primary : theme.textSecondary;
                                                const label = descriptors[route.key]?.options.title ?? title;

                                                return (
                                                    <Pressable
                                                        key={route.key}
                                                        accessibilityRole="tab"
                                                        accessibilityLabel={label}
                                                        accessibilityState={{ selected: focused }}
                                                        onPress={() => {
                                                            void haptics.selectionAsync();
                                                            const event = emitter.emit({
                                                                type: 'tabPress',
                                                                target: route.key,
                                                                canPreventDefault: true,
                                                            });

                                                            if (!focused && !event.defaultPrevented) {
                                                                navigateToTab(route.key);
                                                            }
                                                        }}
                                                        style={styles.tabButton}
                                                    >
                                                        {({ pressed }) => (
                                                            <>
                                                                <Animated.View
                                                                    style={[
                                                                        styles.tabIcon,
                                                                        {
                                                                            transform: [{ scale: pressed ? 0.92 : 1 }],
                                                                            transitionProperty: 'transform',
                                                                            transitionDuration: '120ms',
                                                                            transitionTimingFunction: 'ease-out',
                                                                        },
                                                                    ]}
                                                                >
                                                                    {icon === 'home' ? (
                                                                        <AppWindowIcon width={27} height={27} />
                                                                    ) : (
                                                                        <FaceIdIcon width={27} height={27} />
                                                                    )}
                                                                </Animated.View>
                                                                <Text style={[styles.tabLabel, { color }]}>{label}</Text>
                                                            </>
                                                        )}
                                                    </Pressable>
                                                );
                                            })}
                                        </View>
                                    </Glass>
                                </View>

                                <View style={styles.createButtonWrap}>
                                    <Pressable
                                        accessibilityRole="button"
                                        accessibilityLabel={createVisible ? 'Close create menu' : 'Create'}
                                        accessibilityHint={createVisible ? 'Closes create options' : 'Opens create options'}
                                        accessibilityState={{ expanded: createVisible }}
                                        onPress={() => {
                                            void haptics.selectionAsync();
                                            const nextVisible = !createVisible;
                                            setCreateVisible(nextVisible);
                                            if (
                                                nextVisible &&
                                                isGuest &&
                                                walkthroughStep === 'tap_plus'
                                            ) {
                                                void advanceWalkthrough('tap_notes');
                                            }
                                        }}
                                        style={[
                                            styles.createButton,
                                            {
                                                backgroundColor: theme.primarySolid,
                                                shadowColor: theme.isDark ? '#000000' : theme.primarySolid,
                                            },
                                        ]}
                                    >
                                        {({ pressed }) => (
                                            <Animated.View
                                                style={{
                                                    transform: [{ scale: pressed ? 0.92 : 1 }],
                                                    transitionProperty: 'transform',
                                                    transitionDuration: '120ms',
                                                    transitionTimingFunction: 'ease-out',
                                                }}
                                            >
                                                {createVisible ? (
                                                    <ArrowUp size={25} color="#FFFFFF" strokeWidth={2.8} />
                                                ) : (
                                                    <Plus size={25} color="#FFFFFF" strokeWidth={2.7} />
                                                )}
                                            </Animated.View>
                                        )}
                                    </Pressable>
                                    {activeRoute === 'index' ? (
                                        <CreateButtonHint suppressed={createVisible || showPlusSpotlight} />
                                    ) : null}
                                </View>
                            </View>
                        </View>
                    );
                }}
            >
                <Tabs.Screen
                    name="index"
                    options={{ title: 'Home' }}
                />
                {/* Library, history, and chat remain reachable via navigation; custom tabBar only renders primaryTabs. */}
                <Tabs.Screen name="library" />
                <Tabs.Screen
                    name="create"
                    options={{ title: 'Create' }}
                    listeners={{
                        tabPress: (e) => {
                            e.preventDefault();
                            setCreateVisible(true);
                        },
                    }}
                />
                <Tabs.Screen
                    name="profile"
                    options={{ title: 'Profile' }}
                />

                {/* Secondary tabs kept navigable without appearing in the custom tab bar */}
                <Tabs.Screen name="history" />
                <Tabs.Screen name="chat" />
            </Tabs>

            {showPlusSpotlight ? (
                <View pointerEvents="auto" style={styles.spotlightOverlay}>
                    <BlurView
                        intensity={22}
                        tint="dark"
                        style={StyleSheet.absoluteFill}
                    />
                    <View style={styles.spotlightScrim} />

                    <View
                        pointerEvents="box-none"
                        style={[
                            styles.spotlightDock,
                            { paddingBottom: Math.max(safeInsets.bottom, 12) },
                        ]}
                    >
                        <View pointerEvents="none" style={styles.spotlightCoachRow}>
                            <GuestCoachMark
                                message="Tap + for your first note"
                                direction="down"
                                align="right"
                                arrowOffset={12}
                            />
                        </View>

                        <View pointerEvents="box-none" style={styles.tabBarContent}>
                            <View pointerEvents="none" style={styles.spotlightPillSpacer} />
                            <View style={styles.createButtonWrap}>
                                <Pressable
                                    accessibilityRole="button"
                                    accessibilityLabel="Tap plus to start your first note"
                                    onPress={() => {
                                        void haptics.selectionAsync();
                                        setCreateVisible(true);
                                        void advanceWalkthrough('tap_notes');
                                    }}
                                    style={[styles.createButton, styles.spotlightPlusButton]}
                                >
                                    {({ pressed }) => (
                                        <Animated.View
                                            style={{
                                                transform: [{ scale: pressed ? 0.92 : 1 }],
                                                transitionProperty: 'transform',
                                                transitionDuration: '120ms',
                                                transitionTimingFunction: 'ease-out',
                                            }}
                                        >
                                            <Plus size={25} color="#FFFFFF" strokeWidth={2.7} />
                                        </Animated.View>
                                    )}
                                </Pressable>
                            </View>
                        </View>
                    </View>
                </View>
            ) : null}

            <CreateBottomSheet
                visible={createVisible}
                onClose={() => setCreateVisible(false)}
            />
            </TabBarScrollProvider>
        </View>
    );
}

const styles = StyleSheet.create({
    screen: {
        flex: 1,
    },
    tabBar: {
        position: 'absolute',
        left: 0,
        right: 0,
        bottom: 0,
        zIndex: 10,
    },
    navbarBackdrop: {
        position: 'absolute',
        left: 0,
        right: 0,
        top: 0,
        bottom: 0,
        backgroundColor: '#FFFFFF',
    },
    tabBarContent: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'center',
        gap: 10,
        paddingTop: 6,
    },
    pillWrap: {
        width: 216,
        height: 64,
        borderRadius: DASHBOARD_THEME.radii.sheet,
        borderCurve: 'continuous',
    },
    pill: {
        flex: 1,
        flexDirection: 'row',
        alignItems: 'center',
        borderRadius: DASHBOARD_THEME.radii.sheet,
        borderCurve: 'continuous',
        overflow: 'hidden',
        backgroundColor: 'transparent',
        borderWidth: StyleSheet.hairlineWidth,
        borderColor: 'rgba(255,255,255,0.48)',
    },
    pillScrolled: {
        borderColor: 'rgba(255,255,255,0.72)',
    },
    tabGroup: {
        flex: 1,
        flexDirection: 'row',
        alignItems: 'center',
        minHeight: 64,
        paddingHorizontal: 4,
    },
    tabButton: {
        flex: 1,
        minWidth: 0,
        height: 64,
        alignItems: 'center',
        justifyContent: 'center',
        gap: 2,
    },
    tabIcon: {
        alignItems: 'center',
        justifyContent: 'center',
    },
    tabLabel: {
        fontFamily: 'Allo-Bold',
        fontSize: 12,
        lineHeight: 16,
    },
    createButtonWrap: {
        position: 'relative',
        width: 56,
        height: 56,
        marginBottom: 4,
        alignItems: 'center',
        justifyContent: 'center',
        overflow: 'visible',
    },
    spotlightOverlay: {
        position: 'absolute',
        top: 0,
        right: 0,
        bottom: 0,
        left: 0,
        zIndex: 30,
    },
    spotlightScrim: {
        position: 'absolute',
        top: 0,
        right: 0,
        bottom: 0,
        left: 0,
        backgroundColor: 'rgba(16, 27, 84, 0.34)',
    },
    spotlightDock: {
        position: 'absolute',
        left: 0,
        right: 0,
        bottom: 0,
        alignItems: 'center',
    },
    spotlightCoachRow: {
        width: 282,
        alignItems: 'flex-end',
        marginBottom: 10,
    },
    spotlightPillSpacer: {
        width: 216,
        height: 64,
    },
    spotlightPlusButton: {
        borderWidth: 3,
        borderColor: DASHBOARD_THEME.accent,
        shadowColor: DASHBOARD_THEME.accent,
        shadowOffset: { width: 0, height: 0 },
        shadowOpacity: 0.72,
        shadowRadius: 16,
        elevation: 10,
    },
    createButton: {
        width: 56,
        height: 56,
        borderRadius: 28,
        borderCurve: 'continuous',
        backgroundColor: DASHBOARD_THEME.primary,
        alignItems: 'center',
        justifyContent: 'center',
        shadowColor: DASHBOARD_THEME.primary,
        shadowOffset: { width: 0, height: 5 },
        shadowOpacity: 0.24,
        shadowRadius: 10,
        elevation: 6,
    },
});
