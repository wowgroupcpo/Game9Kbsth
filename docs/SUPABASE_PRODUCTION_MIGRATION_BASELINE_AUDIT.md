# Supabase production migration baseline audit

**Project:** `Game9K` (`nvgyfwvtkmcmmxtxfweh`, Singapore)  
**Inspection date:** 2026-12-02  
**Scope:** read-only comparison of the production migration ledger, tracked repository migrations, and the live `public` schema.

## Findings

### 1. Production migration ledger

The Supabase migration ledger currently reports these four applied versions:

| Version | Name |
| --- | --- |
| `20261201152205` | `game9k_core_identity_and_rbac` |
| `20261201152211` | `game9k_profile_and_learner_autoprovision` |
| `20261201152846` | `game9k_lock_down_profile_trigger_function` |
| `20261201153606` | `game9k_api_runtime_role_and_rls` |

### 2. Tracked repository migrations

The `main` branch currently tracks these migrations:

| Version | File |
| --- | --- |
| `20261202070000` | `20261202070000_g9k_004_consent_privacy.sql` |
| `20261202100000` | `20261202100000_game9k_curation_schema.sql` |
| `20261202120000` | `20261202120000_g9k_003_guardian_linking.sql` |

None of the four production-ledger versions has a matching migration file in the tracked migration directory. The three tracked migrations are later versions and are not listed as applied in the production ledger.

### 3. Live production schema

The read-only table inspection returned five `public` tables:

- `users`
- `user_profiles`
- `roles`
- `user_roles`
- `audit_events`

RLS is enabled on all five tables returned by this inspection. The live schema did not contain the curation tables (`studios`, `games`, `game_versions`, `submissions`, `reviews`, `review_scores`) or guardian-link tables. It also did not contain runtime tables (`play_sessions`, `game_events`).

## Risk and decision

The repository migration directory and the production migration ledger are not a reconciled baseline. Applying `supabase db push`, marking historical migrations applied, or applying the later tracked migrations before reconstructing the baseline could create drift, duplicate objects, or an incorrect migration history.

This audit made **no** production schema, data, migration-ledger, role, credential, or environment changes.

## Required safe sequence

1. Recover the exact SQL/source artifacts for the four production-applied migrations from the original deployment history or another authoritative source. Do not recreate them from names alone.
2. Compare those SQL artifacts with the live schema, including functions, triggers, policies, grants, enum types, and role membership. The table listing alone is not a complete schema diff.
3. Restore the historical migrations to the repository with their original versions and contents, or document a reviewed baseline strategy if the exact artifacts cannot be recovered.
4. Reconcile the three later tracked migrations against the live schema and migration ledger in a disposable Supabase branch or equivalent isolated database.
5. Run migration smoke tests and security advisors on the isolated target.
6. Only then propose a production migration plan for explicit approval. Do not apply it as part of this audit.

## Runtime dependency

The SDK one-time launch-ticket exchange client contract is merged, but the API exchange/event endpoints and persistence schema remain unimplemented. Runtime schema work depends on completing the migration baseline reconciliation above. This audit does not enable game launch or reward processing.
