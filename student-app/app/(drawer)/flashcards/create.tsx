import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Alert, StyleSheet, TouchableOpacity, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';
import { router, useLocalSearchParams } from 'expo-router';
import { ArrowLeft } from 'lucide-react-native';
import * as DocumentPicker from 'expo-document-picker';
import {
    FlashcardEditor,
    type FlashcardGeneratePayload,
} from '@/components/flashcards/FlashcardEditor';
import { createDeckFromTopic, createDeckFromExtraction } from '@/lib/flashcardsService';
import { api, getFriendlyErrorMessage } from '@/lib/api';
import { isProUser } from '@/lib/plan';
import { posthog } from '@/lib/posthog';
import { useAuthStore } from '@/store/authStore';
import { useGuestWalkthroughStore } from '@/store/guestWalkthroughStore';
import { Text } from '@/components/ui/Text';
import { useDashboardTheme, type DashboardTheme } from '@/components/dashboard/dashboardTokens';

export default function GenerateFlashcardScreen() {
    const T = useDashboardTheme();
    const styles = useMemo(() => createStyles(T), [T]);
    const insets = useSafeAreaInsets();
    const params = useLocalSearchParams<{ topic?: string; fromNote?: string }>();
    const user = useAuthStore((s) => s.user);
    const isGuest = useAuthStore((s) => s.isGuest);
    const [prefilledTopic, setPrefilledTopic] = useState<string | undefined>(params.topic);
    const [selectedFile, setSelectedFile] = useState<DocumentPicker.DocumentPickerAsset | null>(
        null,
    );
    const [extractionId, setExtractionId] = useState<string | null>(null);
    const [isExtracting, setIsExtracting] = useState(false);

    const noteContentRef = useRef<string | null>(null);
    const noteExtractionIdRef = useRef<string | null>(null);

    useEffect(() => {
        if (params.fromNote !== 'true') return;
        const payload = useGuestWalkthroughStore
            .getState()
            .consumePendingTransform('flashcards');
        if (!payload) return;
        setPrefilledTopic(payload.title?.trim() || 'My Study Note');
        noteContentRef.current = payload.content || null;
        noteExtractionIdRef.current = payload.extractionId || null;
    }, [params.fromNote]);

    const nextRouteRef = useRef<{
        pathname: string;
        params: Record<string, string>;
    } | null>(null);

    const handleGoBack = useCallback(() => {
        if (router.canGoBack()) {
            router.back();
        } else {
            router.replace('/(drawer)/(tabs)' as any);
        }
    }, []);

    const onPickFile = useCallback(async () => {
        try {
            const r = await DocumentPicker.getDocumentAsync({
                type: [
                    'application/pdf',
                    'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
                    'text/plain',
                    'text/markdown',
                ],
            });

            if (!r.canceled && r.assets && r.assets[0]) {
                const asset = r.assets[0];
                if (asset.size && asset.size > 25 * 1024 * 1024) {
                    Alert.alert('File too large', 'Please upload a file smaller than 25MB.');
                    return;
                }

                setSelectedFile(asset);
                setExtractionId(null);
                setIsExtracting(true);

                try {
                    const fd = new FormData();
                    fd.append('file', {
                        uri: asset.uri,
                        name: asset.name || 'document',
                        type: asset.mimeType || 'application/octet-stream',
                    } as any);
                    fd.append('type', 'flashcard');

                    const res = await api.post('files/extract', fd, {
                        headers: { 'Content-Type': 'multipart/form-data' },
                        skipGlobalError: true,
                    } as any);

                    const extId = res.data?.extraction_id;
                    if (extId) {
                        setExtractionId(extId);
                    } else {
                        Alert.alert('Extraction Failed', 'Could not extract text from document.');
                        setSelectedFile(null);
                    }
                } catch (e: any) {
                    if (e?.response?.data?.code !== 'daily_limit_reached') {
                        Alert.alert(
                            'Extraction Failed',
                            getFriendlyErrorMessage(
                                e,
                                'Could not extract text from this document.',
                            ),
                        );
                    }
                    setSelectedFile(null);
                } finally {
                    setIsExtracting(false);
                }
            }
        } catch (e: any) {
            setIsExtracting(false);
            Alert.alert(
                'Upload Error',
                getFriendlyErrorMessage(e, 'Could not select this document. Please try again.'),
            );
        }
    }, []);

    const onClearFile = useCallback(() => {
        setSelectedFile(null);
        setExtractionId(null);
        setIsExtracting(false);
    }, []);

    const onGenerate = useCallback(
        async ({ topic, count, mode }: FlashcardGeneratePayload) => {
            nextRouteRef.current = null;

            if (mode === 'topic') {
                if (!topic || !topic.trim()) {
                    throw new Error('Please enter a study topic first.');
                }
                const cleanTopic = topic.trim();
                const deck = await createDeckFromTopic(cleanTopic, count);
                if (!deck?.id) {
                    throw new Error('Could not create a flashcard deck for this topic.');
                }
                if (noteContentRef.current) {
                    useGuestWalkthroughStore
                        .getState()
                        .setFlashcardNoteContent(String(deck.id), noteContentRef.current);
                    noteContentRef.current = null;
                }
                const nextParams: Record<string, string> = {
                    id: String(deck.id),
                    autoStart: 'true',
                    topic: cleanTopic,
                    card_count: String(count || 15),
                };
                if (noteExtractionIdRef.current) {
                    nextParams.extraction_id = noteExtractionIdRef.current;
                    noteExtractionIdRef.current = null;
                }
                nextRouteRef.current = {
                    pathname: '/(drawer)/flashcards/[id]',
                    params: nextParams,
                };
            } else {
                if (!selectedFile) {
                    throw new Error('Please select a document to build your flashcards.');
                }
                if (isExtracting) {
                    throw new Error('Please wait for document extraction to finish.');
                }
                if (!extractionId) {
                    throw new Error('Could not read document text. Please upload again.');
                }
                const deckTitle =
                    selectedFile?.name?.replace(/\.[^/.]+$/, '') || 'Document Flashcards';
                const deck = await createDeckFromExtraction(extractionId, deckTitle);
                if (!deck?.id) {
                    throw new Error('Could not create a flashcard deck from this document.');
                }
                nextRouteRef.current = {
                    pathname: '/(drawer)/flashcards/[id]',
                    params: {
                        id: String(deck.id),
                        autoStart: 'true',
                        topic: deckTitle,
                        card_count: String(count || 15),
                        extraction_id: extractionId,
                    },
                };
            }
            posthog.capture('flashcards_generated', {
                mode,
                card_count: count || 15,
            });
        },
        [selectedFile, extractionId, isExtracting],
    );

    const handleGenerateSuccess = useCallback(() => {
        if (nextRouteRef.current) {
            router.replace(nextRouteRef.current as any);
        }
    }, []);

    return (
        <View style={[styles.root, { backgroundColor: T.surface }]}>
            <StatusBar style={T.statusBarStyle} />

            {/* Top Header */}
            <View style={[styles.header, { paddingTop: Math.max(insets.top, 16) + 6 }]}>
                <TouchableOpacity
                    activeOpacity={0.78}
                    accessibilityRole="button"
                    accessibilityLabel="Back"
                    onPress={handleGoBack}
                    style={styles.backButton}
                >
                    <ArrowLeft size={20} color={T.ink} strokeWidth={2.5} />
                </TouchableOpacity>
                <Text style={styles.headerTitle}>Create flashcards</Text>
            </View>

            <FlashcardEditor
                onGenerate={onGenerate}
                onGenerateSuccess={handleGenerateSuccess}
                onPickFile={onPickFile}
                selectedFile={selectedFile}
                isExtracting={isExtracting}
                onClearFile={onClearFile}
                initialTopic={prefilledTopic || params.topic}
                maxCount={isProUser(user, isGuest) ? 30 : 10}
            />
        </View>
    );
}

const createStyles = (T: DashboardTheme) =>
    StyleSheet.create({
        root: {
            flex: 1,
        },
        header: {
            flexDirection: 'row',
            alignItems: 'center',
            paddingHorizontal: 20,
            paddingBottom: 14,
            gap: 14,
        },
        backButton: {
            width: 44,
            height: 44,
            borderRadius: 22,
            borderCurve: 'continuous',
            backgroundColor: T.card,
            borderWidth: 1,
            borderColor: T.borderLight,
            alignItems: 'center',
            justifyContent: 'center',
            ...T.cardShadow,
        },
        headerTitle: {
            fontFamily: 'Allo-Bold',
            fontSize: 22,
            lineHeight: 27,
            letterSpacing: -0.4,
            color: T.ink,
        },
    });
