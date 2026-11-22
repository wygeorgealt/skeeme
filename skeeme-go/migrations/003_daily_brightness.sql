-- One completion per user, local calendar day and activity category.
-- Historical rows are intentionally retained across each new day.
CREATE TABLE IF NOT EXISTS daily_brightness_completions (
    user_id BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    activity_date DATE NOT NULL,
    category VARCHAR(16) NOT NULL CHECK (category IN ('notes', 'quizzes', 'flashcards')),
    completed_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    PRIMARY KEY (user_id, activity_date, category)
);

CREATE INDEX IF NOT EXISTS idx_daily_brightness_user_date
    ON daily_brightness_completions (user_id, activity_date DESC);
