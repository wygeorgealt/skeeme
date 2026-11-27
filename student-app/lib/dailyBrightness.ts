import { skeemy } from '@/lib/skeemyController';
import { posthog } from '@/lib/posthog';
import { shouldCelebrateDailyBrightness } from './dailyBrightnessModel';

export { DAILY_BRIGHTNESS_CATEGORIES } from './dailyBrightnessModel';
export type { DailyBrightnessCategory, DailyBrightnessCompletion, DailyBrightnessSnapshot } from './dailyBrightnessModel';

export const DAILY_BRIGHTNESS_QUERY_KEY = ['daily-brightness'] as const;

/** The backend only sets this flag for the newly inserted third category. */
export function celebrateDailyBrightnessCompletion(value: unknown) {
    if (shouldCelebrateDailyBrightness(value)) {
        posthog.capture('daily_glow_completed', { count: 3 });
        skeemy.celebrate();
    }
}

