import { ForbiddenException, ServiceUnavailableException } from '@nestjs/common';
import { jest } from '@jest/globals';
import { RoleManagementService } from './role-management.service.js';

describe('RoleManagementService security boundaries', () => {
  const service = new RoleManagementService();

  afterEach(() => jest.restoreAllMocks());
  const internals = service as unknown as {
    isUuid(value: string): boolean;
    validateScope(scopeType: string, scopeId: string | null): void;
    validateGrantInput(input: {
      actorSubject: string;
      targetSubject: string;
      roleKey: string;
      expiresAt?: Date;
    }): void;
    requirePlatformAdminForSensitiveRole(actor: { is_platform_admin: boolean }, roleKey: string): void;
  };

  it('accepts RFC 4122 UUIDs and rejects malformed scope identifiers', () => {
    expect(internals.isUuid('00000000-0000-4000-8000-000000000001')).toBe(true);
    expect(internals.isUuid('not-a-uuid')).toBe(false);
    expect(internals.isUuid('00000000-0000-0000-0000-000000000001')).toBe(false);
    expect(internals.isUuid(123 as unknown as string)).toBe(false);
  });

  it('does not let security admins grant or revoke platform_admin', () => {
    expect(() => internals.requirePlatformAdminForSensitiveRole(
      { is_platform_admin: false }, 'platform_admin',
    )).toThrow(ForbiddenException);
  });

  it('allows security admins to manage non-platform roles', () => {
    expect(() => internals.requirePlatformAdminForSensitiveRole(
      { is_platform_admin: false }, 'moderator',
    )).not.toThrow();
  });

  it('accepts only supported scope types and enforces global/scoped UUID shape', () => {
    expect(() => internals.validateScope('global', null)).not.toThrow();
    expect(() => internals.validateScope('studio', '00000000-0000-4000-8000-000000000001')).not.toThrow();
    expect(() => internals.validateScope('project', '00000000-0000-4000-8000-000000000001')).not.toThrow();
    expect(() => internals.validateScope('organization', '00000000-0000-4000-8000-000000000001')).toThrow(ForbiddenException);
    expect(() => internals.validateScope('global', '00000000-0000-4000-8000-000000000001')).toThrow(ForbiddenException);
    expect(() => internals.validateScope('studio', null)).toThrow(ForbiddenException);
    expect(() => internals.validateScope('project', 'not-a-uuid')).toThrow(ForbiddenException);
    expect(() => internals.validateScope('studio', 123 as unknown as string)).toThrow(ForbiddenException);
  });

  it('rejects malformed subjects and role keys at the service boundary', () => {
    const valid = { actorSubject: 'actor-1', targetSubject: 'target-1', roleKey: 'studio_editor' };
    expect(() => internals.validateGrantInput(valid)).not.toThrow();
    expect(() => internals.validateGrantInput({ ...valid, actorSubject: '   ' })).toThrow(ForbiddenException);
    expect(() => internals.validateGrantInput({ ...valid, targetSubject: 'x'.repeat(256) })).toThrow(ForbiddenException);
    expect(() => internals.validateGrantInput({ ...valid, roleKey: 'Platform Admin' })).toThrow(ForbiddenException);
  });

  it('requires expiry to be a valid future Date instance', () => {
    const valid = { actorSubject: 'actor-1', targetSubject: 'target-1', roleKey: 'studio_editor' };
    expect(() => internals.validateGrantInput({ ...valid, expiresAt: new Date(Date.now() + 60_000) })).not.toThrow();
    expect(() => internals.validateGrantInput({ ...valid, expiresAt: new Date('invalid') })).toThrow(ForbiddenException);
    expect(() => internals.validateGrantInput({ ...valid, expiresAt: 'tomorrow' as unknown as Date })).toThrow(ForbiddenException);
    expect(() => internals.validateGrantInput({ ...valid, expiresAt: new Date(Date.now() - 60_000) })).toThrow(ForbiddenException);
  });

  it('allows platform admins to manage platform_admin', () => {
    expect(() => internals.requirePlatformAdminForSensitiveRole(
      { is_platform_admin: true }, 'platform_admin',
    )).not.toThrow();
  });

  it('maps grant connection acquisition failures to ServiceUnavailableException', async () => {
    jest.spyOn(service as any, 'getPool').mockReturnValue({
      connect: () => Promise.reject(new Error('database unavailable')),
    });
    await expect(service.grant({
      actorSubject: 'actor-1', targetSubject: 'target-1', roleKey: 'studio_editor',
    })).rejects.toBeInstanceOf(ServiceUnavailableException);
  });

  it('maps revoke connection acquisition failures to ServiceUnavailableException', async () => {
    jest.spyOn(service as any, 'getPool').mockReturnValue({
      connect: () => Promise.reject(new Error('database unavailable')),
    });
    await expect(service.revoke('actor-1', '00000000-0000-4000-8000-000000000001'))
      .rejects.toBeInstanceOf(ServiceUnavailableException);
  });
});
