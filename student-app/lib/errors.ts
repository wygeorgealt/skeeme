/**
 * Shared error classification matching `skeeme-go/internal/apierror`.
 * Every API, SSE stream, storage, and UI error maps to one of these categories
 * so the app always reacts with a consistent, user-friendly UI treatment.
 */

export type ErrorCategory =
    | 'usage_limit'
    | 'cooldown'
    | 'validation'
    | 'generation'
    | 'network'
    | 'service_unavailable'
    | 'authentication'
    | 'storage'
    | 'unexpected';

export interface ClassifiedError {
    category: ErrorCategory;
    code: string;
    message: string;
    feature?: string;
    retryable: boolean;
}

const VALID_CATEGORIES = new Set<ErrorCategory>([
    'usage_limit',
    'cooldown',
    'validation',
    'generation',
    'network',
    'service_unavailable',
    'authentication',
    'storage',
    'unexpected',
]);

export const OFFLINE_ERROR_MESSAGE =
    "You're offline right now. Connect to the internet and try again.";

const TECHNICAL_ERROR_PATTERN =
    /^(request failed with status code \d+|network error|timeout of \d+ms exceeded|axioserror|typeerror|referenceerror|syntaxerror|sql:|pq:|dial tcp|econnrefused|enotfound|econnreset|etimedout|unexpected token|json parse|non_educational|incomplete_response|stream_interrupted|daily_limit_reached|guest_limit_reached|rate_limited|unauthenticated|usage_authorization_failed)/i;

function isValidCategory(value: unknown): value is ErrorCategory {
    return typeof value === 'string' && VALID_CATEGORIES.has(value as ErrorCategory);
}

export function sanitizeUserMessage(raw: unknown, fallback: string): string {
    const text = typeof raw === 'string' ? raw.trim() : '';
    if (
        !text ||
        TECHNICAL_ERROR_PATTERN.test(text) ||
        text.startsWith('{') ||
        text.length > 220
    ) {
        return fallback;
    }
    return text;
}

export function classifyError(
    err: unknown,
    fallback: string,
    options?: {
        defaultCategory?: ErrorCategory;
        isOffline?: boolean;
    },
): ClassifiedError {
    const anyErr = err as any;
    const status: number | undefined = anyErr?.response?.status ?? anyErr?.status;
    const data = anyErr?.response?.data ?? (typeof err === 'object' && err !== null ? anyErr : null);
    const code = String(data?.code || data?.error || anyErr?.code || '').trim();
    const feature = typeof data?.feature === 'string' ? data.feature : undefined;
    const backendCategory = data?.category;

    const looksOffline =
        options?.isOffline === true ||
        (status === undefined &&
            (code === 'ERR_NETWORK' ||
                code === 'ECONNABORTED' ||
                /offline|network|internet|connect|unreachable|timeout|econn|enotfound/i.test(
                    typeof err === 'string' ? err : String(anyErr?.message || ''),
                )));

    if (looksOffline) {
        return {
            category: 'network',
            code: code || 'network_unavailable',
            message: OFFLINE_ERROR_MESSAGE,
            feature,
            retryable: true,
        };
    }

    let category: ErrorCategory = options?.defaultCategory ?? 'unexpected';

    if (isValidCategory(backendCategory)) {
        category = backendCategory;
    } else if (code === 'daily_limit_reached' || code === 'guest_limit_reached') {
        category = 'usage_limit';
    } else if (status === 401 || code === 'unauthenticated') {
        category = 'authentication';
    } else if (status === 429 || code === 'rate_limited') {
        category = 'cooldown';
    } else if (status === 400 || status === 422) {
        category = 'validation';
    } else if (status !== undefined && status >= 500) {
        category = 'service_unavailable';
    } else if (
        code === 'non_educational' ||
        code === 'incomplete_response' ||
        code === 'stream_interrupted'
    ) {
        category = 'generation';
    }

    const rawMessage =
        typeof err === 'string' ? err : data?.message ?? anyErr?.message ?? '';

    const message =
        category === 'service_unavailable'
            ? sanitizeUserMessage(
                  rawMessage,
                  'Our study servers are temporarily busy. Please try again in a moment.',
              )
            : category === 'authentication'
              ? sanitizeUserMessage(
                    rawMessage,
                    'Your session expired. Please sign in again — your saved notes are safe.',
                )
              : sanitizeUserMessage(rawMessage, fallback);

    const retryable =
        category === 'network' ||
        category === 'service_unavailable' ||
        category === 'generation' ||
        category === 'cooldown' ||
        category === 'storage';

    return {
        category,
        code: code || category,
        message,
        feature,
        retryable,
    };
}
