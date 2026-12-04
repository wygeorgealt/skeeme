import React, { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import {
    ActivityIndicator,
    Alert,
    type NativeScrollEvent,
    type NativeSyntheticEvent,
    Pressable,
    ScrollView,
    StyleSheet,
    type TextInput as RNTextInput,
    TouchableOpacity,
    View,
} from 'react-native';
import Animated, {
    Extrapolation,
    interpolate,
    useAnimatedStyle,
    useReducedMotion,
    useSharedValue,
    withSequence,
    withSpring,
    withTiming,
} from 'react-native-reanimated';
import { BlurView } from 'expo-blur';
import { LinearGradient } from 'expo-linear-gradient';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';
import { router, useLocalSearchParams } from 'expo-router';
import { ArrowLeft, Check, Share } from 'lucide-react-native';
import * as DocumentPicker from 'expo-document-picker';
import * as Print from 'expo-print';
import * as Sharing from 'expo-sharing';
import PenIcon from '@/assets/icons/streamline-stickies-duo/Pen--Streamline-Stickies.svg';
import CloudDataTransferIcon from '@/assets/icons/streamline-stickies-duo/Cloud-Data-Transfer--Streamline-Stickies.svg';
import LibraryResearchIcon from '@/assets/icons/streamline-stickies-duo/Library-Research--Streamline-Stickies.svg';
import GraphBarIcon from '@/assets/icons/streamline-stickies-duo/Graph-Bar--Streamline-Stickies.svg';
import EducationDegreeIcon from '@/assets/icons/streamline-stickies-duo/Education-Degree--Streamline-Stickies.svg';
import DrawerInboxIcon from '@/assets/icons/streamline-stickies-duo/Drawer-Inbox--Streamline-Stickies.svg';
import WandIcon from '@/assets/icons/streamline-stickies-duo/Wand--Streamline-Stickies.svg';
import CancelIcon from '@/assets/icons/streamline-stickies-duo/Cancel-2--Streamline-Stickies.svg';
import { FloatingSaveCapsule } from '@/components/dashboard/FloatingSaveCapsule';
import { Glass } from '@/components/ui/Glass';
import { SkeemyGenerationState } from '@/components/ui/SkeemyGenerationState';
import { MathText, formatMathPlainText } from '@/components/ui/MathText';
import { Text } from '@/components/ui/Text';
import { TextInput } from '@/components/ui/TextInput';
import { useDashboardTheme, type DashboardTheme } from '@/components/dashboard/dashboardTokens';
import { haptics } from '@/lib/haptics';
import { posthog } from '@/lib/posthog';
import {
    OFFLINE_ERROR_MESSAGE,
    api,
    checkIsOffline,
    getFriendlyErrorMessage,
    isCurrentlyOffline,
    isNetworkUnavailableError,
} from '@/lib/api';
import {
    AiSummary,
    getStoredSummaries,
    getSummaryById,
    generateAiSummary,
    deleteSummary,
    SummaryError,
} from '@/lib/summaryService';
import { celebrateDailyBrightnessCompletion } from '@/lib/dailyBrightness';
import { recordDailyGlowEvent } from '@/lib/dailyGlowTasks';
import { useAuthStore } from '@/store/authStore';
import { useGuestWalkthroughStore } from '@/store/guestWalkthroughStore';

function escapeHtml(raw: string): string {
    return raw
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
}

function buildSummaryPdfHtml(summary: AiSummary): string {
    const title = escapeHtml(formatMathPlainText(summary.title || 'Study Summary'));
    const concept = escapeHtml(formatMathPlainText(summary.conceptText || ''));

    const keyPointsHtml = (summary.keyPoints || [])
        .map(
            (pt, idx) => `
            <div class="point">
                <div class="point-num">${String(idx + 1).padStart(2, '0')}</div>
                <div class="point-text">${escapeHtml(formatMathPlainText(pt))}</div>
            </div>`,
        )
        .join('');

    const mainFormulaHtml = summary.mainFormula
        ? `
        <div class="section-label">CORE FORMULA</div>
        <div class="formula-box">
            <div class="formula-expr">${escapeHtml(formatMathPlainText(summary.mainFormula.expression))}</div>
            ${
                summary.mainFormula.variables?.length
                    ? `<div class="vars">${summary.mainFormula.variables
                          .map((v) => `<span class="var-chip">${escapeHtml(formatMathPlainText(v.label))}</span>`)
                          .join('')}</div>`
                    : ''
            }
        </div>`
        : '';

    const relatedFormulasHtml =
        summary.relatedFormulas && summary.relatedFormulas.length > 0
            ? `
        <div class="section-label">IMPORTANT FORMULAS</div>
        <div class="formula-grid">
            ${summary.relatedFormulas
                .map(
                    (rf) => `
                <div class="rf-card">
                    <div class="rf-title">${escapeHtml(formatMathPlainText(rf.title))}</div>
                    <div class="rf-expr">${escapeHtml(formatMathPlainText(rf.expression))}</div>
                </div>`,
                )
                .join('')}
        </div>`
            : '';

    const mindmapHtml =
        summary.mindmapNodes && summary.mindmapNodes.length > 0
            ? `
        <div class="section-label">MIND MAP</div>
        <div class="mindmap">
            ${summary.mindmapNodes
                .map(
                    (node, idx) => `
                <div class="node">
                    <div class="node-title">${idx + 1}. ${escapeHtml(formatMathPlainText(node.title))}</div>
                    <div class="node-desc">${escapeHtml(formatMathPlainText(node.desc))}</div>
                </div>`,
                )
                .join('')}
        </div>`
            : '';

    return `<!DOCTYPE html>
<html>
<head>
<meta charset="utf-8" />
<style>
  body { font-family: -apple-system, BlinkMacSystemFont, "Helvetica Neue", Arial, sans-serif; color: #101B54; background: #FFFFFF; padding: 36px 40px; margin: 0; line-height: 1.55; }
  .brand { font-size: 11px; font-weight: 800; letter-spacing: 1.4px; color: #0755B5; text-transform: uppercase; margin-bottom: 8px; }
  h1 { font-size: 28px; font-weight: 900; letter-spacing: -0.6px; margin: 0 0 22px 0; color: #101B54; }
  .section-label { font-size: 11px; font-weight: 800; letter-spacing: 1px; color: #8492A6; text-transform: uppercase; margin: 24px 0 10px 0; }
  .big-idea { background: #F7F9FC; border-left: 4px solid #FFD500; border-radius: 12px; padding: 16px 18px; font-size: 14.5px; color: #101B54; }
  .points { border: 1px solid #E6ECF5; border-radius: 14px; overflow: hidden; }
  .point { display: flex; align-items: flex-start; gap: 12px; padding: 12px 16px; border-bottom: 1px solid #E6ECF5; }
  .point:last-child { border-bottom: none; }
  .point-num { font-size: 11px; font-weight: 800; color: #0755B5; background: #F1F5FA; border-radius: 999px; padding: 3px 8px; flex-shrink: 0; }
  .point-text { font-size: 13.5px; color: #101B54; }
  .formula-box { border: 1.5px solid #FFE28A; background: #FFFDF5; border-radius: 14px; padding: 18px; text-align: center; }
  .formula-expr { font-size: 20px; font-weight: 800; color: #101B54; }
  .vars { margin-top: 10px; display: flex; flex-wrap: wrap; gap: 6px; justify-content: center; }
  .var-chip { font-size: 11.5px; color: #52607A; background: #F1F5FA; border-radius: 8px; padding: 4px 10px; }
  .formula-grid { display: flex; flex-wrap: wrap; gap: 10px; }
  .rf-card { flex: 1 1 45%; border: 1px solid #E6ECF5; border-radius: 12px; padding: 12px 14px; background: #FFFFFF; }
  .rf-title { font-size: 13px; font-weight: 800; color: #101B54; margin-bottom: 4px; }
  .rf-expr { font-size: 12.5px; color: #52607A; }
  .mindmap { display: flex; flex-direction: column; gap: 10px; }
  .node { border: 1px solid #E6ECF5; border-radius: 12px; padding: 12px 14px; }
  .node-title { font-size: 14px; font-weight: 800; color: #101B54; margin-bottom: 3px; }
  .node-desc { font-size: 13px; color: #52607A; }
</style>
</head>
<body>
  <div class="brand">SKEEME STUDY SUMMARY</div>
  <h1>${title}</h1>
  <div class="big-idea">${concept}</div>
  ${keyPointsHtml ? `<div class="section-label">KEY TAKEAWAYS</div><div class="points">${keyPointsHtml}</div>` : ''}
  ${mainFormulaHtml}
  ${relatedFormulasHtml}
  ${mindmapHtml}
</body>
</html>`;
}

export default function SummaryScreen() {
    const T = useDashboardTheme();
    const styles = useMemo(() => createStyles(T), [T]);
    const insets = useSafeAreaInsets();
    const reduceMotion = useReducedMotion();
    const params = useLocalSearchParams<{
        topic?: string;
        fromNote?: string;
        autoStart?: string;
        summaryId?: string;
    }>();
    const isGuest = useAuthStore((s) => s.isGuest);
    const user = useAuthStore((s) => s.user);
    const isPro =
        !isGuest &&
        (user?.plan_name === 'pro' ||
            user?.plan_name === 'max' ||
            user?.is_premium === true);
    const [mode, setMode] = useState<'topic' | 'file'>('topic');
    const [topic, setTopic] = useState(params.topic || '');
    const [fromNoteLabel, setFromNoteLabel] = useState<string | null>(null);
    const [isAutoGenerating, setIsAutoGenerating] = useState(
        params.fromNote === 'true' &&
            params.autoStart === 'true' &&
            !isCurrentlyOffline(),
    );
    const [autoGenError, setAutoGenError] = useState<string | null>(null);
    const [selectedFile, setSelectedFile] = useState<DocumentPicker.DocumentPickerAsset | null>(
        null,
    );
    const [viewingSummary, setViewingSummary] = useState<AiSummary | null>(null);
    const [openedFromCreator, setOpenedFromCreator] = useState(false);
    const [pastSummaries, setPastSummaries] = useState<AiSummary[]>([]);
    const [activeTab, setActiveTab] = useState<'notes' | 'mindmap'>('notes');
    const [checkedPoints, setCheckedPoints] = useState<Record<number, boolean>>({});
    const [isExportingPdf, setIsExportingPdf] = useState(false);
    const [quizBtnPressed, setQuizBtnPressed] = useState(false);
    const [flashcardsBtnPressed, setFlashcardsBtnPressed] = useState(false);
    const [isViewerScrolled, setIsViewerScrolled] = useState(false);

    const inputRef = useRef<RNTextInput>(null);
    const isViewerScrolledRef = useRef(false);
    const viewerScrollY = useSharedValue(0);
    const pendingSummaryRef = useRef<AiSummary | null>(null);
    const noteContentRef = useRef<string | null>(null);
    const noteExtractionIdRef = useRef<string | null>(null);
    const autoGenPayloadRef = useRef<{
        topic: string;
        content: string | null;
        extractionId: string | null;
    } | null>(null);

    const runAutoSummaryGeneration = useCallback(
        async (payload: {
            topic: string;
            content: string | null;
            extractionId: string | null;
        }) => {
            autoGenPayloadRef.current = payload;
            setAutoGenError(null);

            // If offline, skip the thumbs-up mascot and jump straight to the red sad mascot.
            if (await checkIsOffline()) {
                setIsAutoGenerating(false);
                setAutoGenError(OFFLINE_ERROR_MESSAGE);
                return;
            }

            setIsAutoGenerating(true);
            const minAnimDelay = reduceMotion
                ? Promise.resolve()
                : new Promise<void>((resolve) => setTimeout(resolve, 5200));

            Promise.all([
                generateAiSummary(
                    payload.topic,
                    payload.extractionId,
                    undefined,
                    celebrateDailyBrightnessCompletion,
                    payload.content,
                ),
                minAnimDelay,
            ])
                .then(async ([summary]) => {
                    posthog.capture('summary_generated', {
                        source: payload.extractionId
                            ? 'file'
                            : payload.content
                              ? 'note'
                              : 'topic',
                    });
                    void recordDailyGlowEvent({
                        type: 'summary_generated',
                        fromNote: Boolean(payload.content),
                        fromFile: Boolean(payload.extractionId),
                        wordCount: payload.content
                            ? payload.content.trim().split(/\s+/).filter(Boolean).length
                            : undefined,
                    });
                    setOpenedFromCreator(true);
                    setActiveTab('notes');
                    setViewingSummary(summary);
                    noteContentRef.current = null;
                    noteExtractionIdRef.current = null;
                    setFromNoteLabel(null);
                    setIsAutoGenerating(false);
                    const stored = await getStoredSummaries();
                    setPastSummaries(stored);
                    if (useAuthStore.getState().isGuest) {
                        void useGuestWalkthroughStore.getState().advanceTo('trial_used');
                    }
                })
                .catch((e: any) => {
                    setIsAutoGenerating(false);
                    if (e instanceof SummaryError && e.code === 'daily_limit_reached') {
                        return;
                    }
                    const message = isNetworkUnavailableError(e)
                        ? OFFLINE_ERROR_MESSAGE
                        : e instanceof SummaryError && e.code === 'non_educational'
                          ? 'Skeemy summaries are for study subjects like maths, science, history, languages and exam prep.'
                          : e instanceof SummaryError && e.code === 'incomplete'
                            ? 'The AI returned an incomplete summary. Please try again.'
                            : 'Could not reach the study server. Check your connection and try again.';
                    setAutoGenError(message);
                });
        },
        [reduceMotion],
    );

    useEffect(() => {
        if (!params.summaryId) return;
        let active = true;
        void getSummaryById(String(params.summaryId)).then((found) => {
            if (!active || !found) return;
            setOpenedFromCreator(false);
            setActiveTab('notes');
            setViewingSummary(found);
            void recordDailyGlowEvent({ type: 'summary_opened' });
        });
        return () => {
            active = false;
        };
    }, [params.summaryId]);

    useEffect(() => {
        if (params.fromNote !== 'true') return;
        const payload = useGuestWalkthroughStore
            .getState()
            .consumePendingTransform('summary');
        if (!payload) {
            setIsAutoGenerating(false);
            return;
        }
        setViewingSummary(null);
        setMode('topic');
        const resolvedTopic = payload.title?.trim() || 'My Study Note';
        setTopic(resolvedTopic);
        setFromNoteLabel(resolvedTopic);
        noteContentRef.current = payload.content || null;
        noteExtractionIdRef.current = payload.extractionId || null;

        if (params.autoStart === 'true') {
            runAutoSummaryGeneration({
                topic: resolvedTopic,
                content: payload.content || null,
                extractionId: payload.extractionId || null,
            });
        }
    }, [params.fromNote, params.autoStart, runAutoSummaryGeneration]);

    useEffect(() => {
        setCheckedPoints({});
    }, [viewingSummary?.id]);

    useEffect(() => {
        viewerScrollY.value = 0;
        isViewerScrolledRef.current = false;
        setIsViewerScrolled(false);
    }, [viewingSummary?.id, activeTab, viewerScrollY]);

    const handleViewerScroll = useCallback(
        (event: NativeSyntheticEvent<NativeScrollEvent>) => {
            const y = Math.max(0, event.nativeEvent.contentOffset.y);
            viewerScrollY.value = y;
            if (!isViewerScrolledRef.current && y > 8) {
                isViewerScrolledRef.current = true;
                setIsViewerScrolled(true);
            } else if (isViewerScrolledRef.current && y <= 2) {
                isViewerScrolledRef.current = false;
                setIsViewerScrolled(false);
            }
        },
        [viewerScrollY],
    );

    const dockFadeAnimatedStyle = useAnimatedStyle(() => ({
        opacity: reduceMotion
            ? 1
            : interpolate(
                  viewerScrollY.value,
                  [0, 32],
                  [0.74, 1],
                  Extrapolation.CLAMP,
              ),
    }));

    const dockFadeColors = useMemo(
        () =>
            T.isDark
                ? ([
                      'rgba(0, 0, 0, 0)',
                      'rgba(0, 0, 0, 0.54)',
                      'rgba(0, 0, 0, 0.94)',
                  ] as const)
                : ([
                      'rgba(247, 249, 252, 0)',
                      'rgba(247, 249, 252, 0.52)',
                      'rgba(247, 249, 252, 0.94)',
                  ] as const),
        [T.isDark],
    );

    const toggleKeyPoint = useCallback((idx: number) => {
        void haptics.selectionAsync();
        setCheckedPoints((prev) => ({ ...prev, [idx]: !prev[idx] }));
    }, []);

    const handleSharePdf = useCallback(async () => {
        if (!viewingSummary || isExportingPdf) return;
        void haptics.selectionAsync();
        setIsExportingPdf(true);
        try {
            const html = buildSummaryPdfHtml(viewingSummary);
            const { uri } = await Print.printToFileAsync({ html, base64: false });
            await Sharing.shareAsync(uri, {
                UTI: '.pdf',
                mimeType: 'application/pdf',
                dialogTitle: formatMathPlainText(viewingSummary.title || 'Summary'),
            });
            void recordDailyGlowEvent({ type: 'summary_exported' });
        } catch {
            Alert.alert('Export failed', 'Could not export this summary as a PDF right now.');
        } finally {
            setIsExportingPdf(false);
        }
    }, [viewingSummary, isExportingPdf]);

    // Physical 3D card pulse
    const deckPulse = useSharedValue(1);

    const triggerDeckBounce = useCallback(() => {
        if (reduceMotion) return;
        deckPulse.value = withSequence(
            withTiming(0.975, { duration: 85 }),
            withSpring(1, { damping: 14, stiffness: 260, mass: 0.7 }),
        );
    }, [deckPulse, reduceMotion]);

    const frontCardStyle = useAnimatedStyle(() => ({
        transform: [{ scale: deckPulse.value }],
    }));

    const loadSummaries = useCallback(async () => {
        const stored = await getStoredSummaries();
        setPastSummaries(stored);
    }, []);

    useEffect(() => {
        loadSummaries();
    }, [loadSummaries]);

    // Autofocus the summary card front smoothly after screen entrance
    useEffect(() => {
        if (viewingSummary || mode !== 'topic') return;
        const timer = setTimeout(() => {
            inputRef.current?.focus();
        }, 220);
        return () => clearTimeout(timer);
    }, [viewingSummary, mode]);

    const handleNavigateBack = useCallback(() => {
        if (router.canGoBack()) {
            router.back();
        } else {
            router.replace('/(drawer)/(tabs)' as any);
        }
    }, []);

    const performGenerate = useCallback(async () => {
        pendingSummaryRef.current = null;

        if (mode === 'topic' && !topic.trim()) {
            throw new Error('Please enter a topic to summarize.');
        }
        if (mode === 'file' && !selectedFile) {
            throw new Error('Please select a document to summarize.');
        }

        let extractionId: string | null = null;

        if (mode === 'file' && selectedFile) {
            try {
                const fd = new FormData();
                fd.append('file', {
                    uri: selectedFile.uri,
                    name: selectedFile.name || 'document',
                    type: selectedFile.mimeType || 'application/octet-stream',
                } as any);
                const res = await api.post('files/extract', fd, {
                    headers: { 'Content-Type': 'multipart/form-data' },
                });
                extractionId = res.data?.extraction_id || null;
            } catch (e: any) {
                throw new Error(
                    getFriendlyErrorMessage(
                        e,
                        'We could not extract text from this file. Try a text-based PDF, DOCX or TXT.',
                    ),
                );
            }
            if (!extractionId) {
                throw new Error('No readable text was found in this file.');
            }
        }

        try {
            const targetTopic =
                mode === 'topic' ? topic.trim() : selectedFile?.name || 'Document Summary';
            const summary = await generateAiSummary(
                targetTopic,
                extractionId || noteExtractionIdRef.current,
                undefined,
                celebrateDailyBrightnessCompletion,
                mode === 'topic' ? noteContentRef.current : null,
            );
            pendingSummaryRef.current = summary;
            posthog.capture('summary_generated', {
                source: mode === 'file' ? 'file' : noteContentRef.current ? 'note' : 'topic',
            });
            void recordDailyGlowEvent({
                type: 'summary_generated',
                fromNote: Boolean(noteContentRef.current),
                fromFile: mode === 'file',
                wordCount: noteContentRef.current
                    ? noteContentRef.current.trim().split(/\s+/).filter(Boolean).length
                    : undefined,
            });
            await loadSummaries();
        } catch (e: any) {
            if (e instanceof SummaryError && e.code === 'daily_limit_reached') {
                // Global api.ts interceptor already routes Free users to the Superwall
                // Feature Gate sheet (or Guests to Save Study Plan); avoid throwing a
                // duplicate red-mascot error overlay on top of it.
                return;
            } else if (e instanceof SummaryError && e.code === 'non_educational') {
                throw new Error(
                    'Skeemy summaries are for study subjects like maths, science, history, languages and exam prep.',
                );
            } else if (e instanceof SummaryError && e.code === 'incomplete') {
                throw new Error('The AI returned an incomplete summary. Please try again.');
            }
            throw new Error(
                'Could not reach the study server. Check your connection and try again.',
            );
        }
    }, [mode, topic, selectedFile, loadSummaries]);

    const handleGenerateSuccess = useCallback(() => {
        if (pendingSummaryRef.current) {
            setOpenedFromCreator(true);
            setActiveTab('notes');
            setViewingSummary(pendingSummaryRef.current);
            pendingSummaryRef.current = null;
            noteContentRef.current = null;
            noteExtractionIdRef.current = null;
            setFromNoteLabel(null);
            if (useAuthStore.getState().isGuest) {
                void useGuestWalkthroughStore.getState().advanceTo('trial_used');
            }
        }
    }, []);

    const handlePickFile = async () => {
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
                void haptics.selectionAsync();
                setSelectedFile(res.assets[0]);
                triggerDeckBounce();
            }
        } catch {
            Alert.alert('Error', 'Could not open document picker.');
        }
    };

    const handleDeleteSummary = async (id: string) => {
        void haptics.selectionAsync();
        await deleteSummary(id);
        if (viewingSummary?.id === id) {
            setViewingSummary(null);
        }
        await loadSummaries();
    };

    const canGenerate = mode === 'topic' ? topic.trim().length > 0 : selectedFile !== null;
    const isLongTopic = topic.length > 34;

    // ── AUTO-GENERATING / ERROR FROM NOTE ───────────────────────────────────────
    if (isAutoGenerating) {
        return (
            <SkeemyGenerationState
                phase="loading"
                loadingTitle="Lighting up your summary..."
            />
        );
    }

    if (autoGenError) {
        return (
            <SkeemyGenerationState
                phase="error"
                errorMessage={autoGenError}
                onRetry={
                    autoGenPayloadRef.current
                        ? () => runAutoSummaryGeneration(autoGenPayloadRef.current!)
                        : undefined
                }
                onBack={() => {
                    setAutoGenError(null);
                    handleNavigateBack();
                }}
            />
        );
    }

    // ── VIEWING ACTIVE SUMMARY ──────────────────────────────────────────────────
    if (viewingSummary) {
        const totalPoints = viewingSummary.keyPoints.length;
        const checkedCount = Object.values(checkedPoints).filter(Boolean).length;

        return (
            <View style={[styles.root, { backgroundColor: T.surface }]}>
                <StatusBar style={T.statusBarStyle} />

                {/* Clean Minimal Top Chrome */}
                <View style={[styles.readerNavBar, { paddingTop: Math.max(insets.top, 16) + 6 }]}>
                    <TouchableOpacity
                        activeOpacity={0.78}
                        accessibilityRole="button"
                        accessibilityLabel="Back"
                        onPress={() => {
                            if (openedFromCreator && isGuest) {
                                setOpenedFromCreator(false);
                                router.push('/(onboarding)/save-study-plan?reason=trial_complete' as any);
                                return;
                            }
                            if (params.summaryId) {
                                handleNavigateBack();
                                return;
                            }
                            if (openedFromCreator) {
                                setOpenedFromCreator(false);
                                setViewingSummary(null);
                            } else {
                                setViewingSummary(null);
                                handleNavigateBack();
                            }
                        }}
                        style={styles.backButton}
                    >
                        <ArrowLeft size={20} color={T.ink} strokeWidth={2.5} />
                    </TouchableOpacity>

                    <TouchableOpacity
                        activeOpacity={0.78}
                        accessibilityRole="button"
                        accessibilityLabel="Share summary as PDF"
                        disabled={isExportingPdf}
                        onPress={handleSharePdf}
                        style={styles.headerActionPill}
                    >
                        {isExportingPdf ? (
                            <ActivityIndicator size="small" color={T.primary} />
                        ) : (
                            <View style={styles.sharePillInner}>
                                <Share
                                    size={15}
                                    color={T.primary}
                                    strokeWidth={2.4}
                                />
                                <Text style={styles.headerActionText}>Share</Text>
                            </View>
                        )}
                    </TouchableOpacity>
                </View>

                <ScrollView
                    style={styles.scroll}
                    contentContainerStyle={[
                        styles.readerScrollContent,
                        { paddingBottom: Math.max(insets.bottom, 16) + 124 },
                    ]}
                    onScroll={handleViewerScroll}
                    scrollEventThrottle={16}
                    showsVerticalScrollIndicator={false}
                >
                    {/* Editorial Hero Title */}
                    <View style={styles.readerHero}>
                        <Text selectable style={styles.readerHeroTitle}>
                            {formatMathPlainText(viewingSummary.title || 'Summary')}
                        </Text>
                    </View>

                    {/* Segmented Format Switcher */}
                    <View style={styles.segmentedTrack}>
                        <Pressable
                            accessibilityRole="tab"
                            accessibilityState={{ selected: activeTab === 'notes' }}
                            onPress={() => {
                                void haptics.selectionAsync();
                                setActiveTab('notes');
                            }}
                            style={[
                                styles.segmentedTab,
                                activeTab === 'notes' && styles.segmentedTabActive,
                            ]}
                        >
                            <PenIcon width={16} height={16} />
                            <Text
                                style={[
                                    styles.segmentedTabLabel,
                                    activeTab === 'notes' && styles.segmentedTabLabelActive,
                                ]}
                            >
                                Notes
                            </Text>
                        </Pressable>

                        <Pressable
                            accessibilityRole="tab"
                            accessibilityState={{ selected: activeTab === 'mindmap' }}
                            onPress={() => {
                                void haptics.selectionAsync();
                                setActiveTab('mindmap');
                            }}
                            style={[
                                styles.segmentedTab,
                                activeTab === 'mindmap' && styles.segmentedTabActive,
                            ]}
                        >
                            <WandIcon width={16} height={16} />
                            <Text
                                style={[
                                    styles.segmentedTabLabel,
                                    activeTab === 'mindmap' && styles.segmentedTabLabelActive,
                                ]}
                            >
                                Mind Map
                            </Text>
                        </Pressable>
                    </View>

                    {activeTab === 'notes' ? (
                        <View style={styles.readerBodyStack}>
                            {/* 1. Big Idea Card */}
                            <View style={styles.bigIdeaCard}>
                                <View style={styles.bigIdeaHeader}>
                                    <View style={styles.bigIdeaGoldBar} />
                                    <Text style={styles.bigIdeaLabel}>BIG IDEA</Text>
                                </View>
                                <MathText
                                    content={viewingSummary.conceptText}
                                    color={T.ink}
                                    fontSize={15.5}
                                />
                            </View>

                            {/* 2. Interactive Key Takeaways Checklist */}
                            {totalPoints > 0 ? (
                                <View>
                                    <View style={styles.sectionHeaderRow}>
                                        <Text style={styles.sectionHeaderInline}>
                                            KEY TAKEAWAYS
                                        </Text>
                                        <View
                                            style={[
                                                styles.progressPill,
                                                checkedCount === totalPoints &&
                                                    styles.progressPillComplete,
                                            ]}
                                        >
                                            <Text
                                                style={[
                                                    styles.progressPillText,
                                                    checkedCount === totalPoints &&
                                                        styles.progressPillTextComplete,
                                                ]}
                                            >
                                                {checkedCount} / {totalPoints}
                                            </Text>
                                        </View>
                                    </View>

                                    <View style={styles.groupCard}>
                                        {viewingSummary.keyPoints.map((point, idx) => {
                                            const isChecked = Boolean(checkedPoints[idx]);
                                            return (
                                                <View key={idx}>
                                                    <Pressable
                                                        accessibilityRole="checkbox"
                                                        accessibilityState={{ checked: isChecked }}
                                                        onPress={() => toggleKeyPoint(idx)}
                                                    >
                                                        {({ pressed }) => (
                                                            <View
                                                                style={[
                                                                    styles.takeawayRow,
                                                                    pressed &&
                                                                        styles.savedRowPressed,
                                                                ]}
                                                            >
                                                                <View
                                                                    style={[
                                                                        styles.takeawayBadge,
                                                                        isChecked &&
                                                                            styles.takeawayBadgeChecked,
                                                                    ]}
                                                                >
                                                                    {isChecked ? (
                                                                        <Check
                                                                            size={13}
                                                                            color={T.accentInk}
                                                                            strokeWidth={3}
                                                                        />
                                                                    ) : (
                                                                        <Text
                                                                            style={
                                                                                styles.takeawayIndex
                                                                            }
                                                                        >
                                                                            {String(idx + 1).padStart(
                                                                                2,
                                                                                '0',
                                                                            )}
                                                                        </Text>
                                                                    )}
                                                                </View>
                                                                <View
                                                                    style={[
                                                                        styles.takeawayTextWrap,
                                                                        isChecked &&
                                                                            styles.takeawayTextChecked,
                                                                    ]}
                                                                >
                                                                    <MathText
                                                                        content={point}
                                                                        color={T.ink}
                                                                        fontSize={14.5}
                                                                    />
                                                                </View>
                                                            </View>
                                                        )}
                                                    </Pressable>
                                                    {idx < totalPoints - 1 ? (
                                                        <View style={styles.takeawayDivider} />
                                                    ) : null}
                                                </View>
                                            );
                                        })}
                                    </View>
                                </View>
                            ) : null}

                            {/* 3. Hero Core Formula Spotlight */}
                            {viewingSummary.mainFormula ? (
                                <View>
                                    <Text style={styles.sectionHeader}>CORE FORMULA</Text>
                                    <View style={styles.formulaSpotlightCard}>
                                        <View style={styles.formulaSpotlightExpr}>
                                            <MathText
                                                content={
                                                    viewingSummary.mainFormula.expression.includes(
                                                        '$',
                                                    )
                                                        ? viewingSummary.mainFormula.expression
                                                        : `$${viewingSummary.mainFormula.expression}$`
                                                }
                                                color={T.ink}
                                                fontSize={24}
                                                fontWeight="800"
                                                textAlign="center"
                                            />
                                        </View>
                                        {viewingSummary.mainFormula.variables.length > 0 ? (
                                            <View style={styles.formulaVarsChips}>
                                                {viewingSummary.mainFormula.variables.map(
                                                    (v, i) => (
                                                        <View key={i} style={styles.formulaVarChip}>
                                                            <Text style={styles.formulaVarChipText}>
                                                                {formatMathPlainText(v.label)}
                                                            </Text>
                                                        </View>
                                                    ),
                                                )}
                                            </View>
                                        ) : null}
                                    </View>
                                </View>
                            ) : null}

                            {/* 4. Related Formulas Carousel */}
                            {viewingSummary.relatedFormulas &&
                            viewingSummary.relatedFormulas.length > 0 ? (
                                <View>
                                    <Text style={styles.sectionHeader}>IMPORTANT FORMULAS</Text>
                                    <ScrollView
                                        horizontal
                                        showsHorizontalScrollIndicator={false}
                                        contentContainerStyle={styles.formulaCarousel}
                                    >
                                        {viewingSummary.relatedFormulas.map((rf, idx) => (
                                            <View key={idx} style={styles.relatedFormulaCard}>
                                                <View style={styles.relatedFormulaHeader}>
                                                    <GraphBarIcon width={20} height={20} />
                                                    <Text
                                                        numberOfLines={1}
                                                        style={styles.relatedFormulaTitle}
                                                    >
                                                        {formatMathPlainText(rf.title)}
                                                    </Text>
                                                </View>
                                                <MathText
                                                    content={rf.expression}
                                                    color={T.textSecondary}
                                                    fontSize={13.5}
                                                    fontWeight="600"
                                                />
                                            </View>
                                        ))}
                                    </ScrollView>
                                </View>
                            ) : null}
                        </View>
                    ) : (
                        /* Connected Concept Mind Map */
                        <View style={styles.mindmapTree}>
                            {(viewingSummary.mindmapNodes || []).map((node, i, arr) => (
                                <View key={i} style={styles.mindmapBranchRow}>
                                    <View style={styles.mindmapSpineCol}>
                                        <View style={styles.mindmapNodeDot}>
                                            <Text style={styles.mindmapNodeIndex}>{i + 1}</Text>
                                        </View>
                                        {i < arr.length - 1 ? (
                                            <View style={styles.mindmapSpineLine} />
                                        ) : null}
                                    </View>

                                    <View style={styles.mindmapNodeCard}>
                                        <Text style={styles.mindmapTitle}>
                                            {formatMathPlainText(node.title)}
                                        </Text>
                                        <MathText
                                            content={node.desc}
                                            color={T.textSecondary}
                                            fontSize={14}
                                        />
                                    </View>
                                </View>
                            ))}
                        </View>
                    )}
                </ScrollView>

                {/* Soft Bottom Fade + Floating Liquid Glass Pill (matches Note Editor) */}
                <LinearGradient
                    pointerEvents="none"
                    colors={
                        T.isDark
                            ? (['rgba(0, 0, 0, 0)', 'rgba(0, 0, 0, 0.78)', '#000000'] as const)
                            : (['rgba(247, 249, 252, 0)', 'rgba(247, 249, 252, 0.84)', '#F7F9FC'] as const)
                    }
                    locations={[0, 0.55, 1]}
                    style={[
                        styles.bottomFade,
                        { height: Math.max(insets.bottom, 12) + 86 },
                    ]}
                />
                <View
                    pointerEvents="box-none"
                    style={[
                        styles.floatingPillDock,
                        { paddingBottom: Math.max(insets.bottom, 12) + 8 },
                    ]}
                >
                    {isGuest ? (
                        <Pressable
                            accessibilityRole="button"
                            accessibilityLabel="Save your study guide and create a free account"
                            onPressIn={() => setQuizBtnPressed(true)}
                            onPressOut={() => setQuizBtnPressed(false)}
                            onPress={() => {
                                void haptics.selectionAsync();
                                router.push(
                                    '/(onboarding)/save-study-plan?reason=trial_complete' as any,
                                );
                            }}
                        >
                            <View style={styles.capsulePrimaryBase}>
                                <View
                                    style={[
                                        styles.capsulePrimaryFace,
                                        quizBtnPressed && styles.capsuleFacePressed,
                                    ]}
                                >
                                    <WandIcon width={20} height={20} />
                                    <Text style={styles.capsulePrimaryLabel}>
                                        Save & Create Free Account
                                    </Text>
                                </View>
                            </View>
                        </Pressable>
                    ) : (
                        <Glass
                            glassEffectStyle="regular"
                            interactive
                            fallbackColor={T.glassFallback}
                            style={[
                                styles.floatingPill,
                                isViewerScrolled && { borderColor: T.glassBorderScrolled },
                            ]}
                        >
                            <View style={styles.floatingPillRow}>
                                <TouchableOpacity
                                    activeOpacity={0.75}
                                    accessibilityRole="button"
                                    accessibilityLabel="Quiz me on this summary"
                                    onPress={() => {
                                        void haptics.selectionAsync();
                                        router.push({
                                            pathname: '/(drawer)/generate',
                                            params: { topic: viewingSummary.title },
                                        });
                                    }}
                                    style={styles.floatingPillBtn}
                                >
                                    <EducationDegreeIcon width={19} height={19} />
                                    <Text style={styles.floatingPillLabel}>Quiz Me</Text>
                                </TouchableOpacity>

                                <View style={styles.floatingPillDivider} />

                                <TouchableOpacity
                                    activeOpacity={0.75}
                                    accessibilityRole="button"
                                    accessibilityLabel="Make flashcards from this summary"
                                    onPress={() => {
                                        void haptics.selectionAsync();
                                        router.push({
                                            pathname: '/(drawer)/flashcards/create',
                                            params: { topic: viewingSummary.title },
                                        });
                                    }}
                                    style={styles.floatingPillBtn}
                                >
                                    <DrawerInboxIcon width={19} height={19} />
                                    <Text style={styles.floatingPillLabel}>Flashcards</Text>
                                </TouchableOpacity>
                            </View>
                        </Glass>
                    )}
                </View>
            </View>
        );
    }

    // ── SUMMARY CREATOR & PAST SUMMARIES ───────────────────────────────────────
    return (
        <View style={[styles.root, { backgroundColor: T.surface }]}>
            <StatusBar style={T.statusBarStyle} />

            {/* Minimal Top Back Button (no Generate summary header title) */}
            <View style={[styles.header, { paddingTop: Math.max(insets.top, 16) + 6 }]}>
                <TouchableOpacity
                    activeOpacity={0.78}
                    accessibilityRole="button"
                    accessibilityLabel="Back"
                    onPress={handleNavigateBack}
                    style={styles.backButton}
                >
                    <ArrowLeft size={20} color={T.ink} strokeWidth={2.5} />
                </TouchableOpacity>
            </View>

            <ScrollView
                style={styles.scroll}
                contentContainerStyle={[
                    styles.creatorScrollContent,
                    { paddingBottom: Math.max(insets.bottom, 16) + 116 },
                ]}
                showsVerticalScrollIndicator={false}
                keyboardShouldPersistTaps="handled"
            >
                {/* 1. Source Switcher above the Summary Card Stack */}
                <View style={styles.segmentedTrack}>
                    <Pressable
                        accessibilityRole="tab"
                        accessibilityState={{ selected: mode === 'topic' }}
                        onPress={() => {
                            void haptics.selectionAsync();
                            setMode('topic');
                            triggerDeckBounce();
                        }}
                        style={[
                            styles.segmentedTab,
                            mode === 'topic' && styles.segmentedTabActive,
                        ]}
                    >
                        <PenIcon width={17} height={17} />
                        <Text
                            style={[
                                styles.segmentedTabLabel,
                                mode === 'topic' && styles.segmentedTabLabelActive,
                            ]}
                        >
                            Topic
                        </Text>
                    </Pressable>

                    <Pressable
                        accessibilityRole="tab"
                        accessibilityState={{ selected: mode === 'file' }}
                        onPress={async () => {
                            void haptics.selectionAsync();
                            setMode('file');
                            triggerDeckBounce();
                            if (!selectedFile) await handlePickFile();
                        }}
                        style={[
                            styles.segmentedTab,
                            mode === 'file' && styles.segmentedTabActive,
                        ]}
                    >
                        <CloudDataTransferIcon width={17} height={17} />
                        <Text
                            style={[
                                styles.segmentedTabLabel,
                                mode === 'file' && styles.segmentedTabLabelActive,
                            ]}
                        >
                            Upload
                        </Text>
                    </Pressable>
                </View>

                {/* 2. Physical 3D Card Front — The Input IS the Summary Card */}
                <View style={styles.deckStage}>
                    <View pointerEvents="none" style={styles.stackBackCardFar} />
                    <View pointerEvents="none" style={styles.stackBackCardMid} />

                    <Animated.View style={frontCardStyle}>
                        <View style={styles.frontCard}>
                            {mode === 'topic' ? (
                                <Pressable
                                    accessible={false}
                                    onPress={() => inputRef.current?.focus()}
                                    style={styles.cardFacePressable}
                                >
                                    {fromNoteLabel ? (
                                        <View style={styles.noteAttachedChip}>
                                            <Text style={styles.noteAttachedChipText}>
                                                Note attached · ready to summarize
                                            </Text>
                                        </View>
                                    ) : null}
                                    <TextInput
                                        ref={inputRef}
                                        value={topic}
                                        onChangeText={setTopic}
                                        multiline
                                        blurOnSubmit
                                        returnKeyType="done"
                                        textAlign="center"
                                        textAlignVertical="center"
                                        placeholderTextColor={T.textMuted}
                                        selectionColor={T.primary}
                                        style={[
                                            styles.heroInput,
                                            isLongTopic && styles.heroInputCompact,
                                        ]}
                                    />
                                </Pressable>
                            ) : (
                                <Pressable
                                    accessibilityRole="button"
                                    accessibilityLabel="Upload PDF or notes"
                                    onPress={handlePickFile}
                                    style={styles.cardFacePressable}
                                >
                                    <CloudDataTransferIcon width={42} height={42} />
                                    <Text numberOfLines={2} style={styles.uploadCardTitle}>
                                        {selectedFile
                                            ? selectedFile.name
                                            : 'Tap to drop slides or notes'}
                                    </Text>
                                    {selectedFile ? (
                                        <TouchableOpacity
                                            activeOpacity={0.75}
                                            accessibilityRole="button"
                                            accessibilityLabel="Remove selected file"
                                            onPress={() => {
                                                void haptics.selectionAsync();
                                                setSelectedFile(null);
                                                triggerDeckBounce();
                                            }}
                                            style={styles.removeFileBtn}
                                        >
                                            <Text style={styles.removeFileText}>Remove file</Text>
                                        </TouchableOpacity>
                                    ) : null}
                                </Pressable>
                            )}
                        </View>
                    </Animated.View>
                </View>

                {/* 3. Recent Summaries Section */}
                {pastSummaries.length > 0 ? (
                    <View style={styles.savedSection}>
                        <Text style={styles.sectionHeader}>RECENT SUMMARIES</Text>
                        <View style={styles.groupCard}>
                            {pastSummaries.map((s, idx) => (
                                <View key={s.id}>
                                    <Pressable
                                        accessibilityRole="button"
                                        accessibilityLabel={`Open summary ${s.title}`}
                                        onPress={() => {
                                            void haptics.selectionAsync();
                                            setOpenedFromCreator(true);
                                            setActiveTab('notes');
                                            setViewingSummary(s);
                                            void recordDailyGlowEvent({ type: 'summary_opened' });
                                        }}
                                    >
                                        {({ pressed }) => (
                                            <View
                                                style={[
                                                    styles.savedRow,
                                                    pressed && styles.savedRowPressed,
                                                ]}
                                            >
                                                <View style={styles.bareRowIcon}>
                                                    <LibraryResearchIcon width={26} height={26} />
                                                </View>
                                                <View style={styles.savedTextCol}>
                                                    <Text
                                                        numberOfLines={1}
                                                        style={styles.savedTitle}
                                                    >
                                                        {formatMathPlainText(s.title)}
                                                    </Text>
                                                    <Text
                                                        numberOfLines={1}
                                                        style={styles.savedSubtitle}
                                                    >
                                                        {formatMathPlainText(s.subtitle)}
                                                    </Text>
                                                </View>
                                                <TouchableOpacity
                                                    activeOpacity={0.7}
                                                    accessibilityRole="button"
                                                    accessibilityLabel={`Delete summary ${s.title}`}
                                                    onPress={() => handleDeleteSummary(s.id)}
                                                    style={styles.deleteBtn}
                                                >
                                                    <CancelIcon width={20} height={20} />
                                                </TouchableOpacity>
                                            </View>
                                        )}
                                    </Pressable>
                                    {idx < pastSummaries.length - 1 ? (
                                        <View style={styles.rowDivider} />
                                    ) : null}
                                </View>
                            ))}
                        </View>
                    </View>
                ) : null}
            </ScrollView>

            {/* 4. Appearing 3D Gold/Cobalt Floating Capsule + Full-Screen Skeemy Light-Up */}
            <FloatingSaveCapsule
                visible={canGenerate}
                label="Let's Go"
                loadingTitle="Lighting up your summary..."
                onSave={performGenerate}
                onSuccess={handleGenerateSuccess}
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
        headerTextCol: {
            flex: 1,
        },
        headerTitle: {
            fontFamily: 'Allo-Bold',
            fontSize: 22,
            lineHeight: 27,
            letterSpacing: -0.4,
            color: T.ink,
        },
        headerSubtitle: {
            fontFamily: 'Allo-Medium',
            fontSize: 13,
            lineHeight: 17,
            color: T.textSecondary,
            marginTop: 1,
        },
        headerActionPill: {
            minHeight: 40,
            paddingHorizontal: 14,
            paddingVertical: 8,
            borderRadius: T.radii.pill,
            borderCurve: 'continuous',
            backgroundColor: T.card,
            borderWidth: 1,
            borderColor: T.borderLight,
            alignItems: 'center',
            justifyContent: 'center',
            ...T.cardShadow,
        },
        sharePillInner: {
            flexDirection: 'row',
            alignItems: 'center',
            gap: 6,
        },
        headerActionText: {
            fontFamily: 'Allo-Bold',
            fontSize: 13.5,
            color: T.primary,
        },
        scroll: {
            flex: 1,
        },
        creatorScrollContent: {
            paddingHorizontal: 20,
            paddingTop: 8,
            gap: 18,
        },
        readerScrollContent: {
            paddingHorizontal: 20,
            paddingTop: 4,
        },
        sectionHeader: {
            fontFamily: 'Allo-Bold',
            fontSize: 12,
            letterSpacing: 0.6,
            color: T.textMuted,
            marginBottom: 8,
            marginLeft: 4,
        },
        sectionBlock: {
            marginTop: 22,
        },
        savedSection: {
            marginTop: 8,
        },
        segmentedTrack: {
            flexDirection: 'row',
            backgroundColor: T.surfaceSubtle,
            borderRadius: T.radii.control,
            borderCurve: 'continuous',
            padding: 4,
            gap: 4,
        },
        segmentedTab: {
            flex: 1,
            minHeight: 40,
            borderRadius: 12,
            borderCurve: 'continuous',
            flexDirection: 'row',
            alignItems: 'center',
            justifyContent: 'center',
            gap: 7,
        },
        segmentedTabActive: {
            backgroundColor: T.card,
            ...T.cardShadow,
        },
        segmentedTabLabel: {
            fontFamily: 'Allo-Bold',
            fontSize: 13.5,
            color: T.textSecondary,
        },
        segmentedTabLabelActive: {
            color: T.primary,
        },
        deckStage: {
            position: 'relative',
            marginBottom: 8,
        },
        stackBackCardFar: {
            position: 'absolute',
            top: 0,
            right: 0,
            bottom: 0,
            left: 0,
            borderRadius: 28,
            borderCurve: 'continuous',
            backgroundColor: T.accentSubtle,
            borderWidth: 1.5,
            borderColor: T.accentBorder,
            transform: [{ translateY: 11 }, { rotateZ: '-3.2deg' }, { scale: 0.96 }],
        },
        stackBackCardMid: {
            position: 'absolute',
            top: 0,
            right: 0,
            bottom: 0,
            left: 0,
            borderRadius: 28,
            borderCurve: 'continuous',
            backgroundColor: T.cardElevated,
            borderWidth: 1,
            borderColor: T.border,
            transform: [{ translateY: 5 }, { rotateZ: '2.6deg' }, { scale: 0.98 }],
            ...T.cardShadow,
        },
        frontCard: {
            minHeight: 224,
            backgroundColor: T.card,
            borderRadius: 28,
            borderCurve: 'continuous',
            borderWidth: 1.5,
            borderColor: T.borderLight,
            ...T.cardShadowHover,
        },
        cardFacePressable: {
            flex: 1,
            minHeight: 224,
            paddingHorizontal: 24,
            paddingVertical: 28,
            alignItems: 'center',
            justifyContent: 'center',
            gap: 12,
        },
        heroInput: {
            width: '100%',
            fontFamily: 'Allo-Black',
            fontSize: 28,
            lineHeight: 34,
            letterSpacing: -0.6,
            color: T.ink,
            textAlign: 'center',
            padding: 0,
        },
        heroInputCompact: {
            fontSize: 22,
            lineHeight: 28,
            letterSpacing: -0.4,
        },
        uploadCardTitle: {
            fontFamily: 'Allo-Black',
            fontSize: 20,
            lineHeight: 26,
            letterSpacing: -0.3,
            color: T.ink,
            textAlign: 'center',
        },
        removeFileBtn: {
            marginTop: 4,
            paddingHorizontal: 14,
            paddingVertical: 6,
        },
        removeFileText: {
            fontFamily: 'Allo-Bold',
            fontSize: 13,
            color: T.destructive,
        },
        card: {
            backgroundColor: T.card,
            borderRadius: T.radii.card,
            borderCurve: 'continuous',
            padding: 18,
            borderWidth: 1,
            borderColor: T.borderLight,
            marginTop: 14,
            ...T.cardShadow,
        },
        groupCard: {
            backgroundColor: T.card,
            borderRadius: T.radii.card,
            borderCurve: 'continuous',
            borderWidth: 1,
            borderColor: T.borderLight,
            overflow: 'hidden',
            ...T.cardShadow,
        },
        savedRow: {
            flexDirection: 'row',
            alignItems: 'center',
            paddingHorizontal: 16,
            paddingVertical: 14,
            minHeight: 62,
        },
        savedRowPressed: {
            backgroundColor: T.rowHighlight,
        },
        bareRowIcon: {
            width: 34,
            height: 34,
            backgroundColor: 'transparent',
            alignItems: 'center',
            justifyContent: 'center',
            marginRight: 12,
        },
        savedTextCol: {
            flex: 1,
            paddingRight: 8,
        },
        savedTitle: {
            fontFamily: 'Allo-Bold',
            fontSize: 15,
            lineHeight: 20,
            color: T.ink,
        },
        savedSubtitle: {
            fontFamily: 'Allo-Medium',
            fontSize: 12.5,
            lineHeight: 17,
            color: T.textSecondary,
            marginTop: 2,
        },
        deleteBtn: {
            width: 44,
            height: 44,
            alignItems: 'center',
            justifyContent: 'center',
        },
        rowDivider: {
            height: StyleSheet.hairlineWidth,
            backgroundColor: T.borderLight,
            marginLeft: 62,
            marginRight: 16,
        },
        readerNavBar: {
            flexDirection: 'row',
            alignItems: 'center',
            justifyContent: 'space-between',
            paddingHorizontal: 20,
            paddingBottom: 10,
        },
        readerHero: {
            marginBottom: 18,
            gap: 8,
        },
        subjectChip: {
            alignSelf: 'flex-start',
            flexDirection: 'row',
            alignItems: 'center',
            gap: 6,
            paddingHorizontal: 11,
            paddingVertical: 5,
            borderRadius: T.radii.pill,
            borderCurve: 'continuous',
            backgroundColor: T.accentSubtle,
            borderWidth: 1,
            borderColor: T.accentBorder,
        },
        subjectDot: {
            width: 6,
            height: 6,
            borderRadius: 3,
            backgroundColor: T.accent,
        },
        subjectChipText: {
            fontFamily: 'Allo-Bold',
            fontSize: 12,
            color: T.accentInk,
        },
        readerHeroTitle: {
            fontFamily: 'Allo-Black',
            fontSize: 27,
            lineHeight: 33,
            letterSpacing: -0.6,
            color: T.ink,
        },
        readerMetaRow: {
            flexDirection: 'row',
            alignItems: 'center',
        },
        readerMetaText: {
            fontFamily: 'Allo-Medium',
            fontSize: 13,
            color: T.textMuted,
            fontVariant: ['tabular-nums'],
        },
        readerBodyStack: {
            marginTop: 18,
            gap: 20,
        },
        bigIdeaCard: {
            backgroundColor: T.card,
            borderRadius: T.radii.card,
            borderCurve: 'continuous',
            padding: 20,
            borderWidth: 1,
            borderColor: T.borderLight,
            ...T.cardShadow,
        },
        bigIdeaHeader: {
            flexDirection: 'row',
            alignItems: 'center',
            gap: 8,
            marginBottom: 10,
        },
        bigIdeaGoldBar: {
            width: 4,
            height: 14,
            borderRadius: 2,
            backgroundColor: T.accent,
        },
        bigIdeaLabel: {
            fontFamily: 'Allo-Bold',
            fontSize: 11.5,
            letterSpacing: 0.7,
            color: T.textMuted,
        },
        sectionHeaderRow: {
            flexDirection: 'row',
            alignItems: 'center',
            justifyContent: 'space-between',
            marginBottom: 8,
            paddingHorizontal: 4,
        },
        sectionHeaderInline: {
            fontFamily: 'Allo-Bold',
            fontSize: 12,
            letterSpacing: 0.6,
            color: T.textMuted,
        },
        progressPill: {
            paddingHorizontal: 9,
            paddingVertical: 3,
            borderRadius: T.radii.pill,
            borderCurve: 'continuous',
            backgroundColor: T.surfaceSubtle,
        },
        progressPillComplete: {
            backgroundColor: T.accentSoft,
        },
        progressPillText: {
            fontFamily: 'Allo-Bold',
            fontSize: 11.5,
            color: T.ink,
            fontVariant: ['tabular-nums'],
        },
        progressPillTextComplete: {
            color: T.accentInk,
        },
        takeawayRow: {
            flexDirection: 'row',
            alignItems: 'flex-start',
            paddingHorizontal: 16,
            paddingVertical: 15,
            gap: 12,
        },
        takeawayBadge: {
            width: 26,
            height: 26,
            borderRadius: 13,
            borderCurve: 'continuous',
            backgroundColor: T.surface,
            borderWidth: 1,
            borderColor: T.borderLight,
            alignItems: 'center',
            justifyContent: 'center',
            marginTop: 1,
        },
        takeawayBadgeChecked: {
            backgroundColor: T.accentSoft,
            borderColor: T.accentBorder,
        },
        takeawayIndex: {
            fontFamily: 'Allo-Bold',
            fontSize: 11,
            color: T.primary,
            fontVariant: ['tabular-nums'],
        },
        takeawayTextWrap: {
            flex: 1,
        },
        takeawayTextChecked: {
            opacity: 0.55,
        },
        takeawayDivider: {
            height: StyleSheet.hairlineWidth,
            backgroundColor: T.borderLight,
            marginLeft: 54,
            marginRight: 16,
        },
        formulaSpotlightCard: {
            backgroundColor: T.card,
            borderRadius: T.radii.card,
            borderCurve: 'continuous',
            padding: 20,
            borderWidth: 1.5,
            borderColor: T.accentBorder,
            alignItems: 'center',
            gap: 14,
            ...T.cardShadow,
        },
        formulaSpotlightExpr: {
            width: '100%',
            paddingVertical: 8,
            alignItems: 'center',
            justifyContent: 'center',
        },
        formulaVarsChips: {
            flexDirection: 'row',
            flexWrap: 'wrap',
            justifyContent: 'center',
            gap: 8,
            paddingTop: 12,
            borderTopWidth: StyleSheet.hairlineWidth,
            borderTopColor: T.borderLight,
            width: '100%',
        },
        formulaVarChip: {
            paddingHorizontal: 10,
            paddingVertical: 5,
            borderRadius: T.radii.chip,
            borderCurve: 'continuous',
            backgroundColor: T.surface,
            borderWidth: 1,
            borderColor: T.borderLight,
        },
        formulaVarChipText: {
            fontFamily: 'Allo-Medium',
            fontSize: 12,
            color: T.textSecondary,
        },
        formulaCarousel: {
            gap: 12,
            paddingRight: 20,
        },
        relatedFormulaCard: {
            width: 196,
            backgroundColor: T.card,
            borderRadius: T.radii.tile,
            borderCurve: 'continuous',
            padding: 16,
            borderWidth: 1,
            borderColor: T.borderLight,
            justifyContent: 'space-between',
            minHeight: 116,
            ...T.cardShadow,
        },
        relatedFormulaHeader: {
            flexDirection: 'row',
            alignItems: 'center',
            gap: 8,
            marginBottom: 8,
        },
        relatedFormulaTitle: {
            fontFamily: 'Allo-Bold',
            fontSize: 14,
            color: T.ink,
            flex: 1,
        },
        mindmapTree: {
            marginTop: 18,
        },
        mindmapBranchRow: {
            flexDirection: 'row',
            alignItems: 'stretch',
            gap: 12,
        },
        mindmapSpineCol: {
            width: 28,
            alignItems: 'center',
        },
        mindmapNodeDot: {
            width: 28,
            height: 28,
            borderRadius: 14,
            borderCurve: 'continuous',
            backgroundColor: T.accentSoft,
            borderWidth: 1.5,
            borderColor: T.accentBorder,
            alignItems: 'center',
            justifyContent: 'center',
            marginTop: 14,
        },
        mindmapNodeIndex: {
            fontFamily: 'Allo-Bold',
            fontSize: 12,
            color: T.accentInk,
            fontVariant: ['tabular-nums'],
        },
        mindmapSpineLine: {
            flex: 1,
            width: 2,
            backgroundColor: T.border,
            marginVertical: 4,
            borderRadius: 1,
        },
        mindmapNodeCard: {
            flex: 1,
            backgroundColor: T.card,
            borderRadius: T.radii.tile,
            borderCurve: 'continuous',
            padding: 16,
            borderWidth: 1,
            borderColor: T.borderLight,
            marginBottom: 12,
            ...T.cardShadow,
        },
        mindmapTitle: {
            fontFamily: 'Allo-Bold',
            fontSize: 15.5,
            lineHeight: 20,
            color: T.ink,
            marginBottom: 6,
        },
        bottomFade: {
            position: 'absolute',
            left: 0,
            right: 0,
            bottom: 0,
        },
        floatingPillDock: {
            position: 'absolute',
            left: 0,
            right: 0,
            bottom: 0,
            alignItems: 'center',
            paddingTop: 10,
            paddingHorizontal: 20,
            backgroundColor: 'transparent',
        },
        floatingPill: {
            borderRadius: T.radii.pill,
            borderCurve: 'continuous',
            overflow: 'hidden',
            borderWidth: StyleSheet.hairlineWidth,
            borderColor: T.glassBorder,
        },
        floatingPillRow: {
            flexDirection: 'row',
            alignItems: 'center',
            height: 46,
            paddingHorizontal: 4,
        },
        floatingPillBtn: {
            flexDirection: 'row',
            alignItems: 'center',
            justifyContent: 'center',
            gap: 6,
            height: 46,
            paddingHorizontal: 15,
        },
        floatingPillDivider: {
            width: StyleSheet.hairlineWidth,
            height: 20,
            backgroundColor: T.border,
        },
        floatingPillLabel: {
            fontFamily: 'Allo-Bold',
            fontSize: 13.5,
            color: T.ink,
        },
        capsulePrimaryBase: {
            backgroundColor: T.primarySolid,
            borderRadius: 28,
            borderCurve: 'continuous',
            paddingBottom: 4,
            shadowColor: T.isDark ? '#000000' : '#101B54',
            shadowOffset: { width: 0, height: 8 },
            shadowOpacity: T.isDark ? 0.42 : 0.18,
            shadowRadius: 14,
            elevation: 6,
        },
        capsulePrimaryFace: {
            flexDirection: 'row',
            alignItems: 'center',
            justifyContent: 'center',
            gap: 8,
            height: 50,
            paddingHorizontal: 18,
            borderRadius: 26,
            borderCurve: 'continuous',
            backgroundColor: '#FFD500',
            borderWidth: 2,
            borderColor: T.primarySolid,
        },
        capsulePrimaryLabel: {
            fontFamily: 'Allo-Bold',
            fontSize: 15.5,
            lineHeight: 20,
            color: T.goldCtaText,
        },
        capsuleSecondaryBase: {
            backgroundColor: T.primarySolid,
            borderRadius: 28,
            borderCurve: 'continuous',
            paddingBottom: 4,
            shadowColor: T.isDark ? '#000000' : '#101B54',
            shadowOffset: { width: 0, height: 8 },
            shadowOpacity: T.isDark ? 0.36 : 0.14,
            shadowRadius: 14,
            elevation: 5,
        },
        capsuleSecondaryFace: {
            flexDirection: 'row',
            alignItems: 'center',
            justifyContent: 'center',
            gap: 8,
            height: 50,
            paddingHorizontal: 18,
            borderRadius: 26,
            borderCurve: 'continuous',
            backgroundColor: T.card,
            borderWidth: 2,
            borderColor: T.primarySolid,
        },
        capsuleSecondaryLabel: {
            fontFamily: 'Allo-Bold',
            fontSize: 15.5,
            lineHeight: 20,
            color: T.ink,
        },
        capsuleFacePressed: {
            transform: [{ translateY: 3 }],
        },
        noteAttachedChip: {
            marginBottom: 10,
            paddingHorizontal: 12,
            paddingVertical: 5,
            borderRadius: 999,
            backgroundColor: T.accentSubtle,
            borderWidth: 1,
            borderColor: T.accentBorder,
        },
        noteAttachedChipText: {
            fontFamily: 'Allo-Bold',
            fontSize: 12,
            color: T.accentInk,
        },
        autoGenContainer: {
            backgroundColor: T.surface,
            alignItems: 'center',
            justifyContent: 'center',
            paddingHorizontal: 32,
            gap: 10,
        },
        autoGenTitle: {
            fontFamily: 'Allo-Bold',
            fontSize: 21,
            lineHeight: 27,
            color: T.ink,
            textAlign: 'center',
            marginTop: 8,
        },
        autoGenSubtitle: {
            fontFamily: 'Allo-Medium',
            fontSize: 14,
            lineHeight: 20,
            color: T.textSecondary,
            textAlign: 'center',
        },
    });
