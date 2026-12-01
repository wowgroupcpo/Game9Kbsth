import { Injectable, OnModuleDestroy, ServiceUnavailableException } from '@nestjs/common';
import { closeDatabasePool, getDatabasePool } from '../database.pool.js';

@Injectable()
export class RolesAuthorizationService implements OnModuleDestroy {
  private getPool() {
    return getDatabasePool('Authorization database is not configured.');
  }

  private isUuid(value: unknown): value is string {
    return typeof value === 'string' &&
      /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value);
  }

  private isValidRequest(
    identitySubject: unknown,
    roles: unknown,
    scope?: { type: string; id: string },
  ): boolean {
    if (typeof identitySubject !== 'string' || !identitySubject.trim() || identitySubject.length > 255) return false;
    if (!Array.isArray(roles) || roles.length === 0 ||
        !roles.every((role) => typeof role === 'string' && /^[a-z][a-z0-9_]{1,63}$/.test(role))) return false;
    if (scope === undefined) return true;
    if (!scope || typeof scope !== 'object' ||
        (scope.type !== 'studio' && scope.type !== 'project') || !this.isUuid(scope.id)) return false;
    return true;
  }

  async hasAnyRole(identitySubject: string, roles: string[], scope?: { type: string; id: string }): Promise<boolean> {
    if (!this.isValidRequest(identitySubject, roles, scope)) return false;
    try {
      const result = await this.getPool().query(
        `SELECT 1
           FROM users u
           JOIN user_roles ur ON ur.user_id = u.user_id
           JOIN roles r ON r.role_id = ur.role_id
          WHERE u.identity_subject = $1
            AND u.status = 'active'
            AND r.role_key = ANY($2::text[])
            AND (ur.expires_at IS NULL OR ur.expires_at > now())
            AND (
              (ur.scope_type = 'global' AND ur.scope_id IS NULL)
              OR ($3::text IS NOT NULL AND ur.scope_type = $3 AND ur.scope_id = $4::uuid)
            )
          LIMIT 1`,
        [identitySubject, roles, scope?.type ?? null, scope?.id ?? null],
      );
      return (result.rowCount ?? 0) > 0;
    } catch {
      throw new ServiceUnavailableException('Authorization lookup unavailable.');
    }
  }

  async onModuleDestroy(): Promise<void> { await closeDatabasePool(); }
}
