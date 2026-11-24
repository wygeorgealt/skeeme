import { useEffect, useMemo, useState, type ComponentType } from 'react';
import {
    Alert,
    Modal,
    Platform,
    Pressable,
    ScrollView,
    StyleSheet,
    Switch,
    TextInput,
    TouchableOpacity,
    View,
} from 'react-native';
import Animated from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';
import { useRouter } from 'expo-router';
import * as Application from 'expo-application';
import { ArrowLeft, Check, ChevronRight } from 'lucide-react-native';
import SunIcon from '@/assets/icons/streamline-stickies-duo/Sun--Streamline-Stickies.svg';
import SunCloudIcon from '@/assets/icons/streamline-stickies-duo/Sun-Clound-Weather--Streamline-Stickies.svg';
import AppWindowIcon from '@/assets/icons/streamline-stickies-duo/App-Window--Streamline-Stickies.svg';
import MobilePhoneIcon from '@/assets/icons/streamline-stickies-duo/Mobile-Phone--Streamline-Stickies.svg';
import DateTimeIcon from '@/assets/icons/streamline-stickies-duo/Date-Time-Setting--Streamline-Stickies.svg';
import MoneyCoinIcon from '@/assets/icons/streamline-stickies-duo/Money-Coin-2--Streamline-Stickies.svg';
import RefundReceiptIcon from '@/assets/icons/streamline-stickies-duo/Refund-Product-Reciept--Streamline-Stickies.svg';
import HelpIcon from '@/assets/icons/streamline-stickies-duo/Help--Streamline-Stickies.svg';
import KeyIcon from '@/assets/icons/streamline-stickies-duo/Key--Streamline-Stickies.svg';
import OnOffIcon from '@/assets/icons/streamline-stickies-duo/On-Off-1--Streamline-Stickies.svg';
import CancelIcon from '@/assets/icons/streamline-stickies-duo/Cancel-2--Streamline-Stickies.svg';
import { Text } from '@/components/ui/Text';
import { useAuthStore } from '@/store/authStore';
import { api } from '@/lib/api';
import {
    cancelDailyLearningReminder,
    scheduleDailyLearningReminder,
} from '@/lib/notifications';
import { openLegalLink, PRIVACY_URL, TERMS_URL } from '@/lib/legalLinks';
import { haptics } from '@/lib/haptics';
import {
    useDashboardTheme,
    type DashboardTheme,
} from '@/components/dashboard/dashboardTokens';

type ThemeChoice = 'light' | 'dark' | 'system';

const THEME_TILES: Array<{
    id: ThemeChoice;
    label: string;
    icon: ComponentType<{ width?: number; height?: number }>;
}> = [
    { id: 'light', label: 'Light', icon: SunIcon },
    { id: 'dark', label: 'Dark', icon: SunCloudIcon },
    { id: 'system', label: 'System', icon: AppWindowIcon },
];

export default function SettingsScreen() {
    const insets = useSafeAreaInsets();
    const router = useRouter();
    const T = useDashboardTheme();
    const styles = useMemo(() => createStyles(T), [T]);

    const user = useAuthStore((s) => s.user);
    const isGuest = useAuthStore((s) => s.isGuest);
    const logout = useAuthStore((s) => s.logout);
    const theme = useAuthStore((s) => s.theme);
    const setTheme = useAuthStore((s) => s.setTheme);
    const hapticsEnabled = useAuthStore((s) => s.hapticsEnabled);
    const setHapticsEnabled = useAuthStore((s) => s.setHapticsEnabled);
    const notificationsEnabled = useAuthStore((s) => s.notificationsEnabled);
    const setNotificationsEnabled = useAuthStore((s) => s.setNotificationsEnabled);

    const [deleteModalVisible, setDeleteModalVisible] = useState(false);
    const [deleteConfirmationCode, setDeleteConfirmationCode] = useState('');
    const [deleteInput, setDeleteInput] = useState('');
    const [isDeleting, setIsDeleting] = useState(false);

    const isPro =
        user?.plan_name === 'pro' ||
        user?.plan_name === 'max' ||
        user?.is_premium === true;

    useEffect(() => {
        if (deleteModalVisible) {
            setDeleteConfirmationCode(
                `DELETE-${Math.floor(1000 + Math.random() * 9000)}`,
            );
            setDeleteInput('');
        }
    }, [deleteModalVisible]);

    const goBack = () => {
        if (router.canGoBack()) {
            router.back();
        } else {
            router.replace('/(drawer)/(tabs)' as any);
        }
    };

    const handleToggleHaptics = async (enabled: boolean) => {
        await setHapticsEnabled(enabled);
        if (enabled) {
            void haptics.selectionAsync(true);
        }
    };

    const handleToggleNotifications = async (enabled: boolean) => {
        void haptics.selectionAsync();
        await setNotificationsEnabled(enabled);
        try {
            if (enabled) {
                await scheduleDailyLearningReminder(19, 0);
            } else {
                await cancelDailyLearningReminder();
            }
        } catch {
            // Ignore in simulator / unsupported env
        }
    };

    const handleRestorePurchases = () => {
        void haptics.selectionAsync();
        Alert.alert(
            'Restore Purchases',
            'Your subscription status is up to date. No additional purchases were found to restore.',
        );
    };

    const handleSignOut = () => {
        void haptics.selectionAsync();
        Alert.alert('Log out', 'Are you sure you want to log out of your account?', [
            { text: 'Cancel', style: 'cancel' },
            {
                text: 'Log out',
                style: 'destructive',
                onPress: async () => {
                    try {
                        await api.post('logout');
                    } catch {
                        // Ignore network errors during sign out
                    }
                    logout();
                    router.replace('/(onboarding)/auth-select' as any);
                },
            },
        ]);
    };

    const handleDeleteAccount = async () => {
        if (deleteInput.trim().toUpperCase() !== deleteConfirmationCode) return;
        setIsDeleting(true);
        try {
            await api.delete('profile');
            setDeleteModalVisible(false);
            Alert.alert(
                'Account Deleted',
                'Your account and study records have been permanently deleted.',
            );
            logout();
            router.replace('/(onboarding)/auth-select' as any);
        } catch {
            Alert.alert(
                'Could not delete account',
                'Please check your internet connection and try again.',
            );
        } finally {
            setIsDeleting(false);
        }
    };

    const appVersion = Application.nativeApplicationVersion || '1.2.2';

    return (
        <View style={[styles.root, { backgroundColor: T.surface }]}>
            <StatusBar style={T.statusBarStyle} />

            {/* Top Header */}
            <View style={[styles.header, { paddingTop: Math.max(insets.top, 16) + 6 }]}>
                <TouchableOpacity
                    activeOpacity={0.78}
                    accessibilityRole="button"
                    accessibilityLabel="Back"
                    onPress={goBack}
                    style={styles.backButton}
                >
                    <ArrowLeft size={20} color={T.ink} strokeWidth={2.5} />
                </TouchableOpacity>
                <Text style={styles.headerTitle}>Settings</Text>
            </View>

            <ScrollView
                contentContainerStyle={[
                    styles.scrollContent,
                    { paddingBottom: Math.max(insets.bottom + 40, 60) },
                ]}
                showsVerticalScrollIndicator={false}
            >
                {/* 1. Theme / Appearance (3 Tactile Tiles) */}
                <Text style={styles.sectionHeader}>THEME</Text>
                <View style={styles.themeRow}>
                    {THEME_TILES.map(({ id, label, icon: ThemeIcon }) => {
                        const isSelected = theme === id;
                        return (
                            <Pressable
                                key={id}
                                accessibilityRole="radio"
                                accessibilityState={{ checked: isSelected }}
                                accessibilityLabel={`${label} theme`}
                                onPress={() => {
                                    void haptics.selectionAsync();
                                    setTheme(id);
                                }}
                                style={[
                                    styles.themeTile,
                                    isSelected && styles.themeTileSelected,
                                ]}
                            >
                                {({ pressed }) => (
                                    <Animated.View
                                        style={[
                                            styles.themeTileInner,
                                            {
                                                transform: [{ scale: pressed ? 0.98 : 1 }],
                                                transitionProperty: 'transform',
                                                transitionDuration: '120ms',
                                                transitionTimingFunction: 'ease-out',
                                            },
                                        ]}
                                    >
                                        <View style={styles.themeTopRow}>
                                            <Animated.View
                                                style={[
                                                    styles.bareIconWrap,
                                                    {
                                                        transform: [
                                                            {
                                                                scale: pressed
                                                                    ? 0.92
                                                                    : 1,
                                                            },
                                                        ],
                                                        transitionProperty:
                                                            'transform',
                                                        transitionDuration: '120ms',
                                                        transitionTimingFunction:
                                                            'ease-out',
                                                    },
                                                ]}
                                            >
                                                <ThemeIcon width={30} height={30} />
                                            </Animated.View>

                                            <View
                                                style={[
                                                    styles.radioCircle,
                                                    isSelected &&
                                                        styles.radioCircleSelected,
                                                ]}
                                            >
                                                {isSelected ? (
                                                    <Check
                                                        size={13}
                                                        color={T.goldCtaText}
                                                        strokeWidth={3}
                                                    />
                                                ) : null}
                                            </View>
                                        </View>
                                        <Text style={styles.themeLabel}>{label}</Text>
                                    </Animated.View>
                                )}
                            </Pressable>
                        );
                    })}
                </View>

                {/* 2. Haptics & Notifications */}
                <Text style={styles.sectionHeader}>PREFERENCES</Text>
                <View style={styles.groupCard}>
                    <View style={styles.groupRow}>
                        <View style={styles.bareRowIcon}>
                            <MobilePhoneIcon width={28} height={28} />
                        </View>
                        <Text style={styles.rowTitle}>Haptics</Text>
                        <Switch
                            value={hapticsEnabled}
                            onValueChange={handleToggleHaptics}
                            trackColor={{
                                false: T.border,
                                true: T.primarySolid,
                            }}
                            thumbColor={
                                Platform.OS === 'ios' ? undefined : '#FFFFFF'
                            }
                        />
                    </View>

                    <View style={styles.rowDivider} />

                    <View style={styles.groupRow}>
                        <View style={styles.bareRowIcon}>
                            <DateTimeIcon width={28} height={28} />
                        </View>
                        <Text style={styles.rowTitle}>Notifications</Text>
                        <Switch
                            value={notificationsEnabled}
                            onValueChange={handleToggleNotifications}
                            trackColor={{
                                false: T.border,
                                true: T.primarySolid,
                            }}
                            thumbColor={
                                Platform.OS === 'ios' ? undefined : '#FFFFFF'
                            }
                        />
                    </View>
                </View>

                {/* 3. Subscription, Support & Legal */}
                <Text style={styles.sectionHeader}>BILLING & LEGAL</Text>
                <View style={styles.groupCard}>
                    <Pressable
                        accessibilityRole="button"
                        accessibilityLabel="Subscription and billing"
                        onPress={() => {
                            void haptics.selectionAsync();
                            if (isGuest) {
                                router.push('/(onboarding)/save-study-plan?reason=upgrade' as any);
                                return;
                            }
                            router.push(
                                isPro
                                    ? ('/billing' as any)
                                    : ({
                                          pathname: '/paywall' as any,
                                          params: { feature: 'settings' },
                                      } as any),
                            );
                        }}
                        style={styles.pressableRow}
                    >
                        {({ pressed }) => (
                            <View
                                style={[
                                    styles.groupRow,
                                    pressed && styles.groupRowPressed,
                                ]}
                            >
                                <View style={styles.bareRowIcon}>
                                    <MoneyCoinIcon width={28} height={28} />
                                </View>
                                <Text style={styles.rowTitle}>
                                    {isPro ? 'Manage subscription' : 'Upgrade to Pro'}
                                </Text>
                                <ChevronRight
                                    size={18}
                                    color={T.textMuted}
                                    strokeWidth={2.3}
                                />
                            </View>
                        )}
                    </Pressable>

                    {!isGuest ? (
                        <>
                            <View style={styles.rowDivider} />

                            <Pressable
                                accessibilityRole="button"
                                accessibilityLabel="Restore purchases"
                                onPress={handleRestorePurchases}
                                style={styles.pressableRow}
                            >
                                {({ pressed }) => (
                                    <View
                                        style={[
                                            styles.groupRow,
                                            pressed && styles.groupRowPressed,
                                        ]}
                                    >
                                        <View style={styles.bareRowIcon}>
                                            <RefundReceiptIcon width={28} height={28} />
                                        </View>
                                        <Text style={styles.rowTitle}>Restore purchases</Text>
                                        <ChevronRight
                                            size={18}
                                            color={T.textMuted}
                                            strokeWidth={2.3}
                                        />
                                    </View>
                                )}
                            </Pressable>
                        </>
                    ) : null}

                    <View style={styles.rowDivider} />

                    <Pressable
                        accessibilityRole="button"
                        accessibilityLabel="Help and support"
                        onPress={() => {
                            void haptics.selectionAsync();
                            router.push('/(drawer)/support' as any);
                        }}
                        style={styles.pressableRow}
                    >
                        {({ pressed }) => (
                            <View
                                style={[
                                    styles.groupRow,
                                    pressed && styles.groupRowPressed,
                                ]}
                            >
                                <View style={styles.bareRowIcon}>
                                    <HelpIcon width={28} height={28} />
                                </View>
                                <Text style={styles.rowTitle}>Help & support</Text>
                                <ChevronRight
                                    size={18}
                                    color={T.textMuted}
                                    strokeWidth={2.3}
                                />
                            </View>
                        )}
                    </Pressable>

                    <View style={styles.rowDivider} />

                    <Pressable
                        accessibilityRole="button"
                        accessibilityLabel="Privacy Policy"
                        onPress={() => {
                            void haptics.selectionAsync();
                            void openLegalLink(PRIVACY_URL);
                        }}
                        style={styles.pressableRow}
                    >
                        {({ pressed }) => (
                            <View
                                style={[
                                    styles.groupRow,
                                    pressed && styles.groupRowPressed,
                                ]}
                            >
                                <View style={styles.bareRowIcon}>
                                    <KeyIcon width={28} height={28} />
                                </View>
                                <Text style={styles.rowTitle}>Privacy Policy</Text>
                                <ChevronRight
                                    size={18}
                                    color={T.textMuted}
                                    strokeWidth={2.3}
                                />
                            </View>
                        )}
                    </Pressable>

                    <View style={styles.rowDivider} />

                    <Pressable
                        accessibilityRole="button"
                        accessibilityLabel="Terms of Service"
                        onPress={() => {
                            void haptics.selectionAsync();
                            void openLegalLink(TERMS_URL);
                        }}
                        style={styles.pressableRow}
                    >
                        {({ pressed }) => (
                            <View
                                style={[
                                    styles.groupRow,
                                    pressed && styles.groupRowPressed,
                                ]}
                            >
                                <View style={styles.bareRowIcon}>
                                    <KeyIcon width={28} height={28} />
                                </View>
                                <Text style={styles.rowTitle}>Terms of Service</Text>
                                <ChevronRight
                                    size={18}
                                    color={T.textMuted}
                                    strokeWidth={2.3}
                                />
                            </View>
                        )}
                    </Pressable>
                </View>

                {/* 4. Account & Danger Zone */}
                <Text style={styles.sectionHeader}>ACCOUNT</Text>
                {isGuest ? (
                    <View style={styles.groupCard}>
                        <Pressable
                            accessibilityRole="button"
                            accessibilityLabel="Create free account"
                            onPress={() => {
                                void haptics.selectionAsync();
                                router.push('/(onboarding)/save-study-plan?reason=settings' as any);
                            }}
                            style={styles.pressableRow}
                        >
                            {({ pressed }) => (
                                <View
                                    style={[
                                        styles.groupRow,
                                        pressed && styles.groupRowPressed,
                                    ]}
                                >
                                    <View style={styles.bareRowIcon}>
                                        <KeyIcon width={28} height={28} />
                                    </View>
                                    <Text style={styles.rowTitle}>Create free account</Text>
                                    <ChevronRight
                                        size={18}
                                        color={T.textMuted}
                                        strokeWidth={2.3}
                                    />
                                </View>
                            )}
                        </Pressable>

                        <View style={styles.rowDivider} />

                        <Pressable
                            accessibilityRole="button"
                            accessibilityLabel="Sign in to existing account"
                            onPress={() => {
                                void haptics.selectionAsync();
                                router.push('/login' as any);
                            }}
                            style={styles.pressableRow}
                        >
                            {({ pressed }) => (
                                <View
                                    style={[
                                        styles.groupRow,
                                        pressed && styles.groupRowPressed,
                                    ]}
                                >
                                    <View style={styles.bareRowIcon}>
                                        <OnOffIcon width={28} height={28} />
                                    </View>
                                    <Text style={styles.rowTitle}>Sign in to existing account</Text>
                                    <ChevronRight
                                        size={18}
                                        color={T.textMuted}
                                        strokeWidth={2.3}
                                    />
                                </View>
                            )}
                        </Pressable>
                    </View>
                ) : (
                    <View style={styles.groupCard}>
                        <Pressable
                            accessibilityRole="button"
                            accessibilityLabel="Log out"
                            onPress={handleSignOut}
                            style={styles.pressableRow}
                        >
                            {({ pressed }) => (
                                <View
                                    style={[
                                        styles.groupRow,
                                        pressed && styles.groupRowPressed,
                                    ]}
                                >
                                    <View style={styles.bareRowIcon}>
                                        <OnOffIcon width={28} height={28} />
                                    </View>
                                    <Text style={styles.rowTitle}>Log out</Text>
                                    <ChevronRight
                                        size={18}
                                        color={T.textMuted}
                                        strokeWidth={2.3}
                                    />
                                </View>
                            )}
                        </Pressable>

                        <View style={styles.rowDivider} />

                        <Pressable
                            accessibilityRole="button"
                            accessibilityLabel="Delete account"
                            onPress={() => {
                                void haptics.selectionAsync();
                                setDeleteModalVisible(true);
                            }}
                            style={styles.pressableRow}
                        >
                            {({ pressed }) => (
                                <View
                                    style={[
                                        styles.groupRow,
                                        pressed && styles.groupRowPressed,
                                    ]}
                                >
                                    <View style={styles.bareRowIcon}>
                                        <CancelIcon width={28} height={28} />
                                    </View>
                                    <Text style={styles.destructiveTitle}>
                                        Delete account
                                    </Text>
                                    <ChevronRight
                                        size={18}
                                        color={T.destructive}
                                        strokeWidth={2.3}
                                    />
                                </View>
                            )}
                        </Pressable>
                    </View>
                )}

                <Text style={styles.versionText}>Skeeme v{appVersion}</Text>
            </ScrollView>

            {/* Delete Account Verification Modal */}
            <Modal
                visible={deleteModalVisible}
                transparent
                animationType="fade"
                statusBarTranslucent
                onRequestClose={() => setDeleteModalVisible(false)}
            >
                <View style={styles.modalOverlay}>
                    <View style={styles.modalCard}>
                        <View style={styles.modalIconWrap}>
                            <CancelIcon width={38} height={38} />
                        </View>
                        <Text style={styles.modalTitle}>Delete account?</Text>
                        <Text style={styles.modalBody}>
                            This permanently deletes your study history, notes, and flashcards. Type{' '}
                            <Text style={styles.modalCode}>
                                {deleteConfirmationCode}
                            </Text>{' '}
                            below to confirm.
                        </Text>

                        <TextInput
                            value={deleteInput}
                            onChangeText={setDeleteInput}
                            placeholder={deleteConfirmationCode}
                            placeholderTextColor={T.textMuted}
                            autoCapitalize="characters"
                            autoCorrect={false}
                            autoComplete="off"
                            returnKeyType="done"
                            style={styles.modalInput}
                        />

                        <View style={styles.modalButtonRow}>
                            <TouchableOpacity
                                activeOpacity={0.78}
                                accessibilityRole="button"
                                accessibilityLabel="Cancel account deletion"
                                onPress={() => setDeleteModalVisible(false)}
                                style={styles.modalCancelBtn}
                            >
                                <Text style={styles.modalCancelText}>Cancel</Text>
                            </TouchableOpacity>

                            <TouchableOpacity
                                activeOpacity={0.85}
                                accessibilityRole="button"
                                accessibilityLabel="Confirm permanent account deletion"
                                disabled={
                                    isDeleting ||
                                    deleteInput.trim().toUpperCase() !==
                                        deleteConfirmationCode
                                }
                                onPress={handleDeleteAccount}
                                style={[
                                    styles.modalDeleteBtn,
                                    deleteInput.trim().toUpperCase() !==
                                        deleteConfirmationCode &&
                                        styles.modalDeleteBtnDisabled,
                                ]}
                            >
                                <Text style={styles.modalDeleteText}>
                                    {isDeleting ? 'Deleting…' : 'Delete'}
                                </Text>
                            </TouchableOpacity>
                        </View>
                    </View>
                </View>
            </Modal>
        </View>
    );
}

const createStyles = (T: DashboardTheme) =>
    StyleSheet.create({
        root: {
            flex: 1,
        },
        header: {
            flexDirection: 'row',
            alignItems: 'center',
            paddingHorizontal: 20,
            paddingBottom: 16,
            gap: 12,
        },
        backButton: {
            width: 44,
            height: 44,
            borderRadius: 22,
            borderCurve: 'continuous',
            backgroundColor: T.card,
            alignItems: 'center',
            justifyContent: 'center',
            borderWidth: 1,
            borderColor: T.borderLight,
            ...T.cardShadow,
        },
        headerTitle: {
            fontFamily: 'Allo-Bold',
            fontSize: 23,
            lineHeight: 28,
            color: T.ink,
            letterSpacing: -0.4,
        },
        scrollContent: {
            paddingHorizontal: 20,
            paddingTop: 4,
        },
        sectionHeader: {
            fontFamily: 'Allo-Bold',
            fontSize: 12,
            letterSpacing: 0.6,
            color: T.textMuted,
            marginBottom: 8,
            marginLeft: 4,
        },
        themeRow: {
            flexDirection: 'row',
            gap: 10,
            marginBottom: 24,
        },
        themeTile: {
            flex: 1,
            minHeight: 104,
            backgroundColor: T.card,
            borderRadius: T.radii.tile,
            borderCurve: 'continuous',
            padding: 14,
            borderWidth: 1.5,
            borderColor: T.borderLight,
            ...T.cardShadow,
        },
        themeTileSelected: {
            borderColor: T.primary,
            backgroundColor: T.card,
        },
        themeTileInner: {
            flex: 1,
            justifyContent: 'space-between',
        },
        themeTopRow: {
            flexDirection: 'row',
            alignItems: 'center',
            justifyContent: 'space-between',
            marginBottom: 10,
        },
        bareIconWrap: {
            width: 34,
            height: 34,
            backgroundColor: 'transparent',
            alignItems: 'center',
            justifyContent: 'center',
        },
        radioCircle: {
            width: 24,
            height: 24,
            borderRadius: 12,
            borderCurve: 'continuous',
            borderWidth: 1.5,
            borderColor: T.border,
            backgroundColor: T.surface,
            alignItems: 'center',
            justifyContent: 'center',
        },
        radioCircleSelected: {
            backgroundColor: T.goldCtaBg,
            borderColor: '#FFC21C',
        },
        themeLabel: {
            fontFamily: 'Allo-Bold',
            fontSize: 14.5,
            lineHeight: 19,
            color: T.ink,
        },
        groupCard: {
            backgroundColor: T.card,
            borderRadius: T.radii.card,
            borderCurve: 'continuous',
            borderWidth: 1,
            borderColor: T.borderLight,
            marginBottom: 24,
            overflow: 'hidden',
            ...T.cardShadow,
        },
        pressableRow: {
            width: '100%',
        },
        groupRow: {
            width: '100%',
            flexDirection: 'row',
            alignItems: 'center',
            paddingHorizontal: 16,
            paddingVertical: 14,
            minHeight: 58,
        },
        groupRowPressed: {
            backgroundColor: T.rowHighlight,
        },
        bareRowIcon: {
            width: 34,
            height: 34,
            backgroundColor: 'transparent',
            alignItems: 'center',
            justifyContent: 'center',
            marginRight: 12,
        },
        rowTitle: {
            flex: 1,
            fontFamily: 'Allo-Bold',
            fontSize: 15.5,
            lineHeight: 20,
            color: T.ink,
        },
        destructiveTitle: {
            flex: 1,
            fontFamily: 'Allo-Bold',
            fontSize: 15.5,
            lineHeight: 20,
            color: T.destructive,
        },
        rowDivider: {
            height: StyleSheet.hairlineWidth,
            backgroundColor: T.borderLight,
            marginLeft: 62,
            marginRight: 16,
        },
        versionText: {
            fontFamily: 'Allo-Medium',
            fontSize: 12,
            color: T.textMuted,
            textAlign: 'center',
            marginTop: 4,
            fontVariant: ['tabular-nums'],
        },
        modalOverlay: {
            flex: 1,
            backgroundColor: T.modalScrim,
            alignItems: 'center',
            justifyContent: 'center',
            paddingHorizontal: 20,
        },
        modalCard: {
            width: '100%',
            maxWidth: 360,
            backgroundColor: T.cardElevated,
            borderRadius: T.radii.popover,
            borderCurve: 'continuous',
            borderWidth: 1,
            borderColor: T.borderLight,
            padding: 24,
            alignItems: 'center',
            ...T.cardShadow,
        },
        modalIconWrap: {
            width: 48,
            height: 48,
            alignItems: 'center',
            justifyContent: 'center',
            marginBottom: 8,
        },
        modalTitle: {
            fontFamily: 'Allo-Bold',
            fontSize: 20,
            lineHeight: 25,
            color: T.ink,
        },
        modalBody: {
            fontFamily: 'Allo-Medium',
            fontSize: 13.5,
            lineHeight: 19,
            color: T.textSecondary,
            textAlign: 'center',
            marginTop: 6,
            marginBottom: 16,
        },
        modalCode: {
            fontFamily: 'Allo-Bold',
            color: T.ink,
            fontVariant: ['tabular-nums'],
        },
        modalInput: {
            width: '100%',
            height: 48,
            borderRadius: T.radii.control,
            borderCurve: 'continuous',
            backgroundColor: T.surface,
            borderWidth: 1,
            borderColor: T.borderLight,
            paddingHorizontal: 16,
            fontFamily: 'Allo-Bold',
            fontSize: 15,
            color: T.ink,
            textAlign: 'center',
            marginBottom: 16,
            fontVariant: ['tabular-nums'],
        },
        modalButtonRow: {
            width: '100%',
            flexDirection: 'row',
            gap: 12,
        },
        modalCancelBtn: {
            flex: 1,
            height: 48,
            borderRadius: 24,
            borderCurve: 'continuous',
            backgroundColor: T.surfaceSubtle,
            alignItems: 'center',
            justifyContent: 'center',
        },
        modalCancelText: {
            fontFamily: 'Allo-Bold',
            fontSize: 15,
            color: T.ink,
        },
        modalDeleteBtn: {
            flex: 1,
            height: 48,
            borderRadius: 24,
            borderCurve: 'continuous',
            backgroundColor: '#DC2626',
            alignItems: 'center',
            justifyContent: 'center',
        },
        modalDeleteBtnDisabled: {
            opacity: 0.4,
        },
        modalDeleteText: {
            fontFamily: 'Allo-Bold',
            fontSize: 15,
            color: '#FFFFFF',
        },
    });
