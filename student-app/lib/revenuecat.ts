import { Platform } from 'react-native';
import Purchases, { LOG_LEVEL, PurchasesEntitlementInfo } from 'react-native-purchases';
import { isRunningInExpoGo } from 'expo';

// Init guards to avoid duplicate configuration/races
let _rcInitPromise: Promise<void> | null = null;
let _rcInitialized = false;
let _rcLoggedInUserId: string | null = null;

// Read keys directly from environment; do NOT provide a silent placeholder fallback.
const APPLE_KEY = process.env.EXPO_PUBLIC_REVENUECAT_APPLE_KEY;
const ANDROID_KEY = process.env.EXPO_PUBLIC_REVENUECAT_ANDROID_KEY;

/**
 * Initialize RevenueCat SDK
 */
export const initializeRevenueCat = async (userId?: string) => {
  let apiKey = Platform.OS === 'ios' ? APPLE_KEY : ANDROID_KEY;
  
  // DEV HACK: If you're testing on iOS but only have an Android key (or vice versa),
  // use the available key to initialize the SDK so the app doesn't crash.
  // Note: Actual purchases won't work across platforms, but the UI will load!
  if (!apiKey && __DEV__) {
      apiKey = APPLE_KEY || ANDROID_KEY;
  }

  if (isRunningInExpoGo() && apiKey && !apiKey.startsWith('test_')) {
    if (__DEV__) {
      console.log('[RevenueCat] Running in Expo Go with a production store key. Native billing is disabled in Expo Go. Use a development build (npx expo run:android) or a Test Store key to test purchases.');
    }
    return;
  }

  if (!apiKey) {
    const envName = Platform.OS === 'ios' ? 'EXPO_PUBLIC_REVENUECAT_APPLE_KEY' : 'EXPO_PUBLIC_REVENUECAT_ANDROID_KEY';
    const msg = `[RevenueCat] Missing API key (${envName}) for platform '${Platform.OS}'. Purchases will be unavailable.`;

    // In dev, log a warning but do NOT throw — allows the app to run on the other platform
    // (e.g. testing on Android without an Apple key configured, or vice versa).
    console.warn(msg);
    return;
  }

  // If we've already finished initialization in this session, just log in userId if provided
  if (_rcInitialized) {
    if (userId) {
      if (_rcLoggedInUserId !== userId) { try { await Purchases.logIn(userId); _rcLoggedInUserId = userId; } catch { /* a concurrent identify is safe to ignore */ } }
    }
    return;
  }

  // If another call is already initializing, await it instead of starting another configure
  if (_rcInitPromise) {
    await _rcInitPromise;
    if (userId) {
      if (_rcLoggedInUserId !== userId) { try { await Purchases.logIn(userId); _rcLoggedInUserId = userId; } catch { /* a concurrent identify is safe to ignore */ } }
    }
    return;
  }

  _rcInitPromise = (async () => {
    try {
      const already = await Purchases.isConfigured();
      if (already) {
        if (userId) {
          if (_rcLoggedInUserId !== userId) { try { await Purchases.logIn(userId); _rcLoggedInUserId = userId; } catch { /* a concurrent identify is safe to ignore */ } }
        }
        _rcInitialized = true;
        return;
      }

      await Purchases.configure(userId ? { apiKey, appUserID: userId } : { apiKey });
      if (userId) _rcLoggedInUserId = userId;
      if (__DEV__) { await Purchases.setLogLevel(LOG_LEVEL.WARN); }
      _rcInitialized = true;
    } catch (e: any) {
      if (__DEV__) {
        if (e?.message?.includes('The native store is not available when running inside Expo Go')) {
          console.warn('[RevenueCat] Native store is unavailable in Expo Go. Purchases will be simulated or disabled. Use a development build to test native purchases.');
        } else {
          console.warn('[RevenueCat] initializeRevenueCat error', e);
        }
      }
    }
  })();

  try {
    await _rcInitPromise;
  } finally {
    _rcInitPromise = null;
  }
};

/**
 * Identify user to RevenueCat upon login
 */
export const identifyUser = async (userId: string) => {
  if (!_rcInitialized || _rcLoggedInUserId === userId) return;
  try {
    await Purchases.logIn(userId);
    _rcLoggedInUserId = userId;
  } catch (e) {
    // RevenueCat can reject duplicate identify calls during hydration.
  }
};

/**
 * Check if user has active "pro" entitlement (covers both Pro and Max plans)
 */
export const isUnlimitedMember = async (): Promise<boolean> => {
  if (!_rcInitialized) return false;
  try {
    const customerInfo = await Purchases.getCustomerInfo();
    return typeof customerInfo.entitlements.active['pro'] !== 'undefined';
  } catch (e) {
    return false;
  }
};

/**
 * Restore previously purchased items
 */
export const restorePurchases = async (): Promise<boolean> => {
  if (!_rcInitialized) return false;
  try {
    const customerInfo = await Purchases.restorePurchases();
    return typeof customerInfo.entitlements.active['pro'] !== 'undefined';
  } catch (e) {
    return false;
  }
};

/**
 * Logout from RevenueCat
 */
export const logoutRevenueCat = async () => {
  if (!_rcInitialized) return;
  try {
    await Purchases.logOut();
  } catch (e) {}
};

/**
 * Purchase a product by its ID
 */
export const purchaseProductById = async (productId: string) => {
  try {
    const products = await Purchases.getProducts([productId]);
    if (!products.length) {
      throw new Error(`Product with ID ${productId} not found.`);
    }
    const { customerInfo } = await Purchases.purchaseStoreProduct(products[0]);
    return typeof customerInfo.entitlements.active['pro'] !== 'undefined';
  } catch (e: any) {
    if (e.userCancelled) {
      throw { userCancelled: true };
    }
    throw e;
  }
};
