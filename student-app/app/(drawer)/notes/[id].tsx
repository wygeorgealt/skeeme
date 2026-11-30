import React, { useCallback, useEffect, useMemo, useRef, useState, type ComponentType } from 'react';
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
import { LinearGradient } from 'expo-linear-gradient';
import Animated, {
    Easing,
    Extrapolation,
    cancelAnimation,
    interpolate,
    runOnJS,
    useAnimatedStyle,
    useReducedMotion,
    useSharedValue,
    withDelay,
    withRepeat,
    withSequence,
    withSpring,
    withTiming,
} from 'react-native-reanimated';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';
import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import * as DocumentPicker from 'expo-document-picker';
import * as ImagePicker from 'expo-image-picker';
import * as Print from 'expo-print';
import * as Sharing from 'expo-sharing';
import * as ExpoHaptics from 'expo-haptics';
import { ArrowLeft, Check, CheckSquare, List, ListOrdered, Lock, Share, X } from 'lucide-react-native';
import Svg, { Path } from 'react-native-svg';
import { NoteDrawingModal } from '@/components/notes/NoteDrawingModal';
import PictureIcon from '@/assets/icons/streamline-stickies-duo/Picture--Streamline-Stickies.svg';
import CloudDataTransferIcon from '@/assets/icons/streamline-stickies-duo/Cloud-Data-Transfer--Streamline-Stickies.svg';
import BulletsIcon from '@/assets/icons/streamline-stickies-duo/Bullets--Streamline-Stickies.svg';
import PenIcon from '@/assets/icons/streamline-stickies-duo/Pen--Streamline-Stickies.svg';
import LibraryResearchIcon from '@/assets/icons/streamline-stickies-duo/Library-Research--Streamline-Stickies.svg';
import EducationDegreeIcon from '@/assets/icons/streamline-stickies-duo/Education-Degree--Streamline-Stickies.svg';
import DrawerInboxIcon from '@/assets/icons/streamline-stickies-duo/Drawer-Inbox--Streamline-Stickies.svg';
import WandIcon from '@/assets/icons/streamline-stickies-duo/Wand--Streamline-Stickies.svg';
import { useDashboardTheme, type DashboardTheme } from '@/components/dashboard/dashboardTokens';
import { GuestCoachMark } from '@/components/onboarding/GuestCoachMark';
import { Glass } from '@/components/ui/Glass';
import { Text } from '@/components/ui/Text';
import { TextInput } from '@/components/ui/TextInput';
import { useAuthStore } from '@/store/authStore';
import { useGuestWalkthroughStore } from '@/store/guestWalkthroughStore';
import { useUpgradeFlowStore } from '@/store/upgradeFlowStore';
import { haptics } from '@/lib/haptics';
import { createDeckFromTopic } from '@/lib/flashcardsService';
import { checkIsOffline, getFriendlyErrorMessage } from '@/lib/api';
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
    type NoteSketch,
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

function ExtractionProgressBar({
    trackColor,
    fillColor,
}: {
    trackColor: string;
    fillColor: string;
}) {
    const progress = useSharedValue(0.08);

    useEffect(() => {
        progress.value = withSequence(
            withTiming(0.55, {
                duration: 1600,
                easing: Easing.out(Easing.cubic),
            }),
            withTiming(0.9, {
                duration: 5500,
                easing: Easing.out(Easing.quad),
            }),
        );
        return () => {
            cancelAnimation(progress);
        };
    }, [progress]);

    const fillStyle = useAnimatedStyle(() => ({
        width: `${Math.round(progress.value * 100)}%`,
    }));

    return (
        <View
            accessibilityRole="progressbar"
            style={{
                height: 4,
                borderRadius: 999,
                backgroundColor: trackColor,
                overflow: 'hidden',
                marginTop: 6,
            }}
        >
            <Animated.View
                style={[
                    {
                        height: '100%',
                        borderRadius: 999,
                        backgroundColor: fillColor,
                    },
                    fillStyle,
                ]}
            />
        </View>
    );
}

function DraggableInlineImage({
    image,
    pos,
    maxPos,
    aspectRatio,
    onPreview,
    onRemove,
    onReposition,
    onDragActiveChange,
    styles,
}: {
    image: NoteImage;
    pos: number;
    maxPos: number;
    aspectRatio: number;
    onPreview: () => void;
    onRemove: () => void;
    onReposition: (nextPos: number) => void;
    onDragActiveChange: (dragging: boolean) => void;
    styles: ReturnType<typeof createStyles>;
}) {
    const translateY = useSharedValue(0);
    const lift = useSharedValue(0);

    const triggerLiftHaptic = useCallback(() => {
        void haptics.selectionAsync();
    }, []);

    const finishDrop = useCallback(
        (dy: number) => {
            onDragActiveChange(false);
            if (Math.abs(dy) < 36) return;
            const deltaSlots = Math.round(dy / 84);
            if (deltaSlots === 0) return;
            const nextPos = Math.max(0, Math.min(maxPos, pos + deltaSlots));
            if (nextPos !== pos) {
                void haptics.selectionAsync();
                onReposition(nextPos);
            }
        },
        [maxPos, onDragActiveChange, onReposition, pos],
    );

    const panGesture = useMemo(
        () =>
            Gesture.Pan()
                .activateAfterLongPress(200)
                .onStart(() => {
                    lift.value = withSpring(1, { damping: 16, stiffness: 260 });
                    runOnJS(onDragActiveChange)(true);
                    runOnJS(triggerLiftHaptic)();
                })
                .onUpdate((e) => {
                    translateY.value = e.translationY;
                })
                .onEnd((e) => {
                    const dy = e.translationY;
                    translateY.value = withSpring(0, { damping: 18, stiffness: 260 });
                    lift.value = withSpring(0, { damping: 18, stiffness: 260 });
                    runOnJS(finishDrop)(dy);
                })
                .onFinalize(() => {
                    translateY.value = withSpring(0, { damping: 18, stiffness: 260 });
                    lift.value = withSpring(0, { damping: 18, stiffness: 260 });
                    runOnJS(onDragActiveChange)(false);
                }),
        [finishDrop, lift, onDragActiveChange, translateY, triggerLiftHaptic],
    );

    const animStyle = useAnimatedStyle(() => ({
        transform: [
            { translateY: translateY.value },
            { scale: interpolate(lift.value, [0, 1], [1, 1.03]) },
        ],
        zIndex: lift.value > 0.05 ? 40 : 1,
        opacity: interpolate(lift.value, [0, 1], [1, 0.94]),
    }));

    return (
        <GestureDetector gesture={panGesture}>
            <Animated.View style={[styles.inlineImageCard, animStyle]}>
                <Pressable
                    accessibilityRole="button"
                    accessibilityLabel="Preview image, or press and hold to drag"
                    onPress={onPreview}
                >
                    <Image
                        source={{ uri: image.uri }}
                        style={[styles.inlineImage, { aspectRatio }]}
                        resizeMode="cover"
                    />
                </Pressable>

                <TouchableOpacity
                    activeOpacity={0.78}
                    accessibilityRole="button"
                    accessibilityLabel="Remove image"
                    onPress={onRemove}
                    style={styles.sketchRemoveBtn}
                >
                    <X size={13} color="#FFFFFF" strokeWidth={2.6} />
                </TouchableOpacity>
            </Animated.View>
        </GestureDetector>
    );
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
    styles,
}: {
    label: string;
    icon: ComponentType<{ width?: number; height?: number }>;
    delayMs: number;
    onPress: () => void;
    styles: ReturnType<typeof createStyles>;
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
    const T = useDashboardTheme();
    const styles = useMemo(() => createStyles(T), [T]);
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
    const [activeParagraphIndex, setActiveParagraphIndex] = useState<number | null>(null);
    const [savePressed, setSavePressed] = useState(false);
    const [saveMorphState, setSaveMorphState] = useState<'idle' | 'saved'>('idle');
    const [loaded, setLoaded] = useState(isNewParam);
    const [startingTransform, setStartingTransform] = useState<
        'summary' | 'quiz' | 'flashcards' | null
    >(null);
    const [sparkMenuOpen, setSparkMenuOpen] = useState(false);
    const [formatMenuOpen, setFormatMenuOpen] = useState(false);
    const [sketches, setSketches] = useState<NoteSketch[]>([]);
    const [drawingModalVisible, setDrawingModalVisible] = useState(false);
    const [editingSketch, setEditingSketch] = useState<NoteSketch | null>(null);
    const [isDraggingImage, setIsDraggingImage] = useState(false);

    const titleInputRef = useRef<RNTextInput>(null);
    const bodySelectionRef = useRef<{ start: number; end: number }>({ start: 0, end: 0 });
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
                setSketches(existing.sketches || []);
                setIsDirty(false);
            }
            setLoaded(true);
        });
        return () => {
            active = false;
        };
    }, [isNewParam, params.id]);

    const wordCount = countWords(body);
    const hasContent =
        title.trim().length > 0 ||
        body.trim().length > 0 ||
        images.length > 0 ||
        documents.length > 0 ||
        sketches.length > 0;

    // Only unlock/show the AI transform dock once text has actually been typed,
    // pasted, or extracted from a document (not while extraction is still running).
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
                sketches,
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
        [hasContent, noteId, title, body, images, documents, sketches, createdAt],
    );

    // Autosave every 5 minutes when dirty
    useEffect(() => {
        if (!isDirty || !hasContent) return;
        const interval = setInterval(() => {
            void persistCurrentNote('autosave');
        }, AUTOSAVE_INTERVAL_MS);
        return () => clearInterval(interval);
    }, [isDirty, hasContent, persistCurrentNote]);

    // Flush unsaved note edits locally on unmount (e.g. session expiry / 401 redirect)
    // so the user never loses in-progress work.
    const latestDraftRef = useRef<{
        isDirty: boolean;
        hasContent: boolean;
        payload: StudyNote;
    } | null>(null);
    latestDraftRef.current = {
        isDirty,
        hasContent,
        payload: {
            id: noteId,
            title: title.trim(),
            body,
            images,
            documents,
            createdAt,
            updatedAt: new Date().toISOString(),
        },
    };
    useEffect(() => {
        return () => {
            const draft = latestDraftRef.current;
            if (draft?.isDirty && draft.hasContent) {
                void saveNote(draft.payload);
            }
        };
    }, []);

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

    const openPaywall = useCallback(
        (feature: 'notes_image' | 'notes_doc') => {
            void haptics.selectionAsync();
            if (isGuest) {
                router.push('/(onboarding)/save-study-plan?reason=upgrade' as any);
                return;
            }
            Keyboard.dismiss();
            useUpgradeFlowStore.getState().setPendingAction({ type: feature });
            router.push({
                pathname: '/paywall' as any,
                params: {
                    placement: 'feature_gate_trigger',
                    feature,
                },
            });
        },
        [router, isGuest],
    );

    const isGuestWalkthroughActive =
        isGuest &&
        (walkthroughStep === 'write_note' ||
            walkthroughStep === 'save_note' ||
            walkthroughStep === 'pick_transform' ||
            walkthroughStep === 'trial_active');

    const handleBodyChange = (nextText: string) => {
        // Smart auto-continue for bullets (• ), numbered points (1. ), and checklists (☐ )
        if (nextText.length === body.length + 1 && nextText.endsWith('\n') && nextText.startsWith(body)) {
            const lines = body.split('\n');
            const prevLine = lines[lines.length - 1] ?? '';

            // Pressing Return on an empty list item exits the list cleanly
            if (/^(\s*)(• |☐ |\d+\. )$/.test(prevLine)) {
                const withoutEmpty = lines.slice(0, -1).join('\n');
                setBody(withoutEmpty ? `${withoutEmpty}\n` : '');
                setIsDirty(true);
                return;
            }
            if (prevLine.startsWith('• ')) {
                setBody(`${nextText}• `);
                setIsDirty(true);
                return;
            }
            if (prevLine.startsWith('☐ ')) {
                setBody(`${nextText}☐ `);
                setIsDirty(true);
                return;
            }
            const numMatch = prevLine.match(/^(\d+)\.\s+/);
            if (numMatch) {
                const nextNum = parseInt(numMatch[1], 10) + 1;
                setBody(`${nextText}${nextNum}. `);
                setIsDirty(true);
                return;
            }
        }
        setBody(nextText);
        setIsDirty(true);
    };

    const handleInsertListFormat = useCallback(
        (kind: 'bullet' | 'number' | 'check') => {
            void haptics.selectionAsync();
            setFormatMenuOpen(false);

            const prefixFor = (prevLineText: string) => {
                if (kind === 'bullet') return '• ';
                if (kind === 'check') return '☐ ';
                const prevNum = prevLineText.match(/^(\d+)\.\s+/);
                return `${prevNum ? parseInt(prevNum[1], 10) + 1 : 1}. `;
            };

            if (!body.trim()) {
                setBody(prefixFor(''));
                setIsDirty(true);
                return;
            }

            const cursor = Math.min(bodySelectionRef.current.start || body.length, body.length);
            const lineStart = body.lastIndexOf('\n', Math.max(0, cursor - 1)) + 1;
            const lineEndIdx = body.indexOf('\n', cursor);
            const lineEnd = lineEndIdx === -1 ? body.length : lineEndIdx;
            const currentLine = body.slice(lineStart, lineEnd);

            const prevLineEnd = lineStart > 0 ? lineStart - 1 : -1;
            const prevLineStart =
                prevLineEnd > 0 ? body.lastIndexOf('\n', prevLineEnd - 1) + 1 : 0;
            const prevLine = prevLineEnd >= 0 ? body.slice(prevLineStart, prevLineEnd) : '';

            // Toggle off if the current line already has this exact list prefix
            const existingPrefix = currentLine.match(/^(• |☐ |\d+\. )/);
            const targetPrefix = prefixFor(prevLine);
            let updatedLine: string;
            if (
                existingPrefix &&
                ((kind === 'bullet' && existingPrefix[0] === '• ') ||
                    (kind === 'check' && existingPrefix[0] === '☐ ') ||
                    (kind === 'number' && /^\d+\. $/.test(existingPrefix[0])))
            ) {
                updatedLine = currentLine.slice(existingPrefix[0].length);
            } else if (existingPrefix) {
                updatedLine = targetPrefix + currentLine.slice(existingPrefix[0].length);
            } else {
                updatedLine = targetPrefix + currentLine;
            }

            const nextBody = body.slice(0, lineStart) + updatedLine + body.slice(lineEnd);
            setBody(nextBody);
            setIsDirty(true);
        },
        [body],
    );

    const handleOpenDrawing = useCallback((existing?: NoteSketch) => {
        void haptics.selectionAsync();
        Keyboard.dismiss();
        setFormatMenuOpen(false);
        setEditingSketch(existing ?? null);
        setDrawingModalVisible(true);
    }, []);

    const handleSaveSketch = useCallback((saved: NoteSketch) => {
        setSketches((prev) => {
            const exists = prev.some((s) => s.id === saved.id);
            return exists ? prev.map((s) => (s.id === saved.id ? saved : s)) : [...prev, saved];
        });
        setIsDirty(true);
        setDrawingModalVisible(false);
        setEditingSketch(null);
    }, []);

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
                    if (await checkIsOffline()) {
                        if (combinedContent) {
                            useGuestWalkthroughStore
                                .getState()
                                .setFlashcardNoteContent('offline', combinedContent);
                        }
                        const offlineParams: Record<string, string> = {
                            id: 'offline',
                            autoStart: 'true',
                            topic: cleanTitle,
                            card_count: String(cardCount),
                        };
                        if (firstExtractedDoc?.extractionId) {
                            offlineParams.extraction_id = firstExtractedDoc.extractionId;
                        }
                        router.push({
                            pathname: '/(drawer)/flashcards/[id]' as any,
                            params: offlineParams,
                        });
                        return;
                    }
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
                    getFriendlyErrorMessage(
                        err,
                        'Please check your connection and try again.',
                    ),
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

    // Split note body into editable paragraphs so inline images can sit at any
    // paragraph boundary and shift text smoothly above/below as the user moves them.
    const bodyParagraphs = useMemo(() => {
        if (!body) return [''];
        const byBlankLine = body.split(/\n{2,}/);
        if (byBlankLine.length > 1) return byBlankLine;
        const byLine = body.split('\n');
        return byLine.length > 1 ? byLine : [body];
    }, [body]);

    const paragraphJoiner = useMemo(() => {
        if (!body) return '\n\n';
        return /\n{2,}/.test(body) ? '\n\n' : '\n';
    }, [body]);

    const inlineBlocks = useMemo(() => {
        const totalParagraphs = bodyParagraphs.length;
        const normalizedImages = images.map((img) => ({
            ...img,
            resolvedPos:
                typeof img.afterParagraph === 'number'
                    ? Math.max(0, Math.min(totalParagraphs, img.afterParagraph))
                    : totalParagraphs,
        }));

        // Collect unique paragraph cut points where images live.
        const imagesByPos = new Map<number, typeof normalizedImages>();
        for (const img of normalizedImages) {
            const list = imagesByPos.get(img.resolvedPos) ?? [];
            list.push(img);
            imagesByPos.set(img.resolvedPos, list);
        }

        const cutPoints = Array.from(
            new Set([0, totalParagraphs, ...Array.from(imagesByPos.keys())]),
        ).sort((a, b) => a - b);

        type EditorBlock =
            | {
                  kind: 'text';
                  key: string;
                  startIdx: number;
                  endIdx: number;
                  text: string;
              }
            | {
                  kind: 'image';
                  key: string;
                  image: NoteImage;
                  pos: number;
              };

        const blocks: EditorBlock[] = [];

        for (let i = 0; i < cutPoints.length; i++) {
            const pos = cutPoints[i];
            const imgsAtPos = imagesByPos.get(pos);
            if (imgsAtPos) {
                for (const img of imgsAtPos) {
                    blocks.push({
                        kind: 'image',
                        key: img.id,
                        image: img,
                        pos,
                    });
                }
            }
            if (i < cutPoints.length - 1) {
                const nextPos = cutPoints[i + 1];
                const slice = bodyParagraphs.slice(pos, nextPos).join(paragraphJoiner);
                blocks.push({
                    kind: 'text',
                    key: `seg_${pos}_${nextPos}`,
                    startIdx: pos,
                    endIdx: nextPos,
                    text: slice,
                });
            }
        }

        // Always keep an editable trailing slot if the last block is an image so
        // the user can seamlessly continue writing below any image.
        if (blocks.length > 0 && blocks[blocks.length - 1].kind === 'image') {
            blocks.push({
                kind: 'text',
                key: `seg_tail_${totalParagraphs}`,
                startIdx: totalParagraphs,
                endIdx: totalParagraphs,
                text: '',
            });
        }

        return blocks;
    }, [bodyParagraphs, paragraphJoiner, images]);

    const handleSegmentChange = useCallback(
        (startIdx: number, endIdx: number, nextSegmentText: string) => {
            const before = bodyParagraphs.slice(0, startIdx);
            const after = bodyParagraphs.slice(endIdx);
            const nextParts: string[] = [...before];
            if (nextSegmentText.length > 0 || (before.length === 0 && after.length === 0)) {
                nextParts.push(nextSegmentText);
            }
            nextParts.push(...after);
            const rebuilt = nextParts.join('\n\n').replace(/^\n+/, '');
            handleBodyChange(rebuilt);
        },
        [bodyParagraphs, handleBodyChange],
    );

    const handleMoveImage = useCallback(
        (imageId: string, direction: 'up' | 'down') => {
            void haptics.selectionAsync();
            const maxPos = bodyParagraphs.length;
            setImages((prev) =>
                prev.map((img) => {
                    if (img.id !== imageId) return img;
                    const currentPos =
                        typeof img.afterParagraph === 'number'
                            ? Math.max(0, Math.min(maxPos, img.afterParagraph))
                            : maxPos;
                    const nextPos =
                        direction === 'up'
                            ? Math.max(0, currentPos - 1)
                            : Math.min(maxPos, currentPos + 1);
                    return { ...img, afterParagraph: nextPos };
                }),
            );
            setIsDirty(true);
        },
        [bodyParagraphs.length],
    );

    const handleAddImage = useCallback(async () => {
        if (!isPro) {
            openPaywall('notes_image');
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
                const insertPos =
                    activeParagraphIndex !== null
                        ? Math.max(0, Math.min(bodyParagraphs.length, activeParagraphIndex))
                        : body.trim().length > 0
                          ? bodyParagraphs.length
                          : 0;
                const newImg: NoteImage = {
                    id: `img_${Date.now()}`,
                    uri: savedUri,
                    width: asset.width,
                    height: asset.height,
                    afterParagraph: insertPos,
                };
                setImages((prev) => [...prev, newImg]);
                setIsDirty(true);
            }
        } catch {
            Alert.alert('Image error', 'Could not open your photo library.');
        }
    }, [isPro, openPaywall, activeParagraphIndex, bodyParagraphs.length, body]);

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
                    getFriendlyErrorMessage(
                        err,
                        'Could not extract text from this document.',
                    ),
                );
            } finally {
                setIsExtractingDocId(null);
            }
        },
        [body, title],
    );

    const handleAddDocument = useCallback(async () => {
        if (!isPro && documents.length >= FREE_NOTE_MAX_DOCS) {
            openPaywall('notes_doc');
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

                // Extract document content directly into the note immediately
                void handleExtractDocument(newDoc);
            }
        } catch {
            Alert.alert('Upload error', 'Could not open document picker.');
        }
    }, [isPro, documents.length, openPaywall, handleExtractDocument]);

    // After upgrading from Notes Image or 2nd Doc gate, immediately open the requested picker.
    useFocusEffect(
        useCallback(() => {
            if (!isPro) return;
            const completed = useUpgradeFlowStore
                .getState()
                .consumeCompletedAction(
                    (a) => a.type === 'notes_image' || a.type === 'notes_doc',
                );
            if (!completed) return;
            const timer = setTimeout(() => {
                if (completed.type === 'notes_image') {
                    void handleAddImage();
                } else if (completed.type === 'notes_doc') {
                    void handleAddDocument();
                }
            }, 220);
            return () => clearTimeout(timer);
        }, [isPro, handleAddImage, handleAddDocument]),
    );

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

    const handleToggleSparkMenu = () => {
        if (!hasTransformableContent || isGuestWalkthroughActive) return;
        void haptics.selectionAsync();
        Keyboard.dismiss();
        setSparkMenuOpen((prev) => !prev);
    };

    const handleSelectSpark = (target: 'summary' | 'quiz' | 'flashcards') => {
        setSparkMenuOpen(false);
        void handleTransformNote(target);
    };

    const topBarTopPadding = Math.max(insets.top, 16) + 6;
    const sparkPopoverTop = topBarTopPadding + 48;
    const bottomFadeColors: readonly [string, string, string] = T.isDark
        ? ['rgba(0, 0, 0, 0)', 'rgba(0, 0, 0, 0.78)', '#000000']
        : ['rgba(247, 249, 252, 0)', 'rgba(247, 249, 252, 0.84)', '#F7F9FC'];

    return (
        <KeyboardAvoidingView
            style={[styles.root, { backgroundColor: T.surface }]}
            behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        >
            <StatusBar style={T.statusBarStyle} />

            {/* Top Chrome: Back + Spark + Share PDF */}
            <View style={[styles.topBar, { paddingTop: topBarTopPadding }]}>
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
                    <ArrowLeft size={20} color={T.ink} strokeWidth={2.5} />
                </TouchableOpacity>

                <View style={styles.topRightGroup}>
                    {!isGuestWalkthroughActive ? (
                        <TouchableOpacity
                            activeOpacity={0.78}
                            accessibilityRole="button"
                            accessibilityLabel="Spark study tools from this note"
                            accessibilityState={{
                                expanded: sparkMenuOpen,
                                disabled: !hasTransformableContent,
                            }}
                            disabled={!hasTransformableContent}
                            onPress={handleToggleSparkMenu}
                            style={[
                                styles.sparkPillBtn,
                                sparkMenuOpen && styles.sparkPillBtnActive,
                                !hasTransformableContent && styles.sparkPillBtnDisabled,
                            ]}
                        >
                            {startingTransform ? (
                                <ActivityIndicator size="small" color={T.primary} />
                            ) : (
                                <WandIcon width={18} height={18} />
                            )}
                            <Text style={styles.sparkPillText}>Spark</Text>
                        </TouchableOpacity>
                    ) : null}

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
                                    color={T.primary}
                                />
                            ) : (
                                <Share
                                    size={17}
                                    color={T.primary}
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
                scrollEnabled={!isDraggingImage}
                keyboardDismissMode="on-drag"
                keyboardShouldPersistTaps="handled"
                onScrollBeginDrag={() => {
                    Keyboard.dismiss();
                    if (formatMenuOpen) setFormatMenuOpen(false);
                }}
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
                    placeholderTextColor={T.textMuted}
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

                {/* Quiet Metadata Row (word count + saved timestamp) */}
                <View style={styles.metaRow}>
                    <Text style={styles.metaText}>
                        {`${wordCount} ${wordCount === 1 ? 'word' : 'words'}`}
                        {lastSavedLabel ? `  ·  ${lastSavedLabel}` : ''}
                    </Text>
                </View>

                {/* Body + Inline Moveable Images */}
                {images.length === 0 ? (
                    <TextInput
                        placeholder="Start organizing your ideas..."
                        placeholderTextColor={T.textMuted}
                        value={body}
                        onChangeText={handleBodyChange}
                        onSelectionChange={(e) => {
                            bodySelectionRef.current = e.nativeEvent.selection;
                        }}
                        onFocus={() => setActiveParagraphIndex(bodyParagraphs.length)}
                        multiline
                        textAlignVertical="top"
                        style={styles.bodyInput}
                    />
                ) : (
                    <View style={styles.inlineFlow}>
                        {inlineBlocks.map((block, blockIdx) => {
                            if (block.kind === 'text') {
                                const isFirstText = blockIdx === 0;
                                const isLastBlock = blockIdx === inlineBlocks.length - 1;
                                return (
                                    <TextInput
                                        key={block.key}
                                        placeholder={
                                            isFirstText && !body.trim()
                                                ? 'Start organizing your ideas...'
                                                : isLastBlock
                                                  ? 'Continue writing...'
                                                  : 'Add paragraph...'
                                        }
                                        placeholderTextColor={T.textMuted}
                                        value={block.text}
                                        onChangeText={(next) =>
                                            handleSegmentChange(
                                                block.startIdx,
                                                block.endIdx,
                                                next,
                                            )
                                        }
                                        onFocus={() => setActiveParagraphIndex(block.endIdx)}
                                        multiline
                                        textAlignVertical="top"
                                        style={[
                                            styles.inlineTextSegment,
                                            isLastBlock && styles.inlineTextSegmentTail,
                                        ]}
                                    />
                                );
                            }

                            const { image, pos } = block;
                            const aspectRatio =
                                image.width && image.height && image.height > 0
                                    ? Math.max(0.75, Math.min(2.2, image.width / image.height))
                                    : 4 / 3;

                            return (
                                <DraggableInlineImage
                                    key={block.key}
                                    image={image}
                                    pos={pos}
                                    maxPos={bodyParagraphs.length}
                                    aspectRatio={aspectRatio}
                                    onPreview={() => setPreviewImageUri(image.uri)}
                                    onRemove={() => {
                                        void haptics.selectionAsync();
                                        setImages((prev) =>
                                            prev.filter((i) => i.id !== image.id),
                                        );
                                        setIsDirty(true);
                                    }}
                                    onReposition={(nextPos) => {
                                        setImages((prev) =>
                                            prev.map((i) =>
                                                i.id === image.id
                                                    ? { ...i, afterParagraph: nextPos }
                                                    : i,
                                            ),
                                        );
                                        setIsDirty(true);
                                    }}
                                    onDragActiveChange={setIsDraggingImage}
                                    styles={styles}
                                />
                            );
                        })}
                    </View>
                )}

                {/* Inline Apple Pencil / Stylus Drawings */}
                {sketches.length > 0 ? (
                    <View style={styles.sketchesList}>
                        {sketches.map((sketch) => {
                            const aspect =
                                sketch.width > 0 && sketch.height > 0
                                    ? Math.min(Math.max(sketch.width / sketch.height, 0.75), 1.8)
                                    : 1.35;
                            return (
                                <View key={sketch.id} style={styles.sketchCard}>
                                    <Pressable
                                        accessibilityRole="button"
                                        accessibilityLabel="Edit drawing"
                                        onPress={() => handleOpenDrawing(sketch)}
                                        style={[styles.sketchCanvasPreview, { aspectRatio: aspect }]}
                                    >
                                        <Svg
                                            width="100%"
                                            height="100%"
                                            viewBox={`0 0 ${sketch.width || 360} ${sketch.height || 520}`}
                                        >
                                            {sketch.strokes.map((st) => (
                                                <Path
                                                    key={st.id}
                                                    d={st.d}
                                                    stroke={st.color}
                                                    strokeWidth={st.width}
                                                    strokeOpacity={st.tool === 'highlighter' ? 0.42 : 1}
                                                    strokeLinecap="round"
                                                    strokeLinejoin="round"
                                                    fill="none"
                                                />
                                            ))}
                                        </Svg>
                                    </Pressable>
                                    <TouchableOpacity
                                        activeOpacity={0.78}
                                        accessibilityRole="button"
                                        accessibilityLabel="Remove drawing"
                                        onPress={() => {
                                            void haptics.selectionAsync();
                                            setSketches((prev) =>
                                                prev.filter((s) => s.id !== sketch.id),
                                            );
                                            setIsDirty(true);
                                        }}
                                        style={styles.sketchRemoveBtn}
                                    >
                                        <X size={13} color="#FFFFFF" strokeWidth={2.6} />
                                    </TouchableOpacity>
                                </View>
                            );
                        })}
                    </View>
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
                                        {extracting ? (
                                            <ExtractionProgressBar
                                                trackColor={T.borderLight}
                                                fillColor={T.primary}
                                            />
                                        ) : doc.size ? (
                                            <Text style={styles.docSize}>
                                                {Math.max(1, Math.round(doc.size / 1024))} KB
                                            </Text>
                                        ) : null}
                                    </View>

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
                                            color={T.textMuted}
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
                        <View style={styles.floatingCirclesRow}>
                            <FloatingTransformCircle
                                label="Summary"
                                icon={LibraryResearchIcon}
                                delayMs={0}
                                onPress={() => void handleTransformNote('summary')}
                                styles={styles}
                            />
                            <FloatingTransformCircle
                                label="Quiz"
                                icon={EducationDegreeIcon}
                                delayMs={180}
                                onPress={() => void handleTransformNote('quiz')}
                                styles={styles}
                            />
                            <FloatingTransformCircle
                                label="Flashcards"
                                icon={DrawerInboxIcon}
                                delayMs={360}
                                onPress={() => void handleTransformNote('flashcards')}
                                styles={styles}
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
                /* Soft Bottom Fade + Unified Liquid Glass Attach Pill + Appearing 3D Save Capsule */
                <>
                    <LinearGradient
                        pointerEvents="none"
                        colors={bottomFadeColors}
                        locations={[0, 0.55, 1]}
                        style={[
                            styles.bottomFade,
                            { height: Math.max(insets.bottom, 12) + 86 },
                        ]}
                    />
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

                        {/* Compact Floating Bullet / Numbered Points Popover */}
                        {formatMenuOpen ? (
                            <View
                                style={[
                                    styles.formatPopoverWrap,
                                    { bottom: Math.max(insets.bottom, 12) + 64 },
                                ]}
                            >
                                <Glass
                                    glassEffectStyle="regular"
                                    interactive
                                    fallbackColor={T.glassFallback}
                                    style={styles.attachDockGlass}
                                >
                                    <View style={styles.attachDockRow}>
                                        <TouchableOpacity
                                            activeOpacity={0.75}
                                            accessibilityRole="button"
                                            accessibilityLabel="Insert bullet point"
                                            onPress={() => handleInsertListFormat('bullet')}
                                            style={styles.attachDockBtn}
                                        >
                                            <List size={16} color={T.primary} strokeWidth={2.4} />
                                            <Text style={styles.attachBtnText}>Bullet</Text>
                                        </TouchableOpacity>
                                        <View style={styles.attachDockDivider} />
                                        <TouchableOpacity
                                            activeOpacity={0.75}
                                            accessibilityRole="button"
                                            accessibilityLabel="Insert numbered point"
                                            onPress={() => handleInsertListFormat('number')}
                                            style={styles.attachDockBtn}
                                        >
                                            <ListOrdered size={16} color={T.primary} strokeWidth={2.4} />
                                            <Text style={styles.attachBtnText}>1. 2. 3.</Text>
                                        </TouchableOpacity>
                                        <View style={styles.attachDockDivider} />
                                        <TouchableOpacity
                                            activeOpacity={0.75}
                                            accessibilityRole="button"
                                            accessibilityLabel="Insert checklist item"
                                            onPress={() => handleInsertListFormat('check')}
                                            style={styles.attachDockBtn}
                                        >
                                            <CheckSquare size={16} color={T.primary} strokeWidth={2.4} />
                                            <Text style={styles.attachBtnText}>Check</Text>
                                        </TouchableOpacity>
                                    </View>
                                </Glass>
                            </View>
                        ) : null}

                        {/* Single Unified Liquid Glass Attach Pill (Image | Doc | List | Draw) */}
                        <Glass
                            glassEffectStyle="regular"
                            interactive={!isGuestWalkthroughActive}
                            fallbackColor={T.glassFallback}
                            style={styles.attachDockGlass}
                        >
                            <View style={styles.attachDockRow}>
                                <TouchableOpacity
                                    activeOpacity={0.75}
                                    accessibilityRole="button"
                                    accessibilityLabel={
                                        isPro
                                            ? 'Attach image'
                                            : 'Attach image, Pro plan required'
                                    }
                                    disabled={isGuestWalkthroughActive}
                                    onPress={handleAddImage}
                                    style={[
                                        styles.attachDockBtn,
                                        isGuestWalkthroughActive && { opacity: 0.32 },
                                    ]}
                                >
                                    <PictureIcon width={19} height={19} />
                                    <Text style={styles.attachBtnText}>Image</Text>
                                    {!isPro ? (
                                        <View style={styles.lockBadge}>
                                            <Lock
                                                size={10}
                                                color={T.accentInk}
                                                strokeWidth={2.7}
                                            />
                                        </View>
                                    ) : null}
                                </TouchableOpacity>

                                <View style={styles.attachDockDivider} />

                                <TouchableOpacity
                                    activeOpacity={0.75}
                                    accessibilityRole="button"
                                    accessibilityLabel={
                                        docsLocked
                                            ? 'Attach document, Pro plan required for multiple documents'
                                            : 'Attach document'
                                    }
                                    onPress={handleAddDocument}
                                    style={styles.attachDockBtn}
                                >
                                    <CloudDataTransferIcon width={19} height={19} />
                                    <Text style={styles.attachBtnText}>Doc</Text>
                                    {docsLocked ? (
                                        <View style={styles.lockBadge}>
                                            <Lock
                                                size={10}
                                                color={T.accentInk}
                                                strokeWidth={2.7}
                                            />
                                        </View>
                                    ) : null}
                                </TouchableOpacity>

                                <View style={styles.attachDockDivider} />

                                <TouchableOpacity
                                    activeOpacity={0.75}
                                    accessibilityRole="button"
                                    accessibilityLabel="Format bullets and points"
                                    onPress={() => {
                                        void haptics.selectionAsync();
                                        setFormatMenuOpen((prev) => !prev);
                                    }}
                                    style={styles.attachDockIconBtn}
                                >
                                    <BulletsIcon width={20} height={20} />
                                </TouchableOpacity>

                                <View style={styles.attachDockDivider} />

                                <TouchableOpacity
                                    activeOpacity={0.75}
                                    accessibilityRole="button"
                                    accessibilityLabel="Draw with Apple Pencil or finger"
                                    onPress={() => handleOpenDrawing()}
                                    style={styles.attachDockIconBtn}
                                >
                                    <PenIcon width={20} height={20} />
                                </TouchableOpacity>
                            </View>
                        </Glass>

                        {/* Appearing 3D Gold/Cobalt Save Capsule (morphs into Check before disappearing) */}
                        <Animated.View
                            pointerEvents={saveCapsuleVisible ? 'auto' : 'none'}
                            style={capsuleAnimatedStyle}
                        >
                            <Pressable
                                accessibilityRole="button"
                                accessibilityLabel={
                                    saveMorphState === 'saved' ? 'Saved' : 'Save note'
                                }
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
                                                saveMorphState === 'saved' &&
                                                    styles.capsuleFaceMorphed,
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
                                                <Text
                                                    numberOfLines={1}
                                                    style={styles.capsuleLabel}
                                                >
                                                    Save
                                                </Text>
                                            ) : null}
                                        </View>
                                    </View>
                                </Animated.View>
                            </Pressable>
                        </Animated.View>
                    </View>
                </>
            )}

            {/* Apple Pencil / Stylus / Finger Drawing Modal */}
            <NoteDrawingModal
                visible={drawingModalVisible}
                initialSketch={editingSketch}
                onClose={() => {
                    setDrawingModalVisible(false);
                    setEditingSketch(null);
                }}
                onSave={handleSaveSketch}
            />

            {/* Top-Right Anchored Spark Menu (matches Home CreateBottomSheet Glass design) */}
            <Modal
                visible={sparkMenuOpen}
                transparent
                animationType="fade"
                statusBarTranslucent
                onRequestClose={() => setSparkMenuOpen(false)}
            >
                <View style={styles.sparkModalOverlay}>
                    <Pressable
                        accessibilityRole="button"
                        accessibilityLabel="Close Spark menu"
                        onPress={() => setSparkMenuOpen(false)}
                        style={StyleSheet.absoluteFill}
                    />
                    <Glass
                        glassEffectStyle="regular"
                        interactive
                        fallbackColor={T.glassFallback}
                        style={[styles.sparkMenuCard, { top: sparkPopoverTop }]}
                    >
                        {(
                            [
                                {
                                    key: 'summary',
                                    label: 'Summary',
                                    icon: LibraryResearchIcon,
                                },
                                {
                                    key: 'quiz',
                                    label: 'Quiz',
                                    icon: EducationDegreeIcon,
                                },
                                {
                                    key: 'flashcards',
                                    label: 'Flashcards',
                                    icon: DrawerInboxIcon,
                                },
                            ] as const
                        ).map(({ key, label, icon: ActionIcon }, index) => (
                            <View key={key}>
                                <Pressable
                                    accessibilityRole="button"
                                    accessibilityLabel={`Spark ${label}`}
                                    onPress={() => handleSelectSpark(key)}
                                    style={styles.sparkMenuItem}
                                >
                                    {({ pressed }) => (
                                        <View
                                            style={[
                                                styles.sparkMenuItemContent,
                                                pressed && styles.sparkMenuItemPressed,
                                            ]}
                                        >
                                            <Animated.View
                                                style={[
                                                    styles.sparkMenuIcon,
                                                    {
                                                        transform: [
                                                            { scale: pressed ? 0.92 : 1 },
                                                        ],
                                                        transitionProperty: 'transform',
                                                        transitionDuration: '120ms',
                                                        transitionTimingFunction: 'ease-out',
                                                    },
                                                ]}
                                            >
                                                <ActionIcon width={30} height={30} />
                                            </Animated.View>
                                            <Text
                                                numberOfLines={1}
                                                style={styles.sparkMenuLabel}
                                            >
                                                {label}
                                            </Text>
                                        </View>
                                    )}
                                </Pressable>
                                {index < 2 ? (
                                    <View style={styles.sparkMenuSeparator} />
                                ) : null}
                            </View>
                        ))}
                    </Glass>
                </View>
            </Modal>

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

const createStyles = (T: DashboardTheme) =>
    StyleSheet.create({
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
            backgroundColor: T.card,
            borderWidth: 1,
            borderColor: T.borderLight,
            alignItems: 'center',
            justifyContent: 'center',
            ...T.cardShadow,
        },
        sparkPillBtn: {
            flexDirection: 'row',
            alignItems: 'center',
            gap: 6,
            height: 40,
            paddingHorizontal: 14,
            borderRadius: T.radii.pill,
            borderCurve: 'continuous',
            backgroundColor: T.card,
            borderWidth: 1,
            borderColor: T.borderLight,
            ...T.cardShadow,
        },
        sparkPillBtnActive: {
            backgroundColor: T.accentSubtle,
            borderColor: T.accentBorder,
        },
        sparkPillBtnDisabled: {
            opacity: 0.45,
        },
        sparkPillText: {
            fontFamily: 'Allo-Bold',
            fontSize: 13.5,
            color: T.ink,
        },
        iconActionBtn: {
            width: 40,
            height: 40,
            borderRadius: 20,
            borderCurve: 'continuous',
            backgroundColor: T.card,
            borderWidth: 1,
            borderColor: T.borderLight,
            alignItems: 'center',
            justifyContent: 'center',
            ...T.cardShadow,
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
            color: T.ink,
            padding: 0,
        },
        metaRow: {
            flexDirection: 'row',
            alignItems: 'center',
            flexWrap: 'wrap',
            gap: 8,
            marginTop: -6,
            marginBottom: 2,
        },
        metaText: {
            fontFamily: 'Allo-Medium',
            fontSize: 12.5,
            color: T.textMuted,
            fontVariant: ['tabular-nums'],
        },
        metaTextWarning: {
            fontFamily: 'Allo-Bold',
            color: T.isDark ? T.accent : '#B45309',
        },
        metaUpgradeChip: {
            paddingHorizontal: 9,
            paddingVertical: 3,
            borderRadius: T.radii.pill,
            borderCurve: 'continuous',
            backgroundColor: T.accentSubtle,
            borderWidth: 1,
            borderColor: T.accentBorder,
        },
        metaUpgradeText: {
            fontFamily: 'Allo-Bold',
            fontSize: 11.5,
            color: T.accentInk,
        },
        trimNoticeText: {
            fontFamily: 'Allo-Medium',
            fontSize: 12,
            lineHeight: 17,
            color: T.isDark ? T.accent : '#B45309',
            marginTop: -6,
        },
        bodyInput: {
            fontFamily: 'Allo-Medium',
            fontSize: 16,
            lineHeight: 24,
            color: T.ink,
            minHeight: 360,
            padding: 0,
        },
        inlineFlow: {
            gap: 14,
            minHeight: 360,
        },
        inlineTextSegment: {
            fontFamily: 'Allo-Medium',
            fontSize: 16,
            lineHeight: 24,
            color: T.ink,
            minHeight: 28,
            padding: 0,
        },
        inlineTextSegmentTail: {
            minHeight: 160,
        },
        inlineImageCard: {
            position: 'relative',
            width: '100%',
            borderRadius: 20,
            borderCurve: 'continuous',
            overflow: 'hidden',
            backgroundColor: T.surfaceSubtle,
            borderWidth: 1,
            borderColor: T.borderLight,
        },
        inlineImage: {
            width: '100%',
            maxHeight: 340,
            backgroundColor: T.surfaceSubtle,
        },
        inlineImageControls: {
            position: 'absolute',
            top: 10,
            right: 10,
            flexDirection: 'row',
            alignItems: 'center',
            gap: 6,
            paddingHorizontal: 6,
            paddingVertical: 5,
            borderRadius: 999,
            backgroundColor: 'rgba(16, 27, 84, 0.72)',
        },
        inlineImgActionBtn: {
            width: 26,
            height: 26,
            borderRadius: 13,
            alignItems: 'center',
            justifyContent: 'center',
            backgroundColor: 'rgba(255, 255, 255, 0.14)',
        },
        inlineImgActionBtnDisabled: {
            opacity: 0.34,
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
            borderRadius: T.radii.tile,
            borderCurve: 'continuous',
            backgroundColor: T.card,
            borderWidth: 1,
            borderColor: T.borderLight,
            ...T.cardShadow,
        },
        docTextCol: {
            flex: 1,
        },
        docName: {
            fontFamily: 'Allo-Bold',
            fontSize: 14,
            color: T.ink,
        },
        docSize: {
            fontFamily: 'Allo-Medium',
            fontSize: 11.5,
            color: T.textMuted,
            fontVariant: ['tabular-nums'],
            marginTop: 1,
        },
        extractPill: {
            paddingHorizontal: 11,
            paddingVertical: 6,
            borderRadius: T.radii.pill,
            borderCurve: 'continuous',
            backgroundColor: T.surface,
            borderWidth: 1,
            borderColor: T.border,
            minWidth: 66,
            alignItems: 'center',
        },
        extractPillText: {
            fontFamily: 'Allo-Bold',
            fontSize: 12,
            color: T.primary,
        },
        docRemoveBtn: {
            width: 30,
            height: 30,
            alignItems: 'center',
            justifyContent: 'center',
        },
        bottomFade: {
            position: 'absolute',
            left: 0,
            right: 0,
            bottom: 0,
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
        attachDockGlass: {
            borderRadius: T.radii.pill,
            borderCurve: 'continuous',
            overflow: 'hidden',
            borderWidth: StyleSheet.hairlineWidth,
            borderColor: T.glassBorder,
        },
        attachDockRow: {
            flexDirection: 'row',
            alignItems: 'center',
            height: 46,
            paddingHorizontal: 4,
        },
        attachDockBtn: {
            flexDirection: 'row',
            alignItems: 'center',
            gap: 6,
            height: 46,
            paddingHorizontal: 12,
        },
        attachDockIconBtn: {
            alignItems: 'center',
            justifyContent: 'center',
            height: 46,
            paddingHorizontal: 13,
        },
        formatPopoverWrap: {
            position: 'absolute',
            left: 20,
            zIndex: 30,
        },
        sketchesList: {
            marginTop: 18,
            gap: 12,
        },
        sketchCard: {
            position: 'relative',
            borderRadius: T.radii.tile,
            borderCurve: 'continuous',
            backgroundColor: T.card,
            borderWidth: 1,
            borderColor: T.borderLight,
            overflow: 'hidden',
            ...T.cardShadow,
        },
        sketchCanvasPreview: {
            width: '100%',
        },
        sketchRemoveBtn: {
            position: 'absolute',
            top: 10,
            right: 10,
            width: 26,
            height: 26,
            borderRadius: 13,
            backgroundColor: 'rgba(16, 27, 84, 0.72)',
            alignItems: 'center',
            justifyContent: 'center',
        },
        attachDockDivider: {
            width: StyleSheet.hairlineWidth,
            height: 20,
            backgroundColor: T.border,
        },
        attachBtnText: {
            fontFamily: 'Allo-Bold',
            fontSize: 13.5,
            color: T.ink,
        },
        lockBadge: {
            width: 18,
            height: 18,
            borderRadius: 9,
            borderCurve: 'continuous',
            backgroundColor: T.accentSoft,
            borderWidth: 1,
            borderColor: T.isDark ? T.accentBorder : '#FFC21C',
            alignItems: 'center',
            justifyContent: 'center',
        },
        capsuleBase: {
            backgroundColor: T.primarySolid,
            borderRadius: 24,
            borderCurve: 'continuous',
            paddingBottom: 4,
            shadowColor: T.isDark ? '#000000' : '#101B54',
            shadowOffset: { width: 0, height: 5 },
            shadowOpacity: T.isDark ? 0.36 : 0.16,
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
            borderColor: T.primarySolid,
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
            backgroundColor: T.primarySolid,
            alignItems: 'center',
            justifyContent: 'center',
        },
        capsuleLabel: {
            fontFamily: 'Allo-Bold',
            fontSize: 15,
            color: T.goldCtaText,
        },
        previewOverlay: {
            flex: 1,
            backgroundColor: T.isDark ? 'rgba(0, 0, 0, 0.94)' : 'rgba(16, 27, 84, 0.92)',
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
        sparkModalOverlay: {
            flex: 1,
            backgroundColor: T.isDark ? 'rgba(0,0,0,0.58)' : 'rgba(16,27,84,0.18)',
        },
        sparkMenuCard: {
            position: 'absolute',
            right: 20,
            width: 224,
            paddingHorizontal: 12,
            paddingVertical: 8,
            borderRadius: T.radii.popover,
            borderCurve: 'continuous',
            borderWidth: StyleSheet.hairlineWidth,
            borderColor: T.glassBorderScrolled,
            overflow: 'hidden',
        },
        sparkMenuItem: {
            width: '100%',
        },
        sparkMenuItemContent: {
            width: '100%',
            minHeight: 56,
            flexDirection: 'row',
            alignItems: 'center',
            paddingHorizontal: 8,
            borderRadius: T.radii.control,
            borderCurve: 'continuous',
        },
        sparkMenuItemPressed: {
            backgroundColor: T.rowHighlight,
        },
        sparkMenuIcon: {
            width: 36,
            height: 36,
            backgroundColor: 'transparent',
            alignItems: 'center',
            justifyContent: 'center',
        },
        sparkMenuLabel: {
            flexShrink: 1,
            marginLeft: 12,
            fontFamily: 'Allo-Bold',
            fontSize: 15,
            lineHeight: 19,
            color: T.ink,
            textAlign: 'left',
        },
        sparkMenuSeparator: {
            height: StyleSheet.hairlineWidth,
            backgroundColor: T.borderLight,
            marginHorizontal: 8,
            marginVertical: 4,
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
            backgroundColor: T.isDark ? 'rgba(0, 0, 0, 0.68)' : 'rgba(16, 27, 84, 0.52)',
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
            backgroundColor: T.cardElevated,
            borderWidth: 2.5,
            borderColor: T.accent,
            alignItems: 'center',
            justifyContent: 'center',
            shadowColor: T.accent,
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
            backgroundColor: T.isDark ? T.cardElevated : T.ink,
            borderWidth: 1.5,
            borderColor: T.accent,
        },
        startingPillText: {
            fontFamily: 'Allo-Bold',
            fontSize: 13,
            color: '#FFFFFF',
        },
    });
