-- Enforce single-device login by storing the current active session ID per user
ALTER TABLE users ADD COLUMN IF NOT EXISTS active_session_id VARCHAR(128);
