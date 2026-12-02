import {
  BadRequestException,
  ConflictException,
  Controller,
  Get,
  Param,
  Post,
  Body,
  Query,
  Req,
  UnauthorizedException,
  UseGuards,
  ForbiddenException,
  ServiceUnavailableException,
} from '@nestjs/common';
import type { Request } from 'express';
import type { PoolClient } from 'pg';
import { getDatabasePool } from './database.pool.js';
import { OidcAuthGuard, type AuthenticatedRequest } from './security/oidc-auth.guard.js';
import { RequireRoles } from './security/roles.decorator.js';
import { RolesGuard } from './security/roles.guard.js';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const RUBRIC = ['learning_objective', 'content_accuracy', 'age_appropriateness', 'gameplay_feedback', 'accessibility'] as const;
const CHECKLIST = ['ip_ownership', 'safety_metadata', 'tracker_review', 'build_scan'] as const;
type Decision = 'accept' | 'accept_with_conditions' | 'request_changes' | 'reject';

@Controller('admin/curation')
@UseGuards(OidcAuthGuard, RolesGuard)
@RequireRoles('curator', 'platform_admin')
export class AdminCurationController {
  private pool() {
    return getDatabasePool('Admin curation database is not configured.');
  }

  @Get('submissions')
  async listSubmissions(@Query('status') status?: string, @Query('q') query?: string) {
    const allowed = new Set(['submitted', 'in_review', 'changes_requested', 'approved', 'rejected', 'published']);
    if (status && !allowed.has(status)) throw new BadRequestException('Unsupported submission status.');
    if (query !== undefined && (query.length > 120 || query.includes('\0'))) {
      throw new BadRequestException('Search query is invalid.');
    }
    try {
      const result = await this.pool().query(
        `SELECT s.submission_id, s.status, s.submitted_at, s.created_at,
                s.ip_declaration_ref, s.safety_declaration,
                g.game_id, g.title, g.summary, g.description, g.audience,
                g.learning_goals, g.subject_tags, g.safety_metadata, g.status AS game_status,
                st.display_name AS studio_name,
                v.game_version_id, v.version_no, v.build_ref, v.build_sha256, v.status AS version_status,
                u.display_name AS submitted_by_name,
                (SELECT jsonb_agg(jsonb_build_object('decision', r.decision, 'reviewer', ru.display_name, 'decided_at', r.decided_at)
                    ORDER BY r.decided_at DESC NULLS LAST)
                   FROM reviews r JOIN users ru ON ru.user_id = r.reviewer_user_id
                  WHERE r.submission_id = s.submission_id) AS review_history
           FROM submissions s
           JOIN games g ON g.game_id = s.game_id
           JOIN studios st ON st.studio_id = g.studio_id
           JOIN game_versions v ON v.game_version_id = s.game_version_id
           JOIN users u ON u.user_id = s.submitted_by
          WHERE ($1::text IS NULL OR s.status = $1)
            AND ($2::text IS NULL OR g.title ILIKE '%' || $2 || '%' OR st.display_name ILIKE '%' || $2 || '%')
          ORDER BY s.submitted_at DESC NULLS LAST, s.created_at DESC
          LIMIT 100`,
        [status ?? null, query?.trim() || null],
      );
      return { items: result.rows };
    } catch (error) {
      if (error instanceof BadRequestException) throw error;
      throw new ServiceUnavailableException('Could not load curation submissions.');
    }
  }

  @Post('submissions/:submissionId/review')
  async decide(
    @Param('submissionId') submissionId: string,
    @Body() body: Record<string, unknown>,
    @Req() request: Request & AuthenticatedRequest,
  ) {
    if (!UUID.test(submissionId)) throw new BadRequestException('Submission ID must be a UUID.');
    const subject = request.auth?.sub;
    if (!subject) throw new UnauthorizedException('Authenticated identity is missing.');
    const decision = body?.decision;
    const reason = typeof body?.reason === 'string' ? body.reason.trim() : '';
    const conflict = body?.conflict_declared === true;
    const scores = body?.scores;
    const checks = body?.checklist;
    if (!['accept', 'accept_with_conditions', 'request_changes', 'reject'].includes(String(decision))) {
      throw new BadRequestException('Invalid review decision.');
    }
    if (!conflict) throw new ForbiddenException('Conflict-of-interest declaration is required.');
    if (reason.length < 10 || reason.length > 2000) throw new BadRequestException('A review reason of 10–2000 characters is required.');
    if (!scores || typeof scores !== 'object' || Array.isArray(scores) ||
        !RUBRIC.every((key) => Number.isFinite((scores as Record<string, unknown>)[key]) &&
          Number((scores as Record<string, unknown>)[key]) >= 1 &&
          Number((scores as Record<string, unknown>)[key]) <= 5)) {
      throw new BadRequestException('All five rubric scores must be between 1 and 5.');
    }
    if (!checks || typeof checks !== 'object' || Array.isArray(checks) ||
        !CHECKLIST.every((key) => (checks as Record<string, unknown>)[key] === true)) {
      throw new BadRequestException('All mandatory review checklist items must be confirmed.');
    }
    if (decision === 'accept' && RUBRIC.some((key) => Number((scores as Record<string, unknown>)[key]) < 3)) {
      throw new BadRequestException('An accept decision requires every rubric score to be at least 3.');
    }

    let client: PoolClient | undefined;
    try {
      client = await this.pool().connect();
      await client.query('BEGIN');
      const actor = await client.query(
        "SELECT user_id FROM users WHERE identity_subject = $1 AND status = 'active' FOR SHARE",
        [subject],
      );
      if (!actor.rows[0]) throw new UnauthorizedException('Active user provisioning is required.');
      const submission = await client.query(
        `SELECT s.submission_id, s.status, s.game_id, s.game_version_id, s.submitted_by,
                g.status AS game_status, v.status AS version_status
           FROM submissions s JOIN games g ON g.game_id = s.game_id
           JOIN game_versions v ON v.game_version_id = s.game_version_id
          WHERE s.submission_id = $1::uuid FOR UPDATE OF s, g, v`,
        [submissionId],
      );
      const item = submission.rows[0];
      if (!item) throw new BadRequestException('Submission not found.');
      if (item.submitted_by === actor.rows[0].user_id) throw new ForbiddenException('Creators cannot review their own submission.');
      if (!['submitted', 'in_review', 'changes_requested'].includes(item.status)) {
        throw new ConflictException('Submission is not in a reviewable state.');
      }
      const review = await client.query(
        `INSERT INTO reviews (submission_id, reviewer_user_id, conflict_declared, decision, decision_notes, decided_at)
         VALUES ($1::uuid, $2::uuid, true, $3::review_decision, $4, now())
         RETURNING review_id`,
        [submissionId, actor.rows[0].user_id, decision, JSON.stringify({ reason, checklist: checks, rubric: scores })],
      );
      for (const key of RUBRIC) {
        await client.query(
          `INSERT INTO review_scores (review_id, rubric_key, score, evidence_ref)
           VALUES ($1::uuid, $2, $3, $4)
           ON CONFLICT (review_id, rubric_key) DO UPDATE SET score = EXCLUDED.score, evidence_ref = EXCLUDED.evidence_ref`,
          [review.rows[0].review_id, key, Number((scores as Record<string, unknown>)[key]), reason],
        );
      }
      const nextStatus = decision === 'accept' || decision === 'accept_with_conditions' ? 'approved'
        : decision === 'request_changes' ? 'changes_requested' : 'rejected';
      await client.query('UPDATE submissions SET status = $2 WHERE submission_id = $1::uuid', [submissionId, nextStatus]);
      await client.query('UPDATE game_versions SET status = $2 WHERE game_version_id = $1::uuid', [
        item.game_version_id, nextStatus === 'approved' ? 'approved' : nextStatus === 'rejected' ? 'rejected' : 'in_review',
      ]);
      await client.query('UPDATE games SET status = $2, updated_at = now() WHERE game_id = $1::uuid', [item.game_id, nextStatus]);
      await client.query(
        `INSERT INTO audit_events (actor_user_id, action, object_type, object_id, before_state, after_state, reason_code)
         VALUES ($1::uuid, 'curation.review_decided', 'submission', $2, $3::jsonb, $4::jsonb, $5)`,
        [actor.rows[0].user_id, submissionId, JSON.stringify({ status: item.status }),
          JSON.stringify({ status: nextStatus, decision, review_id: review.rows[0].review_id }), decision],
      );
      await client.query('COMMIT');
      return { submission_id: submissionId, status: nextStatus, review_id: review.rows[0].review_id };
    } catch (error) {
      if (client) { try { await client.query('ROLLBACK'); } catch { /* preserve original */ } }
      if (error instanceof BadRequestException || error instanceof ForbiddenException ||
          error instanceof UnauthorizedException || error instanceof ConflictException) throw error;
      throw new ServiceUnavailableException('Could not save the review decision.');
    } finally {
      client?.release();
    }
  }

  @Post('submissions/:submissionId/publish')
  @RequireRoles('platform_admin')
  async publish(
    @Param('submissionId') submissionId: string,
    @Body() body: Record<string, unknown>,
    @Req() request: Request & AuthenticatedRequest,
  ) {
    if (!UUID.test(submissionId)) throw new BadRequestException('Submission ID must be a UUID.');
    const reason = typeof body?.reason === 'string' ? body.reason.trim() : '';
    if (reason.length < 10 || reason.length > 1000) throw new BadRequestException('Publication rationale is required (10–1000 characters).');
    const subject = request.auth?.sub;
    if (!subject) throw new UnauthorizedException('Authenticated identity is missing.');
    let client: PoolClient | undefined;
    try {
      client = await this.pool().connect();
      await client.query('BEGIN');
      const actor = await client.query(
        "SELECT user_id FROM users WHERE identity_subject = $1 AND status = 'active' FOR SHARE",
        [subject],
      );
      if (!actor.rows[0]) throw new UnauthorizedException('Active user provisioning is required.');
      const itemResult = await client.query(
        `SELECT s.submission_id, s.status, s.game_id, s.game_version_id,
                v.status AS version_status,
                EXISTS (SELECT 1 FROM reviews r WHERE r.submission_id = s.submission_id
                         AND r.reviewer_user_id = $2::uuid AND r.decision IN ('accept','accept_with_conditions')) AS self_reviewed
           FROM submissions s JOIN game_versions v ON v.game_version_id = s.game_version_id
          WHERE s.submission_id = $1::uuid FOR UPDATE OF s, v`,
        [submissionId, actor.rows[0].user_id],
      );
      const item = itemResult.rows[0];
      if (!item) throw new BadRequestException('Submission not found.');
      if (item.status !== 'approved' || item.version_status !== 'approved') throw new ConflictException('Only approved submissions can be published.');
      if (item.self_reviewed) throw new ForbiddenException('Publisher must be independent from the approving reviewer.');
      await client.query("UPDATE game_versions SET status = 'published', published_at = now() WHERE game_version_id = $1::uuid", [item.game_version_id]);
      await client.query("UPDATE games SET status = 'published', updated_at = now() WHERE game_id = $1::uuid", [item.game_id]);
      await client.query("UPDATE submissions SET status = 'published' WHERE submission_id = $1::uuid", [submissionId]);
      await client.query(
        `INSERT INTO audit_events (actor_user_id, action, object_type, object_id, before_state, after_state, reason_code)
         VALUES ($1::uuid, 'curation.version_published', 'submission', $2, $3::jsonb, $4::jsonb, 'publish_approval')`,
        [actor.rows[0].user_id, submissionId, JSON.stringify({ status: 'approved' }), JSON.stringify({ status: 'published', rationale: reason })],
      );
      await client.query('COMMIT');
      return { submission_id: submissionId, status: 'published' };
    } catch (error) {
      if (client) { try { await client.query('ROLLBACK'); } catch { /* preserve original */ } }
      if (error instanceof BadRequestException || error instanceof ForbiddenException ||
          error instanceof UnauthorizedException || error instanceof ConflictException) throw error;
      throw new ServiceUnavailableException('Could not publish the approved version.');
    } finally {
      client?.release();
    }
  }
}
