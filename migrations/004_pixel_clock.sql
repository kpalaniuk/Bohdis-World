-- Pixel Clock section: build-book checklist, PIXEL LAB XP, and the "make your own app" code, one row per player.
-- Touches only bohdi_* objects. Safe to run more than once.

CREATE TABLE IF NOT EXISTS bohdi_pixel_clock (
  profile_id UUID PRIMARY KEY CONSTRAINT bohdi_pixel_clock_profile_id_fkey REFERENCES bohdi_user_profiles(id) ON DELETE CASCADE,
  build_done TEXT[] NOT NULL DEFAULT '{}',
  xp JSONB NOT NULL DEFAULT '{}'::JSONB CONSTRAINT bohdi_pixel_clock_xp_check CHECK (jsonb_typeof(xp) = 'object'),
  my_app_code TEXT CONSTRAINT bohdi_pixel_clock_code_check CHECK (my_app_code IS NULL OR char_length(my_app_code) <= 30000),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT bohdi_pixel_clock_build_check CHECK (cardinality(build_done) <= 100)
);

ALTER TABLE bohdi_pixel_clock ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE bohdi_pixel_clock FROM anon, authenticated;
GRANT ALL ON TABLE bohdi_pixel_clock TO service_role;
