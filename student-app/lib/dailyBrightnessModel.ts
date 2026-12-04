export const DAILY_BRIGHTNESS_CATEGORIES = ['notes', 'summaries', 'quizzes', 'flashcards'] as const;
export type DailyBrightnessCategory = (typeof DAILY_BRIGHTNESS_CATEGORIES)[number];

export interface DailyBrightnessSnapshot {
    activity_date: string;
    timezone: string;
    completed_categories: DailyBrightnessCategory[];
    completed_task_ids?: string[];
    completed_count: number;
    goal: 3;
    next_reset_at: string;
}

export interface DailyBrightnessCompletion extends DailyBrightnessSnapshot {
    newly_completed: boolean;
    should_celebrate: boolean;
}

export type DashboardMascotMode = 'idle' | 'encourages' | 'celebrates' | null;

export function dailyBrightnessMessage(count: number) {
    if (count >= 3) return 'Your daily mix is complete. You showed up for yourself today.';
    if (count === 2) return 'One more activity and today’s study mix is complete.';
    if (count === 1) return 'Nice start. Choose another way to keep learning today.';
    return 'A little progress in three ways makes a bright study day.';
}

export function skeemyGlowWhisper(count: number, firstName?: string) {
    const cleanName = firstName?.trim();
    if (count >= 3) return 'Full glow unlocked! You owned today’s study session.';
    if (count === 2) return 'Almost at full wattage — one last activity!';
    if (count === 1) return 'That’s the spark! Two more for full brightness.';
    return cleanName
        ? `My filament’s dim — spark one activity to light me up, ${cleanName}.`
        : 'My filament’s dim — spark one activity to light me up.';
}

/**
 * Dashboard mascot steady state by Daily Glow completion count:
 * - 0 or 1 completed -> 'idle'
 * - 2 completed      -> 'encourages'
 * - 3 completed      -> 'celebrates'
 */
export function dashboardMascotMode(count: number, _currentMode?: string): DashboardMascotMode {
    if (count >= 3) return 'celebrates';
    if (count === 2) return 'encourages';
    return 'idle';
}

/**
 * Place completed categories first (in the order they were completed),
 * followed by remaining uncompleted categories in default order.
 */
export function orderedDailyBrightnessCategories(
    completedCategories?: readonly DailyBrightnessCategory[] | null,
): DailyBrightnessCategory[] {
    const valid = new Set<DailyBrightnessCategory>(DAILY_BRIGHTNESS_CATEGORIES);
    const ordered: DailyBrightnessCategory[] = [];
    for (const cat of completedCategories ?? []) {
        if (valid.has(cat) && !ordered.includes(cat)) {
            ordered.push(cat);
        }
    }
    for (const cat of DAILY_BRIGHTNESS_CATEGORIES) {
        if (!ordered.includes(cat)) {
            ordered.push(cat);
        }
    }
    return ordered;
}

export function shouldCelebrateDailyBrightness(value: unknown): value is { daily_brightness: DailyBrightnessCompletion } {
    if (!value || typeof value !== 'object') return false;
    const progress = (value as { daily_brightness?: DailyBrightnessCompletion }).daily_brightness;
    return progress?.newly_completed === true && progress.should_celebrate === true && progress.completed_count >= 3;
}

export function normalizeDailyBrightnessSnapshot(value: DailyBrightnessSnapshot): DailyBrightnessSnapshot {
    const valid = new Set<string>(DAILY_BRIGHTNESS_CATEGORIES);
    const incoming = Array.isArray(value?.completed_categories) ? value.completed_categories : [];
    const categories = [...new Set(incoming.filter((category) => valid.has(category)))];
    const taskIds = Array.isArray(value?.completed_task_ids)
        ? [...new Set(value.completed_task_ids.filter((id) => typeof id === 'string' && id.trim().length > 0))]
        : [];
    const count = Math.min(3, Math.max(taskIds.length, categories.length));
    return {
        ...value,
        completed_categories: categories,
        completed_task_ids: taskIds,
        completed_count: count,
        goal: 3,
    };
}
