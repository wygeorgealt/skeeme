import React, { useEffect, useMemo, useState } from 'react';
import { Platform, View, StyleSheet, ActivityIndicator } from 'react-native';
import { useAuthStore } from '@/store/authStore';
import { useUpgradeFlowStore } from '@/store/upgradeFlowStore';
import { router, useLocalSearchParams } from 'expo-router';
import { posthog } from '@/lib/posthog';
import { appStorage } from '@/lib/storage';
import { BlurView } from 'expo-blur';
import { isSuperwallEnabled } from '@/lib/monetization';

const LAST_DISCOUNT_OFFER_KEY = 'skeeme_last_discount_offer_at_v1';
const DISCOUNT_COOLDOWN_MS = 7 * 24 * 60 * 60 * 1000; // At most once every 7 days

export default function PaywallScreen() {
    const { user, isGuest, checkAuth } = useAuthStore();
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

    const [showDiscount, setShowDiscount] = useState(false);
    const [fallbackToUpgrade, setFallbackToUpgrade] = useState(false);

    // Dynamic import to avoid errors if Superwall is not installed
    const { Paywall } = require('@/lib/monetization');

    const placement = showDiscount
        ? 'upgrade_discount_trigger'
        : fallbackToUpgrade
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

    useEffect(() => {
        // Never bind a RevenueCat / Superwall purchase to an anonymous guest ID.
        if (isGuest) {
            useUpgradeFlowStore.getState().clearPending();
            router.replace('/(onboarding)/save-study-plan?reason=upgrade' as any);
            return;
        }
        // If already subscribed and coming from onboarding, skip paywall
        if (fromOnboarding && user && user.plan_name !== 'free') {
            router.replace('/(drawer)/(tabs)');
        }
    }, [user, isGuest, fromOnboarding]);

    useEffect(() => {
        if (isGuest) return;
        posthog.capture('paywall_viewed', {
            placement,
            feature: feature ?? 'direct',
        });
    }, [isGuest, placement, feature]);

    if (isGuest) {
        return null;
    }

    const handleNavigation = () => {
        if (fromOnboarding) {
            router.replace('/(drawer)/(tabs)');
        } else if (router.canGoBack()) {
            router.back();
        } else {
            router.replace('/(drawer)/(tabs)');
        }
    };

    const handlePurchaseCompleted = async () => {
        posthog.capture('subscription_purchased', {
            placement,
            feature: feature ?? 'direct',
        });
        useUpgradeFlowStore.getState().markPurchased();
        await checkAuth();
        handleNavigation();
    };

    const handleRestoreCompleted = async () => {
        useUpgradeFlowStore.getState().markPurchased();
        await checkAuth();
        handleNavigation();
    };

    const handleDismiss = async () => {
        // Only consider the yearly discount offer when exiting the full upgrade paywall
        // (never after a contextual feature-gate dismissal) and at most once every 7 days.
        const eligibleForDiscount =
            !showDiscount &&
            !fromOnboarding &&
            placement === 'upgrade_trigger' &&
            Platform.OS === 'ios' &&
            isSuperwallEnabled;

        if (eligibleForDiscount) {
            try {
                const rawLast = await appStorage.getItem(LAST_DISCOUNT_OFFER_KEY);
                const lastShownAt = rawLast ? Number(rawLast) : 0;
                const cooledDown =
                    !Number.isFinite(lastShownAt) ||
                    Date.now() - lastShownAt >= DISCOUNT_COOLDOWN_MS;
                if (cooledDown) {
                    await appStorage.setItem(LAST_DISCOUNT_OFFER_KEY, String(Date.now()));
                    setShowDiscount(true);
                    return;
                }
            } catch {
                // Ignore storage errors and dismiss calmly
            }
        }

        useUpgradeFlowStore.getState().clearPending();
        handleNavigation();
    };

    const handleSkip = (reason: any) => {
        // If a device still holds a cached Superwall config that predates
        // `feature_gate_trigger`, fall back to `upgrade_trigger` instead of silently closing.
        const skipType = typeof reason === 'string' ? reason : reason?.type;
        if (
            placement === 'feature_gate_trigger' &&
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
