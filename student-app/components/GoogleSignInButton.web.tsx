import { useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, View } from 'react-native';
import Svg, { Path } from 'react-native-svg';
import { Text } from '@/components/ui/Text';
import { getSocialAuthErrorMessage } from '@/lib/socialAuth';
import type { GoogleSignInButtonProps } from './GoogleSignInButton';

function GoogleGLogo({ size = 20 }: { size?: number }) {
    return (
        <Svg width={size} height={size} viewBox="0 0 24 24">
            <Path
                fill="#4285F4"
                d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17z"
            />
            <Path
                fill="#34A853"
                d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.14C3.26 21.3 7.31 24 12 24z"
            />
            <Path
                fill="#FBBC05"
                d="M5.28 14.24c-.24-.72-.38-1.49-.38-2.24s.14-1.52.38-2.24V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.99-3.14z"
            />
            <Path
                fill="#EA4335"
                d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.99 3.14c.95-2.85 3.6-4.96 6.72-4.96z"
            />
        </Svg>
    );
}

interface GoogleTokenResponse {
    access_token?: string;
    error?: string;
    error_description?: string;
}

interface GoogleTokenClient {
    requestAccessToken: (options?: { prompt?: string }) => void;
}

declare global {
    interface Window {
        google?: {
            accounts: {
                oauth2: {
                    initTokenClient: (config: {
                        client_id: string;
                        scope: string;
                        callback: (response: GoogleTokenResponse) => void;
                        error_callback?: (error: { message?: string }) => void;
                    }) => GoogleTokenClient;
                };
            };
        };
    }
}

const GOOGLE_IDENTITY_SCRIPT = 'https://accounts.google.com/gsi/client';

function GoogleWebSignIn({ clientId, ...props }: GoogleSignInButtonProps & { clientId: string }) {
    const [scriptReady, setScriptReady] = useState(
        () => typeof window !== 'undefined' && Boolean(window.google?.accounts.oauth2),
    );
    const [scriptError, setScriptError] = useState(false);

    useEffect(() => {
        if (window.google?.accounts.oauth2) {
            return;
        }

        const existingScript = document.querySelector<HTMLScriptElement>(
            `script[src="${GOOGLE_IDENTITY_SCRIPT}"]`,
        );
        const script = existingScript ?? document.createElement('script');
        const handleLoad = () => {
            if (window.google?.accounts.oauth2) setScriptReady(true);
            else setScriptError(true);
        };
        const handleError = () => setScriptError(true);

        script.addEventListener('load', handleLoad);
        script.addEventListener('error', handleError);
        if (!existingScript) {
            script.src = GOOGLE_IDENTITY_SCRIPT;
            script.async = true;
            script.defer = true;
            document.head.appendChild(script);
        }

        return () => {
            script.removeEventListener('load', handleLoad);
            script.removeEventListener('error', handleError);
        };
    }, []);

    const handlePress = () => {
        if (!scriptReady || !window.google?.accounts.oauth2) return;

        props.onStart();
        try {
            const client = window.google.accounts.oauth2.initTokenClient({
                client_id: clientId,
                scope: 'openid profile email',
                callback: (response) => {
                    if (response.error) {
                        props.onError(response.error_description || 'Google Sign-In failed.');
                    } else if (response.access_token) {
                        void props.onToken(response.access_token)
                            .catch((error: unknown) => {
                                props.onError(getSocialAuthErrorMessage(error, 'Google Sign-In failed.'));
                            })
                            .finally(props.onFinish);
                        return;
                    } else {
                        props.onError('Google did not return an access token.');
                    }
                    props.onFinish();
                },
                error_callback: (error) => {
                    props.onError(error.message || 'Google Sign-In could not be opened.');
                    props.onFinish();
                },
            });
            client.requestAccessToken();
        } catch (error) {
            props.onError(getSocialAuthErrorMessage(error, 'Google Sign-In could not be started.'));
            props.onFinish();
        }
    };

    return (
        <Pressable
            accessibilityRole="button"
            accessibilityState={{
                disabled: props.disabled || !scriptReady || scriptError,
                busy: props.busy,
            }}
            disabled={props.disabled || !scriptReady || scriptError}
            onPress={handlePress}
            style={({ pressed }) => [
                styles.button,
                { backgroundColor: props.backgroundColor, borderColor: props.borderColor },
                pressed && !props.busy ? styles.pressed : null,
                props.disabled || !scriptReady || scriptError ? styles.disabled : null,
            ]}
        >
            {props.busy ? (
                <ActivityIndicator color={props.textColor} />
            ) : (
                <GoogleGLogo size={20} />
            )}
            <Text style={[styles.label, { color: props.textColor }]}>
                {scriptError
                    ? 'Google Sign-In unavailable'
                    : props.busy
                        ? 'Connecting to Google…'
                        : 'Continue with Google'}
            </Text>
            <View style={styles.trailingSpace} />
        </Pressable>
    );
}

export default function GoogleSignInButton(props: GoogleSignInButtonProps) {
    const clientId = process.env.EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID;
    if (clientId) return <GoogleWebSignIn clientId={clientId} {...props} />;

    return (
        <Pressable
            accessibilityRole="button"
            accessibilityState={{ disabled: props.disabled || props.busy, busy: props.busy }}
            disabled={props.disabled || props.busy}
            onPress={() => props.onError('Google Sign-In is not configured for this web build. Continue with email instead.')}
            style={({ pressed }) => [
                styles.button,
                { backgroundColor: props.backgroundColor, borderColor: props.borderColor },
                pressed ? styles.pressed : null,
                props.disabled || props.busy ? styles.disabled : null,
            ]}
        >
            <GoogleGLogo size={20} />
            <Text style={[styles.label, { color: props.textColor }]}>Continue with Google</Text>
            <View style={styles.trailingSpace} />
        </Pressable>
    );
}

const styles = StyleSheet.create({
    button: {
        width: '100%',
        minHeight: 56,
        borderRadius: 16,
        borderWidth: 1,
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'center',
        gap: 12,
        paddingHorizontal: 16,
    },
    label: {
        fontSize: 16,
        fontWeight: '700',
    },
    trailingSpace: {
        width: 18,
    },
    pressed: {
        opacity: 0.72,
        transform: [{ scale: 0.985 }],
    },
    disabled: {
        opacity: 0.55,
    },
});
