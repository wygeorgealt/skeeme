import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
    Alert,
    BackHandler,
    Pressable,
    ScrollView,
    StyleSheet,
    TouchableOpacity,
    View,
} from 'react-native';
import Animated, {
    FadeInDown,
    ZoomIn,
    useAnimatedStyle,
    useReducedMotion,
    useSharedValue,
    withSpring,
    withTiming,
} from 'react-native-reanimated';
import { StatusBar } from 'expo-status-bar';
import * as DocumentPicker from 'expo-document-picker';
import * as ExpoHaptics from 'expo-haptics';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useQueryClient } from '@tanstack/react-query';
import { ArrowLeft, Check } from 'lucide-react-native';
import ValidationIcon from '@/assets/icons/streamline-stickies-duo/Validation-1--Streamline-Stickies.svg';
import CancelIcon from '@/assets/icons/streamline-stickies-duo/Cancel-2--Streamline-Stickies.svg';
import EducationDegreeIcon from '@/assets/icons/streamline-stickies-duo/Education-Degree--Streamline-Stickies.svg';
import RecycleIcon from '@/assets/icons/streamline-stickies-duo/Recycle--Streamline-Stickies.svg';
import { useDashboardTheme, type DashboardTheme } from '@/components/dashboard/dashboardTokens';
import { AnimatedMascot } from '@/components/AnimatedMascot';
import { QuizSetupView } from '@/components/quiz/QuizSetupView';
import { MCQCard } from '@/components/quiz/MCQCard';
import { TheoryCard } from '@/components/quiz/TheoryCard';
import { SkeemyGenerationState } from '@/components/ui/SkeemyGenerationState';
import { Text } from '@/components/ui/Text';
import type { Difficulty, FormatType, Question, QuizMode } from '@/components/quiz/QuizTypes';
import { streamQuizGenerate } from '@/lib/aiStream';
import {
    OFFLINE_ERROR_MESSAGE,
    api,
    checkIsOffline,
    getFriendlyErrorMessage,
    isCurrentlyOffline,
    isNetworkUnavailableError,
} from '@/lib/api';
import { posthog } from '@/lib/posthog';
import { isProUser } from '@/lib/plan';
import { markGenerationSuccess } from '@/lib/storeReview';
import { celebrateDailyBrightnessCompletion } from '@/lib/dailyBrightness';
import { recordDailyGlowEvent } from '@/lib/dailyGlowTasks';
import { haptics } from '@/lib/haptics';
import { useAuthStore } from '@/store/authStore';
import { useGuestWalkthroughStore } from '@/store/guestWalkthroughStore';

function parsePartialQuestionsJson(json: string): Question[] | null {
    try {
        let testJson = json.trim();
        testJson = testJson.replace(/```(?:json)?|```/g, '').trim();

        if (!testJson.endsWith(']') && !testJson.endsWith('}')) {
            if (testJson.startsWith('[')) {
                const lastObjEnd = testJson.lastIndexOf('}');
                if (lastObjEnd !== -1) {
                    testJson = testJson.substring(0, lastObjEnd + 1) + ']';
                } else {
                    testJson += ']';
                }
            } else if (testJson.includes('"questions":[')) {
                const lastObjEnd = testJson.lastIndexOf('}');
                if (lastObjEnd !== -1) {
                    testJson = testJson.substring(0, lastObjEnd + 1) + ']}';
                } else {
                    testJson += ']}';
                }
            }
        }
        const parsed = JSON.parse(testJson);
        const arr = Array.isArray(parsed) ? parsed : parsed?.questions || [];
        return Array.isArray(arr) ? arr : null;
    } catch {
        return null;
    }
}

export default function GenerateQuizScreen() {
    const T = useDashboardTheme();
    const styles = useMemo(() => createStyles(T), [T]);
    const insets = useSafeAreaInsets();
    const reduceMotion = useReducedMotion();
    const queryClient = useQueryClient();

    const user = useAuthStore((s) => s.user);
    const isGuest = useAuthStore((s) => s.isGuest);

    // Setup state
    const [mode, setMode] = useState<QuizMode>('topic');
    const [topic, setTopic] = useState('');
    const [selectedFile, setSelectedFile] = useState<DocumentPicker.DocumentPickerAsset | null>(
        null,
    );
    const [isProcessingFile, setIsProcessingFile] = useState(false);
    const [extractionId, setExtractionId] = useState<string | null>(null);
    const [isExtracting, setIsExtracting] = useState(false);
    const [questionCount, setQuestionCount] = useState('5');
    const [difficulty, setDifficulty] = useState<Difficulty>('medium');
    const [format] = useState<FormatType>('mcq');
    const [timerEnabled, setTimerEnabled] = useState(false);
    const [timerMinutes, setTimerMinutes] = useState('10');
    const [timeLeft, setTimeLeft] = useState(0);

    // Runtime quiz state
    const [questions, setQuestions] = useState<Question[]>([]);
    const [selectedAnswers, setSelectedAnswers] = useState<Record<number, string>>({});
    const [theoryResults, setTheoryResults] = useState<Record<number, boolean>>({});
    const [currentQIndex, setCurrentQIndex] = useState(0);
    const [isFinished, setIsFinished] = useState(false);

    // Loading / error / save state
    const [isLoading, setIsLoading] = useState(false);
    const [minLoaderDone, setMinLoaderDone] = useState(true);
    const [generationError, setGenerationError] = useState<string | null>(null);
    const [isSavingHistory, setIsSavingHistory] = useState(false);
    const [isSaved, setIsSaved] = useState(false);

    // Tactile button press states
    const [ctaPressed, setCtaPressed] = useState(false);
    const [retakePressed, setRetakePressed] = useState(false);

    const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);
    const minLoaderTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
    const streamCleanupRef = useRef<(() => void) | null>(null);
    const noteContentRef = useRef<string | null>(null);
    const lastAutoQuizPayloadRef = useRef<{
        topic: string;
        content: string | null;
        extractionId: string | null;
        count?: number;
    } | null>(null);

    const [pendingAutoQuiz, setPendingAutoQuiz] = useState<{
        topic: string;
        content: string | null;
        extractionId: string | null;
        count?: number;
    } | null>(null);

    const params = useLocalSearchParams<{
        topic?: string;
        fromNote?: string;
        autoStart?: string;
    }>();

    useEffect(() => {
        if (params.fromNote === 'true') {
            const payload = useGuestWalkthroughStore
                .getState()
                .consumePendingTransform('quiz');
            if (payload) {
                const resolvedTopic = payload.title?.trim() || 'My Study Note';
                setQuestions([]);
                setSelectedAnswers({});
                setTheoryResults({});
                setCurrentQIndex(0);
                setIsFinished(false);
                setIsSaved(false);
                setGenerationError(null);
                setMode('topic');
                setTopic(resolvedTopic);
                noteContentRef.current = payload.content || null;
                if (payload.extractionId) {
                    setExtractionId(payload.extractionId);
                }
                if (payload.count) {
                    setQuestionCount(String(payload.count));
                }
                if (params.autoStart === 'true') {
                    if (!isCurrentlyOffline()) {
                        setIsLoading(true);
                    }
                    setPendingAutoQuiz({
                        topic: resolvedTopic,
                        content: payload.content || null,
                        extractionId: payload.extractionId || null,
                        count: payload.count,
                    });
                }
                return;
            }
        }
        if (params.topic && questions.length === 0) {
            setTopic(params.topic);
            setMode('topic');
        }
    }, [params.topic, params.fromNote, params.autoStart]);

    useEffect(() => {
        return () => {
            if (timerRef.current) clearInterval(timerRef.current);
            if (minLoaderTimerRef.current) clearTimeout(minLoaderTimerRef.current);
            streamCleanupRef.current?.();
        };
    }, []);

    const formatTime = (s: number) =>
        `${Math.floor(s / 60).toString().padStart(2, '0')}:${(s % 60).toString().padStart(2, '0')}`;

    const startTimer = useCallback((minutes: number) => {
        if (timerRef.current) {
            clearInterval(timerRef.current);
            timerRef.current = null;
        }
        setTimeLeft(minutes * 60);
        timerRef.current = setInterval(() => {
            setTimeLeft((prev) => {
                if (prev <= 1) {
                    if (timerRef.current) {
                        clearInterval(timerRef.current);
                        timerRef.current = null;
                    }
                    Alert.alert("Time's Up!", 'Your study session has ended.');
                    return 0;
                }
                return prev - 1;
            });
        }, 1000);
    }, []);

    const { correctCount, missedCount, computedScore } = useMemo(() => {
        if (!questions.length) {
            return { correctCount: 0, missedCount: 0, computedScore: 0 };
        }
        let correct = 0;
        questions.forEach((q, idx) => {
            if (q.question_type === 'essay') {
                if (theoryResults[idx]) correct += 1;
            } else if (selectedAnswers[idx] && selectedAnswers[idx] === q.correct_answer) {
                correct += 1;
            }
        });
        const missed = Math.max(0, questions.length - correct);
        const pct = Math.round((correct / questions.length) * 100);
        return { correctCount: correct, missedCount: missed, computedScore: pct };
    }, [questions, selectedAnswers, theoryResults]);

    const currentQ = questions[currentQIndex];
    const isTheory = currentQ?.question_type === 'essay';

    const hasSelectedAction = useMemo(() => {
        if (!questions.length || !currentQ) return false;
        if (isTheory) return theoryResults[currentQIndex] !== undefined;
        return selectedAnswers[currentQIndex] !== undefined;
    }, [questions.length, currentQ, isTheory, theoryResults, selectedAnswers, currentQIndex]);

    // Appearing 3D Gold/Cobalt Capsule spring entrance (matches saved quiz screen)
    const capsuleProgress = useSharedValue(hasSelectedAction ? 1 : 0);

    useEffect(() => {
        capsuleProgress.value = reduceMotion
            ? withTiming(hasSelectedAction ? 1 : 0, { duration: 150 })
            : withSpring(hasSelectedAction ? 1 : 0, {
                  damping: 18,
                  stiffness: 240,
                  mass: 0.8,
              });
    }, [hasSelectedAction, reduceMotion, capsuleProgress]);

    const capsuleAnimatedStyle = useAnimatedStyle(() => ({
        opacity: capsuleProgress.value,
        transform: [
            { translateY: (1 - capsuleProgress.value) * 76 },
            { scale: 0.9 + capsuleProgress.value * 0.1 },
        ],
    }));

    const saveHistory = useCallback(async () => {
        if (questions.length === 0 || isSaved || isSavingHistory) return;
        setIsSavingHistory(true);

        const timeSpent = timerEnabled
            ? (parseInt(timerMinutes, 10) || 10) * 60 - timeLeft
            : null;
        const payload = {
            topic: mode === 'topic' ? topic || 'Study Quiz' : selectedFile?.name || 'File Upload',
            difficulty,
            total_questions: questions.length,
            correct_answers: correctCount,
            score_percentage: (correctCount / questions.length) * 100,
            time_spent_seconds: timeSpent,
            questions: questions.map((q, qi) => {
                const isEssay = q.question_type === 'essay';
                const isCorrect = isEssay
                    ? !!theoryResults[qi]
                    : selectedAnswers[qi] === q.correct_answer;
                return {
                    question: q.question_text,
                    type: q.question_type,
                    options: q.options,
                    correct_answer: q.correct_answer || q.explanation || '',
                    user_answer: isEssay ? '(Theory Answer)' : selectedAnswers[qi] || '',
                    is_correct: isCorrect,
                    explanation: q.explanation || '',
                };
            }),
        };

        try {
            const res = await api.post('quizzes/history', payload);
            setIsSaved(true);
            celebrateDailyBrightnessCompletion(res.data);
            queryClient.invalidateQueries({ queryKey: ['student', 'me'] });
            queryClient.invalidateQueries({ queryKey: ['quiz-history'] });
            queryClient.invalidateQueries({ queryKey: ['offline-saved-quizzes'] });
        } catch (err) {
            if (__DEV__) console.warn('Failed to save quiz history', err);
        } finally {
            setIsSavingHistory(false);
        }
    }, [
        questions,
        isSaved,
        isSavingHistory,
        timerEnabled,
        timerMinutes,
        timeLeft,
        mode,
        topic,
        selectedFile,
        difficulty,
        correctCount,
        theoryResults,
        selectedAnswers,
        queryClient,
    ]);

    const handleResetOrDone = useCallback(() => {
        void haptics.selectionAsync();
        if (useAuthStore.getState().isGuest) {
            router.replace('/(onboarding)/save-study-plan?reason=trial_complete' as any);
            return;
        }
        setQuestions([]);
        setSelectedAnswers({});
        setTheoryResults({});
        setCurrentQIndex(0);
        setIsFinished(false);
        setIsSaved(false);
        setTimeLeft(0);
        if (timerRef.current) {
            clearInterval(timerRef.current);
            timerRef.current = null;
        }
        if (router.canGoBack()) {
            router.back();
        } else {
            router.replace('/(drawer)/(tabs)' as any);
        }
    }, []);

    const handleRetake = useCallback(() => {
        void haptics.selectionAsync();
        setSelectedAnswers({});
        setTheoryResults({});
        setCurrentQIndex(0);
        setIsFinished(false);
        setIsSaved(false);
        if (timerEnabled) startTimer(parseInt(timerMinutes, 10) || 10);
    }, [timerEnabled, timerMinutes, startTimer]);

    const handleDiscardOrBack = useCallback(() => {
        const isQuizActive = (questions.length > 0 && !isFinished) || isLoading;
        if (isQuizActive) {
            Alert.alert(
                'Discard Quiz?',
                'Leaving now will discard your current progress. This quiz will not be saved.',
                [
                    { text: 'Stay', style: 'cancel' },
                    {
                        text: 'Discard',
                        style: 'destructive',
                        onPress: () => {
                            streamCleanupRef.current?.();
                            isGeneratingRef.current = false;
                            setQuestions([]);
                            setIsLoading(false);
                            if (timerRef.current) clearInterval(timerRef.current);
                            if (router.canGoBack()) router.back();
                            else router.replace('/(drawer)/(tabs)' as any);
                        },
                    },
                ],
            );
        } else if (isFinished && useAuthStore.getState().isGuest) {
            router.replace('/(onboarding)/save-study-plan?reason=trial_complete' as any);
        } else {
            if (router.canGoBack()) router.back();
            else router.replace('/(drawer)/(tabs)' as any);
        }
    }, [questions.length, isFinished, isLoading]);

    useEffect(() => {
        const isQuizActive = (questions.length > 0 && !isFinished) || isLoading;
        if (!isQuizActive) return;

        const sub = BackHandler.addEventListener('hardwareBackPress', () => {
            handleDiscardOrBack();
            return true;
        });
        return () => sub.remove();
    }, [questions.length, isFinished, isLoading, handleDiscardOrBack]);

    const isResultsActiveRef = useRef(false);
    isResultsActiveRef.current = isFinished;

    useFocusEffect(
        useCallback(() => {
            return () => {
                if (isResultsActiveRef.current) {
                    setQuestions([]);
                    setSelectedAnswers({});
                    setTheoryResults({});
                    setCurrentQIndex(0);
                    setIsFinished(false);
                    setIsSaved(false);
                    setTopic('');
                    setSelectedFile(null);
                }
            };
        }, []),
    );

    const handleFileSelect = async () => {
        try {
            const r = await DocumentPicker.getDocumentAsync({
                type: [
                    'text/plain',
                    'text/markdown',
                    'application/pdf',
                    'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
                ],
                copyToCacheDirectory: false,
            });
            if (!r.canceled && r.assets?.length) {
                const asset = r.assets[0];
                if (asset.size && asset.size > 5 * 1024 * 1024) {
                    Alert.alert(
                        'File too large',
                        'Please upload a file smaller than 5MB. Ensure it contains extractable text.',
                    );
                    return;
                }

                setIsProcessingFile(true);
                setSelectedFile(asset);
                setMode('file');
                setTopic('');
                setIsProcessingFile(false);

                setIsExtracting(true);
                try {
                    const fd = new FormData();
                    fd.append('file', {
                        uri: asset.uri,
                        name: asset.name,
                        type: asset.mimeType || 'application/octet-stream',
                    } as any);
                    fd.append('type', 'quiz');

                    const res = await api.post('files/extract', fd, {
                        headers: { 'Content-Type': 'multipart/form-data' },
                        skipGlobalError: true,
                    } as any);

                    if (res.data?.extraction_id) {
                        setExtractionId(res.data.extraction_id);
                    }
                } catch (e: any) {
                    if (e?.response?.data?.code !== 'daily_limit_reached') {
                        Alert.alert(
                            'Extraction Failed',
                            getFriendlyErrorMessage(e, 'Could not extract text from this document.'),
                        );
                    }
                    setSelectedFile(null);
                    setExtractionId(null);
                } finally {
                    setIsExtracting(false);
                }
            }
        } catch {
            setIsProcessingFile(false);
            setIsExtracting(false);
            Alert.alert('Error', 'Failed to pick document.');
        }
    };

    const finishGeneration = useCallback(
        (fullJson: string) => {
            setIsLoading(false);
            const questionsArr = parsePartialQuestionsJson(fullJson);
            if (!questionsArr || questionsArr.length === 0) {
                setGenerationError(
                    "We couldn't generate questions from that material. Try a different topic or note.",
                );
                return;
            }

            setQuestions(questionsArr);
            noteContentRef.current = null;
            if (useAuthStore.getState().isGuest) {
                void useGuestWalkthroughStore.getState().advanceTo('trial_used');
            }

            posthog.capture('quiz_generated_stream', { mode, difficulty, format });
            markGenerationSuccess('quiz').catch(() => {});

            if (timerEnabled && !timerRef.current) {
                startTimer(parseInt(timerMinutes, 10) || 10);
            }
            setIsSaved(false);
        },
        [mode, difficulty, format, timerEnabled, timerMinutes, startTimer],
    );

    const isGeneratingRef = useRef(false);

    const handleGenerate = async (override?: {
        topic: string;
        content?: string | null;
        extractionId?: string | null;
        count?: number;
    }) => {
        if (isGeneratingRef.current) return;
        const effectiveTopic = override?.topic ?? topic;
        const effectiveContent =
            override !== undefined
                ? override.content || undefined
                : mode === 'topic'
                  ? noteContentRef.current || undefined
                  : undefined;
        const effectiveExtractionId =
            override !== undefined ? (override.extractionId ?? null) : extractionId;

        if (!override) {
            if (mode === 'topic' && !effectiveTopic.trim()) {
                return Alert.alert('Required', 'Please enter a topic.');
            }
            if (mode === 'file' && !selectedFile) {
                return Alert.alert('Required', 'Please select a document.');
            }
        }

        setGenerationError(null);
        if (override) {
            lastAutoQuizPayloadRef.current = {
                topic: override.topic,
                content: override.content ?? null,
                extractionId: override.extractionId ?? null,
                count: override.count,
            };
        }

        // If offline, skip the thumbs-up loading mascot completely and show
        // the red sad mascot immediately with a clear network error message.
        if (await checkIsOffline()) {
            setIsLoading(false);
            setMinLoaderDone(true);
            setGenerationError(OFFLINE_ERROR_MESSAGE);
            void haptics.notificationAsync(
                ExpoHaptics.NotificationFeedbackType.Error,
                true,
            );
            return;
        }

        setIsLoading(true);
        isGeneratingRef.current = true;
        if (minLoaderTimerRef.current) {
            clearTimeout(minLoaderTimerRef.current);
            minLoaderTimerRef.current = null;
        }
        if (reduceMotion) {
            setMinLoaderDone(true);
        } else {
            setMinLoaderDone(false);
            minLoaderTimerRef.current = setTimeout(() => {
                setMinLoaderDone(true);
                minLoaderTimerRef.current = null;
            }, 5200);
        }
        setQuestions([]);
        setSelectedAnswers({});
        setTheoryResults({});
        setCurrentQIndex(0);
        setIsFinished(false);
        setIsSaved(false);

        if (timerRef.current) {
            clearInterval(timerRef.current);
            timerRef.current = null;
        }
        if (timerEnabled) {
            setTimeLeft((parseInt(timerMinutes, 10) || 10) * 60);
        }

        try {
            const types =
                format === 'both' ? ['mcq', 'theory'] : [format === 'theory' ? 'theory' : 'mcq'];
            let accumulatedJson = '';

            streamCleanupRef.current?.();
            streamCleanupRef.current = streamQuizGenerate(
                {
                    topic: effectiveTopic || (selectedFile?.name ?? ''),
                    question_count: override
                        ? (override.count ?? (parseInt(questionCount, 10) || 5))
                        : parseInt(questionCount, 10) || 5,
                    difficulty,
                    question_types: types,
                    extraction_id: effectiveExtractionId,
                    content: effectiveContent,
                },
                {
                    onToken: (token) => {
                        accumulatedJson += token;
                        const partial = parsePartialQuestionsJson(accumulatedJson);
                        if (partial && partial.length > 0) {
                            setQuestions(partial);
                            if (timerEnabled && !timerRef.current) {
                                startTimer(parseInt(timerMinutes, 10) || 10);
                            }
                        }
                    },
                    onComplete: (fullText) => {
                        isGeneratingRef.current = false;
                        finishGeneration(fullText || accumulatedJson);
                    },
                    onError: (error, isDailyLimitReached) => {
                        isGeneratingRef.current = false;
                        setIsLoading(false);
                        setMinLoaderDone(true);
                        if (!isDailyLimitReached) {
                            setGenerationError(
                                isNetworkUnavailableError(error)
                                    ? OFFLINE_ERROR_MESSAGE
                                    : error === 'non_educational'
                                      ? 'Skeemy quizzes are for study subjects like maths, science, history, languages, and exam prep.'
                                      : error === 'incomplete_response'
                                        ? 'The AI returned an incomplete quiz. Please try again.'
                                        : getFriendlyErrorMessage(
                                              error,
                                              'Could not generate your quiz right now. Please try again.',
                                          ),
                            );
                        }
                    },
                },
            );
        } catch (err) {
            isGeneratingRef.current = false;
            setIsLoading(false);
            setMinLoaderDone(true);
            setGenerationError(
                isNetworkUnavailableError(err)
                    ? OFFLINE_ERROR_MESSAGE
                    : 'Failed to start generation. Please check your connection.',
            );
        }
    };

    useEffect(() => {
        if (!pendingAutoQuiz) return;
        const payload = pendingAutoQuiz;
        setPendingAutoQuiz(null);
        void handleGenerate(payload);
    }, [pendingAutoQuiz]);

    const handleNextQuestion = async () => {
        if (!hasSelectedAction) return;
        void haptics.selectionAsync();

        if (currentQIndex >= questions.length - 1) {
            if (isLoading) return;
            if (timerRef.current) {
                clearInterval(timerRef.current);
                timerRef.current = null;
            }
            void haptics.notificationAsync(
                computedScore >= 50
                    ? ExpoHaptics.NotificationFeedbackType.Success
                    : ExpoHaptics.NotificationFeedbackType.Warning,
                true,
            );
            setIsFinished(true);
            posthog.capture('quiz_completed', {
                score_percentage: computedScore,
                total_questions: questions.length,
                difficulty,
            });
            void recordDailyGlowEvent({
                type: 'quiz_completed',
                scorePercent: computedScore,
                questionCount: questions.length,
                difficulty,
                timerEnabled,
                fromFile: mode === 'file' || Boolean(lastAutoQuizPayloadRef.current?.extractionId),
            });
            void saveHistory();
            return;
        }

        setCurrentQIndex((p) => p + 1);
    };

    // ── LOADING / ERROR / SETUP FORM ───────────────────────────────────────────
    if (generationError && questions.length === 0) {
        return (
            <SkeemyGenerationState
                phase="error"
                errorMessage={generationError}
                onRetry={() => {
                    setGenerationError(null);
                    void handleGenerate(lastAutoQuizPayloadRef.current || undefined);
                }}
                onBack={() => {
                    setGenerationError(null);
                    handleDiscardOrBack();
                }}
            />
        );
    }

    if ((isLoading && questions.length === 0) || (!minLoaderDone && !generationError)) {
        return (
            <SkeemyGenerationState
                phase="loading"
                loadingTitle="Lighting up your quiz..."
            />
        );
    }

    if (questions.length === 0) {
        const canGenerate =
            mode === 'topic' ? topic.trim().length > 0 : selectedFile !== null && !isExtracting;
        const maxQuizCount = isProUser(user, isGuest) ? 30 : 10;

        return (
            <View style={[styles.root, { backgroundColor: T.surface }]}>
                <StatusBar style={T.statusBarStyle} />

                <View style={[styles.setupHeader, { paddingTop: Math.max(insets.top, 16) + 6 }]}>
                    <TouchableOpacity
                        activeOpacity={0.78}
                        accessibilityRole="button"
                        accessibilityLabel="Back"
                        onPress={handleDiscardOrBack}
                        style={styles.backButton}
                    >
                        <ArrowLeft size={20} color={T.ink} strokeWidth={2.5} />
                    </TouchableOpacity>
                    <Text style={styles.setupHeaderTitle}>Create quiz</Text>
                </View>

                <QuizSetupView
                    mode={mode}
                    setMode={setMode}
                    topic={topic}
                    setTopic={setTopic}
                    selectedFile={selectedFile}
                    onClearFile={() => setSelectedFile(null)}
                    onPickFile={handleFileSelect}
                    isProcessingFile={isProcessingFile}
                    isExtracting={isExtracting}
                    questionCount={questionCount}
                    setQuestionCount={setQuestionCount}
                    maxCount={maxQuizCount}
                    difficulty={difficulty}
                    setDifficulty={setDifficulty}
                    timerEnabled={timerEnabled}
                    setTimerEnabled={setTimerEnabled}
                    timerMinutes={timerMinutes}
                    setTimerMinutes={setTimerMinutes}
                    canGenerate={canGenerate}
                    isLoading={isLoading}
                    onGenerate={() => void handleGenerate()}
                />
            </View>
        );
    }

    // ── RESULTS VIEW (MATCHES SAVED QUIZ REDESIGN) ─────────────────────────────
    if (isFinished) {
        const isHighScore = computedScore >= 70;
        const isMidScore = computedScore >= 50 && computedScore < 70;

        const resultMascot = isHighScore ? 'celebrates' : isMidScore ? 'encourages' : 'error';
        const resultSubcopy = isHighScore
            ? 'You lit up this quiz with sharp recall.'
            : isMidScore
              ? 'Solid flow — one more run will lock this in.'
              : 'Take a fresh pass while the answers are warm.';

        return (
            <View style={[styles.root, { backgroundColor: T.surface }]}>
                <StatusBar style={T.statusBarStyle} />

                <View style={[styles.headerBar, { paddingTop: Math.max(insets.top, 16) + 6 }]}>
                    <TouchableOpacity
                        activeOpacity={0.78}
                        accessibilityRole="button"
                        accessibilityLabel="Back"
                        onPress={handleResetOrDone}
                        style={styles.backButton}
                    >
                        <ArrowLeft size={20} color={T.ink} strokeWidth={2.5} />
                    </TouchableOpacity>
                </View>

                <ScrollView
                    contentContainerStyle={[
                        styles.resultScroll,
                        { paddingBottom: Math.max(insets.bottom, 20) + 116 },
                    ]}
                    showsVerticalScrollIndicator={false}
                >
                    <Animated.View
                        entering={ZoomIn.springify().damping(15).stiffness(170)}
                        style={styles.heroStageWrap}
                    >
                        <AnimatedMascot
                            size={224}
                            animation={resultMascot}
                            stopAfterMs={resultMascot === 'error' ? 4800 : undefined}
                            playbackKey={`live-quiz-done-${computedScore}`}
                        />
                    </Animated.View>

                    <Animated.View
                        entering={FadeInDown.delay(70).springify().damping(16).stiffness(180)}
                    >
                        <View style={styles.scoreBlock}>
                            <Text style={styles.resultScore}>{computedScore}%</Text>
                            <Text style={styles.resultSubcopy}>{resultSubcopy}</Text>
                        </View>
                    </Animated.View>

                    <Animated.View
                        entering={FadeInDown.delay(145).springify().damping(16).stiffness(180)}
                    >
                        <View style={styles.statsBentoRow}>
                            <View style={styles.statBentoCard}>
                                <ValidationIcon width={24} height={24} />
                                <Text style={styles.statBentoValue}>{correctCount}</Text>
                                <Text style={styles.statBentoLabel}>Correct</Text>
                            </View>

                            <View style={styles.statBentoCard}>
                                <CancelIcon width={24} height={24} />
                                <Text style={styles.statBentoValue}>{missedCount}</Text>
                                <Text style={styles.statBentoLabel}>Missed</Text>
                            </View>

                            <View style={styles.statBentoCard}>
                                <EducationDegreeIcon width={24} height={24} />
                                <Text style={styles.statBentoValue}>{questions.length}</Text>
                                <Text style={styles.statBentoLabel}>Total</Text>
                            </View>
                        </View>
                    </Animated.View>
                </ScrollView>

                <Animated.View
                    entering={FadeInDown.delay(220).springify().damping(16).stiffness(180)}
                    style={[
                        styles.resultBottomDock,
                        { paddingBottom: Math.max(insets.bottom, 16) + 8 },
                    ]}
                >
                    <View style={styles.resultDockRow}>
                        <Pressable
                            accessibilityRole="button"
                            accessibilityLabel="Retake quiz"
                            onPressIn={() => setRetakePressed(true)}
                            onPressOut={() => setRetakePressed(false)}
                            onPress={handleRetake}
                            style={styles.dockBtnFlexSecondary}
                        >
                            <View style={styles.capsuleBase}>
                                <View
                                    style={[
                                        styles.secondaryCapsuleFace,
                                        retakePressed && styles.capsuleFacePressed,
                                    ]}
                                >
                                    <RecycleIcon width={20} height={20} />
                                    <Text style={styles.secondaryCapsuleLabel}>Retake</Text>
                                </View>
                            </View>
                        </Pressable>

                        <Pressable
                            accessibilityRole="button"
                            accessibilityLabel={isGuest ? 'Save and sign up' : 'Done'}
                            onPressIn={() => setCtaPressed(true)}
                            onPressOut={() => setCtaPressed(false)}
                            onPress={handleResetOrDone}
                            style={styles.dockBtnFlexPrimary}
                        >
                            <View style={styles.capsuleBase}>
                                <View
                                    style={[
                                        styles.capsuleFace,
                                        ctaPressed && styles.capsuleFacePressed,
                                    ]}
                                >
                                    <View style={styles.checkBadge}>
                                        <Check size={14} color="#FFD500" strokeWidth={3.2} />
                                    </View>
                                    <Text style={styles.capsuleLabel}>
                                        {isGuest ? 'Save & Sign Up' : 'Done'}
                                    </Text>
                                </View>
                            </View>
                        </Pressable>
                    </View>
                </Animated.View>
            </View>
        );
    }

    // ── QUIZ RUNNER (MATCHES SAVED QUIZ REDESIGN) ──────────────────────────────
    const expectedTotal = Math.max(questions.length, parseInt(questionCount, 10) || questions.length);
    const displayTotal = isLoading ? expectedTotal : questions.length;
    const progressPct = ((currentQIndex + 1) / Math.max(1, displayTotal)) * 100;
    const isLastQuestion = !isLoading && currentQIndex === questions.length - 1;
    const ctaTitle = isLastQuestion ? 'Finish' : 'Next';

    return (
        <View style={[styles.root, { backgroundColor: T.surface }]}>
            <StatusBar style={T.statusBarStyle} />

            {/* Clean Top Bar: Circular Back + Compact Progress Track + Counter/Timer Pill */}
            <View style={[styles.headerBar, { paddingTop: Math.max(insets.top, 16) + 6 }]}>
                <TouchableOpacity
                    activeOpacity={0.78}
                    accessibilityRole="button"
                    accessibilityLabel="Back"
                    onPress={handleDiscardOrBack}
                    style={styles.backButton}
                >
                    <ArrowLeft size={20} color={T.ink} strokeWidth={2.5} />
                </TouchableOpacity>

                <View style={styles.progressCenterWrap}>
                    <View style={styles.progressTrack}>
                        <View style={[styles.progressFill, { width: `${progressPct}%` }]} />
                    </View>
                </View>

                <View style={styles.counterPill}>
                    <Text style={styles.counterText}>
                        {timerEnabled && timeLeft > 0
                            ? formatTime(timeLeft)
                            : `${currentQIndex + 1} / ${displayTotal}`}
                    </Text>
                </View>
            </View>

            {/* Quiz Question Body */}
            <ScrollView
                style={styles.scroll}
                contentContainerStyle={[
                    styles.scrollContent,
                    { paddingBottom: Math.max(insets.bottom, 20) + 108 },
                ]}
                showsVerticalScrollIndicator={false}
            >
                {!isTheory ? (
                    <MCQCard
                        q={currentQ as any}
                        qi={currentQIndex}
                        quizFinished={isFinished}
                        selectedAnswer={selectedAnswers[currentQIndex]}
                        onAnswer={(qi, opt) => {
                            setSelectedAnswers((p) => ({ ...p, [qi]: opt }));
                        }}
                    />
                ) : (
                    <TheoryCard
                        key={currentQIndex}
                        q={currentQ as any}
                        qi={currentQIndex}
                        onGraded={(qi: number, passed: boolean) =>
                            setTheoryResults((p) => ({ ...p, [qi]: passed }))
                        }
                    />
                )}
            </ScrollView>

            {/* Appearing Centered 3D Gold/Cobalt Capsule */}
            <View
                pointerEvents={hasSelectedAction ? 'box-none' : 'none'}
                style={[
                    styles.floatingPositioner,
                    { bottom: Math.max(insets.bottom, 16) + 8 },
                ]}
            >
                <Animated.View style={capsuleAnimatedStyle}>
                    <Pressable
                        accessibilityRole="button"
                        accessibilityLabel={ctaTitle}
                        disabled={!hasSelectedAction || (isLoading && currentQIndex >= questions.length - 1)}
                        onPressIn={() => setCtaPressed(true)}
                        onPressOut={() => setCtaPressed(false)}
                        onPress={() => void handleNextQuestion()}
                    >
                        <View style={styles.capsuleBase}>
                            <View
                                style={[
                                    styles.capsuleFace,
                                    ctaPressed && styles.capsuleFacePressed,
                                ]}
                            >
                                <View style={styles.checkBadge}>
                                    <Check size={14} color="#FFD500" strokeWidth={3.2} />
                                </View>
                                <Text style={styles.capsuleLabel}>{ctaTitle}</Text>
                            </View>
                        </View>
                    </Pressable>
                </Animated.View>
            </View>
        </View>
    );
}

const createStyles = (T: DashboardTheme) =>
    StyleSheet.create({
        root: {
            flex: 1,
        },
        setupHeader: {
            flexDirection: 'row',
            alignItems: 'center',
            paddingHorizontal: 20,
            paddingBottom: 14,
            gap: 14,
        },
        setupHeaderTitle: {
            fontFamily: 'Allo-Bold',
            fontSize: 22,
            lineHeight: 27,
            letterSpacing: -0.4,
            color: T.ink,
        },
        headerBar: {
            flexDirection: 'row',
            alignItems: 'center',
            paddingHorizontal: 20,
            paddingBottom: 14,
            gap: 12,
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
        progressCenterWrap: {
            flex: 1,
            alignItems: 'center',
            justifyContent: 'center',
        },
        progressTrack: {
            width: 112,
            height: 5,
            borderRadius: 2.5,
            backgroundColor: T.borderLight,
            overflow: 'hidden',
        },
        progressFill: {
            height: '100%',
            borderRadius: 2.5,
            backgroundColor: T.primary,
        },
        counterPill: {
            minHeight: 34,
            paddingHorizontal: 12,
            borderRadius: T.radii.pill,
            borderCurve: 'continuous',
            backgroundColor: T.card,
            borderWidth: 1,
            borderColor: T.borderLight,
            alignItems: 'center',
            justifyContent: 'center',
            ...T.cardShadow,
        },
        counterText: {
            fontFamily: 'Allo-Bold',
            fontSize: 12.5,
            color: T.ink,
            fontVariant: ['tabular-nums'],
        },
        scroll: {
            flex: 1,
        },
        scrollContent: {
            paddingHorizontal: 20,
            paddingTop: 8,
        },
        floatingPositioner: {
            position: 'absolute',
            left: 0,
            right: 0,
            alignItems: 'center',
            justifyContent: 'center',
            zIndex: 40,
        },
        capsuleBase: {
            backgroundColor: T.primarySolid,
            borderRadius: 28,
            borderCurve: 'continuous',
            paddingBottom: 4,
            shadowColor: T.isDark ? '#000000' : '#101B54',
            shadowOffset: { width: 0, height: 6 },
            shadowOpacity: T.isDark ? 0.36 : 0.18,
            shadowRadius: 12,
            elevation: 6,
        },
        capsuleFace: {
            flexDirection: 'row',
            alignItems: 'center',
            justifyContent: 'center',
            gap: 10,
            height: 50,
            paddingHorizontal: 24,
            borderRadius: 26,
            borderCurve: 'continuous',
            backgroundColor: '#FFD500',
            borderWidth: 2,
            borderColor: T.primarySolid,
        },
        secondaryCapsuleFace: {
            flexDirection: 'row',
            alignItems: 'center',
            justifyContent: 'center',
            gap: 10,
            height: 50,
            paddingHorizontal: 22,
            borderRadius: 26,
            borderCurve: 'continuous',
            backgroundColor: T.card,
            borderWidth: 2,
            borderColor: T.primarySolid,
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
            fontSize: 16,
            lineHeight: 20,
            color: T.goldCtaText,
        },
        secondaryCapsuleLabel: {
            fontFamily: 'Allo-Bold',
            fontSize: 16,
            lineHeight: 20,
            color: T.ink,
        },
        resultScroll: {
            flexGrow: 1,
            alignItems: 'center',
            justifyContent: 'center',
            paddingHorizontal: 20,
            paddingTop: 6,
        },
        heroStageWrap: {
            alignItems: 'center',
            justifyContent: 'center',
            marginTop: 4,
        },
        scoreBlock: {
            alignItems: 'center',
            marginTop: 6,
            paddingHorizontal: 12,
        },
        resultScore: {
            fontFamily: 'Allo-Black',
            fontSize: 66,
            lineHeight: 72,
            letterSpacing: -2.4,
            color: T.ink,
            fontVariant: ['tabular-nums'],
        },
        resultSubcopy: {
            fontFamily: 'Allo-Medium',
            fontSize: 14.5,
            lineHeight: 20,
            color: T.textSecondary,
            textAlign: 'center',
            marginTop: 6,
        },
        statsBentoRow: {
            flexDirection: 'row',
            alignItems: 'stretch',
            gap: 10,
            marginTop: 22,
            width: '100%',
        },
        statBentoCard: {
            flex: 1,
            backgroundColor: T.card,
            borderRadius: 22,
            borderCurve: 'continuous',
            paddingVertical: 14,
            paddingHorizontal: 10,
            borderWidth: 1,
            borderColor: T.borderLight,
            alignItems: 'center',
            justifyContent: 'center',
            gap: 4,
            ...T.cardShadow,
        },
        statBentoValue: {
            fontFamily: 'Allo-Black',
            fontSize: 22,
            lineHeight: 26,
            color: T.ink,
            fontVariant: ['tabular-nums'],
            marginTop: 2,
        },
        statBentoLabel: {
            fontFamily: 'Allo-Bold',
            fontSize: 12,
            color: T.textSecondary,
        },
        resultBottomDock: {
            position: 'absolute',
            left: 0,
            right: 0,
            bottom: 0,
            paddingHorizontal: 20,
            paddingTop: 10,
            zIndex: 40,
        },
        resultDockRow: {
            flexDirection: 'row',
            alignItems: 'center',
            gap: 12,
        },
        dockBtnFlexSecondary: {
            flex: 1,
        },
        dockBtnFlexPrimary: {
            flex: 1.15,
        },
    });
