-- Progressive Sign-up: server-backed anonymous guest accounts
ALTER TABLE users
    ADD COLUMN IF NOT EXISTS is_guest BOOLEAN NOT NULL DEFAULT FALSE,
    ADD COLUMN IF NOT EXISTS guest_device_id VARCHAR(128);

CREATE UNIQUE INDEX IF NOT EXISTS idx_users_guest_device_id_unique
    ON users (guest_device_id)
    WHERE guest_device_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_users_is_guest_updated_at
    ON users (updated_at)
    WHERE is_guest = TRUE;
