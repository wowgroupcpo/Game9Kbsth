-- GAME9K curation schema required by apps/api/src/admin-curation.controller.ts.
-- Apply through the reviewed Supabase migration workflow; do not run against production ad hoc.

BEGIN;

DO $$
BEGIN
  CREATE TYPE public.review_decision AS ENUM (
    'accept',
    'accept_with_conditions',
    'request_changes',
    'reject'
  );
EXCEPTION
  WHEN duplicate_object THEN NULL;
END
$$;

CREATE TABLE IF NOT EXISTS public.studios (
  studio_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  display_name TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.games (
  game_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  studio_id UUID NOT NULL REFERENCES public.studios(studio_id),
  title TEXT NOT NULL,
  summary TEXT,
  description TEXT,
  audience JSONB NOT NULL DEFAULT '{}'::jsonb,
  learning_goals JSONB NOT NULL DEFAULT '[]'::jsonb,
  subject_tags JSONB NOT NULL DEFAULT '[]'::jsonb,
  safety_metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  status TEXT NOT NULL DEFAULT 'draft'
    CHECK (status IN ('draft','submitted','in_review','changes_requested','approved','rejected','published')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.game_versions (
  game_version_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  game_id UUID NOT NULL REFERENCES public.games(game_id) ON DELETE CASCADE,
  version_no TEXT NOT NULL,
  build_ref TEXT,
  build_sha256 TEXT,
  status TEXT NOT NULL DEFAULT 'draft'
    CHECK (status IN ('draft','submitted','in_review','changes_requested','approved','rejected','published')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  published_at TIMESTAMPTZ,
  CONSTRAINT game_versions_game_version_game_unique UNIQUE (game_version_id, game_id),
  CONSTRAINT game_versions_game_version_no_unique UNIQUE (game_id, version_no)
);

CREATE TABLE IF NOT EXISTS public.submissions (
  submission_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  game_id UUID NOT NULL REFERENCES public.games(game_id),
  game_version_id UUID NOT NULL,
  submitted_by UUID NOT NULL REFERENCES public.users(user_id),
  status TEXT NOT NULL DEFAULT 'submitted'
    CHECK (status IN ('submitted','in_review','changes_requested','approved','rejected','published')),
  ip_declaration_ref TEXT,
  safety_declaration JSONB NOT NULL DEFAULT '{}'::jsonb,
  submitted_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT submissions_version_matches_game_fk
    FOREIGN KEY (game_version_id, game_id)
    REFERENCES public.game_versions(game_version_id, game_id)
);

CREATE TABLE IF NOT EXISTS public.reviews (
  review_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  submission_id UUID NOT NULL REFERENCES public.submissions(submission_id) ON DELETE CASCADE,
  reviewer_user_id UUID NOT NULL REFERENCES public.users(user_id),
  conflict_declared BOOLEAN NOT NULL DEFAULT false,
  decision public.review_decision NOT NULL,
  decision_notes TEXT NOT NULL,
  decided_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.review_scores (
  review_score_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  review_id UUID NOT NULL REFERENCES public.reviews(review_id) ON DELETE CASCADE,
  rubric_key TEXT NOT NULL CHECK (rubric_key IN (
    'learning_objective',
    'content_accuracy',
    'age_appropriateness',
    'gameplay_feedback',
    'accessibility'
  )),
  score SMALLINT NOT NULL CHECK (score BETWEEN 1 AND 5),
  evidence_ref TEXT,
  CONSTRAINT review_scores_review_rubric_unique UNIQUE (review_id, rubric_key)
);

CREATE INDEX IF NOT EXISTS idx_games_studio_status
  ON public.games(studio_id, status);
CREATE INDEX IF NOT EXISTS idx_game_versions_game_status
  ON public.game_versions(game_id, status);
CREATE INDEX IF NOT EXISTS idx_submissions_status_submitted_at
  ON public.submissions(status, submitted_at DESC);
CREATE INDEX IF NOT EXISTS idx_submissions_game_id
  ON public.submissions(game_id);
CREATE INDEX IF NOT EXISTS idx_reviews_submission_decided_at
  ON public.reviews(submission_id, decided_at DESC);
CREATE INDEX IF NOT EXISTS idx_reviews_reviewer_decision
  ON public.reviews(reviewer_user_id, decision);
CREATE INDEX IF NOT EXISTS idx_review_scores_review_id
  ON public.review_scores(review_id);

-- The API uses a dedicated, non-BYPASSRLS database role. Authorization is
-- enforced in the NestJS OIDC + database-backed role guards; this role is
-- intentionally the only role granted access to these internal curation rows.
ALTER TABLE public.studios ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.games ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.game_versions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.submissions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.reviews ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.review_scores ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON public.studios, public.games, public.game_versions,
  public.submissions, public.reviews, public.review_scores
  FROM PUBLIC, anon, authenticated;

GRANT USAGE ON TYPE public.review_decision TO game9k_api_runtime;
GRANT SELECT ON public.studios TO game9k_api_runtime;
GRANT SELECT, UPDATE ON public.games, public.game_versions, public.submissions
  TO game9k_api_runtime;
GRANT SELECT, INSERT ON public.reviews TO game9k_api_runtime;
GRANT SELECT, INSERT, UPDATE ON public.review_scores TO game9k_api_runtime;

CREATE POLICY game9k_runtime_studios_select
  ON public.studios FOR SELECT TO game9k_api_runtime USING (true);
CREATE POLICY game9k_runtime_games_select
  ON public.games FOR SELECT TO game9k_api_runtime USING (true);
CREATE POLICY game9k_runtime_games_update
  ON public.games FOR UPDATE TO game9k_api_runtime USING (true) WITH CHECK (true);
CREATE POLICY game9k_runtime_game_versions_select
  ON public.game_versions FOR SELECT TO game9k_api_runtime USING (true);
CREATE POLICY game9k_runtime_game_versions_update
  ON public.game_versions FOR UPDATE TO game9k_api_runtime USING (true) WITH CHECK (true);
CREATE POLICY game9k_runtime_submissions_select
  ON public.submissions FOR SELECT TO game9k_api_runtime USING (true);
CREATE POLICY game9k_runtime_submissions_update
  ON public.submissions FOR UPDATE TO game9k_api_runtime USING (true) WITH CHECK (true);
CREATE POLICY game9k_runtime_reviews_select
  ON public.reviews FOR SELECT TO game9k_api_runtime USING (true);
CREATE POLICY game9k_runtime_reviews_insert
  ON public.reviews FOR INSERT TO game9k_api_runtime WITH CHECK (true);
CREATE POLICY game9k_runtime_review_scores_select
  ON public.review_scores FOR SELECT TO game9k_api_runtime USING (true);
CREATE POLICY game9k_runtime_review_scores_insert
  ON public.review_scores FOR INSERT TO game9k_api_runtime WITH CHECK (true);
CREATE POLICY game9k_runtime_review_scores_update
  ON public.review_scores FOR UPDATE TO game9k_api_runtime USING (true) WITH CHECK (true);

COMMIT;
