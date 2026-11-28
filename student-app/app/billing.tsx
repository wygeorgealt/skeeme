import { useCallback, useMemo, useState } from 'react';
import {
    Alert,
    Linking,
    Platform,
    Pressable,
    RefreshControl,
    ScrollView,
    StyleSheet,
    TouchableOpacity,
    View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';
import { Stack, useRouter } from 'expo-router';
import { useQuery } from '@tanstack/react-query';
import { ArrowLeft, Download } from 'lucide-react-native';
import * as FileSystem from 'expo-file-system/legacy';
import * as Sharing from 'expo-sharing';
import MoneyCoinIcon from '@/assets/icons/streamline-stickies-duo/Money-Coin-2--Streamline-Stickies.svg';
import RefundReceiptIcon from '@/assets/icons/streamline-stickies-duo/Refund-Product-Reciept--Streamline-Stickies.svg';
import { Text } from '@/components/ui/Text';
import {
    useDashboardTheme,
    type DashboardTheme,
} from '@/components/dashboard/dashboardTokens';
import { useAuthStore } from '@/store/authStore';
import { api } from '@/lib/api';
import { isProUser } from '@/lib/plan';
import { haptics } from '@/lib/haptics';

interface Invoice {
    id: number;
    invoice_number: string;
    amount: number;
    currency: string;
    status: string;
    invoice_date: string;
}

export default function BillingHistoryScreen() {
    const T = useDashboardTheme();
    const styles = useMemo(() => createStyles(T), [T]);
    const insets = useSafeAreaInsets();
    const router = useRouter();
    const user = useAuthStore((s) => s.user);
    const isGuest = useAuthStore((s) => s.isGuest);
    const isPro = isProUser(user, isGuest);

    const { data, isLoading, error, refetch } = useQuery({
        queryKey: ['billing-history'],
        queryFn: async () => {
            const response = await api.get('/billing/history');
            return response.data;
        },
    });

    const [refreshing, setRefreshing] = useState(false);

    const onRefresh = useCallback(async () => {
        setRefreshing(true);
        await refetch();
        setRefreshing(false);
    }, [refetch]);

    const handleBack = () => {
        void haptics.selectionAsync();
        if (router.canGoBack()) {
            router.back();
        } else {
            router.replace('/(drawer)/(tabs)/profile' as any);
        }
    };

    const handlePlanAction = () => {
        void haptics.selectionAsync();
        if (isPro) {
            const manageUrl =
                Platform.OS === 'ios'
                    ? 'https://apps.apple.com/account/subscriptions'
                    : 'https://play.google.com/store/account/subscriptions';
            void Linking.openURL(manageUrl).catch(() => {
                Alert.alert('Subscription', 'Manage your subscription in your device store settings.');
            });
            return;
        }
        router.push('/paywall' as any);
    };

    const handleDownload = async (invoiceId: number) => {
        void haptics.selectionAsync();
        try {
            const token = useAuthStore.getState().token;
            const baseUrl = api.defaults.baseURL;
            const url = `${baseUrl}billing/invoices/${invoiceId}/download`;
            const fileUri = `${FileSystem.documentDirectory || ''}invoice_${invoiceId}.pdf`;

            const downloadResult = await FileSystem.downloadAsync(url, fileUri, {
                headers: {
                    Authorization: `Bearer ${token}`,
                    Accept: 'application/pdf',
                },
            });

            if (downloadResult.status === 200) {
                if (await Sharing.isAvailableAsync()) {
                    await Sharing.shareAsync(downloadResult.uri);
                } else {
                    Alert.alert('Downloaded', 'Receipt saved to device.');
                }
            } else {
                Alert.alert('Download failed', 'Could not download this receipt.');
            }
        } catch {
            Alert.alert('Download failed', 'Could not download this receipt.');
        }
    };

    const invoices: Invoice[] = Array.isArray(data?.data) ? data.data : [];
    const topPadding = Math.max(insets.top, 16) + 6;

    return (
        <View style={styles.root}>
            <Stack.Screen options={{ headerShown: false }} />
            <StatusBar style={T.statusBarStyle} />

            {/* Top Bar */}
            <View style={[styles.topBar, { paddingTop: topPadding }]}>
                <TouchableOpacity
                    activeOpacity={0.78}
                    accessibilityRole="button"
                    accessibilityLabel="Back"
                    onPress={handleBack}
                    style={styles.backBtn}
                >
                    <ArrowLeft size={20} color={T.ink} strokeWidth={2.5} />
                </TouchableOpacity>
                <Text style={styles.topTitle}>Billing</Text>
                <View style={styles.topSpacer} />
            </View>

            <ScrollView
                style={styles.scroll}
                contentContainerStyle={[
                    styles.scrollContent,
                    { paddingBottom: Math.max(insets.bottom, 24) + 28 },
                ]}
                refreshControl={
                    <RefreshControl
                        refreshing={refreshing}
                        onRefresh={onRefresh}
                        tintColor={T.primary}
                    />
                }
                showsVerticalScrollIndicator={false}
            >
                {/* Subscription Card */}
                <Text style={styles.sectionLabel}>PLAN</Text>
                <View style={styles.planCard}>
                    <View style={styles.planLeft}>
                        <View style={styles.planIconWrap}>
                            <MoneyCoinIcon width={26} height={26} />
                        </View>
                        <Text style={styles.planTitle}>
                            {isPro ? 'Skeeme Pro' : 'Skeeme Free'}
                        </Text>
                    </View>

                    <Pressable
                        accessibilityRole="button"
                        accessibilityLabel={isPro ? 'Manage subscription' : 'Upgrade to Pro'}
                        onPress={handlePlanAction}
                        style={({ pressed }) => [
                            styles.planActionPill,
                            isPro ? styles.planActionManage : styles.planActionUpgrade,
                            pressed && styles.pressed,
                        ]}
                    >
                        <Text
                            style={[
                                styles.planActionText,
                                isPro
                                    ? styles.planActionTextManage
                                    : styles.planActionTextUpgrade,
                            ]}
                        >
                            {isPro ? 'Manage' : 'Upgrade'}
                        </Text>
                    </Pressable>
                </View>

                {/* Receipts Section */}
                <Text style={styles.sectionLabel}>RECEIPTS</Text>

                {isLoading ? (
                    <View style={styles.skeletonList}>
                        <View style={styles.skeletonCard} />
                        <View style={styles.skeletonCard} />
                    </View>
                ) : error ? (
                    <View style={styles.emptyCard}>
                        <Text style={styles.emptyTitle}>Unable to load receipts</Text>
                        <Pressable
                            accessibilityRole="button"
                            onPress={() => refetch()}
                            style={({ pressed }) => [
                                styles.retryPill,
                                pressed && styles.pressed,
                            ]}
                        >
                            <Text style={styles.retryPillText}>Try Again</Text>
                        </Pressable>
                    </View>
                ) : invoices.length === 0 ? (
                    <View style={styles.emptyCard}>
                        <View style={styles.emptyIconWrap}>
                            <RefundReceiptIcon width={32} height={32} />
                        </View>
                        <Text style={styles.emptyTitle}>No receipts yet</Text>
                    </View>
                ) : (
                    <View style={styles.invoiceList}>
                        {invoices.map((invoice) => {
                            const isPaid = invoice.status?.toLowerCase() === 'paid';
                            const formattedDate = new Date(
                                invoice.invoice_date,
                            ).toLocaleDateString('en-US', {
                                month: 'short',
                                day: 'numeric',
                                year: 'numeric',
                            });
                            return (
                                <View key={invoice.id} style={styles.invoiceCard}>
                                    <View style={styles.invoiceLeft}>
                                        <View style={styles.invoiceTopRow}>
                                            <Text style={styles.invoiceAmount}>
                                                {invoice.currency}{' '}
                                                {Number(invoice.amount).toLocaleString()}
                                            </Text>
                                            <View
                                                style={[
                                                    styles.statusPill,
                                                    isPaid
                                                        ? styles.statusPaid
                                                        : styles.statusNeutral,
                                                ]}
                                            >
                                                <Text
                                                    style={[
                                                        styles.statusText,
                                                        isPaid
                                                            ? styles.statusTextPaid
                                                            : styles.statusTextNeutral,
                                                    ]}
                                                >
                                                    {invoice.status}
                                                </Text>
                                            </View>
                                        </View>
                                        <Text style={styles.invoiceMeta}>
                                            {formattedDate} · #{invoice.invoice_number}
                                        </Text>
                                    </View>

                                    <TouchableOpacity
                                        activeOpacity={0.75}
                                        accessibilityRole="button"
                                        accessibilityLabel={`Download receipt ${invoice.invoice_number}`}
                                        onPress={() => handleDownload(invoice.id)}
                                        style={styles.downloadBtn}
                                    >
                                        <Download
                                            size={18}
                                            color={T.ink}
                                            strokeWidth={2.2}
                                        />
                                    </TouchableOpacity>
                                </View>
                            );
                        })}
                    </View>
                )}
            </ScrollView>
        </View>
    );
}

function createStyles(T: DashboardTheme) {
    return StyleSheet.create({
        root: {
            flex: 1,
            backgroundColor: T.surface,
        },
        topBar: {
            flexDirection: 'row',
            alignItems: 'center',
            justifyContent: 'space-between',
            paddingHorizontal: 20,
            paddingBottom: 14,
        },
        backBtn: {
            width: 42,
            height: 42,
            borderRadius: 21,
            backgroundColor: T.card,
            borderWidth: 1,
            borderColor: T.borderLight,
            alignItems: 'center',
            justifyContent: 'center',
            ...T.cardShadow,
        },
        topTitle: {
            fontFamily: 'Allo-Black',
            fontSize: 19,
            letterSpacing: -0.3,
            color: T.ink,
        },
        topSpacer: {
            width: 42,
        },
        scroll: {
            flex: 1,
        },
        scrollContent: {
            paddingHorizontal: 20,
            paddingTop: 10,
        },
        sectionLabel: {
            fontFamily: 'Allo-Bold',
            fontSize: 12,
            letterSpacing: 0.9,
            color: T.textMuted,
            marginBottom: 10,
            marginLeft: 4,
        },
        planCard: {
            flexDirection: 'row',
            alignItems: 'center',
            justifyContent: 'space-between',
            backgroundColor: T.card,
            borderRadius: T.radii.card,
            borderCurve: 'continuous',
            borderWidth: 1,
            borderColor: T.borderLight,
            paddingHorizontal: 18,
            paddingVertical: 16,
            marginBottom: 28,
            ...T.cardShadow,
        },
        planLeft: {
            flexDirection: 'row',
            alignItems: 'center',
            gap: 12,
            flex: 1,
        },
        planIconWrap: {
            width: 44,
            height: 44,
            borderRadius: 14,
            borderCurve: 'continuous',
            backgroundColor: T.surfaceSubtle,
            alignItems: 'center',
            justifyContent: 'center',
        },
        planTitle: {
            fontFamily: 'Allo-Black',
            fontSize: 19,
            letterSpacing: -0.3,
            color: T.ink,
        },
        planActionPill: {
            paddingHorizontal: 16,
            paddingVertical: 10,
            borderRadius: 999,
        },
        planActionUpgrade: {
            backgroundColor: T.accent,
        },
        planActionManage: {
            backgroundColor: T.surfaceSubtle,
            borderWidth: 1,
            borderColor: T.borderLight,
        },
        planActionText: {
            fontFamily: 'Allo-Bold',
            fontSize: 14,
        },
        planActionTextUpgrade: {
            color: T.accentInk,
        },
        planActionTextManage: {
            color: T.ink,
        },
        pressed: {
            opacity: 0.82,
            transform: [{ scale: 0.97 }],
        },
        skeletonList: {
            gap: 10,
        },
        skeletonCard: {
            height: 76,
            borderRadius: T.radii.card,
            borderCurve: 'continuous',
            backgroundColor: T.card,
            borderWidth: 1,
            borderColor: T.borderLight,
            opacity: 0.65,
        },
        emptyCard: {
            alignItems: 'center',
            justifyContent: 'center',
            backgroundColor: T.card,
            borderRadius: T.radii.card,
            borderCurve: 'continuous',
            borderWidth: 1,
            borderColor: T.borderLight,
            paddingVertical: 44,
            paddingHorizontal: 24,
            gap: 14,
            ...T.cardShadow,
        },
        emptyIconWrap: {
            width: 56,
            height: 56,
            borderRadius: 18,
            borderCurve: 'continuous',
            backgroundColor: T.surfaceSubtle,
            alignItems: 'center',
            justifyContent: 'center',
        },
        emptyTitle: {
            fontFamily: 'Allo-Bold',
            fontSize: 16,
            color: T.ink,
        },
        retryPill: {
            paddingHorizontal: 20,
            paddingVertical: 10,
            borderRadius: 999,
            backgroundColor: T.primary,
        },
        retryPillText: {
            fontFamily: 'Allo-Bold',
            fontSize: 14,
            color: '#FFFFFF',
        },
        invoiceList: {
            gap: 10,
        },
        invoiceCard: {
            flexDirection: 'row',
            alignItems: 'center',
            justifyContent: 'space-between',
            backgroundColor: T.card,
            borderRadius: T.radii.tile,
            borderCurve: 'continuous',
            borderWidth: 1,
            borderColor: T.borderLight,
            paddingHorizontal: 16,
            paddingVertical: 14,
            ...T.cardShadow,
        },
        invoiceLeft: {
            flex: 1,
            gap: 4,
            paddingRight: 12,
        },
        invoiceTopRow: {
            flexDirection: 'row',
            alignItems: 'center',
            gap: 8,
        },
        invoiceAmount: {
            fontFamily: 'Allo-Black',
            fontSize: 16,
            color: T.ink,
            fontVariant: ['tabular-nums'],
        },
        statusPill: {
            paddingHorizontal: 8,
            paddingVertical: 2,
            borderRadius: 999,
        },
        statusPaid: {
            backgroundColor: 'rgba(16, 185, 129, 0.14)',
        },
        statusNeutral: {
            backgroundColor: T.surfaceSubtle,
        },
        statusText: {
            fontFamily: 'Allo-Bold',
            fontSize: 11,
            textTransform: 'capitalize',
        },
        statusTextPaid: {
            color: '#10B981',
        },
        statusTextNeutral: {
            color: T.textMuted,
        },
        invoiceMeta: {
            fontFamily: 'Allo-Medium',
            fontSize: 13,
            color: T.textMuted,
        },
        downloadBtn: {
            width: 40,
            height: 40,
            borderRadius: 20,
            backgroundColor: T.surfaceSubtle,
            borderWidth: 1,
            borderColor: T.borderLight,
            alignItems: 'center',
            justifyContent: 'center',
        },
    });
}
