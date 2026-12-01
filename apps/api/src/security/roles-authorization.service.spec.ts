import { jest } from '@jest/globals';
import { ServiceUnavailableException } from '@nestjs/common';
import { RolesAuthorizationService } from './roles-authorization.service.js';

describe('RolesAuthorizationService', () => {
  const service = new RolesAuthorizationService();
  const query = jest.fn<(...args: any[]) => Promise<{ rowCount: number | null; rows: unknown[] }>>();
  const getPool = service as unknown as { getPool: () => { query: typeof query } };

  beforeEach(() => {
    jest.clearAllMocks();
    query.mockResolvedValue({ rowCount: 1, rows: [{ '?column?': 1 }] });
    getPool.getPool = () => ({ query });
  });

  it('does not query the database for empty or malformed subjects and roles', async () => {
    await expect(service.hasAnyRole('', ['learner'])).resolves.toBe(false);
    await expect(service.hasAnyRole('oidc|learner-1', [])).resolves.toBe(false);
    await expect(service.hasAnyRole('   ', ['learner'])).resolves.toBe(false);
    await expect(service.hasAnyRole('x'.repeat(256), ['learner'])).resolves.toBe(false);
    await expect(service.hasAnyRole('oidc|learner-1', ['Invalid Role'])).resolves.toBe(false);
    await expect(service.hasAnyRole('oidc|learner-1', [null as unknown as string])).resolves.toBe(false);
    expect(query).not.toHaveBeenCalled();
  });

  it('checks global grants and passes only the verified identity subject and role keys', async () => {
    await expect(service.hasAnyRole('oidc|learner-1', ['platform_admin', 'moderator'])).resolves.toBe(true);
    const [sql, values] = query.mock.calls[0];
    expect(sql).toContain("ur.scope_type = 'global' AND ur.scope_id IS NULL");
    expect(sql).toContain("u.status = 'active'");
    expect(sql).toContain('(ur.expires_at IS NULL OR ur.expires_at > now())');
    expect(values).toEqual(['oidc|learner-1', ['platform_admin', 'moderator'], null, null]);
  });

  it('requires a scoped grant to match both the requested scope type and UUID', async () => {
    await expect(service.hasAnyRole(
      'oidc|creator-1', ['studio_editor'],
      { type: 'studio', id: '00000000-0000-4000-8000-000000000001' },
    )).resolves.toBe(true);
    const [sql, values] = query.mock.calls[0];
    expect(sql).toContain('ur.scope_type = $3 AND ur.scope_id = $4::uuid');
    expect(values).toEqual(['oidc|creator-1', ['studio_editor'], 'studio', '00000000-0000-4000-8000-000000000001']);
  });

  it('rejects invalid scope types and identifiers before querying PostgreSQL', async () => {
    await expect(service.hasAnyRole('oidc|creator-1', ['studio_editor'], {
      type: 'organization', id: '00000000-0000-4000-8000-000000000001',
    })).resolves.toBe(false);
    await expect(service.hasAnyRole('oidc|creator-1', ['studio_editor'], {
      type: 'studio', id: 'not-a-uuid',
    })).resolves.toBe(false);
    await expect(service.hasAnyRole('oidc|creator-1', ['studio_editor'], {
      type: 'project', id: 123 as unknown as string,
    })).resolves.toBe(false);
    expect(query).not.toHaveBeenCalled();
  });

  it('denies access when the database finds no active, unexpired matching grant', async () => {
    query.mockResolvedValue({ rowCount: 0, rows: [] });
    await expect(service.hasAnyRole('oidc|creator-1', ['studio_editor'], {
      type: 'studio', id: '00000000-0000-4000-8000-000000000002',
    })).resolves.toBe(false);
  });

  it('fails closed with ServiceUnavailableException when authorization lookup fails', async () => {
    query.mockRejectedValue(new Error('database unavailable'));
    await expect(service.hasAnyRole('oidc|learner-1', ['learner']))
      .rejects.toBeInstanceOf(ServiceUnavailableException);
  });
});
