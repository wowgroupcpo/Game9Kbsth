-- G9K-004: append-only consent history and explicit privacy preferences.
-- Policy versions are activated only after Product/Legal approval. This migration
-- intentionally creates no active policy version, so consent writes fail closed
-- until approved policy content and its SHA-256 are registered.
-- Apply only after reconciling repository migration files with remote history.
BEGIN;

CREATE TABLE IF NOT EXISTS public.consent_policy_versions (
  consent_key TEXT NOT NULL CHECK (
    consent_key IN (
      'terms_of_service',
      'privacy_notice',
      'leaderboard_participation',
      'marketing_communications'
    )
  ),
  policy_version TEXT NOT NULL CHECK (length(policy_version) BETWEEN 1 AND 64),
  content_sha256 TEXT NOT NULL CHECK (content_sha256 ~ '^[0-9a-f]{64}$'),
  status TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'active', 'retired')),
  effective_at TIMESTAMPTZ NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (consent_key, policy_version)
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_consent_policy_one_active_version
  ON public.consent_policy_versions(consent_key)
  WHERE status = 'active';

CREATE TABLE IF NOT EXISTS public.user_consent_events (
  consent_event_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.users(user_id) ON DELETE CASCADE,
  consent_key TEXT NOT NULL,
  policy_version TEXT NOT NULL,
  accepted BOOLEAN NOT NULL,
  capture_source TEXT NOT NULL DEFAULT 'self_service'
    CHECK (capture_source IN ('self_service', 'guardian_authorized', 'admin_recorded')),
  captured_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT user_consent_policy_version_fk
    FOREIGN KEY (consent_key, policy_version)
    REFERENCES public.consent_policy_versions(consent_key, policy_version)
);

CREATE INDEX IF NOT EXISTS idx_user_consent_events_latest
  ON public.user_consent_events(user_id, consent_key, captured_at DESC, consent_event_id DESC);

ALTER TABLE public.consent_policy_versions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.user_consent_events ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.consent_policy_versions, public.user_consent_events
  FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.consent_policy_versions TO game9k_api_runtime;
GRANT SELECT, INSERT ON public.user_consent_events TO game9k_api_runtime;

CREATE POLICY game9k_runtime_consent_policy_versions_select
  ON public.consent_policy_versions FOR SELECT TO game9k_api_runtime USING (true);
CREATE POLICY game9k_runtime_user_consent_select
  ON public.user_consent_events FOR SELECT TO game9k_api_runtime USING (true);
CREATE POLICY game9k_runtime_user_consent_insert
  ON public.user_consent_events FOR INSERT TO game9k_api_runtime WITH CHECK (true);

-- The API is the only writer. Existing accounts without an affirmative,
-- versioned leaderboard consent are opted out before the feature is exposed.
ALTER TABLE public.user_profiles ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.user_profiles FROM PUBLIC, anon, authenticated;
ALTER TABLE public.user_profiles
  ALTER COLUMN leaderboard_opt_in SET DEFAULT false;
UPDATE public.user_profiles p
   SET leaderboard_opt_in = false, updated_at = now()
 WHERE p.leaderboard_opt_in IS DISTINCT FROM false
   AND NOT EXISTS (
     SELECT 1
       FROM public.user_consent_events e
      WHERE e.user_id = p.user_id
        AND e.consent_key = 'leaderboard_participation'
        AND e.accepted = true
   );

GRANT SELECT, UPDATE ON public.user_profiles TO game9k_api_runtime;
CREATE POLICY game9k_runtime_user_profiles_select
  ON public.user_profiles FOR SELECT TO game9k_api_runtime USING (true);
CREATE POLICY game9k_runtime_user_profiles_update
  ON public.user_profiles FOR UPDATE TO game9k_api_runtime USING (true) WITH CHECK (true);

COMMIT;
