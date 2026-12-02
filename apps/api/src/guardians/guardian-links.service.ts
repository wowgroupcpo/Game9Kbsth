import {
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
  OnModuleDestroy,
  ServiceUnavailableException,
} from '@nestjs/common';
import { createHash, randomBytes } from 'node:crypto';
import type { PoolClient } from 'pg';
import { closeDatabasePool, getDatabasePool } from '../database.pool.js';

const INVITATION_TTL_HOURS = 72;
const RELATIONSHIPS = new Set(['parent', 'legal_guardian', 'caregiver', 'other']);

interface Actor { user_id: string; display_name: string; }

@Injectable()
export class GuardianLinksService implements OnModuleDestroy {
  private pool() {
    return getDatabasePool('Guardian linking database is not configured.');
  }

  private hashCode(code: string): string {
    return createHash('sha256').update(code, 'utf8').digest('hex');
  }

  private async requireActiveActor(client: PoolClient, subject: string): Promise<Actor> {
    const result = await client.query(
      "SELECT user_id, display_name FROM users WHERE identity_subject = $1 AND status = 'active' FOR SHARE",
      [subject],
    );
    if (!result.rows[0]) throw new ForbiddenException('An active GAME9K account is required.');
    return result.rows[0] as Actor;
  }

  async createInvitation(subject: string, relationship: string): Promise<{ invitation_code: string; expires_at: string }> {
    if (!RELATIONSHIPS.has(relationship)) throw new ConflictException('Unsupported guardian relationship type.');
    const code = randomBytes(24).toString('base64url');
    const codeHash = this.hashCode(code);
    let client: PoolClient | undefined;
    try {
      client = await this.pool().connect();
      await client.query('BEGIN');
      const learner = await this.requireActiveActor(client, subject);
      const result = await client.query(
        `INSERT INTO guardian_relationships
           (learner_user_id, relationship_type, invitation_code_hash, status, expires_at)
         VALUES ($1::uuid, $2, $3, 'pending', now() + ($4::int * interval '1 hour'))
         RETURNING relationship_id, expires_at`,
        [learner.user_id, relationship, codeHash, INVITATION_TTL_HOURS],
      );
      await client.query(
        `INSERT INTO audit_events (actor_user_id, action, object_type, object_id, before_state, after_state, reason_code)
         VALUES ($1::uuid, 'guardian.invitation_created', 'guardian_relationship', $2, NULL, $3::jsonb, 'learner_initiated')`,
        [learner.user_id, result.rows[0].relationship_id, JSON.stringify({ status: 'pending', relationship_type: relationship })],
      );
      await client.query('COMMIT');
      return { invitation_code: code, expires_at: new Date(result.rows[0].expires_at).toISOString() };
    } catch (error) {
      if (client) { try { await client.query('ROLLBACK'); } catch { /* preserve original */ } }
      if (error instanceof ConflictException || error instanceof ForbiddenException) throw error;
      throw new ServiceUnavailableException('Could not create guardian invitation.');
    } finally {
      client?.release();
    }
  }

  async acceptInvitation(subject: string, invitationCode: string): Promise<{ relationship_id: string; status: 'verified' }> {
    if (typeof invitationCode !== 'string' || !/^[A-Za-z0-9_-]{32}$/.test(invitationCode)) {
      throw new NotFoundException('Invitation is invalid or expired.');
    }
    let client: PoolClient | undefined;
    try {
      client = await this.pool().connect();
      await client.query('BEGIN');
      const guardian = await this.requireActiveActor(client, subject);
      const invitation = await client.query(
        `SELECT relationship_id, learner_user_id, relationship_type
           FROM guardian_relationships
          WHERE invitation_code_hash = $1
            AND status = 'pending'
            AND expires_at > now()
          FOR UPDATE`,
        [this.hashCode(invitationCode)],
      );
      const item = invitation.rows[0];
      if (!item) throw new NotFoundException('Invitation is invalid or expired.');
      if (item.learner_user_id === guardian.user_id) {
        throw new ForbiddenException('You cannot accept your own guardian invitation.');
      }
      const updated = await client.query(
        `UPDATE guardian_relationships
            SET guardian_user_id = $2::uuid,
                status = 'verified',
                invitation_code_hash = NULL,
                accepted_at = now(),
                verified_at = now(),
                updated_at = now()
          WHERE relationship_id = $1::uuid AND status = 'pending'
          RETURNING relationship_id`,
        [item.relationship_id, guardian.user_id],
      );
      if (!updated.rows[0]) throw new NotFoundException('Invitation is invalid or expired.');
      await client.query(
        `INSERT INTO audit_events (actor_user_id, action, object_type, object_id, before_state, after_state, reason_code)
         VALUES ($1::uuid, 'guardian.relationship_verified', 'guardian_relationship', $2, $3::jsonb, $4::jsonb, 'guardian_accepted')`,
        [guardian.user_id, item.relationship_id, JSON.stringify({ status: 'pending' }),
          JSON.stringify({ status: 'verified', learner_user_id: item.learner_user_id, relationship_type: item.relationship_type })],
      );
      await client.query('COMMIT');
      return { relationship_id: item.relationship_id, status: 'verified' };
    } catch (error) {
      if (client) { try { await client.query('ROLLBACK'); } catch { /* preserve original */ } }
      if (error instanceof ForbiddenException || error instanceof NotFoundException) throw error;
      if ((error as { code?: string })?.code === '23505') {
        throw new ConflictException('This guardian relationship already exists.');
      }
      throw new ServiceUnavailableException('Could not verify guardian relationship.');
    } finally {
      client?.release();
    }
  }

  async listRelationships(subject: string): Promise<{ items: Array<Record<string, unknown>> }> {
    try {
      const actor = await this.pool().query(
        "SELECT user_id FROM users WHERE identity_subject = $1 AND status = 'active'",
        [subject],
      );
      if (!actor.rows[0]) throw new ForbiddenException('An active GAME9K account is required.');
      const result = await this.pool().query(
        `SELECT gr.relationship_id, gr.status, gr.relationship_type,
                gr.created_at, gr.accepted_at, gr.verified_at, gr.revoked_at,
                CASE WHEN gr.learner_user_id = $1::uuid THEN 'learner' ELSE 'guardian' END AS current_user_role,
                CASE WHEN gr.learner_user_id = $1::uuid THEN gu.display_name ELSE lu.display_name END AS other_party_name
           FROM guardian_relationships gr
           JOIN users lu ON lu.user_id = gr.learner_user_id
           LEFT JOIN users gu ON gu.user_id = gr.guardian_user_id
          WHERE gr.learner_user_id = $1::uuid OR gr.guardian_user_id = $1::uuid
          ORDER BY gr.created_at DESC
          LIMIT 100`,
        [actor.rows[0].user_id],
      );
      return { items: result.rows };
    } catch (error) {
      if (error instanceof ForbiddenException) throw error;
      throw new ServiceUnavailableException('Could not load guardian relationships.');
    }
  }

  async revoke(subject: string, relationshipId: string): Promise<{ revoked: true }> {
    let client: PoolClient | undefined;
    try {
      client = await this.pool().connect();
      await client.query('BEGIN');
      const actor = await this.requireActiveActor(client, subject);
      const found = await client.query(
        `SELECT relationship_id, learner_user_id, guardian_user_id, status
           FROM guardian_relationships
          WHERE relationship_id = $1::uuid
          FOR UPDATE`,
        [relationshipId],
      );
      const item = found.rows[0];
      if (!item) throw new NotFoundException('Guardian relationship not found.');
      if (item.learner_user_id !== actor.user_id && item.guardian_user_id !== actor.user_id) {
        throw new ForbiddenException('Only a relationship participant may revoke it.');
      }
      if (item.status === 'revoked') {
        await client.query('COMMIT');
        return { revoked: true };
      }
      await client.query(
        `UPDATE guardian_relationships
            SET status = 'revoked', invitation_code_hash = NULL, revoked_at = now(), updated_at = now()
          WHERE relationship_id = $1::uuid`,
        [relationshipId],
      );
      await client.query(
        `INSERT INTO audit_events (actor_user_id, action, object_type, object_id, before_state, after_state, reason_code)
         VALUES ($1::uuid, 'guardian.relationship_revoked', 'guardian_relationship', $2, $3::jsonb, $4::jsonb, 'participant_revoked')`,
        [actor.user_id, relationshipId, JSON.stringify({ status: item.status }), JSON.stringify({ status: 'revoked' })],
      );
      await client.query('COMMIT');
      return { revoked: true };
    } catch (error) {
      if (client) { try { await client.query('ROLLBACK'); } catch { /* preserve original */ } }
      if (error instanceof ForbiddenException || error instanceof NotFoundException) throw error;
      throw new ServiceUnavailableException('Could not revoke guardian relationship.');
    } finally {
      client?.release();
    }
  }

  async onModuleDestroy(): Promise<void> { await closeDatabasePool(); }
}
