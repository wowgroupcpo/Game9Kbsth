import { jest } from '@jest/globals';
import { ExecutionContext, ForbiddenException, UnauthorizedException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { RolesAuthorizationService } from './roles-authorization.service.js';
import { RolesGuard } from './roles.guard.js';
import type { RoleRequirement } from './roles.decorator.js';

describe('RolesGuard', () => {
  const reflector = { getAllAndOverride: jest.fn<(...args: any[]) => any>() } as unknown as Reflector;
  const authorization = { hasAnyRole: jest.fn<(...args: any[]) => Promise<boolean>>() } as unknown as RolesAuthorizationService;
  const guard = new RolesGuard(reflector, authorization);
  const request: { auth?: { sub: string }; params: Record<string, string | string[]> } = {
    auth: { sub: 'oidc|learner-1' }, params: { scopeId: '00000000-0000-4000-8000-000000000001' },
  };
  const context = {
    getHandler: jest.fn<() => any>(), getClass: jest.fn<() => any>(), switchToHttp: () => ({ getRequest: () => request }),
  } as unknown as ExecutionContext;

  beforeEach(() => {
    jest.clearAllMocks();
    (reflector.getAllAndOverride as jest.Mock<(...args: any[]) => any>).mockReturnValue(undefined);
    (authorization.hasAnyRole as jest.Mock<(...args: any[]) => Promise<boolean>>).mockResolvedValue(true);
    request.auth = { sub: 'oidc|learner-1' };
    request.params = { scopeId: '00000000-0000-4000-8000-000000000001' };
  });

  it('allows routes without role metadata', async () => {
    await expect(guard.canActivate(context)).resolves.toBe(true);
    expect(authorization.hasAnyRole).not.toHaveBeenCalled();
  });

  it('checks global roles using the verified OIDC subject', async () => {
    (reflector.getAllAndOverride as jest.Mock<(...args: any[]) => any>).mockReturnValue({ roles: ['admin', 'moderator'] } satisfies RoleRequirement);
    await expect(guard.canActivate(context)).resolves.toBe(true);
    expect(authorization.hasAnyRole).toHaveBeenCalledWith('oidc|learner-1', ['admin', 'moderator'], undefined);
  });

  it('passes resource scope for scoped role checks', async () => {
    (reflector.getAllAndOverride as jest.Mock<(...args: any[]) => any>).mockReturnValue({
      roles: ['studio_editor'], scopeType: 'studio', scopeParam: 'scopeId',
    } satisfies RoleRequirement);
    await guard.canActivate(context);
    expect(authorization.hasAnyRole).toHaveBeenCalledWith(
      'oidc|learner-1', ['studio_editor'], { type: 'studio', id: '00000000-0000-4000-8000-000000000001' },
    );
  });

  it('rejects protected routes without an authenticated subject', async () => {
    (reflector.getAllAndOverride as jest.Mock<(...args: any[]) => any>).mockReturnValue({ roles: ['admin'] });
    request.auth = undefined;
    await expect(guard.canActivate(context)).rejects.toBeInstanceOf(UnauthorizedException);
  });

  it('rejects unsupported scoped-route metadata before querying authorization', async () => {
    (reflector.getAllAndOverride as jest.Mock<(...args: any[]) => any>).mockReturnValue({ roles: ['studio_editor'], scopeType: 'organization' });
    await expect(guard.canActivate(context)).rejects.toBeInstanceOf(ForbiddenException);
    expect(authorization.hasAnyRole).not.toHaveBeenCalled();
  });

  it('fails closed when a scoped route has no scope identifier', async () => {
    (reflector.getAllAndOverride as jest.Mock<(...args: any[]) => any>).mockReturnValue({ roles: ['studio_editor'], scopeType: 'studio' });
    request.params = {};
    await expect(guard.canActivate(context)).rejects.toBeInstanceOf(ForbiddenException);
  });

  it('rejects malformed scope identifiers before querying the database', async () => {
    (reflector.getAllAndOverride as jest.Mock<(...args: any[]) => any>).mockReturnValue({ roles: ['studio_editor'], scopeType: 'studio' });
    request.params = { scopeId: 'not-a-uuid' };
    await expect(guard.canActivate(context)).rejects.toBeInstanceOf(ForbiddenException);
    expect(authorization.hasAnyRole).not.toHaveBeenCalled();
  });

  it('denies when no matching role grant exists', async () => {
    (reflector.getAllAndOverride as jest.Mock<(...args: any[]) => any>).mockReturnValue({ roles: ['admin'] });
    (authorization.hasAnyRole as jest.Mock<(...args: any[]) => Promise<boolean>>).mockResolvedValue(false);
    await expect(guard.canActivate(context)).rejects.toBeInstanceOf(ForbiddenException);
  });
});
