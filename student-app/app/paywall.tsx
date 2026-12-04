import React, { useEffect, useMemo, useState } from 'react';
import { View, StyleSheet, ActivityIndicator } from 'react-native';
import { useAuthStore } from '@/store/authStore';
import { useUpgradeFlowStore } from '@/store/upgradeFlowStore';
import { router, useLocalSearchParams } from 'expo-router';
import { posthog } from '@/lib/posthog';
import { isProUser } from '@/lib/plan';
import { BlurView } from 'expo-blur';

export default function PaywallScreen() {
    const { user, isGuest, checkAuth, updateUser } = useAuthStore();
    const params = useLocalSearchParams<{
        fromOnboarding?: string;
        placement?: string;
        feature?: string;
        count?: string;
        resetIn?: string;
    }>();
    const fromOnboarding = params.fromOnboarding === 'true';
    const requestedPlacement =
        typeof params.placement === 'string' && params.placement.trim().length > 0
            ? params.placement.trim()
            : undefined;
    const feature =
        typeof params.feature === 'string' && params.feature.trim().length > 0
            ? params.feature.trim()
            : undefined;
    const parsedCount = params.count ? Number(params.count) : undefined;
    const resetIn =
        typeof params.resetIn === 'string' && params.resetIn.trim().length > 0
            ? params.resetIn.trim()
            : undefined;

    const [fallbackToUpgrade, setFallbackToUpgrade] = useState(false);

    // Dynamic import to avoid errors if Superwall is not installed
    const { Paywall } = require('@/lib/monetization');

    const placement = fallbackToUpgrade
        ? 'upgrade_trigger'
        : requestedPlacement
          ? requestedPlacement
          : fromOnboarding
            ? 'onboarding_trigger'
            : 'upgrade_trigger';

    const placementParams = useMemo(() => {
        const next: Record<string, string | number> = {};
        if (feature) next.feature = feature;
        if (parsedCount !== undefined && Number.isFinite(parsedCount) && parsedCount > 0) {
            next.count = parsedCount;
        }
        if (resetIn) next.resetIn = resetIn;
        return next;
    }, [feature, parsedCount, resetIn]);

    const isPro = isProUser(user, isGuest);

    useEffect(() => {
        // Never bind a RevenueCat / Superwall purchase to an anonymous guest ID.
        if (isGuest) {
            useUpgradeFlowStore.getState().clearPending();
            router.replace('/(onboarding)/save-study-plan?reason=upgrade' as any);
            return;
        }
        // Pro users must never see upgrade paywalls.
        if (isPro) {
            useUpgradeFlowStore.getState().clearPending();
            if (router.canGoBack()) {
                router.back();
            } else {
                router.replace('/(drawer)/(tabs)');
            }
        }
    }, [isPro, isGuest]);

    useEffect(() => {
        if (isGuest || isPro) return;
        posthog.capture('paywall_viewed', {
            placement,
            feature: feature ?? 'direct',
        });
    }, [isGuest, isPro, placement, feature]);

    if (isGuest || isPro) {
        return null;
    }

    const handleNavigation = () => {
        if (router.canGoBack()) {
            router.back();
        } else {
            router.replace('/(drawer)/(tabs)');
        }
    };

    const syncEntitlementAndRefresh = async () => {
        try {
            // eslint-disable-next-line @typescript-eslint/no-var-requires
            const { isUnlimitedMember } = require('@/lib/monetization');
            const sdkActive = await isUnlimitedMember();
            if (sdkActive) {
                await updateUser({ plan_name: 'pro', is_premium: true });
            }
        } catch {
            // Fall through to backend sync
        }

        await checkAuth();

        // RevenueCat's webhook to the Go backend is asynchronous (usually 1–4s).
        // Poll /me briefly in the background if the backend hasn't reflected Pro yet.
        setTimeout(() => {
            void useAuthStore.getState().checkAuth();
        }, 2500);
        setTimeout(() => {
            void useAuthStore.getState().checkAuth();
        }, 6000);
    };

    const handlePurchaseCompleted = async () => {
        posthog.capture('subscription_purchased', {
            placement,
            feature: feature ?? 'direct',
        });
        useUpgradeFlowStore.getState().markPurchased();
        await syncEntitlementAndRefresh();
        handleNavigation();
    };

    const handleRestoreCompleted = async () => {
        useUpgradeFlowStore.getState().markPurchased();
        await syncEntitlementAndRefresh();
        handleNavigation();
    };

    const handleDismiss = () => {
        useUpgradeFlowStore.getState().clearPending();
        handleNavigation();
    };

    const handleSkip = (reason: any) => {
        // If a device still holds a cached Superwall config that predates
        // `feature_gate_trigger` or `onboarding_trigger`, fall back to `upgrade_trigger`
        // instead of silently closing.
        const skipType = typeof reason === 'string' ? reason : reason?.type;
        if (
            (placement === 'feature_gate_trigger' || placement === 'onboarding_trigger') &&
            !fallbackToUpgrade &&
            skipType === 'PlacementNotFound'
        ) {
            setFallbackToUpgrade(true);
            return;
        }
        useUpgradeFlowStore.getState().clearPending();
        handleNavigation();
    };

    const handleError = () => {
        useUpgradeFlowStore.getState().clearPending();
        handleNavigation();
    };

    return (
        <View style={s.container}>
            {/* Blurred backdrop with loading spinner while Superwall loads */}
            <BlurView intensity={40} tint="dark" style={StyleSheet.absoluteFill} />
            <ActivityIndicator size="large" color="#ffffff" style={s.loader} />

            {/* Superwall renders its native paywall on top of this */}
            <Paywall
                key={placement}
                placement={placement}
                userId={user?.id ? String(user.id) : undefined}
                params={placementParams}
                style={s.paywall}
                onPurchaseCompleted={handlePurchaseCompleted}
                onRestoreCompleted={handleRestoreCompleted}
                onDismiss={handleDismiss}
                onSkip={handleSkip}
                onError={handleError}
            />
        </View>
    );
}

const s = StyleSheet.create({
    container: {
        flex: 1,
        backgroundColor: 'transparent',
        justifyContent: 'center',
        alignItems: 'center',
    },
    loader: {
        position: 'absolute',
        zIndex: 1,
    },
    paywall: {
        flex: 1,
        width: '100%',
        zIndex: 2,
    },
});
