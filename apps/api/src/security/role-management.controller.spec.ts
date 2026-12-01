import { jest } from '@jest/globals';
import { BadRequestException, UnauthorizedException } from '@nestjs/common';
import { RoleManagementController } from './role-management.controller.js';

describe('RoleManagementController', () => {
  const roles = {
    grant: jest.fn<(...args: any[]) => Promise<any>>(),
    revoke: jest.fn<(...args: any[]) => Promise<void>>(),
  };
  const controller = new RoleManagementController(roles as any);

  beforeEach(() => {
    roles.grant.mockReset();
    roles.revoke.mockReset();
  });

  it('grants a global role using the authenticated subject', async () => {
    roles.grant.mockResolvedValue({ user_role_id: 'grant-id', already_granted: false });
    await expect(controller.grant(
      { auth: { sub: 'admin-subject' } } as any,
      { target_subject: 'learner-subject', role_key: 'moderator' },
    )).resolves.toEqual({ user_role_id: 'grant-id', already_granted: false });
    expect(roles.grant).toHaveBeenCalledWith({
      actorSubject: 'admin-subject',
      targetSubject: 'learner-subject',
      roleKey: 'moderator',
      scopeType: 'global',
      scopeId: undefined,
      expiresAt: undefined,
    });
  });

  it('passes validated scoped role details to the service', async () => {
    roles.grant.mockResolvedValue({ user_role_id: 'grant-id', already_granted: false });
    await controller.grant(
      { auth: { sub: 'admin-subject' } } as any,
      {
        target_subject: 'studio-member',
        role_key: 'studio_editor',
        scope_type: 'studio',
        scope_id: '00000000-0000-4000-8000-000000000001',
      },
    );
    expect(roles.grant).toHaveBeenCalledWith(expect.objectContaining({
      scopeType: 'studio',
      scopeId: '00000000-0000-4000-8000-000000000001',
    }));
  });

  it('requires authentication context', async () => {
    await expect(controller.grant(
      { auth: undefined } as any,
      { target_subject: 'learner-subject', role_key: 'moderator' },
    )).rejects.toThrow(UnauthorizedException);
    expect(roles.grant).not.toHaveBeenCalled();
  });

  it('rejects scoped grants without a valid scope UUID', async () => {
    await expect(controller.grant(
      { auth: { sub: 'admin-subject' } } as any,
      { target_subject: 'learner-subject', role_key: 'studio_editor', scope_type: 'studio' },
    )).rejects.toThrow(BadRequestException);
    expect(roles.grant).not.toHaveBeenCalled();
  });

  it('rejects a scope on a global grant', async () => {
    await expect(controller.grant(
      { auth: { sub: 'admin-subject' } } as any,
      {
        target_subject: 'learner-subject',
        role_key: 'moderator',
        scope_id: '00000000-0000-4000-8000-000000000001',
      },
    )).rejects.toThrow(BadRequestException);
  });

  it('rejects unknown request fields', async () => {
    await expect(controller.grant(
      { auth: { sub: 'admin-subject' } } as any,
      { target_subject: 'learner-subject', role_key: 'moderator', is_admin: true } as any,
    )).rejects.toThrow(BadRequestException);
  });

  it('rejects malformed expiry timestamps', async () => {
    await expect(controller.grant(
      { auth: { sub: 'admin-subject' } } as any,
      { target_subject: 'learner-subject', role_key: 'moderator', expires_at: 'not-a-date' },
    )).rejects.toThrow(BadRequestException);
  });

  it('revokes a grant and returns an explicit result', async () => {
    await expect(controller.revoke(
      { auth: { sub: 'admin-subject' } } as any,
      '00000000-0000-4000-8000-000000000001',
    )).resolves.toEqual({ revoked: true });
    expect(roles.revoke).toHaveBeenCalledWith(
      'admin-subject',
      '00000000-0000-4000-8000-000000000001',
    );
  });

  it('rejects malformed grant identifiers before calling the service', async () => {
    await expect(controller.revoke(
      { auth: { sub: 'admin-subject' } } as any,
      'not-a-uuid',
    )).rejects.toThrow(BadRequestException);
    expect(roles.revoke).not.toHaveBeenCalled();
  });
});
