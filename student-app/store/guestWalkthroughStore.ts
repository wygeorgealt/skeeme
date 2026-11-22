import { create } from 'zustand';
import { appStorage } from '@/lib/storage';

export type GuestWalkthroughStep =
    | 'inactive'
    | 'tap_plus'
    | 'tap_notes'
    | 'write_note'
    | 'save_note'
    | 'pick_transform'
    | 'trial_active'
    | 'trial_used'
    | 'done';

export interface PendingNoteTransform {
    noteId: string;
    title: string;
    content: string;
    extractionId?: string;
    docName?: string;
    target: 'summary' | 'quiz' | 'flashcards';
    createdAt: number;
}

const WALKTHROUGH_STORAGE_KEY = 'skeeme_guest_walkthrough_step_v1';

// TEMPORARY DEV FLAG: while iterating on the guest walkthrough UI, disable
// persistence so reloading the app resets guest walkthrough steps to 'tap_plus'
// and rotates a fresh guest session with a reset trial quota.
// Set to false once walkthrough polish is complete.
export const DEV_RESET_WALKTHROUGH_ON_RELOAD = __DEV__ && true;

interface GuestWalkthroughState {
    step: GuestWalkthroughStep;
    hydrated: boolean;
    pendingTransform: PendingNoteTransform | null;
    flashcardNoteContent: { deckId: string; content: string } | null;
    hydrate: () => Promise<void>;
    startWalkthrough: () => Promise<void>;
    advanceTo: (step: GuestWalkthroughStep) => Promise<void>;
    completeWalkthrough: () => Promise<void>;
    resetWalkthrough: () => Promise<void>;
    setPendingTransform: (payload: PendingNoteTransform | null) => void;
    consumePendingTransform: (
        expectedTarget: PendingNoteTransform['target'],
    ) => PendingNoteTransform | null;
    setFlashcardNoteContent: (deckId: string, content: string) => void;
    consumeFlashcardNoteContent: (deckId: string) => string | null;
}

export const useGuestWalkthroughStore = create<GuestWalkthroughState>((set, get) => ({
    step: 'inactive',
    hydrated: false,
    pendingTransform: null,
    flashcardNoteContent: null,

    hydrate: async () => {
        if (DEV_RESET_WALKTHROUGH_ON_RELOAD) {
            set({ step: 'tap_plus', hydrated: true });
            return;
        }
        try {
            const raw = await appStorage.getItem(WALKTHROUGH_STORAGE_KEY);
            const valid: GuestWalkthroughStep[] = [
                'inactive',
                'tap_plus',
                'tap_notes',
                'write_note',
                'save_note',
                'pick_transform',
                'trial_active',
                'trial_used',
                'done',
            ];
            const parsed =
                raw && valid.includes(raw as GuestWalkthroughStep)
                    ? (raw as GuestWalkthroughStep)
                    : 'inactive';
            set({ step: parsed, hydrated: true });
        } catch {
            set({ hydrated: true });
        }
    },

    startWalkthrough: async () => {
        set({ step: 'tap_plus' });
        if (DEV_RESET_WALKTHROUGH_ON_RELOAD) return;
        try {
            await appStorage.setItem(WALKTHROUGH_STORAGE_KEY, 'tap_plus');
        } catch {
            // Ignore storage write errors
        }
    },

    advanceTo: async (step) => {
        const current = get().step;
        if (current === step) return;
        set({ step });
        if (DEV_RESET_WALKTHROUGH_ON_RELOAD) return;
        try {
            await appStorage.setItem(WALKTHROUGH_STORAGE_KEY, step);
        } catch {
            // Ignore storage write errors
        }
    },

    completeWalkthrough: async () => {
        set({ step: 'done', pendingTransform: null, flashcardNoteContent: null });
        if (DEV_RESET_WALKTHROUGH_ON_RELOAD) return;
        try {
            await appStorage.setItem(WALKTHROUGH_STORAGE_KEY, 'done');
        } catch {
            // Ignore storage write errors
        }
    },

    resetWalkthrough: async () => {
        set({ step: 'inactive', pendingTransform: null, flashcardNoteContent: null });
        try {
            await appStorage.removeItem(WALKTHROUGH_STORAGE_KEY);
        } catch {
            // Ignore storage errors
        }
    },

    setPendingTransform: (payload) => set({ pendingTransform: payload }),

    consumePendingTransform: (expectedTarget) => {
        const current = get().pendingTransform;
        if (!current || current.target !== expectedTarget) return null;
        // Ignore stale transforms older than 10 minutes
        if (Date.now() - current.createdAt > 10 * 60 * 1000) {
            set({ pendingTransform: null });
            return null;
        }
        set({ pendingTransform: null });
        return current;
    },

    setFlashcardNoteContent: (deckId, content) =>
        set({ flashcardNoteContent: content.trim() ? { deckId, content } : null }),

    consumeFlashcardNoteContent: (deckId) => {
        const current = get().flashcardNoteContent;
        if (!current || current.deckId !== deckId) return null;
        set({ flashcardNoteContent: null });
        return current.content;
    },
}));
