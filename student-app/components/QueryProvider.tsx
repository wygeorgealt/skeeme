import {
    focusManager,
    onlineManager,
    QueryClient,
    QueryClientProvider,
} from '@tanstack/react-query';
import NetInfo from '@react-native-community/netinfo';
import { AppState, Platform } from 'react-native';
import type { AxiosError } from 'axios';
import { createElement, useEffect, type ReactNode } from 'react';

onlineManager.setEventListener((setOnline) =>
    NetInfo.addEventListener((state) => {
        // Apple TN3151: never pause React Query on `isInternetReachable === false` false negatives.
        setOnline(state.isConnected !== false);
    }),
);

export const queryClient = new QueryClient({
    defaultOptions: {
        queries: {
            retry: (failureCount, error) => {
                const status = (error as AxiosError).response?.status;
                // Do not retry definitive 4xx/5xx HTTP errors; allow 2 retries on transient network loss.
                return !status && failureCount < 2;
            },
            retryDelay: (attemptIndex) => Math.min(1000 * Math.pow(2, attemptIndex), 8000),
            refetchOnReconnect: 'always',
            refetchOnWindowFocus: true,
            staleTime: 5 * 60 * 1000,
        },
    },
});

export function QueryProvider({ children }: { children: ReactNode }) {
    useEffect(() => {
        if (Platform.OS === 'web') return;
        const sub = AppState.addEventListener('change', (status) => {
            focusManager.setFocused(status === 'active');
        });
        return () => sub.remove();
    }, []);

    return createElement(QueryClientProvider, { client: queryClient }, children);
}
