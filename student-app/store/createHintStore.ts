import { create } from 'zustand';

interface CreateHintState {
    /** Increments on every request so repeated taps restart the hint. */
    hintKey: number;
    showCreateHint: () => void;
}

/** Signals the tab bar to point at the Create (+) button. */
export const useCreateHintStore = create<CreateHintState>((set) => ({
    hintKey: 0,
    showCreateHint: () => set((state) => ({ hintKey: state.hintKey + 1 })),
}));
