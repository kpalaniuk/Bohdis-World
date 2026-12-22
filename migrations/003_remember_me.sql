-- "Keep me signed in on this device" + case-insensitive usernames.
-- Touches only bohdi_* objects. Safe to run more than once.

-- Remembered sessions last 180 days (rolling); others are browser-session cookies backed by a 12-hour row.
ALTER TABLE bohdi_sessions ADD COLUMN IF NOT EXISTS persistent BOOLEAN NOT NULL DEFAULT FALSE;

-- The server always lowercases usernames; this makes the database refuse any mixed-case duplicate.
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'bohdi_simple_users_username_lowercase_check'
      AND conrelid = 'public.bohdi_simple_users'::regclass
  ) THEN
    ALTER TABLE bohdi_simple_users
      ADD CONSTRAINT bohdi_simple_users_username_lowercase_check CHECK (username = lower(username));
  END IF;
END $$;
