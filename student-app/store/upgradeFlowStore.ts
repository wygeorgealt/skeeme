import { create } from 'zustand';

export type PendingUpgradeAction =
    | { type: 'notes_image' }
    | { type: 'notes_doc' }
    | { type: 'quiz_length'; count: number }
    | { type: 'flashcard_length'; count: number }
    | { type: 'daily_retry'; feature: 'quiz' | 'flashcard' | 'summary' };

interface UpgradeFlowState {
    pendingAction: PendingUpgradeAction | null;
    completedAction: PendingUpgradeAction | null;
    pendingPostSignupPaywall: boolean;
    setPendingAction: (action: PendingUpgradeAction | null) => void;
    markPurchased: () => void;
    clearPending: () => void;
    requestPostSignupPaywall: () => void;
    consumePostSignupPaywall: () => boolean;
    consumeCompletedAction: (
        matcher?: (action: PendingUpgradeAction) => boolean,
    ) => PendingUpgradeAction | null;
}

export const useUpgradeFlowStore = create<UpgradeFlowState>((set, get) => ({
    pendingAction: null,
    completedAction: null,
    pendingPostSignupPaywall: false,
    setPendingAction: (action) =>
        set({ pendingAction: action, completedAction: null }),
    markPurchased: () => {
        const pending = get().pendingAction;
        set({ pendingAction: null, completedAction: pending });
    },
    clearPending: () => set({ pendingAction: null }),
    requestPostSignupPaywall: () => set({ pendingPostSignupPaywall: true }),
    consumePostSignupPaywall: () => {
        if (!get().pendingPostSignupPaywall) return false;
        set({ pendingPostSignupPaywall: false });
        return true;
    },
    consumeCompletedAction: (matcher) => {
        const completed = get().completedAction;
        if (!completed) return null;
        if (matcher && !matcher(completed)) return null;
        set({ completedAction: null });
        return completed;
    },
}));

/**
 * Formats remaining time until midnight UTC as a warm, human string (e.g. "6h 20m" or "42m").
 */
export function formatTimeUntilMidnightUtc(now: Date = new Date()): string {
    const nextMidnight = Date.UTC(
        now.getUTCFullYear(),
        now.getUTCMonth(),
        now.getUTCDate() + 1,
        0,
        0,
        0,
    );
    const diffMinutes = Math.max(1, Math.ceil((nextMidnight - now.getTime()) / 60000));
    const hours = Math.floor(diffMinutes / 60);
    const minutes = diffMinutes % 60;
    if (hours <= 0) return `${minutes}m`;
    if (minutes === 0) return `${hours}h`;
    return `${hours}h ${minutes}m`;
}
