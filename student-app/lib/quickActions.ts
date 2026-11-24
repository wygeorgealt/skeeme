import { useEffect, useRef } from 'react';
import { Platform } from 'react-native';
import { useRouter } from 'expo-router';
import * as QuickActions from 'expo-quick-actions';
import { useAuthStore } from '@/store/authStore';
import { useGuestWalkthroughStore } from '@/store/guestWalkthroughStore';

const HOME_QUICK_ACTIONS: QuickActions.Action[] = [
    {
        id: 'new_note',
        title: 'New Note',
        icon: Platform.OS === 'ios' ? 'symbol:square.and.pencil' : undefined,
        params: { href: '/(drawer)/notes/new' },
    },
    {
        id: 'create_flashcards',
        title: 'Flashcards',
        icon: Platform.OS === 'ios' ? 'symbol:rectangle.stack' : undefined,
        params: { href: '/(drawer)/flashcards/create' },
    },
    {
        id: 'create_quiz',
        title: 'Quiz',
        icon: Platform.OS === 'ios' ? 'symbol:checkmark.circle' : undefined,
        params: { href: '/(drawer)/generate' },
    },
    {
        id: 'generate_summary',
        title: 'Summary',
        icon: Platform.OS === 'ios' ? 'symbol:doc.text' : undefined,
        params: { href: '/(drawer)/summary' },
    },
];

/**
 * Registers iOS Home Screen Quick Actions / Android App Shortcuts and routes
 * cold-start or warm-resume shortcut taps to the matching Expo Router screen.
 */
export function useQuickActionHandler(isReady: boolean, canAccessWorkspace: boolean) {
    const router = useRouter();
    const handledInitialRef = useRef(false);
    const pendingActionRef = useRef<QuickActions.Action | null>(null);

    useEffect(() => {
        if (Platform.OS === 'web') return;
        QuickActions.setItems(HOME_QUICK_ACTIONS).catch(() => undefined);
    }, []);

    useEffect(() => {
        if (Platform.OS === 'web') return;

        const dispatchAction = (action: QuickActions.Action | null | undefined) => {
            const href = typeof action?.params?.href === 'string' ? action.params.href : null;
            if (!href) return;

            const { isGuest } = useAuthStore.getState();
            const walkthroughStep = useGuestWalkthroughStore.getState().step;
            const isAiCreator = href !== '/(drawer)/notes/new';

            if (isGuest && walkthroughStep === 'trial_used' && isAiCreator) {
                router.push('/(onboarding)/save-study-plan?reason=limit' as any);
                return;
            }

            router.push(href as any);
        };

        if (isReady && canAccessWorkspace) {
            if (!handledInitialRef.current) {
                handledInitialRef.current = true;
                const initial = pendingActionRef.current ?? QuickActions.initial;
                pendingActionRef.current = null;
                if (initial) {
                    setTimeout(() => dispatchAction(initial), 120);
                }
            } else if (pendingActionRef.current) {
                const queued = pendingActionRef.current;
                pendingActionRef.current = null;
                dispatchAction(queued);
            }
        }

        const sub = QuickActions.addListener((action) => {
            if (isReady && canAccessWorkspace) {
                dispatchAction(action);
            } else {
                pendingActionRef.current = action;
            }
        });

        return () => sub.remove();
    }, [isReady, canAccessWorkspace, router]);
}
