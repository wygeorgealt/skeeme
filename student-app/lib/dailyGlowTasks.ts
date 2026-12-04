import { api } from '@/lib/api';
import { queryClient } from '@/components/QueryProvider';
import { DAILY_BRIGHTNESS_QUERY_KEY, celebrateDailyBrightnessCompletion } from '@/lib/dailyBrightness';
import { isProUser } from '@/lib/plan';
import { appStorage } from '@/lib/storage';
import { useAuthStore } from '@/store/authStore';

export type DailyGlowBucket = 'notes' | 'summaries' | 'quizzes' | 'flashcards';
export type DailyGlowStage = 'starter' | 'note_driven' | 'active';

export type DailyGlowEvent =
    | { type: 'note_saved'; wordCount: number; isUpdate: boolean }
    | { type: 'note_formatted'; kind: 'bullet' | 'number' | 'check' }
    | { type: 'note_sketch_saved'; isHighlighter?: boolean }
    | { type: 'note_doc_extracted' }
    | { type: 'note_pdf_exported' }
    | { type: 'note_image_added' }
    | { type: 'spark_launched'; target: 'summary' | 'quiz' | 'flashcards' }
    | { type: 'summary_generated'; fromNote: boolean; fromFile: boolean; wordCount?: number }
    | { type: 'summary_opened' }
    | { type: 'summary_exported' }
    | {
          type: 'quiz_completed';
          scorePercent: number;
          questionCount: number;
          difficulty: string;
          timerEnabled: boolean;
          fromFile: boolean;
          fromHistory?: boolean;
      }
    | { type: 'flashcard_deck_created'; fromNote: boolean; fromFile: boolean }
    | { type: 'flashcards_reviewed'; cardCount: number; knownCount: number; fromHistory?: boolean };

export interface DailyCounters {
    notesSaved: number;
    summariesGenerated: number;
    quizzesCompleted: number;
    quizQuestionsAnswered: number;
    flashcardReviewsCompleted: number;
    cardsStudied: number;
    sparkTargetsUsed: string[];
}

export interface DailyGlowTask {
    id: string;
    label: string;
    bucket: DailyGlowBucket;
    stage: DailyGlowStage;
    proOnly?: boolean;
    matches: (event: DailyGlowEvent, counters: DailyCounters) => boolean;
}

export interface DailySelectionContext {
    userId: string;
    dateKey: string;
    isPro: boolean;
    noteCount: number;
    summaryCount: number;
    quizCount: number;
    deckCount: number;
}

export const DAILY_GLOW_TASK_POOL: readonly DailyGlowTask[] = [
    // ── Notes & Capture (12) ─────────────────────────────────────────────────
    {
        id: 'note_create',
        label: 'Create a new note',
        bucket: 'notes',
        stage: 'starter',
        matches: (e) => e.type === 'note_saved',
    },
    {
        id: 'note_50_words',
        label: 'Write 50+ words in a note',
        bucket: 'notes',
        stage: 'starter',
        matches: (e) => e.type === 'note_saved' && e.wordCount >= 50,
    },
    {
        id: 'note_150_words',
        label: 'Write 150+ words in a note',
        bucket: 'notes',
        stage: 'active',
        matches: (e) => e.type === 'note_saved' && e.wordCount >= 150,
    },
    {
        id: 'note_bullets',
        label: 'Organize a note with bullets',
        bucket: 'notes',
        stage: 'starter',
        matches: (e) => e.type === 'note_formatted' && e.kind === 'bullet',
    },
    {
        id: 'note_numbered',
        label: 'Add a numbered list to a note',
        bucket: 'notes',
        stage: 'active',
        matches: (e) => e.type === 'note_formatted' && e.kind === 'number',
    },
    {
        id: 'note_checklist',
        label: 'Build a checklist in a note',
        bucket: 'notes',
        stage: 'active',
        matches: (e) => e.type === 'note_formatted' && e.kind === 'check',
    },
    {
        id: 'note_sketch',
        label: 'Sketch a diagram in a note',
        bucket: 'notes',
        stage: 'active',
        matches: (e) => e.type === 'note_sketch_saved',
    },
    {
        id: 'note_highlight',
        label: 'Highlight an idea in a note',
        bucket: 'notes',
        stage: 'active',
        matches: (e) => e.type === 'note_sketch_saved' && Boolean(e.isHighlighter),
    },
    {
        id: 'note_extract_doc',
        label: 'Import a PDF or doc into a note',
        bucket: 'notes',
        stage: 'starter',
        matches: (e) => e.type === 'note_doc_extracted',
    },
    {
        id: 'note_update_existing',
        label: 'Update an existing study note',
        bucket: 'notes',
        stage: 'note_driven',
        matches: (e) => e.type === 'note_saved' && e.isUpdate,
    },
    {
        id: 'note_export_pdf',
        label: 'Export a note as a PDF',
        bucket: 'notes',
        stage: 'note_driven',
        matches: (e) => e.type === 'note_pdf_exported',
    },
    {
        id: 'note_add_photo',
        label: 'Add a photo to a note',
        bucket: 'notes',
        stage: 'active',
        proOnly: true,
        matches: (e) => e.type === 'note_image_added',
    },

    // ── Summaries & Spark (12) ───────────────────────────────────────────────
    {
        id: 'summary_generate',
        label: 'Generate an AI summary',
        bucket: 'summaries',
        stage: 'starter',
        matches: (e) => e.type === 'summary_generated',
    },
    {
        id: 'summary_spark_note',
        label: 'Spark a summary from a note',
        bucket: 'summaries',
        stage: 'note_driven',
        matches: (e) =>
            (e.type === 'summary_generated' && e.fromNote) ||
            (e.type === 'spark_launched' && e.target === 'summary'),
    },
    {
        id: 'summary_from_file',
        label: 'Summarize a PDF or document',
        bucket: 'summaries',
        stage: 'starter',
        matches: (e) => e.type === 'summary_generated' && e.fromFile,
    },
    {
        id: 'summary_read_saved',
        label: 'Read a saved summary',
        bucket: 'summaries',
        stage: 'active',
        matches: (e) => e.type === 'summary_opened',
    },
    {
        id: 'summary_revisit_history',
        label: 'Revisit a summary in History',
        bucket: 'summaries',
        stage: 'active',
        matches: (e) => e.type === 'summary_opened',
    },
    {
        id: 'summary_save_review',
        label: 'Save a summary for review',
        bucket: 'summaries',
        stage: 'starter',
        matches: (e) => e.type === 'summary_generated',
    },
    {
        id: 'spark_quiz_note',
        label: 'Spark a quiz from a note',
        bucket: 'summaries',
        stage: 'note_driven',
        matches: (e) => e.type === 'spark_launched' && e.target === 'quiz',
    },
    {
        id: 'spark_flashcards_note',
        label: 'Spark flashcards from a note',
        bucket: 'summaries',
        stage: 'note_driven',
        matches: (e) => e.type === 'spark_launched' && e.target === 'flashcards',
    },
    {
        id: 'spark_two_tools',
        label: 'Spark two tools today',
        bucket: 'summaries',
        stage: 'active',
        matches: (_e, c) => c.sparkTargetsUsed.length >= 2,
    },
    {
        id: 'summary_new_topic',
        label: 'Summarize a new topic',
        bucket: 'summaries',
        stage: 'active',
        matches: (e) => e.type === 'summary_generated' && !e.fromNote,
    },
    {
        id: 'summary_long_note',
        label: 'Summarize a 100+ word note',
        bucket: 'summaries',
        stage: 'note_driven',
        matches: (e) => e.type === 'summary_generated' && e.fromNote && (e.wordCount ?? 0) >= 100,
    },
    {
        id: 'summary_export',
        label: 'Export a summary as a PDF',
        bucket: 'summaries',
        stage: 'active',
        matches: (e) => e.type === 'summary_exported',
    },

    // ── Quizzes & Active Practice (14) ───────────────────────────────────────
    {
        id: 'quiz_complete',
        label: 'Complete a quiz',
        bucket: 'quizzes',
        stage: 'starter',
        matches: (e) => e.type === 'quiz_completed',
    },
    {
        id: 'quiz_5q',
        label: 'Finish a 5-question quiz',
        bucket: 'quizzes',
        stage: 'starter',
        matches: (e) => e.type === 'quiz_completed' && e.questionCount >= 5,
    },
    {
        id: 'quiz_10q',
        label: 'Complete a 10-question quiz',
        bucket: 'quizzes',
        stage: 'active',
        matches: (e) => e.type === 'quiz_completed' && e.questionCount >= 10,
    },
    {
        id: 'quiz_15q_pro',
        label: 'Finish a 15+ question quiz',
        bucket: 'quizzes',
        stage: 'active',
        proOnly: true,
        matches: (e) => e.type === 'quiz_completed' && e.questionCount >= 15,
    },
    {
        id: 'quiz_timed',
        label: 'Complete a timed quiz',
        bucket: 'quizzes',
        stage: 'active',
        matches: (e) => e.type === 'quiz_completed' && e.timerEnabled,
    },
    {
        id: 'quiz_score_70',
        label: 'Score 70%+ on a quiz',
        bucket: 'quizzes',
        stage: 'starter',
        matches: (e) => e.type === 'quiz_completed' && e.scorePercent >= 70,
    },
    {
        id: 'quiz_score_80',
        label: 'Score 80%+ on a quiz',
        bucket: 'quizzes',
        stage: 'active',
        matches: (e) => e.type === 'quiz_completed' && e.scorePercent >= 80,
    },
    {
        id: 'quiz_score_100',
        label: 'Ace a quiz with 100%',
        bucket: 'quizzes',
        stage: 'active',
        matches: (e) => e.type === 'quiz_completed' && e.scorePercent >= 100,
    },
    {
        id: 'quiz_medium',
        label: 'Finish a Medium quiz',
        bucket: 'quizzes',
        stage: 'active',
        matches: (e) => e.type === 'quiz_completed' && e.difficulty.toLowerCase() === 'medium',
    },
    {
        id: 'quiz_hard',
        label: 'Challenge a Hard quiz',
        bucket: 'quizzes',
        stage: 'active',
        matches: (e) => e.type === 'quiz_completed' && e.difficulty.toLowerCase() === 'hard',
    },
    {
        id: 'quiz_from_file',
        label: 'Quiz yourself from a file',
        bucket: 'quizzes',
        stage: 'starter',
        matches: (e) => e.type === 'quiz_completed' && e.fromFile,
    },
    {
        id: 'quiz_retake_history',
        label: 'Retake a quiz from History',
        bucket: 'quizzes',
        stage: 'active',
        matches: (e) => e.type === 'quiz_completed' && Boolean(e.fromHistory),
    },
    {
        id: 'quiz_two_today',
        label: 'Complete 2 quizzes today',
        bucket: 'quizzes',
        stage: 'active',
        matches: (_e, c) => c.quizzesCompleted >= 2,
    },
    {
        id: 'quiz_10_questions_today',
        label: 'Answer 10 quiz questions today',
        bucket: 'quizzes',
        stage: 'active',
        matches: (_e, c) => c.quizQuestionsAnswered >= 10,
    },

    // ── Flashcards & Recall (12) ─────────────────────────────────────────────
    {
        id: 'fc_create_deck',
        label: 'Create a flashcard deck',
        bucket: 'flashcards',
        stage: 'starter',
        matches: (e) => e.type === 'flashcard_deck_created',
    },
    {
        id: 'fc_review_deck',
        label: 'Review a flashcard deck',
        bucket: 'flashcards',
        stage: 'starter',
        matches: (e) => e.type === 'flashcards_reviewed',
    },
    {
        id: 'fc_10_cards',
        label: 'Review a 10-card deck',
        bucket: 'flashcards',
        stage: 'active',
        matches: (e) => e.type === 'flashcards_reviewed' && e.cardCount >= 10,
    },
    {
        id: 'fc_from_file',
        label: 'Make flashcards from a file',
        bucket: 'flashcards',
        stage: 'starter',
        matches: (e) => e.type === 'flashcard_deck_created' && e.fromFile,
    },
    {
        id: 'fc_full_deck',
        label: 'Flip through a full deck',
        bucket: 'flashcards',
        stage: 'active',
        matches: (e) => e.type === 'flashcards_reviewed' && e.cardCount > 0,
    },
    {
        id: 'fc_5_known',
        label: 'Master 5+ cards in a deck',
        bucket: 'flashcards',
        stage: 'active',
        matches: (e) => e.type === 'flashcards_reviewed' && e.knownCount >= 5,
    },
    {
        id: 'fc_revisit_history',
        label: 'Revisit a deck from History',
        bucket: 'flashcards',
        stage: 'active',
        matches: (e) => e.type === 'flashcards_reviewed' && Boolean(e.fromHistory),
    },
    {
        id: 'fc_15_cards_today',
        label: 'Study 15 flashcards today',
        bucket: 'flashcards',
        stage: 'active',
        matches: (_e, c) => c.cardsStudied >= 15,
    },
    {
        id: 'fc_from_note',
        label: 'Turn a note into flashcards',
        bucket: 'flashcards',
        stage: 'note_driven',
        matches: (e) => e.type === 'flashcard_deck_created' && e.fromNote,
    },
    {
        id: 'mix_quiz_flashcards',
        label: 'Do a quiz & flashcard review',
        bucket: 'flashcards',
        stage: 'active',
        matches: (_e, c) => c.quizzesCompleted >= 1 && c.flashcardReviewsCompleted >= 1,
    },
    {
        id: 'mix_summary_quiz',
        label: 'Summarize & quiz today',
        bucket: 'summaries',
        stage: 'active',
        matches: (_e, c) => c.summariesGenerated >= 1 && c.quizzesCompleted >= 1,
    },
    {
        id: 'mix_all_three',
        label: 'Try 3 study modes today',
        bucket: 'flashcards',
        stage: 'active',
        matches: (_e, c) =>
            (c.notesSaved >= 1 || c.summariesGenerated >= 1) &&
            c.quizzesCompleted >= 1 &&
            c.flashcardReviewsCompleted >= 1,
    },
];

function hashSeed(input: string): number {
    let hash = 2166136261;
    for (let i = 0; i < input.length; i += 1) {
        hash ^= input.charCodeAt(i);
        hash = Math.imul(hash, 16777619);
    }
    return hash >>> 0;
}

export function getLocalDateKey(now: Date = new Date()): string {
    const y = now.getFullYear();
    const m = String(now.getMonth() + 1).padStart(2, '0');
    const d = String(now.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
}

export function selectDailyGlowTasks(ctx: DailySelectionContext): DailyGlowTask[] {
    const eligible = DAILY_GLOW_TASK_POOL.filter((t) => ctx.isPro || !t.proOnly);
    const seed = hashSeed(`${ctx.userId}:${ctx.dateKey}`);

    const isFreshUser =
        ctx.noteCount === 0 &&
        ctx.summaryCount === 0 &&
        ctx.quizCount === 0 &&
        ctx.deckCount === 0;
    const isNoteDriven = ctx.noteCount > 0 && ctx.summaryCount === 0;

    const bucketOrder: DailyGlowBucket[] = isNoteDriven
        ? ['summaries', 'quizzes', 'flashcards']
        : isFreshUser
          ? ['notes', 'quizzes', 'flashcards']
          : ([
                ['notes', 'quizzes', 'flashcards'],
                ['summaries', 'quizzes', 'flashcards'],
                ['notes', 'summaries', 'quizzes'],
                ['notes', 'summaries', 'flashcards'],
            ][seed % 4] as DailyGlowBucket[]);

    const pickFromBucket = (bucket: DailyGlowBucket, offset: number): DailyGlowTask => {
        const candidates = eligible.filter((t) => t.bucket === bucket);
        const preferred = isFreshUser
            ? candidates.filter((t) => t.stage === 'starter')
            : isNoteDriven
              ? candidates.filter((t) => t.stage === 'note_driven' || t.stage === 'starter')
              : candidates;
        const pool = preferred.length > 0 ? preferred : candidates;
        return pool[(seed + offset) % pool.length];
    };

    return bucketOrder.map((bucket, idx) => pickFromBucket(bucket, idx * 7));
}

function stateStorageKey(userId: string, dateKey: string): string {
    return `skeeme_daily_glow_v2_${userId}_${dateKey}`;
}

interface StoredDailyState {
    activeTaskIds?: string[];
    completedTaskIds: string[];
    counters: DailyCounters;
}

const EMPTY_COUNTERS: DailyCounters = {
    notesSaved: 0,
    summariesGenerated: 0,
    quizzesCompleted: 0,
    quizQuestionsAnswered: 0,
    flashcardReviewsCompleted: 0,
    cardsStudied: 0,
    sparkTargetsUsed: [],
};

async function readDailyState(userId: string, dateKey: string): Promise<StoredDailyState> {
    try {
        const raw = await appStorage.getItem(stateStorageKey(userId, dateKey));
        if (!raw) return { completedTaskIds: [], counters: { ...EMPTY_COUNTERS, sparkTargetsUsed: [] } };
        const parsed = JSON.parse(raw) as Partial<StoredDailyState>;
        return {
            activeTaskIds: Array.isArray(parsed.activeTaskIds) ? parsed.activeTaskIds : undefined,
            completedTaskIds: Array.isArray(parsed.completedTaskIds) ? parsed.completedTaskIds : [],
            counters: {
                ...EMPTY_COUNTERS,
                ...(parsed.counters ?? {}),
                sparkTargetsUsed: Array.isArray(parsed.counters?.sparkTargetsUsed)
                    ? parsed.counters.sparkTargetsUsed
                    : [],
            },
        };
    } catch {
        return { completedTaskIds: [], counters: { ...EMPTY_COUNTERS, sparkTargetsUsed: [] } };
    }
}

async function writeDailyState(
    userId: string,
    dateKey: string,
    state: StoredDailyState,
): Promise<void> {
    try {
        await appStorage.setItem(stateStorageKey(userId, dateKey), JSON.stringify(state));
    } catch {}
}

export async function getOrSelectDailyGlowTasks(
    ctx: DailySelectionContext,
): Promise<{ tasks: DailyGlowTask[]; completedTaskIds: string[] }> {
    const state = await readDailyState(ctx.userId, ctx.dateKey);
    const byId = new Map(DAILY_GLOW_TASK_POOL.map((t) => [t.id, t]));
    const fallbackTasks = selectDailyGlowTasks(ctx);
    let tasks: DailyGlowTask[] = [];
    let mutated = false;

    if (state.activeTaskIds && state.activeTaskIds.length === 3) {
        const kept = state.activeTaskIds.map((id) => {
            const found = byId.get(id);
            if (!found) return null;
            if (!ctx.isPro && found.proOnly) return null;
            return found;
        });

        const usedIds = new Set(kept.filter((t): t is DailyGlowTask => Boolean(t)).map((t) => t.id));
        const usedBuckets = new Set(
            kept.filter((t): t is DailyGlowTask => Boolean(t)).map((t) => t.bucket),
        );

        tasks = kept.map((slot, idx) => {
            if (slot) return slot;
            mutated = true;
            const preferred = fallbackTasks[idx];
            if (preferred && !usedIds.has(preferred.id) && (ctx.isPro || !preferred.proOnly)) {
                usedIds.add(preferred.id);
                usedBuckets.add(preferred.bucket);
                return preferred;
            }
            const replacement =
                DAILY_GLOW_TASK_POOL.find(
                    (t) => (ctx.isPro || !t.proOnly) && !usedIds.has(t.id) && !usedBuckets.has(t.bucket),
                ) ??
                DAILY_GLOW_TASK_POOL.find((t) => (ctx.isPro || !t.proOnly) && !usedIds.has(t.id)) ??
                fallbackTasks[idx];
            usedIds.add(replacement.id);
            usedBuckets.add(replacement.bucket);
            return replacement;
        });
    } else {
        tasks = fallbackTasks;
        mutated = true;
    }

    if (mutated) {
        state.activeTaskIds = tasks.map((t) => t.id);
        await writeDailyState(ctx.userId, ctx.dateKey, state);
    }
    return {
        tasks,
        completedTaskIds: Array.from(new Set(state.completedTaskIds)),
    };
}

export async function getCompletedTaskIdsToday(userId: string, dateKey: string): Promise<string[]> {
    const state = await readDailyState(userId, dateKey);
    return state.completedTaskIds;
}

function updateCounters(counters: DailyCounters, event: DailyGlowEvent): DailyCounters {
    const next: DailyCounters = {
        ...counters,
        sparkTargetsUsed: [...counters.sparkTargetsUsed],
    };
    switch (event.type) {
        case 'note_saved':
            next.notesSaved += 1;
            break;
        case 'summary_generated':
            next.summariesGenerated += 1;
            break;
        case 'spark_launched':
            if (!next.sparkTargetsUsed.includes(event.target)) {
                next.sparkTargetsUsed.push(event.target);
            }
            break;
        case 'quiz_completed':
            next.quizzesCompleted += 1;
            next.quizQuestionsAnswered += Math.max(0, event.questionCount);
            break;
        case 'flashcards_reviewed':
            next.flashcardReviewsCompleted += 1;
            next.cardsStudied += Math.max(0, event.cardCount);
            break;
        default:
            break;
    }
    return next;
}

let eventQueue: Promise<void> = Promise.resolve();

/**
 * Evaluates a user study action against today's 3 selected Daily Glow tasks,
 * serialized through a sequential queue so rapid taps never race or double-count.
 */
export function recordDailyGlowEvent(
    event: DailyGlowEvent,
    contextHint?: Partial<Omit<DailySelectionContext, 'userId' | 'dateKey' | 'isPro'>>,
): Promise<void> {
    const run = async () => {
        const { user, isGuest, token } = useAuthStore.getState();
        const userId = user?.id ? String(user.id) : isGuest ? 'guest' : 'anon';
        const dateKey = getLocalDateKey();
        const isPro = isProUser(user, isGuest);

        const state = await readDailyState(userId, dateKey);
        state.counters = updateCounters(state.counters, event);
        state.completedTaskIds = Array.from(new Set(state.completedTaskIds));

        const byId = new Map(DAILY_GLOW_TASK_POOL.map((t) => [t.id, t]));
        let activeTasks: DailyGlowTask[] = [];
        if (state.activeTaskIds && state.activeTaskIds.length === 3) {
            const resolved = state.activeTaskIds
                .map((id) => byId.get(id))
                .filter((t): t is DailyGlowTask => Boolean(t))
                .filter((t) => isPro || !t.proOnly);
            if (resolved.length === 3) {
                activeTasks = resolved;
            }
        }
        if (activeTasks.length !== 3) {
            activeTasks = selectDailyGlowTasks({
                userId,
                dateKey,
                isPro,
                noteCount: contextHint?.noteCount ?? 1,
                summaryCount: contextHint?.summaryCount ?? 1,
                quizCount: contextHint?.quizCount ?? 1,
                deckCount: contextHint?.deckCount ?? 1,
            });
            state.activeTaskIds = activeTasks.map((t) => t.id);
        }

        const newlyCompleted: string[] = [];
        for (const task of activeTasks) {
            if (!isPro && task.proOnly) continue;
            if (!state.completedTaskIds.includes(task.id) && task.matches(event, state.counters)) {
                state.completedTaskIds.push(task.id);
                newlyCompleted.push(task.id);
            }
        }

        await writeDailyState(userId, dateKey, state);

        if (newlyCompleted.length > 0) {
            if (token && !isGuest) {
                for (const taskId of newlyCompleted) {
                    try {
                        const res = await api.post(
                            'daily-brightness/task',
                            { task_id: taskId },
                            { skipGlobalError: true } as any,
                        );
                        celebrateDailyBrightnessCompletion({ daily_brightness: res.data });
                    } catch {
                        // Local state already persisted
                    }
                }
            }
            void queryClient.invalidateQueries({ queryKey: DAILY_BRIGHTNESS_QUERY_KEY });
        }
    };

    eventQueue = eventQueue.then(run, run);
    return eventQueue;
}
