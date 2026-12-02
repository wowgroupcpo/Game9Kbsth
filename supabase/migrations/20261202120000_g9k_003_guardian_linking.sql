-- G9K-003: learner-initiated, one-time guardian invitation and mutual confirmation.
-- Apply only after reviewing the remote migration history and API runtime role grants.

BEGIN;

CREATE TABLE IF NOT EXISTS public.guardian_relationships (
  relationship_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  learner_user_id UUID NOT NULL REFERENCES public.users(user_id) ON DELETE CASCADE,
  guardian_user_id UUID REFERENCES public.users(user_id) ON DELETE CASCADE,
  relationship_type TEXT NOT NULL CHECK (
    relationship_type IN ('parent', 'legal_guardian', 'caregiver', 'other')
  ),
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'verified', 'revoked')),
  invitation_code_hash TEXT UNIQUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  expires_at TIMESTAMPTZ NOT NULL,
  accepted_at TIMESTAMPTZ,
  verified_at TIMESTAMPTZ,
  revoked_at TIMESTAMPTZ,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT guardian_relationship_not_self CHECK (
    guardian_user_id IS NULL OR guardian_user_id <> learner_user_id
  ),
  CONSTRAINT guardian_relationship_state_consistency CHECK (
    (status = 'pending' AND guardian_user_id IS NULL AND invitation_code_hash IS NOT NULL
      AND accepted_at IS NULL AND verified_at IS NULL AND revoked_at IS NULL)
    OR (status = 'verified' AND guardian_user_id IS NOT NULL AND invitation_code_hash IS NULL
      AND accepted_at IS NOT NULL AND verified_at IS NOT NULL AND revoked_at IS NULL)
    OR (status = 'revoked' AND invitation_code_hash IS NULL AND revoked_at IS NOT NULL)
  )
);

CREATE INDEX IF NOT EXISTS idx_guardian_relationships_learner_created
  ON public.guardian_relationships(learner_user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_guardian_relationships_guardian_created
  ON public.guardian_relationships(guardian_user_id, created_at DESC)
  WHERE guardian_user_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_guardian_relationships_pending_expiry
  ON public.guardian_relationships(expires_at)
  WHERE status = 'pending';

CREATE UNIQUE INDEX IF NOT EXISTS idx_guardian_relationships_verified_pair
  ON public.guardian_relationships(learner_user_id, guardian_user_id)
  WHERE status = 'verified';

ALTER TABLE public.guardian_relationships ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.guardian_relationships FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE ON public.guardian_relationships TO game9k_api_runtime;

CREATE POLICY game9k_runtime_guardian_relationships_select
  ON public.guardian_relationships FOR SELECT TO game9k_api_runtime USING (true);
CREATE POLICY game9k_runtime_guardian_relationships_insert
  ON public.guardian_relationships FOR INSERT TO game9k_api_runtime WITH CHECK (true);
CREATE POLICY game9k_runtime_guardian_relationships_update
  ON public.guardian_relationships FOR UPDATE TO game9k_api_runtime USING (true) WITH CHECK (true);

COMMIT;
