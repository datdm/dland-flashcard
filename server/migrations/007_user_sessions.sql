-- Support up to 2 concurrent device sessions per user with stored device metadata
CREATE TABLE IF NOT EXISTS user_sessions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  session_id VARCHAR(128) UNIQUE NOT NULL,
  device_id VARCHAR(128),
  device_name VARCHAR(160) NOT NULL DEFAULT 'Thiết bị không xác định',
  device_type VARCHAR(32) NOT NULL DEFAULT 'desktop',
  browser VARCHAR(64) NOT NULL DEFAULT 'Unknown',
  os VARCHAR(64) NOT NULL DEFAULT 'Unknown',
  user_agent VARCHAR(512),
  ip_address VARCHAR(64),
  created_at TIMESTAMP NOT NULL DEFAULT NOW(),
  last_active_at TIMESTAMP NOT NULL DEFAULT NOW(),
  expires_at TIMESTAMP NOT NULL DEFAULT (NOW() + INTERVAL '7 days')
);

CREATE INDEX IF NOT EXISTS idx_user_sessions_user_id ON user_sessions(user_id);
CREATE INDEX IF NOT EXISTS idx_user_sessions_user_last_active ON user_sessions(user_id, last_active_at DESC);
CREATE INDEX IF NOT EXISTS idx_user_sessions_device_id ON user_sessions(user_id, device_id);

-- One-time backfill of legacy single-device sessions from users.active_session_id
INSERT INTO user_sessions (user_id, session_id, device_name, device_type, browser, os)
SELECT id, active_session_id, 'Thiết bị đã đăng nhập', 'desktop', 'Unknown', 'Unknown'
FROM users
WHERE active_session_id IS NOT NULL AND active_session_id <> ''
ON CONFLICT (session_id) DO NOTHING;

-- Clear legacy column after backfill so restarts remain idempotent and never resurrect logged-out sessions
UPDATE users
SET active_session_id = NULL
WHERE active_session_id IS NOT NULL;
