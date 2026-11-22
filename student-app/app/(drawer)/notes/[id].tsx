import React, { useCallback, useEffect, useRef, useState, type ComponentType } from 'react';
import {
    ActivityIndicator,
    Alert,
    Image,
    Keyboard,
    KeyboardAvoidingView,
    Modal,
    Platform,
    Pressable,
    ScrollView,
    StyleSheet,
    type TextInput as RNTextInput,
    TouchableOpacity,
    View,
} from 'react-native';
import { BlurView } from 'expo-blur';
import Animated, {
    Easing,
    Extrapolation,
    cancelAnimation,
    interpolate,
    useAnimatedStyle,
    useReducedMotion,
    useSharedValue,
    withDelay,
    withRepeat,
    withSequence,
    withSpring,
    withTiming,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';
import { useLocalSearchParams, useRouter } from 'expo-router';
import * as DocumentPicker from 'expo-document-picker';
import * as ImagePicker from 'expo-image-picker';
import * as Print from 'expo-print';
import * as Sharing from 'expo-sharing';
import * as ExpoHaptics from 'expo-haptics';
import { ArrowLeft, Check, Lock, Share, X } from 'lucide-react-native';
import PictureIcon from '@/assets/icons/streamline-stickies-duo/Picture--Streamline-Stickies.svg';
import CloudDataTransferIcon from '@/assets/icons/streamline-stickies-duo/Cloud-Data-Transfer--Streamline-Stickies.svg';
import LibraryResearchIcon from '@/assets/icons/streamline-stickies-duo/Library-Research--Streamline-Stickies.svg';
import EducationDegreeIcon from '@/assets/icons/streamline-stickies-duo/Education-Degree--Streamline-Stickies.svg';
import DrawerInboxIcon from '@/assets/icons/streamline-stickies-duo/Drawer-Inbox--Streamline-Stickies.svg';
import { DASHBOARD_THEME } from '@/components/dashboard/dashboardTokens';
import { GuestCoachMark } from '@/components/onboarding/GuestCoachMark';
import { Glass } from '@/components/ui/Glass';
import { Text } from '@/components/ui/Text';
import { TextInput } from '@/components/ui/TextInput';
import { useAuthStore } from '@/store/authStore';
import { useGuestWalkthroughStore } from '@/store/guestWalkthroughStore';
import { haptics } from '@/lib/haptics';
import { createDeckFromTopic } from '@/lib/flashcardsService';
import {
    AUTOSAVE_INTERVAL_MS,
    countWords,
    createNoteId,
    extractDocumentTextForNote,
    FREE_NOTE_MAX_DOCS,
    getNoteById,
    persistAttachmentLocally,
    saveNote,
    type NoteDocument,
    type NoteImage,
    type StudyNote,
} from '@/lib/notesService';

function buildCleanNoteTitle(rawTitle: string, docName?: string, body?: string): string {
    const explicit = rawTitle.trim();
    if (explicit) return explicit;
    if (docName?.trim()) {
        return docName.trim().replace(/\.[^/.]+$/, '');
    }
    const firstLine = (body || '')
        .split('\n')
        .map((line) => line.trim())
        .find((line) => line.length > 0);
    if (!firstLine) return 'Study Note';
    if (firstLine.length <= 48) return firstLine;
    const sliced = firstLine.slice(0, 48);
    const lastSpace = sliced.lastIndexOf(' ');
    return (lastSpace > 18 ? sliced.slice(0, lastSpace) : sliced).trim();
}

function escapeHtml(raw: string): string {
    return raw
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
}

function FloatingTransformCircle({
    label,
    icon: CircleIcon,
    delayMs,
    onPress,
}: {
    label: string;
    icon: ComponentType<{ width?: number; height?: number }>;
    delayMs: number;
    onPress: () => void;
}) {
    const reduceMotion = useReducedMotion();
    const bob = useSharedValue(0);

    useEffect(() => {
        cancelAnimation(bob);
        bob.value = 0;
        if (reduceMotion) return;
        bob.value = withDelay(
            delayMs,
            withRepeat(
                withSequence(
                    withTiming(-8, { duration: 760, easing: Easing.inOut(Easing.sin) }),
                    withTiming(0, { duration: 760, easing: Easing.inOut(Easing.sin) }),
                ),
                -1,
                false,
            ),
        );
        return () => cancelAnimation(bob);
    }, [bob, delayMs, reduceMotion]);

    const floatStyle = useAnimatedStyle(() => ({
        transform: [{ translateY: bob.value }],
    }));

    return (
        <Animated.View style={floatStyle}>
            <Pressable
                accessibilityRole="button"
                accessibilityLabel={`Turn note into ${label}`}
                onPress={onPress}
                style={({ pressed }) => [
                    styles.floatingCircleCol,
                    pressed && styles.floatingCirclePressed,
                ]}
            >
                <View style={styles.floatingCircleFace}>
                    <CircleIcon width={34} height={34} />
                </View>
                <Text style={styles.floatingCircleLabel}>{label}</Text>
            </Pressable>
        </Animated.View>
    );
}

function buildNotePdfHtml(note: {
    title: string;
    body: string;
    documents: NoteDocument[];
}): string {
    const title = escapeHtml(note.title.trim() || 'Untitled Note');
    const bodyHtml = escapeHtml(note.body.trim()).replace(/\n/g, '<br/>');
    const docsHtml =
        note.documents.length > 0
            ? `<div class="section">ATTACHED DOCUMENTS</div><ul>${note.documents
                  .map((d) => `<li>${escapeHtml(d.name)}</li>`)
                  .join('')}</ul>`
            : '';

    return `<!DOCTYPE html>
<html>
<head>
<meta charset="utf-8" />
<style>
  body { font-family: -apple-system, BlinkMacSystemFont, "Helvetica Neue", Arial, sans-serif; color: #101B54; padding: 36px 40px; line-height: 1.6; }
  .brand { font-size: 11px; font-weight: 800; letter-spacing: 1.4px; color: #0755B5; text-transform: uppercase; margin-bottom: 8px; }
  h1 { font-size: 28px; font-weight: 900; letter-spacing: -0.5px; margin: 0 0 20px 0; }
  .body { font-size: 15px; color: #101B54; white-space: pre-wrap; }
  .section { font-size: 11px; font-weight: 800; letter-spacing: 1px; color: #8492A6; margin-top: 28px; margin-bottom: 8px; }
  ul { padding-left: 18px; color: #52607A; font-size: 13.5px; }
</style>
</head>
<body>
  <div class="brand">SKEEME NOTE</div>
  <h1>${title}</h1>
  <div class="body">${bodyHtml}</div>
  ${docsHtml}
</body>
</html>`;
}

export default function NoteEditorScreen() {
    const insets = useSafeAreaInsets();
    const router = useRouter();
    const reduceMotion = useReducedMotion();
    const params = useLocalSearchParams<{ id?: string }>();
    const user = useAuthStore((s) => s.user);
    const isGuest = useAuthStore((s) => s.isGuest);
    const walkthroughStep = useGuestWalkthroughStore((s) => s.step);
    const advanceWalkthrough = useGuestWalkthroughStore((s) => s.advanceTo);
    const setPendingTransform = useGuestWalkthroughStore((s) => s.setPendingTransform);

    const isPro =
        user?.plan_name === 'pro' ||
        user?.plan_name === 'max' ||
        user?.is_premium === true;

    const isNewParam = !params.id || params.id === 'new';

    const [noteId, setNoteId] = useState<string>(() =>
        isNewParam ? createNoteId() : String(params.id),
    );
    const [createdAt, setCreatedAt] = useState<string>(() => new Date().toISOString());
    const [title, setTitle] = useState('');
    const [body, setBody] = useState('');
    const [images, setImages] = useState<NoteImage[]>([]);
    const [documents, setDocuments] = useState<NoteDocument[]>([]);
    const [isDirty, setIsDirty] = useState(false);
    const [lastSavedLabel, setLastSavedLabel] = useState<string | null>(null);
    const [isExtractingDocId, setIsExtractingDocId] = useState<string | null>(null);
    const [isExportingPdf, setIsExportingPdf] = useState(false);
    const [previewImageUri, setPreviewImageUri] = useState<string | null>(null);
    const [savePressed, setSavePressed] = useState(false);
    const [saveMorphState, setSaveMorphState] = useState<'idle' | 'saved'>('idle');
    const [loaded, setLoaded] = useState(isNewParam);
    const [startingTransform, setStartingTransform] = useState<
        'summary' | 'quiz' | 'flashcards' | null
    >(null);

    const titleInputRef = useRef<RNTextInput>(null);
    const savedMorphTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

    // Load existing note if editing
    useEffect(() => {
        if (isNewParam || !params.id) {
            setLoaded(true);
            return;
        }
        let active = true;
        getNoteById(String(params.id)).then((existing) => {
            if (!active) return;
            if (existing) {
                setNoteId(existing.id);
                setCreatedAt(existing.createdAt);
                setTitle(existing.title);
                setBody(existing.body);
                setImages(existing.images || []);
                setDocuments(existing.documents || []);
                setIsDirty(false);
            }
            setLoaded(true);
        });
        return () => {
            active = false;
        };
    }, [isNewParam, params.id]);

    // Smooth autofocus on new notes
    useEffect(() => {
        if (!isNewParam || !loaded) return;
        const timer = setTimeout(() => {
            titleInputRef.current?.focus();
        }, 220);
        return () => clearTimeout(timer);
    }, [isNewParam, loaded]);

    const wordCount = countWords(body);
    const hasContent =
        title.trim().length > 0 ||
        body.trim().length > 0 ||
        images.length > 0 ||
        documents.length > 0;

    // Only unlock/show the AI transform dock once text has actually been typed,
    // pasted, or extracted from a document (not while merely selecting a file
    // or answering the "Extract into this note?" prompt).
    const hasTransformableContent =
        !isExtractingDocId &&
        (body.trim().length > 0 || documents.some((d) => Boolean(d.extractionId)));

    // During the progressive sign-up walkthrough, once the guest adds or extracts text,
    // guide them to tap Save first before presenting the 3 spark options.
    useEffect(() => {
        if (isGuest && walkthroughStep === 'write_note' && hasTransformableContent) {
            void advanceWalkthrough('save_note');
        }
    }, [isGuest, walkthroughStep, hasTransformableContent, advanceWalkthrough]);

    // Persist note helper (used by both 5-min autosave and Save capsule)
    const persistCurrentNote = useCallback(
        async (source: 'manual' | 'autosave') => {
            if (!hasContent) return;
            const payload: StudyNote = {
                id: noteId,
                title: title.trim(),
                body,
                images,
                documents,
                createdAt,
                updatedAt: new Date().toISOString(),
            };
            await saveNote(payload);
            setIsDirty(false);
            const timeStr = new Date().toLocaleTimeString([], {
                hour: 'numeric',
                minute: '2-digit',
            });
            setLastSavedLabel(
                source === 'autosave' ? `Autosaved · ${timeStr}` : `Saved · ${timeStr}`,
            );
            if (source === 'manual') {
                void haptics.notificationAsync(
                    ExpoHaptics.NotificationFeedbackType.Success,
                    true,
                );
            }
        },
        [hasContent, noteId, title, body, images, documents, createdAt],
    );

    // Autosave every 5 minutes when dirty
    useEffect(() => {
        if (!isDirty || !hasContent) return;
        const interval = setInterval(() => {
            void persistCurrentNote('autosave');
        }, AUTOSAVE_INTERVAL_MS);
        return () => clearInterval(interval);
    }, [isDirty, hasContent, persistCurrentNote]);

    // Floating 3D Gold/Cobalt Save Capsule spring + Check morph animation
    const saveCapsuleVisible = (isDirty && hasContent) || saveMorphState === 'saved';
    const capsuleProgress = useSharedValue(saveCapsuleVisible ? 1 : 0);
    const morphProgress = useSharedValue(0);
    const checkPop = useSharedValue(1);

    useEffect(() => {
        if (isDirty && saveMorphState === 'saved') {
            if (savedMorphTimerRef.current) {
                clearTimeout(savedMorphTimerRef.current);
                savedMorphTimerRef.current = null;
            }
            setSaveMorphState('idle');
        }
    }, [isDirty, saveMorphState]);

    useEffect(() => {
        return () => {
            if (savedMorphTimerRef.current) {
                clearTimeout(savedMorphTimerRef.current);
            }
        };
    }, []);

    useEffect(() => {
        capsuleProgress.value = reduceMotion
            ? withTiming(saveCapsuleVisible ? 1 : 0, { duration: 150 })
            : withSpring(saveCapsuleVisible ? 1 : 0, {
                  damping: 18,
                  stiffness: 240,
                  mass: 0.8,
              });
    }, [saveCapsuleVisible, reduceMotion, capsuleProgress]);

    useEffect(() => {
        const isMorphed = saveMorphState === 'saved';
        morphProgress.value = reduceMotion
            ? withTiming(isMorphed ? 1 : 0, { duration: 140 })
            : withSpring(isMorphed ? 1 : 0, {
                  damping: 16,
                  stiffness: 260,
                  mass: 0.7,
              });
        if (isMorphed && !reduceMotion) {
            checkPop.value = withSequence(
                withTiming(1.22, { duration: 120 }),
                withSpring(1, { damping: 12, stiffness: 260 }),
            );
        }
    }, [saveMorphState, reduceMotion, morphProgress, checkPop]);

    const capsuleAnimatedStyle = useAnimatedStyle(() => ({
        opacity: capsuleProgress.value,
        transform: [
            { translateY: (1 - capsuleProgress.value) * 76 },
            { scale: 0.9 + capsuleProgress.value * 0.1 },
        ],
    }));

    const capsuleWidthStyle = useAnimatedStyle(() => ({
        width: interpolate(morphProgress.value, [0, 1], [108, 46], Extrapolation.CLAMP),
    }));

    const checkBadgeMorphStyle = useAnimatedStyle(() => ({
        transform: [{ scale: checkPop.value }],
    }));

    const handleManualSave = useCallback(async () => {
        if (saveMorphState === 'saved') return;
        Keyboard.dismiss();
        await persistCurrentNote('manual');
        setSaveMorphState('saved');
        if (savedMorphTimerRef.current) {
            clearTimeout(savedMorphTimerRef.current);
        }
        const shouldOpenSparkPicker =
            isGuest &&
            hasTransformableContent &&
            (walkthroughStep === 'save_note' || walkthroughStep === 'write_note');

        savedMorphTimerRef.current = setTimeout(() => {
            setSaveMorphState('idle');
            savedMorphTimerRef.current = null;
            if (shouldOpenSparkPicker) {
                void advanceWalkthrough('pick_transform');
            }
        }, shouldOpenSparkPicker ? 480 : 720);
    }, [
        persistCurrentNote,
        saveMorphState,
        isGuest,
        hasTransformableContent,
        walkthroughStep,
        advanceWalkthrough,
    ]);

    const openPaywall = useCallback(() => {
        void haptics.selectionAsync();
        if (isGuest) {
            router.push('/(onboarding)/save-study-plan?reason=upgrade' as any);
            return;
        }
        router.push('/paywall' as any);
    }, [router, isGuest]);

    const handleBodyChange = (nextText: string) => {
        setBody(nextText);
        setIsDirty(true);
    };

    const handleTransformNote = useCallback(
        async (target: 'summary' | 'quiz' | 'flashcards') => {
            if (startingTransform) return;
            void haptics.selectionAsync();
            if (!hasContent) return;

            if (isGuest && walkthroughStep === 'trial_used') {
                router.push('/(onboarding)/save-study-plan?reason=limit' as any);
                return;
            }

            setStartingTransform(target);
            try {
                await persistCurrentNote('manual');

                const cleanTitle = buildCleanNoteTitle(title, documents[0]?.name, body);
                const combinedContent = body.trim();
                const firstExtractedDoc = documents.find((d) => Boolean(d.extractionId));

                if (
                    isGuest &&
                    (walkthroughStep === 'write_note' || walkthroughStep === 'pick_transform')
                ) {
                    await advanceWalkthrough('trial_active');
                }

                if (target === 'flashcards') {
                    // Skip the Create Flashcards form completely — create deck & stream immediately from note content.
                    const cardCount = 5;
                    const deck = await createDeckFromTopic(cleanTitle, cardCount);
                    if (!deck?.id) {
                        throw new Error('Could not create a flashcard deck from your note.');
                    }
                    if (combinedContent) {
                        useGuestWalkthroughStore
                            .getState()
                            .setFlashcardNoteContent(String(deck.id), combinedContent);
                    }
                    const nextParams: Record<string, string> = {
                        id: String(deck.id),
                        autoStart: 'true',
                        topic: cleanTitle,
                        card_count: String(cardCount),
                    };
                    if (firstExtractedDoc?.extractionId) {
                        nextParams.extraction_id = firstExtractedDoc.extractionId;
                    }
                    router.push({
                        pathname: '/(drawer)/flashcards/[id]' as any,
                        params: nextParams,
                    });
                    return;
                }

                setPendingTransform({
                    noteId,
                    title: cleanTitle,
                    content: combinedContent,
                    extractionId: firstExtractedDoc?.extractionId,
                    docName: firstExtractedDoc?.name,
                    target,
                    createdAt: Date.now(),
                });

                if (target === 'summary') {
                    router.push('/(drawer)/summary?fromNote=true&autoStart=true' as any);
                } else {
                    router.push('/(drawer)/generate?fromNote=true&autoStart=true' as any);
                }
            } catch (err: any) {
                Alert.alert(
                    'Could not start generation',
                    err?.message || 'Please check your connection and try again.',
                );
            } finally {
                setStartingTransform(null);
            }
        },
        [
            startingTransform,
            hasContent,
            isGuest,
            walkthroughStep,
            persistCurrentNote,
            title,
            body,
            documents,
            noteId,
            setPendingTransform,
            advanceWalkthrough,
            router,
        ],
    );

    const handleAddImage = async () => {
        if (!isPro) {
            openPaywall();
            return;
        }
        void haptics.selectionAsync();
        try {
            const result = await ImagePicker.launchImageLibraryAsync({
                mediaTypes: ['images'],
                quality: 0.85,
            });
            if (!result.canceled && result.assets && result.assets[0]) {
                const asset = result.assets[0];
                const savedUri = await persistAttachmentLocally(
                    asset.uri,
                    asset.fileName || 'note_image.jpg',
                );
                const newImg: NoteImage = {
                    id: `img_${Date.now()}`,
                    uri: savedUri,
                    width: asset.width,
                    height: asset.height,
                };
                setImages((prev) => [...prev, newImg]);
                setIsDirty(true);
            }
        } catch {
            Alert.alert('Image error', 'Could not open your photo library.');
        }
    };

    const handleExtractDocument = useCallback(
        async (doc: NoteDocument) => {
            setIsExtractingDocId(doc.id);
            try {
                const { text, extractionId } = await extractDocumentTextForNote(doc);
                const combinedBody = body.trim() ? `${body.trim()}\n\n${text}` : text;

                if (extractionId) {
                    setDocuments((prev) =>
                        prev.map((d) => (d.id === doc.id ? { ...d, extractionId } : d)),
                    );
                }
                if (!title.trim()) {
                    setTitle(doc.name.replace(/\.[^/.]+$/, ''));
                }
                setBody(combinedBody);
                setIsDirty(true);
                void haptics.notificationAsync(
                    ExpoHaptics.NotificationFeedbackType.Success,
                    true,
                );
            } catch (err: any) {
                Alert.alert(
                    'Extraction failed',
                    err?.message || 'Could not extract text from this document.',
                );
            } finally {
                setIsExtractingDocId(null);
            }
        },
        [body, title],
    );

    const handleAddDocument = async () => {
        if (!isPro && documents.length >= FREE_NOTE_MAX_DOCS) {
            openPaywall();
            return;
        }
        void haptics.selectionAsync();
        try {
            const res = await DocumentPicker.getDocumentAsync({
                type: [
                    'application/pdf',
                    'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
                    'text/plain',
                    'text/markdown',
                ],
            });
            if (!res.canceled && res.assets && res.assets[0]) {
                const asset = res.assets[0];
                const savedUri = await persistAttachmentLocally(
                    asset.uri,
                    asset.name || 'document',
                );
                const newDoc: NoteDocument = {
                    id: `doc_${Date.now()}`,
                    name: asset.name || 'Document',
                    uri: savedUri,
                    mimeType: asset.mimeType,
                    size: asset.size,
                };
                setDocuments((prev) => [...prev, newDoc]);
                setIsDirty(true);

                // Prompt user to extract document content into the note
                Alert.alert(
                    'Extract into this note?',
                    `Would you like Skeemy to extract the text from "${newDoc.name}" directly into your note?`,
                    [
                        { text: 'Keep attached', style: 'cancel' },
                        {
                            text: 'Extract text',
                            onPress: () => {
                                void handleExtractDocument(newDoc);
                            },
                        },
                    ],
                );
            }
        } catch {
            Alert.alert('Upload error', 'Could not open document picker.');
        }
    };

    const handleSharePdf = async () => {
        if (!hasContent || isExportingPdf) return;
        void haptics.selectionAsync();
        setIsExportingPdf(true);
        try {
            const html = buildNotePdfHtml({ title, body, documents });
            const { uri } = await Print.printToFileAsync({ html, base64: false });
            await Sharing.shareAsync(uri, {
                UTI: '.pdf',
                mimeType: 'application/pdf',
                dialogTitle: title.trim() || 'Skeeme Note',
            });
        } catch {
            Alert.alert('Export failed', 'Could not export this note as a PDF.');
        } finally {
            setIsExportingPdf(false);
        }
    };

    const handleBack = () => {
        if (router.canGoBack()) {
            router.back();
        } else {
            router.replace('/(drawer)/notes' as any);
        }
    };

    const docsLocked = !isPro && documents.length >= FREE_NOTE_MAX_DOCS;
    const isGuestWalkthroughActive =
        isGuest &&
        (walkthroughStep === 'write_note' ||
            walkthroughStep === 'save_note' ||
            walkthroughStep === 'pick_transform' ||
            walkthroughStep === 'trial_active');
    const showSaveCoachMark =
        isGuest &&
        walkthroughStep === 'save_note' &&
        hasTransformableContent &&
        saveCapsuleVisible &&
        saveMorphState !== 'saved';
    const showTransformWalkthrough =
        isGuest &&
        hasTransformableContent &&
        (walkthroughStep === 'pick_transform' || walkthroughStep === 'trial_active');

    const renderTransformButtons = () => (
        <View style={styles.transformTray}>
            <View style={styles.transformBtnWrap}>
                <Pressable
                    accessibilityRole="button"
                    accessibilityLabel="Turn note into Summary"
                    onPress={() => void handleTransformNote('summary')}
                    style={({ pressed }) => [
                        styles.transformTile,
                        pressed && styles.transformTilePressed,
                    ]}
                >
                    <LibraryResearchIcon width={26} height={26} />
                    <Text numberOfLines={1} style={styles.transformBtnLabel}>
                        Summary
                    </Text>
                </Pressable>
            </View>

            <View style={styles.transformBtnWrap}>
                <Pressable
                    accessibilityRole="button"
                    accessibilityLabel="Turn note into Quiz"
                    onPress={() => void handleTransformNote('quiz')}
                    style={({ pressed }) => [
                        styles.transformTile,
                        pressed && styles.transformTilePressed,
                    ]}
                >
                    <EducationDegreeIcon width={26} height={26} />
                    <Text numberOfLines={1} style={styles.transformBtnLabel}>
                        Quiz
                    </Text>
                </Pressable>
            </View>

            <View style={styles.transformBtnWrap}>
                <Pressable
                    accessibilityRole="button"
                    accessibilityLabel="Turn note into Flashcards"
                    onPress={() => void handleTransformNote('flashcards')}
                    style={({ pressed }) => [
                        styles.transformTile,
                        pressed && styles.transformTilePressed,
                    ]}
                >
                    <DrawerInboxIcon width={26} height={26} />
                    <Text numberOfLines={1} style={styles.transformBtnLabel}>
                        Flashcards
                    </Text>
                </Pressable>
            </View>
        </View>
    );

    return (
        <KeyboardAvoidingView
            style={[styles.root, { backgroundColor: DASHBOARD_THEME.surface }]}
            behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        >
            <StatusBar style="dark" />

            {/* Top Chrome: Back + Word Counter + Share PDF */}
            <View style={[styles.topBar, { paddingTop: Math.max(insets.top, 16) + 6 }]}>
                <TouchableOpacity
                    activeOpacity={0.78}
                    accessibilityRole="button"
                    accessibilityLabel="Back"
                    disabled={isGuestWalkthroughActive}
                    onPress={handleBack}
                    style={[
                        styles.backButton,
                        isGuestWalkthroughActive && { opacity: 0.32 },
                    ]}
                >
                    <ArrowLeft size={20} color={DASHBOARD_THEME.ink} strokeWidth={2.5} />
                </TouchableOpacity>

                <View style={styles.topRightGroup}>
                    <View
                        accessibilityLabel={`${wordCount} words`}
                        style={styles.wordPill}
                    >
                        <Text style={styles.wordPillText}>{wordCount}w</Text>
                    </View>

                    {hasContent ? (
                        <TouchableOpacity
                            activeOpacity={0.78}
                            accessibilityRole="button"
                            accessibilityLabel="Share note as PDF"
                            disabled={isGuestWalkthroughActive || isExportingPdf}
                            onPress={handleSharePdf}
                            style={[
                                styles.iconActionBtn,
                                isGuestWalkthroughActive && { opacity: 0.32 },
                            ]}
                        >
                            {isExportingPdf ? (
                                <ActivityIndicator
                                    size="small"
                                    color={DASHBOARD_THEME.primary}
                                />
                            ) : (
                                <Share
                                    size={17}
                                    color={DASHBOARD_THEME.primary}
                                    strokeWidth={2.4}
                                />
                            )}
                        </TouchableOpacity>
                    ) : null}
                </View>
            </View>

            {/* Main Canvas */}
            <ScrollView
                style={styles.scroll}
                contentContainerStyle={[
                    styles.scrollContent,
                    {
                        paddingBottom:
                            Math.max(insets.bottom, 20) +
                            (showTransformWalkthrough ? 250 : 180),
                    },
                ]}
                showsVerticalScrollIndicator={false}
                keyboardDismissMode="interactive"
                keyboardShouldPersistTaps="handled"
            >
                {isGuestWalkthroughActive && !hasContent ? (
                    <View style={styles.writeCoachWrap}>
                        <GuestCoachMark
                            message="Type, paste, or upload a note"
                            direction="down"
                        />
                    </View>
                ) : null}

                {/* Title */}
                <TextInput
                    ref={titleInputRef}
                    placeholder="Untitled note"
                    placeholderTextColor={DASHBOARD_THEME.textMuted}
                    value={title}
                    onChangeText={(next) => {
                        setTitle(next);
                        setIsDirty(true);
                    }}
                    multiline
                    blurOnSubmit
                    returnKeyType="next"
                    style={styles.titleInput}
                />

                {lastSavedLabel ? (
                    <Text style={styles.autosaveLabel}>{lastSavedLabel}</Text>
                ) : null}

                {/* Non-walkthrough quick transform strip right under Title */}
                {hasTransformableContent && !isGuestWalkthroughActive ? (
                    <View style={styles.transformSectionInline}>
                        {renderTransformButtons()}
                    </View>
                ) : null}

                {/* Body */}
                <TextInput
                    placeholder="Start organizing your ideas..."
                    placeholderTextColor={DASHBOARD_THEME.textMuted}
                    value={body}
                    onChangeText={handleBodyChange}
                    multiline
                    textAlignVertical="top"
                    style={styles.bodyInput}
                />

                {/* Attached Images Strip (Pro) */}
                {images.length > 0 ? (
                    <ScrollView
                        horizontal
                        showsHorizontalScrollIndicator={false}
                        contentContainerStyle={styles.imagesRow}
                    >
                        {images.map((img) => (
                            <View key={img.id} style={styles.imageThumbWrap}>
                                <Pressable onPress={() => setPreviewImageUri(img.uri)}>
                                    <Image
                                        source={{ uri: img.uri }}
                                        style={styles.imageThumb}
                                        resizeMode="cover"
                                    />
                                </Pressable>
                                <TouchableOpacity
                                    activeOpacity={0.8}
                                    accessibilityRole="button"
                                    accessibilityLabel="Remove image"
                                    onPress={() => {
                                        void haptics.selectionAsync();
                                        setImages((prev) => prev.filter((i) => i.id !== img.id));
                                        setIsDirty(true);
                                    }}
                                    style={styles.thumbRemoveBtn}
                                >
                                    <X size={12} color="#FFFFFF" strokeWidth={2.8} />
                                </TouchableOpacity>
                            </View>
                        ))}
                    </ScrollView>
                ) : null}

                {/* Attached Documents */}
                {documents.length > 0 ? (
                    <View style={styles.docsList}>
                        {documents.map((doc) => {
                            const extracting = isExtractingDocId === doc.id;
                            return (
                                <View key={doc.id} style={styles.docCard}>
                                    <CloudDataTransferIcon width={24} height={24} />
                                    <View style={styles.docTextCol}>
                                        <Text numberOfLines={1} style={styles.docName}>
                                            {doc.name}
                                        </Text>
                                        {doc.size ? (
                                            <Text style={styles.docSize}>
                                                {Math.max(1, Math.round(doc.size / 1024))} KB
                                            </Text>
                                        ) : null}
                                    </View>

                                    {extracting ? (
                                        <ActivityIndicator
                                            size="small"
                                            color={DASHBOARD_THEME.primary}
                                        />
                                    ) : null}

                                    <TouchableOpacity
                                        activeOpacity={0.75}
                                        accessibilityRole="button"
                                        accessibilityLabel={`Remove ${doc.name}`}
                                        onPress={() => {
                                            void haptics.selectionAsync();
                                            setDocuments((prev) =>
                                                prev.filter((d) => d.id !== doc.id),
                                            );
                                            setIsDirty(true);
                                        }}
                                        style={styles.docRemoveBtn}
                                    >
                                        <X
                                            size={16}
                                            color={DASHBOARD_THEME.textMuted}
                                            strokeWidth={2.4}
                                        />
                                    </TouchableOpacity>
                                </View>
                            );
                        })}
                    </View>
                ) : null}
            </ScrollView>

            {/* Full-screen Blurred Spotlight with Floating Circular Options above Coach-Mark */}
            {showTransformWalkthrough ? (
                <View pointerEvents="auto" style={styles.transformSpotlightOverlay}>
                    <BlurView
                        intensity={48}
                        tint="dark"
                        style={StyleSheet.absoluteFill}
                    />
                    <View style={styles.transformSpotlightScrim} />

                    <View
                        style={[
                            styles.transformSpotlightCenter,
                            { paddingBottom: Math.max(insets.bottom, 24) },
                        ]}
                    >
                        {startingTransform ? (
                            <View style={styles.startingPill}>
                                <ActivityIndicator size="small" color={DASHBOARD_THEME.accent} />
                                <Text style={styles.startingPillText}>
                                    Starting {startingTransform}...
                                </Text>
                            </View>
                        ) : null}
                        <View style={styles.floatingCirclesRow}>
                            <FloatingTransformCircle
                                label="Summary"
                                icon={LibraryResearchIcon}
                                delayMs={0}
                                onPress={() => void handleTransformNote('summary')}
                            />
                            <FloatingTransformCircle
                                label="Quiz"
                                icon={EducationDegreeIcon}
                                delayMs={180}
                                onPress={() => void handleTransformNote('quiz')}
                            />
                            <FloatingTransformCircle
                                label="Flashcards"
                                icon={DrawerInboxIcon}
                                delayMs={360}
                                onPress={() => void handleTransformNote('flashcards')}
                            />
                        </View>

                        <View pointerEvents="none" style={styles.transformCoachBelowWrap}>
                            <GuestCoachMark
                                message="Choose your first spark"
                                direction="up"
                            />
                        </View>
                    </View>
                </View>
            ) : (
                /* Floating iOS 26 Liquid Glass Pills + Appearing 3D Save Capsule */
                <View
                    pointerEvents="box-none"
                    style={[
                        styles.bottomBar,
                        { paddingBottom: Math.max(insets.bottom, 12) + 8 },
                    ]}
                >
                    {showSaveCoachMark ? (
                        <View
                            pointerEvents="none"
                            style={[
                                styles.saveCoachMarkWrap,
                                { bottom: Math.max(insets.bottom, 12) + 64 },
                            ]}
                        >
                            <GuestCoachMark
                                message="Tap Save when you're ready"
                                direction="down"
                                align="right"
                                arrowOffset={38}
                            />
                        </View>
                    ) : null}
                <View pointerEvents="box-none" style={styles.attachGroup}>
                    {/* Image Floating Glass Pill (Pro-locked on Free) */}
                    <Glass
                        glassEffectStyle="regular"
                        interactive
                        fallbackColor="rgba(255,255,255,0.92)"
                        style={styles.attachGlassPill}
                    >
                        <TouchableOpacity
                            activeOpacity={0.78}
                            accessibilityRole="button"
                            accessibilityLabel={
                                isPro ? 'Attach image' : 'Attach image, Pro plan required'
                            }
                            onPress={handleAddImage}
                            style={styles.attachBtn}
                        >
                            <PictureIcon width={20} height={20} />
                            <Text style={styles.attachBtnText}>Image</Text>
                            {!isPro ? (
                                <View style={styles.lockBadge}>
                                    <Lock
                                        size={10}
                                        color={DASHBOARD_THEME.ink}
                                        strokeWidth={2.7}
                                    />
                                </View>
                            ) : null}
                        </TouchableOpacity>
                    </Glass>

                    {/* Document Floating Glass Pill (1 doc on Free, unlimited on Pro) */}
                    <Glass
                        glassEffectStyle="regular"
                        interactive
                        fallbackColor="rgba(255,255,255,0.92)"
                        style={styles.attachGlassPill}
                    >
                        <TouchableOpacity
                            activeOpacity={0.78}
                            accessibilityRole="button"
                            accessibilityLabel={
                                docsLocked
                                    ? 'Attach document, Pro plan required for multiple documents'
                                    : 'Attach document'
                            }
                            onPress={handleAddDocument}
                            style={styles.attachBtn}
                        >
                            <CloudDataTransferIcon width={20} height={20} />
                            <Text style={styles.attachBtnText}>Doc</Text>
                            {docsLocked ? (
                                <View style={styles.lockBadge}>
                                    <Lock
                                        size={10}
                                        color={DASHBOARD_THEME.ink}
                                        strokeWidth={2.7}
                                    />
                                </View>
                            ) : null}
                        </TouchableOpacity>
                    </Glass>
                </View>

                {/* Appearing 3D Gold/Cobalt Save Capsule (morphs into Check before disappearing) */}
                <Animated.View
                    pointerEvents={saveCapsuleVisible ? 'auto' : 'none'}
                    style={capsuleAnimatedStyle}
                >
                    <Pressable
                        accessibilityRole="button"
                        accessibilityLabel={saveMorphState === 'saved' ? 'Saved' : 'Save note'}
                        disabled={!saveCapsuleVisible || saveMorphState === 'saved'}
                        onPressIn={() => setSavePressed(true)}
                        onPressOut={() => setSavePressed(false)}
                        onPress={() => {
                            void haptics.selectionAsync();
                            void handleManualSave();
                        }}
                    >
                        <Animated.View style={capsuleWidthStyle}>
                            <View style={styles.capsuleBase}>
                                <View
                                    style={[
                                        styles.capsuleFace,
                                        saveMorphState === 'saved' && styles.capsuleFaceMorphed,
                                        savePressed &&
                                            saveMorphState !== 'saved' &&
                                            styles.capsuleFacePressed,
                                    ]}
                                >
                                    <Animated.View style={checkBadgeMorphStyle}>
                                        <View style={styles.checkBadge}>
                                            <Check
                                                size={15}
                                                color="#FFD500"
                                                strokeWidth={3.2}
                                            />
                                        </View>
                                    </Animated.View>
                                    {saveMorphState !== 'saved' ? (
                                        <Text numberOfLines={1} style={styles.capsuleLabel}>
                                            Save
                                        </Text>
                                    ) : null}
                                </View>
                            </View>
                        </Animated.View>
                    </Pressable>
                </Animated.View>
                </View>
            )}

            {/* Fullscreen Image Preview Modal */}
            <Modal
                visible={Boolean(previewImageUri)}
                transparent
                animationType="fade"
                onRequestClose={() => setPreviewImageUri(null)}
            >
                <Pressable
                    onPress={() => setPreviewImageUri(null)}
                    style={styles.previewOverlay}
                >
                    {previewImageUri ? (
                        <Image
                            source={{ uri: previewImageUri }}
                            style={styles.previewFullImage}
                            resizeMode="contain"
                        />
                    ) : null}
                </Pressable>
            </Modal>
        </KeyboardAvoidingView>
    );
}

const styles = StyleSheet.create({
    root: {
        flex: 1,
    },
    topBar: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
        paddingHorizontal: 20,
        paddingBottom: 12,
        gap: 10,
    },
    topRightGroup: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 8,
    },
    backButton: {
        width: 44,
        height: 44,
        borderRadius: 22,
        borderCurve: 'continuous',
        backgroundColor: DASHBOARD_THEME.card,
        borderWidth: 1,
        borderColor: DASHBOARD_THEME.borderLight,
        alignItems: 'center',
        justifyContent: 'center',
        ...DASHBOARD_THEME.cardShadow,
    },
    wordPill: {
        height: 36,
        paddingHorizontal: 11,
        borderRadius: DASHBOARD_THEME.radii.pill,
        borderCurve: 'continuous',
        backgroundColor: DASHBOARD_THEME.card,
        borderWidth: 1,
        borderColor: DASHBOARD_THEME.borderLight,
        alignItems: 'center',
        justifyContent: 'center',
    },
    wordPillWarning: {
        backgroundColor: DASHBOARD_THEME.accentSoft,
        borderColor: '#FFC21C',
    },
    wordPillText: {
        fontFamily: 'Allo-Bold',
        fontSize: 12,
        color: DASHBOARD_THEME.ink,
        fontVariant: ['tabular-nums'],
    },
    iconActionBtn: {
        width: 40,
        height: 40,
        borderRadius: 20,
        borderCurve: 'continuous',
        backgroundColor: DASHBOARD_THEME.card,
        borderWidth: 1,
        borderColor: DASHBOARD_THEME.borderLight,
        alignItems: 'center',
        justifyContent: 'center',
        ...DASHBOARD_THEME.cardShadow,
    },
    scroll: {
        flex: 1,
    },
    scrollContent: {
        paddingHorizontal: 22,
        paddingTop: 10,
        gap: 14,
    },
    titleInput: {
        fontFamily: 'Allo-Black',
        fontSize: 27,
        lineHeight: 33,
        letterSpacing: -0.6,
        color: DASHBOARD_THEME.ink,
        padding: 0,
    },
    autosaveLabel: {
        fontFamily: 'Allo-Medium',
        fontSize: 12,
        color: DASHBOARD_THEME.textMuted,
        marginTop: -6,
        fontVariant: ['tabular-nums'],
    },
    bodyInput: {
        fontFamily: 'Allo-Medium',
        fontSize: 16,
        lineHeight: 24,
        color: DASHBOARD_THEME.ink,
        minHeight: 360,
        padding: 0,
    },
    imagesRow: {
        gap: 10,
        paddingVertical: 4,
    },
    imageThumbWrap: {
        position: 'relative',
    },
    imageThumb: {
        width: 112,
        height: 112,
        borderRadius: 18,
        borderCurve: 'continuous',
        backgroundColor: DASHBOARD_THEME.surfaceSubtle,
        borderWidth: 1,
        borderColor: DASHBOARD_THEME.borderLight,
    },
    thumbRemoveBtn: {
        position: 'absolute',
        top: 6,
        right: 6,
        width: 24,
        height: 24,
        borderRadius: 12,
        backgroundColor: 'rgba(16, 27, 84, 0.72)',
        alignItems: 'center',
        justifyContent: 'center',
    },
    docsList: {
        gap: 10,
    },
    docCard: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 10,
        paddingHorizontal: 14,
        paddingVertical: 12,
        borderRadius: DASHBOARD_THEME.radii.tile,
        borderCurve: 'continuous',
        backgroundColor: DASHBOARD_THEME.card,
        borderWidth: 1,
        borderColor: DASHBOARD_THEME.borderLight,
        ...DASHBOARD_THEME.cardShadow,
    },
    docTextCol: {
        flex: 1,
    },
    docName: {
        fontFamily: 'Allo-Bold',
        fontSize: 14,
        color: DASHBOARD_THEME.ink,
    },
    docSize: {
        fontFamily: 'Allo-Medium',
        fontSize: 11.5,
        color: DASHBOARD_THEME.textMuted,
        fontVariant: ['tabular-nums'],
        marginTop: 1,
    },
    extractPill: {
        paddingHorizontal: 11,
        paddingVertical: 6,
        borderRadius: DASHBOARD_THEME.radii.pill,
        borderCurve: 'continuous',
        backgroundColor: DASHBOARD_THEME.surface,
        borderWidth: 1,
        borderColor: DASHBOARD_THEME.border,
        minWidth: 66,
        alignItems: 'center',
    },
    extractPillText: {
        fontFamily: 'Allo-Bold',
        fontSize: 12,
        color: DASHBOARD_THEME.primary,
    },
    docRemoveBtn: {
        width: 30,
        height: 30,
        alignItems: 'center',
        justifyContent: 'center',
    },
    bottomBar: {
        position: 'absolute',
        bottom: 0,
        left: 0,
        right: 0,
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
        paddingHorizontal: 20,
        paddingTop: 10,
        backgroundColor: 'transparent',
        gap: 12,
    },
    attachGroup: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 10,
    },
    attachGlassPill: {
        borderRadius: DASHBOARD_THEME.radii.pill,
        borderCurve: 'continuous',
        shadowColor: '#101B54',
        shadowOffset: { width: 0, height: 4 },
        shadowOpacity: 0.1,
        shadowRadius: 12,
        elevation: 4,
    },
    attachBtn: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 7,
        height: 46,
        paddingHorizontal: 15,
    },
    attachBtnText: {
        fontFamily: 'Allo-Bold',
        fontSize: 13.5,
        color: DASHBOARD_THEME.ink,
    },
    lockBadge: {
        width: 18,
        height: 18,
        borderRadius: 9,
        borderCurve: 'continuous',
        backgroundColor: DASHBOARD_THEME.accentSoft,
        borderWidth: 1,
        borderColor: '#FFC21C',
        alignItems: 'center',
        justifyContent: 'center',
    },
    capsuleBase: {
        backgroundColor: '#0755B5',
        borderRadius: 24,
        borderCurve: 'continuous',
        paddingBottom: 4,
        shadowColor: '#101B54',
        shadowOffset: { width: 0, height: 5 },
        shadowOpacity: 0.16,
        shadowRadius: 8,
        elevation: 5,
    },
    capsuleFace: {
        width: '100%',
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'center',
        gap: 8,
        height: 46,
        paddingHorizontal: 16,
        borderRadius: 23,
        borderCurve: 'continuous',
        backgroundColor: '#FFD500',
        borderWidth: 2,
        borderColor: '#0755B5',
        overflow: 'hidden',
    },
    capsuleFaceMorphed: {
        paddingHorizontal: 0,
        gap: 0,
    },
    capsuleFacePressed: {
        transform: [{ translateY: 3 }],
    },
    checkBadge: {
        width: 24,
        height: 24,
        borderRadius: 12,
        borderCurve: 'continuous',
        backgroundColor: DASHBOARD_THEME.primary,
        alignItems: 'center',
        justifyContent: 'center',
    },
    capsuleLabel: {
        fontFamily: 'Allo-Bold',
        fontSize: 15,
        color: DASHBOARD_THEME.ink,
    },
    previewOverlay: {
        flex: 1,
        backgroundColor: 'rgba(16, 27, 84, 0.92)',
        alignItems: 'center',
        justifyContent: 'center',
        padding: 20,
    },
    previewFullImage: {
        width: '100%',
        height: '80%',
    },
    writeCoachWrap: {
        marginBottom: 16,
        alignItems: 'center',
    },
    saveCoachMarkWrap: {
        position: 'absolute',
        right: 20,
        zIndex: 35,
    },
    transformSectionInline: {
        marginTop: 8,
        marginBottom: 18,
    },
    transformSpotlightOverlay: {
        position: 'absolute',
        top: 0,
        right: 0,
        bottom: 0,
        left: 0,
        zIndex: 40,
        justifyContent: 'center',
        alignItems: 'center',
    },
    transformSpotlightScrim: {
        position: 'absolute',
        top: 0,
        right: 0,
        bottom: 0,
        left: 0,
        backgroundColor: 'rgba(16, 27, 84, 0.52)',
    },
    transformSpotlightCenter: {
        width: '100%',
        paddingHorizontal: 24,
        alignItems: 'center',
        justifyContent: 'center',
    },
    floatingCirclesRow: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'center',
        gap: 24,
        marginBottom: 18,
    },
    floatingCircleCol: {
        alignItems: 'center',
        justifyContent: 'center',
    },
    floatingCirclePressed: {
        transform: [{ scale: 0.92 }],
    },
    floatingCircleFace: {
        width: 78,
        height: 78,
        borderRadius: 39,
        backgroundColor: '#FFFFFF',
        borderWidth: 2.5,
        borderColor: DASHBOARD_THEME.accent,
        alignItems: 'center',
        justifyContent: 'center',
        shadowColor: DASHBOARD_THEME.accent,
        shadowOffset: { width: 0, height: 6 },
        shadowOpacity: 0.38,
        shadowRadius: 16,
        elevation: 10,
    },
    floatingCircleLabel: {
        marginTop: 9,
        fontFamily: 'Allo-Bold',
        fontSize: 13.5,
        color: '#FFFFFF',
        textAlign: 'center',
        textShadowColor: 'rgba(16, 27, 84, 0.55)',
        textShadowOffset: { width: 0, height: 1 },
        textShadowRadius: 4,
    },
    transformCoachBelowWrap: {
        alignItems: 'center',
    },
    startingPill: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 8,
        marginBottom: 18,
        paddingHorizontal: 16,
        paddingVertical: 8,
        borderRadius: 999,
        backgroundColor: DASHBOARD_THEME.ink,
        borderWidth: 1.5,
        borderColor: DASHBOARD_THEME.accent,
    },
    startingPillText: {
        fontFamily: 'Allo-Bold',
        fontSize: 13,
        color: '#FFFFFF',
    },
    transformTray: {
        width: '100%',
        flexDirection: 'row',
        gap: 6,
        padding: 6,
        borderRadius: 24,
        borderCurve: 'continuous',
        backgroundColor: '#FFFFFF',
        borderWidth: 1,
        borderColor: DASHBOARD_THEME.borderLight,
        shadowColor: DASHBOARD_THEME.ink,
        shadowOffset: { width: 0, height: 6 },
        shadowOpacity: 0.12,
        shadowRadius: 16,
        elevation: 8,
    },
    transformBtnWrap: {
        flex: 1,
        minWidth: 0,
    },
    transformTile: {
        width: '100%',
        paddingVertical: 12,
        paddingHorizontal: 6,
        borderRadius: 18,
        borderCurve: 'continuous',
        backgroundColor: DASHBOARD_THEME.surface,
        alignItems: 'center',
        justifyContent: 'center',
        gap: 6,
    },
    transformTilePressed: {
        backgroundColor: '#EAF2FD',
        transform: [{ scale: 0.97 }],
    },
    transformBtnLabel: {
        fontFamily: 'Allo-Bold',
        fontSize: 13,
        color: DASHBOARD_THEME.ink,
    },
});
