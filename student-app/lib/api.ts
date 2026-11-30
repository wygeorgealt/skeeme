import axios from 'axios';
import NetInfo, { NetInfoState } from '@react-native-community/netinfo';
import { useAuthStore } from '../store/authStore';
import {
    classifyError,
    OFFLINE_ERROR_MESSAGE,
    type ClassifiedError,
    type ErrorCategory,
} from './errors';
import { isProUser } from './plan';

export { classifyError, OFFLINE_ERROR_MESSAGE, type ClassifiedError, type ErrorCategory };

const API_URL = process.env.EXPO_PUBLIC_API_URL as string;

export const api = axios.create({
    baseURL: API_URL,
    // A stopped backend should move the app into its graceful offline state soon,
    // rather than leaving a spinner on screen for a full minute.
    timeout: 12000,
    headers: {
        'Content-Type': 'application/json',
        'Accept': 'application/json',
        'Accept-Encoding': 'gzip, deflate, br',
        'Cache-Control': 'no-cache, no-store, must-revalidate',
        'Pragma': 'no-cache',
        'Expires': '0',
    },
});

// Retry configuration: exponential backoff with jitter for transient mobile packet loss
const MAX_RETRIES = 2;
const RETRY_BASE_DELAY_MS = 1200;

// P0: Cache network state with a listener instead of fetching per-request.
// NetInfo.fetch() is a native bridge call (~100-300ms). Calling it on every API
// request blocks the JS thread and compounds during streaming bursts.
//
// Apple TN3151 ("Choosing the right networking API"): never pre-flight block
// requests on `isInternetReachable === false`. On iOS and fluctuating cellular/
// Wi-Fi links, `isInternetReachable` frequently reports false negatives even
// while HTTPS requests succeed. Only treat `isConnected === false` (radio off /
// Airplane Mode) as hard offline, and let real HTTP requests be the source of truth.
let cachedNetInfo: NetInfoState | null = null;
let lastSuccessfulResponseAt = 0;
let serviceFailureNotified = false;
let lastDismissedAt = 0;

export function resetServiceFailureNotification() {
    serviceFailureNotified = false;
    lastDismissedAt = Date.now();
}

export function isCurrentlyOffline(): boolean {
    if (Date.now() - lastSuccessfulResponseAt < 10_000) {
        return false;
    }
    if (cachedNetInfo && cachedNetInfo.isConnected === false) {
        return true;
    }
    return useAuthStore.getState().connectionState === 'offline';
}

export async function checkIsOffline(): Promise<boolean> {
    if (Date.now() - lastSuccessfulResponseAt < 10_000) {
        return false;
    }
    try {
        const state = await NetInfo.fetch();
        handleNetInfoChange(state);
        // Apple TN3151: only block when the OS radio is genuinely disconnected
        // (e.g. Airplane Mode). Never pre-flight block on `isInternetReachable === false`.
        return state.isConnected === false;
    } catch {
        return isCurrentlyOffline();
    }
}

export function isNetworkUnavailableError(err: unknown): boolean {
    if (isCurrentlyOffline()) return true;
    if (!err) return false;
    if (typeof err === 'string') {
        return /offline|network|internet|connect|unreachable|timeout|econn|enotfound/i.test(
            err,
        );
    }
    if (typeof err === 'object') {
        const anyErr = err as { response?: unknown; message?: string; code?: string };
        if (anyErr.response === undefined && (anyErr.message || anyErr.code)) {
            if (
                anyErr.code === 'ERR_NETWORK' ||
                anyErr.code === 'ECONNABORTED' ||
                /network|internet|offline|connect|timeout|econn/i.test(
                    String(anyErr.message || ''),
                )
            ) {
                return true;
            }
        }
    }
    return false;
}

export function getFriendlyErrorMessage(err: unknown, fallback: string): string {
    return classifyError(err, fallback, { isOffline: isCurrentlyOffline() }).message;
}

function handleNetInfoChange(state: NetInfoState) {
    cachedNetInfo = state;
    // Only mark hard offline when the OS radio itself has no connection.
    // `isInternetReachable === false` produces false negatives on iOS & fluctuating Wi-Fi/LTE.
    const isHardOffline = state.isConnected === false;
    const store = useAuthStore.getState();

    if (isHardOffline) {
        if (store.connectionState !== 'offline') {
            store.setConnectionState('offline');
        }
        store.setGlobalError(null);
    } else if (state.isConnected === true) {
        serviceFailureNotified = false;
        if (store.connectionState === 'offline') {
            store.setConnectionState('online');
            store.setGlobalError(null);
        }
    }
}

NetInfo.fetch().then(handleNetInfoChange).catch(() => undefined);
NetInfo.addEventListener(handleNetInfoChange);

function notifyServiceFailure(message: string) {
    // Prevent concurrent failing requests from re-opening the modal after dismissal.
    if (serviceFailureNotified || Date.now() - lastDismissedAt < 1500) return;
    serviceFailureNotified = true;
    useAuthStore.getState().setGlobalError(message);
}

// Single request interceptor: attach auth token and network metadata
api.interceptors.request.use(
    (config) => {
        // Attach network quality headers using cached state (zero bridge overhead)
        if (cachedNetInfo) {
            config.headers['X-Network-Type'] = cachedNetInfo.type;
            if (cachedNetInfo.type === 'cellular') {
                config.headers['X-Network-Generation'] = (cachedNetInfo.details as any)?.cellularGeneration || 'unknown';
            }
        }

        (config as any).metadata = { startTime: Date.now() };
        if (__DEV__) {
            const fullUrl = `${config.baseURL || ''}${config.url || ''}`;
            console.log(`[API] 🚀 ${config.method?.toUpperCase()} ${fullUrl}`);
        }
        const token = useAuthStore.getState().token;
        if (token) {
            config.headers.Authorization = `Bearer ${token}`;
        }
        return config;
    },
    (error) => Promise.reject(error)
);

// Response interceptor: handle 401 and Retries
api.interceptors.response.use(
    (response) => {
        // A successful response is the authoritative signal that the network is reachable.
        lastSuccessfulResponseAt = Date.now();
        serviceFailureNotified = false;
        useAuthStore.getState().setConnectionState('online');
        if (__DEV__) {
            const duration = (response.config as any)?.metadata?.startTime
                ? ` (${Date.now() - (response.config as any).metadata.startTime}ms)`
                : '';
            console.log(`[API] ✅ ${response.status} ${response.config.method?.toUpperCase()} ${response.config.url}${duration}`);
        }
        // Consistent data extraction helper:
        // Returns response.data.data if it exists, otherwise response.data
        return response;
    },
    async (error) => {
        const { config, response } = error;
        const url = config?.url;
        const { user, isGuest, expireSession } = useAuthStore.getState();

        if (response) {
            lastSuccessfulResponseAt = Date.now();
            serviceFailureNotified = false;
        }

        if (__DEV__) {
            const status = response?.status || 'ERR';
            console.warn(`[API] ❌ ${status} ${config?.method?.toUpperCase()} ${url}:`, error?.response?.data?.message || error?.message || error);
        }

        const classified = classifyError(error, 'Something went wrong. Please try again.', {
            isOffline: isCurrentlyOffline(),
        });

        // 1. Handle authentication failure (401) without losing local user data
        if (classified.category === 'authentication') {
            if (user && !url?.includes('logout')) {
                if (__DEV__) console.warn(`[API] 401 Unauthorized on ${url} - expiring session safely`);
                void expireSession();
            }
            return Promise.reject(error);
        }

        // 2. Handle usage limits (Free / Guest only — Pro users have unlimited usage)
        if (classified.category === 'usage_limit') {
            if (classified.code === 'guest_limit_reached' || isGuest) {
                try {
                    // eslint-disable-next-line @typescript-eslint/no-var-requires
                    const { router } = require('expo-router');
                    router.push('/(onboarding)/save-study-plan?reason=limit' as any);
                } catch {}
                return Promise.reject(error);
            }
            if (!isProUser(user, isGuest)) {
                const feature = classified.feature;
                const validFeatures = ['scan', 'quiz', 'flashcard', 'chat', 'summary'];
                useAuthStore.getState().togglePlanLimitModal(
                    true,
                    feature && validFeatures.includes(feature) ? (feature as any) : null,
                );
            }
            return Promise.reject(error);
        }

        // 3. Handle burst rate-limit cooldown
        if (classified.category === 'cooldown') {
            const aiRoutes = ['generate', 'stream', 'flashcards/decks', 'solve'];
            if (aiRoutes.some((r) => url?.includes(r))) {
                useAuthStore.getState().toggleCooldownModal(true);
            }
            return Promise.reject(error);
        }

        // 2. Handle Network Retries (Beginner mistake: no retries)
        config.retryCount = config.retryCount || 0;
        
        const isNetworkError = !response;
        const isIdempotent = config.method === 'get';
        const isTransientConnectDrop =
            isNetworkError &&
            (error?.code === 'ERR_NETWORK' || /network error/i.test(String(error?.message || '')));
        const maxRetriesForRequest = isIdempotent ? MAX_RETRIES : isTransientConnectDrop ? 1 : 0;

        if (
            isNetworkError &&
            maxRetriesForRequest > 0 &&
            config.retryCount < maxRetriesForRequest &&
            !(config as any)?.noRetry &&
            cachedNetInfo?.isConnected !== false
        ) {
            config.retryCount += 1;
            if (__DEV__) {
                console.warn(
                    `[API] Network error on ${url}. Retrying (${config.retryCount}/${MAX_RETRIES})...`,
                );
            }

            // Exponential backoff + jitter (e.g. ~1.2s, ~2.6s)
            const jitter = Math.floor(Math.random() * 350);
            const delay = RETRY_BASE_DELAY_MS * Math.pow(2, config.retryCount - 1) + jitter;
            await new Promise((resolve) => setTimeout(resolve, delay));
            return api(config);
        }

        // Expected service outages are already represented by the single global
        // offline/unavailable UI. Do not turn them into red development errors.
        if (__DEV__ && response?.status && response.status < 500 && response.status !== 404) {
            const errorMsg = response?.data?.message || error.message;
            const errorCode = error.code;
            console.error(`[API] ❌ ${errorMsg} (Code: ${errorCode}) on ${url}`, {
                status: response?.status,
                headers: response?.headers,
                config: {
                    method: config?.method,
                    headers: config?.headers,
                }
            });
        }

        // Silently transition to offline / serverDown mode instead of interrupting
        // browsing with a global modal popup. Generation screens surface the red
        // sad mascot inline when the user explicitly triggers an AI action.
        if (response?.status && response.status >= 500 && !(config as any)?.skipGlobalError) {
            useAuthStore.getState().setConnectionState('serverDown');
            useAuthStore.getState().setGlobalError(null);
        } else if (isNetworkError) {
            const store = useAuthStore.getState();
            const radioDisconnected = cachedNetInfo?.isConnected === false;
            // Only mark hard 'offline' when the OS radio reports no link; if Wi-Fi/cellular
            // is connected but packets timed out (e.g. hotspot handoff), mark 'serverDown'
            // so the recovery probe keeps checking and brings the app back online automatically.
            store.setConnectionState(radioDisconnected ? 'offline' : 'serverDown');
            store.setGlobalError(null);
        }

        // Sanitize raw errors before they reach local Alert.alert() catches
        if (error.response) {
            const status = error.response.status;
            // Ensure data object exists so we can safely set .message
            if (!error.response.data || typeof error.response.data !== 'object') {
                error.response.data = {};
            }
            
            if (status >= 500) {
                error.response.data.message = 'Skeeme is currently down for maintenance. Please try again later.';
            } else if (status === 404) {
                error.response.data.message = 'That content is unavailable right now. Please refresh and try again.';
            } else if (status === 403) {
                error.response.data.message = 'You do not have permission to perform this action.';
            } else if (status === 421) {
                error.response.data.message = 'Service temporarily unavailable. Please try again.';
            } else if (status === 304) {
                error.response.data.message = 'No changes were made.';
            }
        } else if (isNetworkError) {
            // Provide a safe fallback for network timeouts so local catches read it cleanly
            error.response = { data: { message: 'Network connection lost. Please check your internet.' } } as any;
        }
        
        return Promise.reject(error);
    }
);

/**
 * Enhanced API wrappers to address "Return inconsistent response shapes"
 */
export const apiStandard = {
    get: async <T = any>(url: string, config?: any): Promise<T> => {
        const res = await api.get(url, config);
        return res.data.data !== undefined ? res.data.data : res.data;
    },
    post: async <T = any>(url: string, data?: any, config?: any): Promise<T> => {
        const res = await api.post(url, data, config);
        return res.data.data !== undefined ? res.data.data : res.data;
    },
    put: async <T = any>(url: string, data?: any, config?: any): Promise<T> => {
        const res = await api.put(url, data, config);
        return res.data.data !== undefined ? res.data.data : res.data;
    },
    delete: async <T = any>(url: string, config?: any): Promise<T> => {
        const res = await api.delete(url, config);
        return res.data.data !== undefined ? res.data.data : res.data;
    }
};
