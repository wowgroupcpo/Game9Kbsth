import { ForbiddenException, Injectable, NotFoundException, OnModuleDestroy, ServiceUnavailableException } from '@nestjs/common';
import { type PoolClient } from 'pg';
import { closeDatabasePool, getDatabasePool } from '../database.pool.js';

export interface RoleGrantInput {
  actorSubject: string;
  targetSubject: string;
  roleKey: string;
  scopeType?: string;
  scopeId?: string;
  expiresAt?: Date;
}

@Injectable()
export class RoleManagementService implements OnModuleDestroy {
  private getPool() {
    return getDatabasePool('Authorization database is not configured.');
  }

  async grant(input: RoleGrantInput): Promise<{ user_role_id: string | null; already_granted: boolean }> {
    this.validateGrantInput(input);
    const scopeType = input.scopeType ?? 'global';
    const scopeId = input.scopeId ?? null;
    this.validateScope(scopeType, scopeId);
    let client: PoolClient | undefined;
    let transactionStarted = false;
    try {
      client = await this.getPool().connect();
      await client.query('BEGIN');
      transactionStarted = true;
      const actor = await this.requirePrivilegedActor(client, input.actorSubject);
      const target = await this.requireActiveUser(client, input.targetSubject);
      const role = await client.query('SELECT role_id FROM roles WHERE role_key = $1', [input.roleKey]);
      if (!role.rows[0]) throw new NotFoundException('Role does not exist.');
      this.requirePlatformAdminForSensitiveRole(actor, input.roleKey);
      const inserted = await client.query(
        `INSERT INTO user_roles (user_id, role_id, scope_type, scope_id, granted_by, expires_at)
         VALUES ($1, $2, $3, $4::uuid, $5, $6)
         ON CONFLICT DO NOTHING
         RETURNING user_role_id`,
        [target.user_id, role.rows[0].role_id, scopeType, scopeId, actor.user_id, input.expiresAt ?? null],
      );
      if (inserted.rows[0]) {
        await client.query(
          `INSERT INTO audit_events (actor_user_id, action, object_type, object_id, before_state, after_state, reason_code)
           VALUES ($1, 'role.grant', 'user_role', $2, NULL, $3::jsonb, 'access_admin')`,
          [actor.user_id, inserted.rows[0].user_role_id, JSON.stringify({
            target_user_id: target.user_id, role_key: input.roleKey, scope_type: scopeType, scope_id: scopeId,
            expires_at: input.expiresAt?.toISOString() ?? null,
          })],
        );
      }
      await client.query('COMMIT');
      transactionStarted = false;
      return { user_role_id: inserted.rows[0]?.user_role_id ?? null, already_granted: !inserted.rows[0] };
    } catch (error) {
      if (client && transactionStarted) {
        try { await client.query('ROLLBACK'); } catch { /* Preserve the original failure. */ }
      }
      if (error instanceof ForbiddenException || error instanceof NotFoundException) throw error;
      throw new ServiceUnavailableException('Could not grant role.');
    } finally {
      client?.release();
    }
  }

  async revoke(actorSubject: string, userRoleId: string): Promise<void> {
    if (typeof actorSubject !== 'string' || !actorSubject.trim() || actorSubject.length > 255) {
      throw new ForbiddenException('Invalid role management actor.');
    }
    if (!this.isUuid(userRoleId)) throw new NotFoundException('Role grant does not exist.');
    let client: PoolClient | undefined;
    let transactionStarted = false;
    try {
      client = await this.getPool().connect();
      await client.query('BEGIN');
      transactionStarted = true;
      const actor = await this.requirePrivilegedActor(client, actorSubject);
      const found = await client.query(
        `SELECT ur.user_role_id, ur.user_id, ur.scope_type, ur.scope_id, r.role_key
           FROM user_roles ur JOIN roles r ON r.role_id = ur.role_id
          WHERE ur.user_role_id = $1::uuid FOR UPDATE`,
        [userRoleId],
      );
      if (!found.rows[0]) throw new NotFoundException('Role grant does not exist.');
      this.requirePlatformAdminForSensitiveRole(actor, found.rows[0].role_key);
      await client.query('DELETE FROM user_roles WHERE user_role_id = $1::uuid', [userRoleId]);
      await client.query(
        `INSERT INTO audit_events (actor_user_id, action, object_type, object_id, before_state, after_state, reason_code)
         VALUES ($1, 'role.revoke', 'user_role', $2, $3::jsonb, NULL, 'access_admin')`,
        [actor.user_id, userRoleId, JSON.stringify(found.rows[0])],
      );
      await client.query('COMMIT');
      transactionStarted = false;
    } catch (error) {
      if (client && transactionStarted) {
        try { await client.query('ROLLBACK'); } catch { /* Preserve the original failure. */ }
      }
      if (error instanceof ForbiddenException || error instanceof NotFoundException) throw error;
      throw new ServiceUnavailableException('Could not revoke role.');
    } finally {
      client?.release();
    }
  }

  private validateGrantInput(input: RoleGrantInput): void {
    if (!input || typeof input !== 'object' ||
        typeof input.actorSubject !== 'string' || !input.actorSubject.trim() || input.actorSubject.length > 255 ||
        typeof input.targetSubject !== 'string' || !input.targetSubject.trim() || input.targetSubject.length > 255 ||
        typeof input.roleKey !== 'string' || !/^[a-z][a-z0-9_]{1,63}$/.test(input.roleKey)) {
      throw new ForbiddenException('Invalid role grant request.');
    }
    if (input.expiresAt !== undefined &&
        (!(input.expiresAt instanceof Date) || !Number.isFinite(input.expiresAt.getTime()) || input.expiresAt.getTime() <= Date.now())) {
      throw new ForbiddenException('Role expiry must be a valid future date.');
    }
  }

  private async requirePrivilegedActor(client: PoolClient, subject: string): Promise<{ user_id: string; is_platform_admin: boolean }> {
    const result = await client.query(
      `SELECT u.user_id,
              EXISTS (
                SELECT 1 FROM user_roles pur JOIN roles pr ON pr.role_id = pur.role_id
                 WHERE pur.user_id = u.user_id AND pur.scope_type = 'global' AND pur.scope_id IS NULL
                   AND pr.role_key = 'platform_admin'
                   AND (pur.expires_at IS NULL OR pur.expires_at > now())
              ) AS is_platform_admin
         FROM users u
        WHERE u.identity_subject = $1 AND u.status = 'active'
          AND EXISTS (
            SELECT 1 FROM user_roles ur JOIN roles r ON r.role_id = ur.role_id
             WHERE ur.user_id = u.user_id AND ur.scope_type = 'global' AND ur.scope_id IS NULL
               AND r.role_key IN ('platform_admin', 'security_admin')
               AND (ur.expires_at IS NULL OR ur.expires_at > now())
          ) FOR UPDATE`,
      [subject],
    );
    if (!result.rows[0]) throw new ForbiddenException('Global access administrator role required.');
    return result.rows[0];
  }

  private requirePlatformAdminForSensitiveRole(actor: { is_platform_admin: boolean }, roleKey: string): void {
    if (roleKey === 'platform_admin' && !actor.is_platform_admin) {
      throw new ForbiddenException('Only a platform administrator may grant or revoke platform_admin.');
    }
  }

  private validateScope(scopeType: string, scopeId: string | null): void {
    if (typeof scopeType !== 'string' || !['global', 'studio', 'project'].includes(scopeType)) {
      throw new ForbiddenException('Unsupported role scope type.');
    }
    if (scopeId !== null && typeof scopeId !== 'string') {
      throw new ForbiddenException('A valid scope UUID is required.');
    }
    if ((scopeType === 'global') !== (scopeId === null)) {
      throw new ForbiddenException('Global roles cannot have a scope; scoped roles require a scope UUID.');
    }
    if (scopeId !== null && !this.isUuid(scopeId)) {
      throw new ForbiddenException('A valid scope UUID is required.');
    }
  }

  private isUuid(value: string): boolean {
    return typeof value === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value);
  }

  private async requireActiveUser(client: PoolClient, subject: string): Promise<{ user_id: string }> {
    const result = await client.query(
      "SELECT user_id FROM users WHERE identity_subject = $1 AND status = 'active' FOR UPDATE",
      [subject],
    );
    if (!result.rows[0]) throw new NotFoundException('Active target user does not exist.');
    return result.rows[0];
  }

  async onModuleDestroy(): Promise<void> { await closeDatabasePool(); }
}
