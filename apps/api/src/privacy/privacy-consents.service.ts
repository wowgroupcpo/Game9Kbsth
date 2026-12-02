import {
  ConflictException,
  ForbiddenException,
  Injectable,
  OnModuleDestroy,
  ServiceUnavailableException,
} from '@nestjs/common';
import type { PoolClient } from 'pg';
import { closeDatabasePool, getDatabasePool } from '../database.pool.js';

export const CONSENT_KEYS = new Set([
  'terms_of_service',
  'privacy_notice',
  'leaderboard_participation',
  'marketing_communications',
]);

interface ConsentInput {
  consent_key: string;
  policy_version: string;
  accepted: boolean;
}

@Injectable()
export class PrivacyConsentsService implements OnModuleDestroy {
  private pool() {
    return getDatabasePool('Privacy database is not configured.');
  }

  private async requireActiveUser(client: PoolClient, subject: string): Promise<string> {
    const result = await client.query(
      "SELECT user_id FROM users WHERE identity_subject = $1 AND status = 'active' FOR SHARE",
      [subject],
    );
    if (!result.rows[0]) throw new ForbiddenException('An active GAME9K account is required.');
    return result.rows[0].user_id as string;
  }

  private async requireActivePolicy(client: PoolClient, key: string, version: string): Promise<void> {
    const result = await client.query(
      `SELECT 1 FROM consent_policy_versions
        WHERE consent_key = $1 AND policy_version = $2
          AND status = 'active' AND effective_at <= now()
        FOR SHARE`,
      [key, version],
    );
    if (!result.rows[0]) {
      throw new ConflictException('The requested consent policy version is not active.');
    }
  }

  async getConsents(subject: string) {
    try {
      const user = await this.pool().query(
        "SELECT user_id FROM users WHERE identity_subject = $1 AND status = 'active'",
        [subject],
      );
      if (!user.rows[0]) throw new ForbiddenException('An active GAME9K account is required.');
      const [consents, profile, policies] = await Promise.all([
        this.pool().query(
          `SELECT DISTINCT ON (consent_key)
                  consent_key, policy_version, accepted, captured_at
             FROM user_consent_events
            WHERE user_id = $1::uuid
            ORDER BY consent_key, captured_at DESC, consent_event_id DESC`,
          [user.rows[0].user_id],
        ),
        this.pool().query(
          'SELECT leaderboard_opt_in FROM user_profiles WHERE user_id = $1::uuid',
          [user.rows[0].user_id],
        ),
        this.pool().query(
          `SELECT consent_key, policy_version, content_sha256, effective_at
             FROM consent_policy_versions
            WHERE status = 'active' AND effective_at <= now()
            ORDER BY consent_key`,
        ),
      ]);
      return {
        consents: consents.rows,
        active_policies: policies.rows,
        privacy: {
          leaderboard_opt_in: profile.rows[0]?.leaderboard_opt_in === true,
        },
      };
    } catch (error) {
      if (error instanceof ForbiddenException) throw error;
      throw new ServiceUnavailableException('Could not load privacy preferences.');
    }
  }

  async recordConsent(subject: string, input: ConsentInput) {
    if (!input || !CONSENT_KEYS.has(input.consent_key) ||
        typeof input.policy_version !== 'string' ||
        !/^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/.test(input.policy_version) ||
        typeof input.accepted !== 'boolean') {
      throw new ForbiddenException('Invalid consent request.');
    }

    let client: PoolClient | undefined;
    try {
      client = await this.pool().connect();
      await client.query('BEGIN');
      const userId = await this.requireActiveUser(client, subject);
      await this.requireActivePolicy(client, input.consent_key, input.policy_version);
      const previous = await client.query(
        `SELECT accepted, policy_version
           FROM user_consent_events
          WHERE user_id = $1::uuid AND consent_key = $2
          ORDER BY captured_at DESC, consent_event_id DESC
          LIMIT 1`,
        [userId, input.consent_key],
      );

      const inserted = await client.query(
        `INSERT INTO user_consent_events
           (user_id, consent_key, policy_version, accepted, capture_source)
         VALUES ($1::uuid, $2, $3, $4, 'self_service')
         RETURNING consent_event_id, consent_key, policy_version, accepted, captured_at`,
        [userId, input.consent_key, input.policy_version, input.accepted],
      );

      if (input.consent_key === 'leaderboard_participation') {
        const updated = await client.query(
          'UPDATE user_profiles SET leaderboard_opt_in = $2, updated_at = now() WHERE user_id = $1::uuid',
          [userId, input.accepted],
        );
        if ((updated.rowCount ?? 0) !== 1) {
          throw new ServiceUnavailableException('User privacy profile is unavailable.');
        }
      }

      await client.query(
        `INSERT INTO audit_events
           (actor_user_id, action, object_type, object_id, before_state, after_state, reason_code)
         VALUES ($1::uuid, 'privacy.consent_recorded', 'user_consent', $2,
                 $3::jsonb, $4::jsonb, 'self_service')`,
        [
          userId,
          inserted.rows[0].consent_event_id,
          previous.rows[0] ? JSON.stringify(previous.rows[0]) : null,
          JSON.stringify({
            consent_key: input.consent_key,
            policy_version: input.policy_version,
            accepted: input.accepted,
          }),
        ],
      );
      await client.query('COMMIT');
      return { consent: inserted.rows[0] };
    } catch (error) {
      try { await client?.query('ROLLBACK'); } catch { /* Preserve original failure. */ }
      if (error instanceof ForbiddenException || error instanceof ConflictException ||
          error instanceof ServiceUnavailableException) throw error;
      throw new ServiceUnavailableException('Could not record consent preference.');
    } finally {
      client?.release();
    }
  }

  async onModuleDestroy(): Promise<void> { await closeDatabasePool(); }
}
