import React from 'react';
import { View, ActivityIndicator, Text, Platform } from 'react-native';
import RevenueCatUI from 'react-native-purchases-ui';
import type { PaywallSkippedReason } from 'expo-superwall';
import {
  initializeRevenueCat,
  identifyUser as rcIdentify,
  isUnlimitedMember as rcIsUnlimitedMember,
  restorePurchases as rcRestore,
  logoutRevenueCat as rcLogout,
  purchaseProductById
} from './revenuecat';

import Constants, { ExecutionEnvironment } from 'expo-constants';

const SUPERWALL_PLACEHOLDER = 'pk_placeholder';
const SW_IOS_KEY = process.env.EXPO_PUBLIC_SUPERWALL_IOS_KEY || process.env.EXPO_PUBLIC_SUPERWALL_APPLE_KEY || process.env.EXPO_PUBLIC_SUPERWALL_PUBLIC_KEY;
const SW_ANDROID_KEY = process.env.EXPO_PUBLIC_SUPERWALL_ANDROID_KEY || process.env.EXPO_PUBLIC_SUPERWALL_PUBLIC_KEY;
const activeKey = Platform.OS === 'ios' ? SW_IOS_KEY : SW_ANDROID_KEY;

// Completely disable Superwall if running inside Expo Go, because it lacks the required native modules and crashes the navigator.
const isExpoGo = Constants.executionEnvironment === ExecutionEnvironment.StoreClient;
export const isSuperwallEnabled = !isExpoGo && !!activeKey && activeKey !== SUPERWALL_PLACEHOLDER;

// ------------------------------------------------------------------
// Imperative helpers – these use the zustand store directly so they
// can be called from non-React code (e.g. useEffect callbacks).
// The store is only imported when Superwall is actually enabled.
// ------------------------------------------------------------------

let _swStore: any = null;
const getSuperwallStore = async () => {
  if (!isSuperwallEnabled) return null;
  if (_swStore) return _swStore;
  try {
    // Use synchronous require() — Metro/Expo SDK 58 turns dynamic import() into
    // web-style async chunks that throw "global 'location' variable is not defined"
    // in production iOS/Android bundles.
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    const mod = require('expo-superwall');
    _swStore = (mod as any).useSuperwallStore;
    return _swStore;
  } catch (e) {
    console.warn('[Superwall] Failed to load store', e);
    return null;
  }
};

/**
 * Initialize monetization.
 * When Superwall is enabled, initialization happens automatically via
 * <SuperwallProvider> in the component tree. This function only needs
 * to call identify() if a userId is provided.
 * When Superwall is disabled, it falls back to RevenueCat imperative init.
 */
export const initializeMonetization = async (userId?: string) => {
  const validUserId = userId && userId !== 'anon' ? userId : undefined;
  // Always initialize RevenueCat since it processes the actual purchases
  await initializeRevenueCat(validUserId);

  if (isSuperwallEnabled && validUserId) {
    // Don't call identify() here — SuperwallProvider hasn't finished configure() yet.
    // Instead, subscribe to the store and identify once configuration completes.
    const store = await getSuperwallStore();
    if (store) {
      const syncStatus = async (s: any) => {
        try {
          await s.identify(validUserId);
          const isPro = await rcIsUnlimitedMember();
          await s.setSubscriptionStatus({ status: isPro ? 'ACTIVE' : 'INACTIVE' });
        } catch (e) {
          console.warn('[Superwall] identify sync error', e);
        }
      };

      const state = store.getState();
      if (state.isConfigured) {
        // Already configured (e.g. hot reload) — identify immediately
        await syncStatus(state);
      } else {
        // Wait for configuration to complete, then identify
        const unsubscribe = store.subscribe((s: any) => {
          if (s.isConfigured) {
            unsubscribe();
            void syncStatus(s);
          }
        });
      }
    }
  }
};

export const identifyUser = async (userId: string) => {
  if (!userId || userId === 'anon') return;
  // Always ensure RevenueCat is initialized and logged in with the real user ID first
  await initializeRevenueCat(userId);
  await rcIdentify(userId);

  if (isSuperwallEnabled) {
    const store = await getSuperwallStore();
    if (store) {
      try {
        const state = store.getState();
        if (state.isConfigured) {
          await state.identify(userId);
        } else {
          await new Promise<void>((resolve) => {
            const timeout = setTimeout(() => {
              unsubscribe();
              resolve();
            }, 3000);
            const unsubscribe = store.subscribe((s: any) => {
              if (s.isConfigured) {
                clearTimeout(timeout);
                unsubscribe();
                void s.identify(userId).catch(() => {}).finally(resolve);
              }
            });
          });
        }
      } catch (e) {
        console.warn('[Superwall] identify error', e);
      }
    }
  }
};

export const isUnlimitedMember = async (): Promise<boolean> => {
  if (isSuperwallEnabled) {
    const store = await getSuperwallStore();
    if (store) {
      const status = store.getState().subscriptionStatus;
      if (status?.status === 'ACTIVE') return true;
    }
    // Also check RevenueCat as fallback
    return await rcIsUnlimitedMember();
  }
  return await rcIsUnlimitedMember();
};

export const restorePurchases = async (): Promise<boolean> => {
  if (isSuperwallEnabled) {
    const store = await getSuperwallStore();
    if (store) {
      try {
        await store.getState().restorePurchases();
        return true;
      } catch (e) {
        console.warn('[Superwall] restore error', e);
      }
    }
    return await rcRestore();
  }
  return await rcRestore();
};

export const logout = async () => {
  if (isSuperwallEnabled) {
    const store = await getSuperwallStore();
    if (store) {
      try {
        await store.getState().reset();
      } catch (e) {
        // ignore
      }
    }
    await rcLogout();
  } else {
    await rcLogout();
  }
};

// ------------------------------------------------------------------
// Paywall components
// ------------------------------------------------------------------

type PaywallCallback = () => void | Promise<void>;

type SuperwallTriggerProps = {
    placement: string;
    userId?: string;
    params?: Record<string, any>;
    onPurchaseCompleted?: PaywallCallback;
    onRestoreCompleted?: PaywallCallback;
    onDismiss?: PaywallCallback;
    onSkip?: (reason: PaywallSkippedReason) => void;
    onError?: (error: string) => void;
};

type PaywallProps = SuperwallTriggerProps & {
    style?: React.ComponentProps<typeof RevenueCatUI.Paywall>['style'];
};

export const SuperwallTrigger: React.FC<SuperwallTriggerProps> = ({
    placement,
    userId,
    params,
    onPurchaseCompleted,
    onRestoreCompleted,
    onDismiss,
    onSkip,
    onError,
}) => {
    const { usePlacement, useSuperwall } = require('expo-superwall');
    const { isConfigured } = useSuperwall();
    const hasRegisteredPlacement = React.useRef(false);

    const onDismissRef = React.useRef(onDismiss);
    const onPurchaseCompletedRef = React.useRef(onPurchaseCompleted);
    const onRestoreCompletedRef = React.useRef(onRestoreCompleted);
    const onSkipRef = React.useRef(onSkip);
    const onErrorRef = React.useRef(onError);

    React.useEffect(() => {
        onDismissRef.current = onDismiss;
        onPurchaseCompletedRef.current = onPurchaseCompleted;
        onRestoreCompletedRef.current = onRestoreCompleted;
        onSkipRef.current = onSkip;
        onErrorRef.current = onError;
    });

    const { registerPlacement } = usePlacement({
        onDismiss: (info: any, result: any) => {
            if (result && result.type === 'purchased') {
                onPurchaseCompletedRef.current?.();
            } else if (result && result.type === 'restored') {
                onRestoreCompletedRef.current?.();
            } else {
                onDismissRef.current?.();
            }
        },
        onSkip: (reason: PaywallSkippedReason) => {
            console.warn(`[Superwall] Paywall skipped for "${placement}":`, reason);
            if (onSkipRef.current) {
                onSkipRef.current(reason);
            } else {
                onDismissRef.current?.();
            }
        },
        onError: (error: string) => {
            console.warn(`[Superwall] Paywall error for "${placement}":`, error);
            if (onErrorRef.current) {
                onErrorRef.current(error);
            } else {
                onDismissRef.current?.();
            }
        }
    });

    React.useEffect(() => {
        if (!isConfigured || hasRegisteredPlacement.current) return;

        hasRegisteredPlacement.current = true;
        const presentPlacement = async () => {
            if (userId) {
                await identifyUser(userId);
            }
            let isPro: boolean | undefined;
            try {
                isPro = await isUnlimitedMember();
            } catch (error) {
                console.warn('[Superwall] Could not sync subscription status before placement', error);
            }

            if (isPro !== undefined) {
                try {
                    const { useSuperwallStore } = require('expo-superwall');
                    await useSuperwallStore.getState().setSubscriptionStatus({
                        status: isPro ? 'ACTIVE' : 'INACTIVE'
                    });
                } catch (error) {
                    console.warn('[Superwall] Could not update subscription status before placement', error);
                }
            }

            await registerPlacement({
                placement,
                ...(params && Object.keys(params).length > 0 ? { params } : {}),
            });
        };

        void presentPlacement().catch((error) => {
            console.warn(`[Superwall] Could not register placement "${placement}"`, error);
        });
    }, [isConfigured, registerPlacement, placement, params, userId]);

    return (
        <View style={{ flex: 1 }} />
    );
};

export const Paywall: React.FC<PaywallProps> = ({
  style,
  placement = "campaign_trigger",
  userId,
  params,
  onPurchaseCompleted,
  onRestoreCompleted,
  onDismiss,
  onSkip,
  onError,
}) => {

  if (isSuperwallEnabled) {
    return (
        <SuperwallTrigger 
           placement={placement}
           userId={userId}
           params={params}
           onPurchaseCompleted={onPurchaseCompleted} 
           onRestoreCompleted={onRestoreCompleted}
           onDismiss={onDismiss} 
           onSkip={onSkip}
           onError={onError}
        />
    );
  }

  // Fall back to RevenueCat UI paywall.
  return (
    <RevenueCatUI.Paywall
      style={style}
      onPurchaseCompleted={onPurchaseCompleted}
      onRestoreCompleted={onRestoreCompleted}
      onDismiss={onDismiss}
    />
  );
};

// ------------------------------------------------------------------
// SuperwallProviderWrapper – wraps your app tree
// Load provider components synchronously at module scope so the tree
// never remounts (which was causing mViewFlags NullPointerException).
// Safe because isSuperwallEnabled already excludes Expo Go.
// ------------------------------------------------------------------

let _SuperwallProvider: any = null;
let _CustomPurchaseControllerProvider: any = null;

if (isSuperwallEnabled) {
  try {
    const mod = require('expo-superwall');
    _SuperwallProvider = mod.SuperwallProvider || null;
    _CustomPurchaseControllerProvider = mod.CustomPurchaseControllerProvider || null;
  } catch (e) {
    console.warn('[Superwall] Failed to require expo-superwall', e);
  }
}

const PurchaseController: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const controller = React.useMemo(() => ({
    onPurchase: async (params: any) => {
      try {
        const Purchases = require('react-native-purchases').default;
        const { PRODUCT_CATEGORY, PURCHASES_ERROR_CODE } = require('react-native-purchases');

        const products = await Promise.all([
          Purchases.getProducts([params.productId], PRODUCT_CATEGORY.SUBSCRIPTION),
          Purchases.getProducts([params.productId], PRODUCT_CATEGORY.NON_SUBSCRIPTION),
        ]).then((results: any[]) => results.flat());

        const product =
          products.find((p: any) => p.identifier === params.productId) ??
          (Platform.OS === 'android'
            ? products.find((p: any) => p.identifier === `${params.productId}:${params.basePlanId}`)
            : undefined) ??
          products[0];

        if (!product) {
          // Fallback to purchaseProductById helper
          await purchaseProductById(params.productId);
          return { type: 'purchased' as const };
        }

        if (Platform.OS === 'android' && product.subscriptionOptions?.length) {
          const optionId = params.offerId
            ? `${params.basePlanId}:${params.offerId}`
            : params.basePlanId;
          const option = product.subscriptionOptions.find((opt: any) => opt.id === optionId);

          if (!option) {
            return { type: 'failed' as const, error: 'Subscription option not found' };
          }

          await Purchases.purchaseSubscriptionOption(option);
          return { type: 'purchased' as const };
        }

        await Purchases.purchaseStoreProduct(product);
        return { type: 'purchased' as const };
      } catch (e: any) {
        if (e.userCancelled || e.code === '1') {
          return { type: 'cancelled' as const };
        }
        return { type: 'failed' as const, error: e.message || 'Purchase failed' };
      }
    },
    onPurchaseRestore: async () => {
      try {
        await rcRestore();
        return { type: 'restored' as const };
      } catch (e: any) {
        return { type: 'failed' as const, error: e.message || 'Restore failed' };
      }
    }
  }), []);

  if (_CustomPurchaseControllerProvider) {
    return (
      <_CustomPurchaseControllerProvider controller={controller}>
        {children}
      </_CustomPurchaseControllerProvider>
    );
  }
  return <>{children}</>;
};

export const SuperwallProviderWrapper: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  if (!_SuperwallProvider) return <>{children}</>;

  const apiKeys = { ios: SW_IOS_KEY || '', android: SW_ANDROID_KEY || '' };

  return (
    <PurchaseController>
      <_SuperwallProvider
        apiKeys={apiKeys}
        onConfigurationError={(error: Error) => {
          console.warn('[Superwall] Configuration failed', error);
        }}
      >
        {children}
      </_SuperwallProvider>
    </PurchaseController>
  );
};
