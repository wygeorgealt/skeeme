/**
 * Centralized AI Streaming Service
 * 
 * Replaces the messy EventSource/SSE logic scattered across scan.tsx, generate.tsx,
 * and flashcards/[id].tsx with a clean service that calls the Node.js microservice.
 * 
 * The Node.js microservice uses the Vercel AI SDK to stream text back.
 * This client reads that stream using a simple fetch + ReadableStream approach.
 */

import { useAuthStore } from '@/store/authStore';
import { generateUUID } from '@/lib/utils';
import { classifyError, type ErrorCategory } from '@/lib/errors';
import { isProUser } from '@/lib/plan';
import EventSource from 'react-native-sse';

function getAIServiceBaseUrl(): string {
    const aiUrl = process.env.EXPO_PUBLIC_AI_SERVICE_URL;
    if (aiUrl && !aiUrl.includes('run.app')) {
        return aiUrl.replace(/\/+$/, '');
    }
    const apiUrl = process.env.EXPO_PUBLIC_API_URL;
    if (apiUrl) {
        try {
            const parsed = new URL(apiUrl);
            return parsed.origin;
        } catch (_) {
            return apiUrl.replace(/\/api\/.*$/, '').replace(/\/+$/, '');
        }
    }
    return 'http://10.0.2.2:8080';
}

const AI_SERVICE_URL = getAIServiceBaseUrl();

export interface StreamCallbacks {
    onToken?: (token: string) => void;
    onComplete?: (fullText: string) => void;
    onError?: (error: string, isDailyLimitReached?: boolean, category?: ErrorCategory) => void;
    onStatus?: (message: string) => void;
    onDailyActivity?: (activity: unknown) => void;
}

/**
 * Generic streaming fetch from the Go AI backend.
 * Returns an abort function to cancel the stream.
 */
export function streamFromAI(
    endpoint: string,
    body: Record<string, any>,
    callbacks: StreamCallbacks
): () => void {
    const token = useAuthStore.getState().token;
    const idempotencyKey = generateUUID();
    let isConnecting = true;
    callbacks.onStatus?.('Connecting...');

    if (__DEV__) {
        console.log(`[AI Stream] ⚡ Connecting to ${AI_SERVICE_URL}${endpoint}`);
    }

    const es = new EventSource(`${AI_SERVICE_URL}${endpoint}`, {
        headers: {
            'Authorization': `Bearer ${token}`,
            'Content-Type': 'application/json',
            'Idempotency-Key': idempotencyKey,
        },
        method: 'POST',
        body: JSON.stringify(body),
        pollingInterval: 0,
    } as any);

    let fullText = '';
    let isDailyLimitReached = false;

    const listener = (event: any) => {
        if (event.type === 'open') {
            isConnecting = false;
            callbacks.onStatus?.('Generating...');
        } else if (event.type === 'message') {
            if (event.data === '[DONE]') {
                es.close();
                if (__DEV__) {
                    console.log(`[AI Stream] ✅ Stream complete from ${endpoint} (${fullText.length} chars)`);
                }
                callbacks.onComplete?.(fullText);
                return;
            }

            try {
                const parsed = JSON.parse(event.data || '{}');
                if (parsed.text) {
                    fullText += parsed.text;
                    callbacks.onToken?.(parsed.text);
                }
            } catch (e) {
                console.error('Failed to parse SSE data', e);
            }
        } else if (event.type === 'daily_activity') {
            try {
                callbacks.onDailyActivity?.(JSON.parse(event.data || '{}'));
            } catch (e) {
                if (__DEV__) console.warn('Could not parse daily activity update.', e);
            }
        } else if (event.type === 'error') {
            es.close();

            let errorData: any = null;
            const rawCandidates = [event.data, event.message];
            for (const candidate of rawCandidates) {
                if (typeof candidate !== 'string' || !candidate.trim()) continue;
                try {
                    errorData = JSON.parse(candidate);
                    break;
                } catch (_) {
                    const match = candidate.match(/\{[\s\S]*\}/);
                    if (match) {
                        try {
                            errorData = JSON.parse(match[0]);
                            break;
                        } catch (_) {}
                    }
                }
            }

            const classified = classifyError(
                errorData
                    ? { ...errorData, status: event.xhrStatus }
                    : { status: event.xhrStatus, message: event.message },
                'Something went wrong while generating. Please try again.',
                { defaultCategory: 'generation' },
            );

            if (classified.category === 'authentication') {
                const { user, expireSession } = useAuthStore.getState();
                if (user) void expireSession();
                callbacks.onError?.(classified.message, false, 'authentication');
                return;
            }

            if (classified.category === 'cooldown') {
                useAuthStore.getState().toggleCooldownModal(true);
                callbacks.onError?.(classified.message, true, 'cooldown');
                return;
            }

            if (errorData?.code === 'guest_limit_reached' || errorData?.error === 'guest_limit_reached') {
                isDailyLimitReached = true;
                try {
                    // eslint-disable-next-line @typescript-eslint/no-var-requires
                    const { router } = require('expo-router');
                    router.push('/(onboarding)/save-study-plan?reason=limit' as any);
                } catch {}
                callbacks.onError?.(
                    errorData?.message || 'Create a free account to save your progress and keep generating.',
                    true,
                    'usage_limit',
                );
                return;
            }

            if (
                classified.category === 'usage_limit' ||
                errorData?.code === 'daily_limit_reached' ||
                errorData?.error === 'daily_limit_reached'
            ) {
                const { user, isGuest } = useAuthStore.getState();
                if (!isProUser(user, isGuest)) {
                    isDailyLimitReached = true;
                    const endpointFeature: Record<string, 'scan' | 'quiz' | 'flashcard' | 'chat' | 'summary'> = {
                        '/api/scan/solve': 'scan',
                        '/api/scan/chat': 'chat',
                        '/api/quizzes/generate': 'quiz',
                        '/api/flashcards/generate': 'flashcard',
                        '/api/summaries/generate': 'summary',
                    };
                    const responseFeature = errorData?.feature;
                    const validFeatures = ['scan', 'quiz', 'flashcard', 'chat', 'summary'];
                    const feature = validFeatures.includes(responseFeature)
                        ? responseFeature
                        : endpointFeature[endpoint];
                    useAuthStore.getState().togglePlanLimitModal(true, feature);
                }
            }

            const rawErrorCode = typeof errorData?.error === 'string' ? errorData.error : '';
            const friendlyMsg =
                rawErrorCode === 'non_educational'
                    ? 'non_educational'
                    : rawErrorCode === 'incomplete_response'
                      ? 'incomplete_response'
                      : classified.message;

            // If the server explicitly emitted an error event (e.g. incomplete_response or stream_interrupted),
            // or if no text was received, report a clean user-facing error (never raw JSON).
            if (errorData?.error || fullText.length === 0 || isDailyLimitReached) {
                if (__DEV__) {
                    console.warn(`[AI Stream] ❌ Stream error on ${endpoint}:`, event.data || event.message || rawErrorCode);
                }
                callbacks.onError?.(friendlyMsg, isDailyLimitReached, classified.category);
            } else {
                // If we have full text and connection simply closed without error event
                callbacks.onComplete?.(fullText);
            }
        }
    };

    es.addEventListener('open', listener);
    es.addEventListener('message', listener);
    es.addEventListener('error', listener);

    return () => {
        (es as any).removeAllEventListeners?.();
        es.close();
    };
}

// ── Convenience wrappers ──────────────────────────────────────────────────

/**
 * Stream a scan/solve request.
 */
export function streamScanSolve(
    imageBase64: string,
    provider: 'deepseek' | 'anthropic',
    callbacks: StreamCallbacks
): () => void {
    return streamFromAI('/api/scan/solve', { image: imageBase64, provider }, callbacks);
}

/**
 * Stream a quiz generation request.
 */
export function streamQuizGenerate(
    params: {
        topic: string;
        question_count: number;
        difficulty: string;
        question_types: string[];
        extraction_id?: string | null;
        content?: string | null;
    },
    callbacks: StreamCallbacks
): () => void {
    return streamFromAI('/api/quizzes/generate', params, callbacks);
}

/**
 * Stream a flashcard generation request.
 */
export function streamFlashcardGenerate(
    params: {
        topic: string;
        card_count: number;
        difficulty: string;
        deck_id: string;
        extraction_id?: string | null;
        content?: string | null;
    },
    callbacks: StreamCallbacks
): () => void {
    return streamFromAI('/api/flashcards/generate', params, callbacks);
}

/**
 * Stream a study-summary generation request (notes + mind map JSON).
 */
export function streamSummaryGenerate(
    params: {
        topic: string;
        extraction_id?: string | null;
        content?: string | null;
    },
    callbacks: StreamCallbacks
): () => void {
    return streamFromAI('/api/summaries/generate', params, callbacks);
}

/**
 * Stream a follow-up chat request for a scan.
 */
export function streamScanFollowUpChat(
    params: {
        messages: { role: string; content: string }[];
        context: string;
        provider?: 'deepseek' | 'anthropic';
    },
    callbacks: StreamCallbacks
): () => void {
    return streamFromAI('/api/scan/chat', params, callbacks);
}
