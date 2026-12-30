-- Pixel Clock dashboard: the clock, the jobs for it, and Bohdi's saved apps.
-- The contract is firmware/docs/CLOUD.md in the Pixel Clock repo.
-- Touches only bohdi_* objects. Safe to run more than once.

-- One row per real clock. Made by firmware/bridge/register-device.command in the Pixel Clock repo, never by the site.
CREATE TABLE IF NOT EXISTS bohdi_clock_devices (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL DEFAULT 'clock' UNIQUE CHECK (char_length(name) BETWEEN 1 AND 40),
  token_hash TEXT NOT NULL UNIQUE CHECK (token_hash ~ '^[0-9a-f]{64}$'),
  profile_id UUID UNIQUE CONSTRAINT bohdi_clock_devices_profile_id_fkey REFERENCES bohdi_user_profiles(id) ON DELETE SET NULL,
  paired_at TIMESTAMPTZ,
  status JSONB CHECK (status IS NULL OR octet_length(status::TEXT) <= 40000),
  status_at TIMESTAMPTZ,
  manifest JSONB CHECK (manifest IS NULL OR octet_length(manifest::TEXT) <= 120000),
  last_seen_at TIMESTAMPTZ,
  active_at TIMESTAMPTZ,
  pair_profile_id UUID,
  pair_code_hash TEXT,
  pair_expires_at TIMESTAMPTZ,
  pair_tries INTEGER NOT NULL DEFAULT 0,
  pair_starts INTEGER NOT NULL DEFAULT 0,
  pair_window_at TIMESTAMPTZ,
  dad_tries INTEGER NOT NULL DEFAULT 0,
  dad_locked_until TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- States: queued -> sent (the bridge has it) -> running / waiting -> done, failed or needs_dad.
-- needs_dad -> queued again when Dad types his code. expired = nobody picked it up in time.
CREATE TABLE IF NOT EXISTS bohdi_clock_jobs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  device_id UUID NOT NULL CONSTRAINT bohdi_clock_jobs_device_id_fkey REFERENCES bohdi_clock_devices(id) ON DELETE CASCADE,
  profile_id UUID NOT NULL CONSTRAINT bohdi_clock_jobs_profile_id_fkey REFERENCES bohdi_user_profiles(id) ON DELETE CASCADE,
  kind TEXT NOT NULL CHECK (kind IN ('set', 'open', 'say', 'pair', 'check', 'install', 'remove')),
  payload JSONB NOT NULL DEFAULT '{}'::JSONB CHECK (octet_length(payload::TEXT) <= 250000),
  code_hash TEXT CHECK (code_hash IS NULL OR code_hash ~ '^[0-9a-f]{64}$'),
  dad_approved_hash TEXT,
  state TEXT NOT NULL DEFAULT 'queued' CHECK (state IN ('queued', 'sent', 'running', 'waiting', 'needs_dad', 'done', 'failed', 'expired')),
  result JSONB,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_bohdi_clock_jobs_device ON bohdi_clock_jobs (device_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_bohdi_clock_jobs_open ON bohdi_clock_jobs (device_id, state) WHERE state IN ('queued', 'sent', 'running', 'waiting', 'needs_dad');

-- His saved apps. "versions" = the last 12 kept versions, newest first: [{n, savedAt, code}].
CREATE TABLE IF NOT EXISTS bohdi_clock_apps (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  profile_id UUID NOT NULL CONSTRAINT bohdi_clock_apps_profile_id_fkey REFERENCES bohdi_user_profiles(id) ON DELETE CASCADE,
  slug TEXT NOT NULL CHECK (slug ~ '^[a-z][a-z0-9_]{0,15}$'),
  title TEXT NOT NULL CHECK (char_length(title) BETWEEN 1 AND 16),
  code TEXT NOT NULL CHECK (char_length(code) <= 30000),
  versions JSONB NOT NULL DEFAULT '[]'::JSONB CHECK (jsonb_typeof(versions) = 'array' AND jsonb_array_length(versions) <= 12),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (profile_id, slug)
);

-- PAIR MY CLOCK: one new code at a time, at most 5 an hour.
-- outcome: ok | no_clock | already_yours | taken | too_many
CREATE OR REPLACE FUNCTION bohdi_start_clock_pair(p_device_id UUID, p_profile_id UUID, p_code TEXT, p_code_hash TEXT)
RETURNS TABLE(outcome TEXT, expires_at TIMESTAMPTZ)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  clock bohdi_clock_devices%ROWTYPE;
  code_until TIMESTAMPTZ := NOW() + INTERVAL '2 minutes';
  fresh BOOLEAN;
BEGIN
  SELECT * INTO clock FROM bohdi_clock_devices d WHERE d.id = p_device_id FOR UPDATE;
  IF NOT FOUND THEN RETURN QUERY SELECT 'no_clock'::TEXT, NULL::TIMESTAMPTZ; RETURN; END IF;
  IF clock.profile_id = p_profile_id THEN RETURN QUERY SELECT 'already_yours'::TEXT, NULL::TIMESTAMPTZ; RETURN; END IF;
  IF clock.profile_id IS NOT NULL THEN RETURN QUERY SELECT 'taken'::TEXT, NULL::TIMESTAMPTZ; RETURN; END IF;
  fresh := clock.pair_window_at IS NULL OR clock.pair_window_at <= NOW() - INTERVAL '1 hour';
  IF NOT fresh AND clock.pair_starts >= 5 THEN RETURN QUERY SELECT 'too_many'::TEXT, NULL::TIMESTAMPTZ; RETURN; END IF;

  UPDATE bohdi_clock_devices d SET
    pair_profile_id = p_profile_id,
    pair_code_hash = p_code_hash,
    pair_expires_at = code_until,
    pair_tries = 0,
    pair_starts = CASE WHEN fresh THEN 1 ELSE d.pair_starts + 1 END,
    pair_window_at = CASE WHEN fresh THEN NOW() ELSE d.pair_window_at END,
    active_at = NOW()
  WHERE d.id = p_device_id;
  -- An older code that is still on its way must not show up on the clock.
  UPDATE bohdi_clock_jobs j SET state = 'expired', payload = '{}'::JSONB, updated_at = NOW()
  WHERE j.device_id = p_device_id AND j.kind = 'pair' AND j.state = 'queued';
  INSERT INTO bohdi_clock_jobs (device_id, profile_id, kind, payload)
  VALUES (p_device_id, p_profile_id, 'pair', jsonb_build_object('code', p_code));
  RETURN QUERY SELECT 'ok'::TEXT, code_until;
END;
$$;

-- Counts a try BEFORE the site compares the code, so a burst of guesses can't all be checked.
-- outcome: ok | none | too_many
CREATE OR REPLACE FUNCTION bohdi_register_clock_pair_try(p_profile_id UUID)
RETURNS TABLE(outcome TEXT, device_id UUID, code_hash TEXT, tries INTEGER)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  clock bohdi_clock_devices%ROWTYPE;
BEGIN
  UPDATE bohdi_clock_devices d SET pair_tries = d.pair_tries + 1
  WHERE d.pair_profile_id = p_profile_id AND d.profile_id IS NULL AND d.pair_code_hash IS NOT NULL AND d.pair_expires_at > NOW()
  RETURNING d.* INTO clock;
  IF NOT FOUND THEN RETURN QUERY SELECT 'none'::TEXT, NULL::UUID, NULL::TEXT, 0; RETURN; END IF;
  IF clock.pair_tries > 5 THEN RETURN QUERY SELECT 'too_many'::TEXT, NULL::UUID, NULL::TEXT, clock.pair_tries; RETURN; END IF;
  RETURN QUERY SELECT 'ok'::TEXT, clock.id, clock.pair_code_hash, clock.pair_tries;
END;
$$;

-- DAD'S CODE: 5 tries, then 15 minutes locked. Counted before the code is compared.
CREATE OR REPLACE FUNCTION bohdi_register_clock_dad_try(p_device_id UUID)
RETURNS TABLE(allowed BOOLEAN, tries INTEGER, locked_until TIMESTAMPTZ)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  clock bohdi_clock_devices%ROWTYPE;
  next_tries INTEGER;
  next_lock TIMESTAMPTZ;
BEGIN
  SELECT * INTO clock FROM bohdi_clock_devices d WHERE d.id = p_device_id FOR UPDATE;
  IF NOT FOUND THEN RETURN QUERY SELECT FALSE, 0, NULL::TIMESTAMPTZ; RETURN; END IF;
  IF clock.dad_locked_until > NOW() THEN RETURN QUERY SELECT FALSE, clock.dad_tries, clock.dad_locked_until; RETURN; END IF;
  next_tries := CASE WHEN clock.dad_locked_until IS NULL THEN clock.dad_tries + 1 ELSE 1 END;
  next_lock := CASE WHEN next_tries >= 5 THEN NOW() + INTERVAL '15 minutes' END;
  UPDATE bohdi_clock_devices d SET dad_tries = next_tries, dad_locked_until = next_lock WHERE d.id = p_device_id;
  RETURN QUERY SELECT TRUE, next_tries, next_lock;
END;
$$;

-- Old jobs: not picked up in 10 minutes (a pair code: 2) = expired. Started, then silence = failed.
CREATE OR REPLACE FUNCTION bohdi_expire_clock_jobs(p_device_id UUID)
RETURNS VOID
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
AS $$
  UPDATE bohdi_clock_jobs j SET
    state = CASE WHEN j.state IN ('queued', 'sent', 'needs_dad') THEN 'expired' ELSE 'failed' END,
    result = CASE
      WHEN j.state IN ('running', 'waiting') THEN jsonb_build_object('message', 'It stopped halfway. Try again.', 'checks', COALESCE(j.result->'checks', '[]'::JSONB))
      WHEN j.state = 'needs_dad' THEN j.result
      ELSE jsonb_build_object('message', 'It took too long. Try again.', 'checks', '[]'::JSONB)
    END,
    payload = CASE WHEN j.kind = 'pair' THEN '{}'::JSONB ELSE j.payload END,
    updated_at = NOW()
  WHERE j.device_id = p_device_id AND (
    (j.state = 'queued' AND j.kind = 'pair' AND j.updated_at < NOW() - INTERVAL '2 minutes') OR
    (j.state IN ('queued', 'sent', 'running') AND j.updated_at < NOW() - INTERVAL '10 minutes') OR
    (j.state IN ('waiting', 'needs_dad') AND j.created_at < NOW() - INTERVAL '1 day')
  );
  DELETE FROM bohdi_clock_jobs j WHERE j.device_id = p_device_id AND j.created_at < NOW() - INTERVAL '30 days';
$$;

-- A new job from the paired account. outcome: ok | not_paired | too_many | busy
CREATE OR REPLACE FUNCTION bohdi_add_clock_job(p_device_id UUID, p_profile_id UUID, p_kind TEXT, p_payload JSONB, p_code_hash TEXT)
RETURNS TABLE(outcome TEXT, job_id UUID)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  new_id UUID;
  is_app BOOLEAN := p_kind IN ('check', 'install', 'remove');
BEGIN
  -- The lock makes "one at a time" and the counts below true, also with two iPads.
  PERFORM 1 FROM bohdi_clock_devices d WHERE d.id = p_device_id AND d.profile_id = p_profile_id FOR UPDATE;
  IF NOT FOUND THEN RETURN QUERY SELECT 'not_paired'::TEXT, NULL::UUID; RETURN; END IF;
  PERFORM bohdi_expire_clock_jobs(p_device_id);

  IF (SELECT COUNT(*) FROM bohdi_clock_jobs j WHERE j.device_id = p_device_id AND j.created_at > NOW() - INTERVAL '1 minute') >= 30 THEN
    RETURN QUERY SELECT 'too_many'::TEXT, NULL::UUID; RETURN;
  END IF;
  IF is_app AND EXISTS (
    SELECT 1 FROM bohdi_clock_jobs j WHERE j.device_id = p_device_id AND j.kind IN ('check', 'install', 'remove') AND j.state IN ('sent', 'running', 'waiting')
  ) THEN
    RETURN QUERY SELECT 'busy'::TEXT, NULL::UUID; RETURN;
  END IF;

  -- Settings that are still waiting go along in one job.
  IF p_kind = 'set' THEN
    UPDATE bohdi_clock_jobs j SET payload = j.payload || p_payload, updated_at = NOW()
    WHERE j.id = (SELECT q.id FROM bohdi_clock_jobs q WHERE q.device_id = p_device_id AND q.kind = 'set' AND q.state = 'queued' ORDER BY q.created_at DESC LIMIT 1 FOR UPDATE)
      AND j.state = 'queued'
    RETURNING j.id INTO new_id;
    IF new_id IS NOT NULL THEN RETURN QUERY SELECT 'ok'::TEXT, new_id; RETURN; END IF;
  END IF;

  -- The newest wish wins: an older one that didn't start is dropped.
  UPDATE bohdi_clock_jobs j SET state = 'expired', updated_at = NOW(), result = jsonb_build_object('message', 'You asked for something newer.', 'checks', '[]'::JSONB)
  WHERE j.device_id = p_device_id AND (
    (is_app AND j.kind IN ('check', 'install', 'remove') AND j.state = 'queued') OR
    (is_app AND j.kind = 'install' AND j.state = 'needs_dad') OR      -- (a check keeps its answer)
    (p_kind IN ('open', 'say') AND j.kind = p_kind AND j.state = 'queued')
  );
  INSERT INTO bohdi_clock_jobs (device_id, profile_id, kind, payload, code_hash)
  VALUES (p_device_id, p_profile_id, p_kind, p_payload, p_code_hash)
  RETURNING id INTO new_id;
  UPDATE bohdi_clock_devices d SET active_at = NOW() WHERE d.id = p_device_id;
  RETURN QUERY SELECT 'ok'::TEXT, new_id;
END;
$$;

-- The bridge takes its jobs. Each job goes to exactly one poll (SKIP LOCKED), and the pair code is
-- wiped here the moment it is handed over. A waiting job (alarm) is handed out again every minute.
-- So is app work the bridge got and never talked about again (our answer was lost, or the Mac restarted).
-- The bridge knows the ids it is busy with. updated_at stays, so 10 minutes of silence still ends the job.
CREATE OR REPLACE FUNCTION bohdi_claim_clock_jobs(p_device_id UUID)
RETURNS TABLE(job_id UUID, job_kind TEXT, job_payload JSONB, job_code_hash TEXT, job_dad_hash TEXT)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  PERFORM bohdi_expire_clock_jobs(p_device_id);
  RETURN QUERY
  WITH picked AS (
    SELECT j.id, j.payload FROM bohdi_clock_jobs j JOIN bohdi_clock_devices d ON d.id = j.device_id
    WHERE j.device_id = p_device_id
      AND (j.state = 'queued' OR (j.state = 'waiting' AND j.updated_at < NOW() - INTERVAL '1 minute')
        OR (j.kind IN ('check', 'install', 'remove') AND (
          (j.state = 'sent' AND j.updated_at < NOW() - INTERVAL '1 minute') OR
          (j.state = 'running' AND j.updated_at < NOW() - INTERVAL '5 minutes'))))
      AND ((j.kind = 'pair' AND d.profile_id IS NULL) OR j.profile_id = d.profile_id)
    ORDER BY j.created_at LIMIT 5
    FOR UPDATE OF j SKIP LOCKED
  ), taken AS (
    UPDATE bohdi_clock_jobs j SET
      state = CASE WHEN j.state = 'queued' THEN 'sent' ELSE j.state END,
      updated_at = CASE WHEN j.state IN ('sent', 'running') THEN j.updated_at ELSE NOW() END,
      payload = CASE WHEN j.kind = 'pair' THEN '{}'::JSONB ELSE j.payload END
    FROM picked WHERE j.id = picked.id
    RETURNING j.id, j.kind, picked.payload AS handed, j.code_hash, j.dad_approved_hash, j.created_at
  )
  SELECT t.id, t.kind, t.handed, t.code_hash, t.dad_approved_hash FROM taken t ORDER BY t.created_at;
END;
$$;

-- Saves an app. p_keep = also keep it as a version he can go back to.
-- outcome: ok | too_many (12 apps)
CREATE OR REPLACE FUNCTION bohdi_save_clock_app(p_profile_id UUID, p_slug TEXT, p_title TEXT, p_code TEXT, p_keep BOOLEAN)
RETURNS TABLE(outcome TEXT, app JSONB)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  saved bohdi_clock_apps%ROWTYPE;
  latest JSONB;
BEGIN
  PERFORM 1 FROM bohdi_user_profiles p WHERE p.id = p_profile_id FOR UPDATE;
  SELECT * INTO saved FROM bohdi_clock_apps a WHERE a.profile_id = p_profile_id AND a.slug = p_slug;
  IF NOT FOUND THEN
    IF (SELECT COUNT(*) FROM bohdi_clock_apps a WHERE a.profile_id = p_profile_id) >= 12 THEN
      RETURN QUERY SELECT 'too_many'::TEXT, NULL::JSONB; RETURN;
    END IF;
    INSERT INTO bohdi_clock_apps (profile_id, slug, title, code) VALUES (p_profile_id, p_slug, p_title, p_code) RETURNING * INTO saved;
  END IF;
  latest := saved.versions->0;
  IF p_keep AND (latest IS NULL OR latest->>'code' <> p_code) THEN
    saved.versions := (
      SELECT jsonb_agg(v.value ORDER BY v.place) FROM (
        SELECT jsonb_build_object('n', COALESCE((latest->>'n')::INTEGER, 0) + 1, 'savedAt', NOW(), 'code', p_code) AS value, 0::BIGINT AS place
        UNION ALL
        SELECT e.value, e.ordinality FROM jsonb_array_elements(saved.versions) WITH ORDINALITY e WHERE e.ordinality <= 11
      ) v
    );
  END IF;
  UPDATE bohdi_clock_apps a SET title = p_title, code = p_code, versions = saved.versions, updated_at = NOW()
  WHERE a.id = saved.id RETURNING * INTO saved;
  RETURN QUERY SELECT 'ok'::TEXT, to_jsonb(saved);
END;
$$;

ALTER TABLE bohdi_clock_devices ENABLE ROW LEVEL SECURITY;
ALTER TABLE bohdi_clock_jobs ENABLE ROW LEVEL SECURITY;
ALTER TABLE bohdi_clock_apps ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE bohdi_clock_devices FROM anon, authenticated;
REVOKE ALL ON TABLE bohdi_clock_jobs FROM anon, authenticated;
REVOKE ALL ON TABLE bohdi_clock_apps FROM anon, authenticated;
GRANT ALL ON TABLE bohdi_clock_devices TO service_role;
GRANT ALL ON TABLE bohdi_clock_jobs TO service_role;
GRANT ALL ON TABLE bohdi_clock_apps TO service_role;

REVOKE EXECUTE ON FUNCTION bohdi_start_clock_pair(UUID, UUID, TEXT, TEXT) FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION bohdi_register_clock_pair_try(UUID) FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION bohdi_register_clock_dad_try(UUID) FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION bohdi_expire_clock_jobs(UUID) FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION bohdi_add_clock_job(UUID, UUID, TEXT, JSONB, TEXT) FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION bohdi_claim_clock_jobs(UUID) FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION bohdi_save_clock_app(UUID, TEXT, TEXT, TEXT, BOOLEAN) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION bohdi_start_clock_pair(UUID, UUID, TEXT, TEXT) TO service_role;
GRANT EXECUTE ON FUNCTION bohdi_register_clock_pair_try(UUID) TO service_role;
GRANT EXECUTE ON FUNCTION bohdi_register_clock_dad_try(UUID) TO service_role;
GRANT EXECUTE ON FUNCTION bohdi_expire_clock_jobs(UUID) TO service_role;
GRANT EXECUTE ON FUNCTION bohdi_add_clock_job(UUID, UUID, TEXT, JSONB, TEXT) TO service_role;
GRANT EXECUTE ON FUNCTION bohdi_claim_clock_jobs(UUID) TO service_role;
GRANT EXECUTE ON FUNCTION bohdi_save_clock_app(UUID, TEXT, TEXT, TEXT, BOOLEAN) TO service_role;
