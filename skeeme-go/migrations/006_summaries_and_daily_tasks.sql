-- Persistent AI summaries per user, daily glow task completions, and distinct
-- 'summaries' daily brightness category separate from 'notes'.
CREATE TABLE IF NOT EXISTS user_summaries (
    id VARCHAR(64) PRIMARY KEY,
    user_id BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    title TEXT NOT NULL,
    subtitle TEXT NOT NULL DEFAULT '',
    payload JSONB NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_user_summaries_user_created
    ON user_summaries (user_id, created_at DESC);

CREATE TABLE IF NOT EXISTS daily_task_completions (
    user_id BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    activity_date DATE NOT NULL,
    task_id VARCHAR(64) NOT NULL,
    completed_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    PRIMARY KEY (user_id, activity_date, task_id)
);

CREATE INDEX IF NOT EXISTS idx_daily_task_completions_user_date
    ON daily_task_completions (user_id, activity_date DESC);

ALTER TABLE daily_brightness_completions
    DROP CONSTRAINT IF EXISTS daily_brightness_completions_category_check;
ALTER TABLE daily_brightness_completions
    ADD CONSTRAINT daily_brightness_completions_category_check
    CHECK (category IN ('notes', 'summaries', 'quizzes', 'flashcards'));
