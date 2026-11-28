-- Silent backend-only adaptive learner profile (never exposed in mobile UI).
CREATE TABLE IF NOT EXISTS user_learner_profiles (
    user_id BIGINT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
    profile_json JSONB NOT NULL DEFAULT '{}'::jsonb,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
