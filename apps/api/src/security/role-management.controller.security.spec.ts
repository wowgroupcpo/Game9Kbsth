import 'reflect-metadata';
import { OidcAuthGuard } from './oidc-auth.guard.js';
import { ROLE_REQUIREMENT_KEY } from './roles.decorator.js';
import { RoleManagementController } from './role-management.controller.js';
import { RolesGuard } from './roles.guard.js';

describe('RoleManagementController security metadata', () => {
  it('applies OIDC authentication and the database-backed roles guard at controller level', () => {
    const guards = Reflect.getMetadata('__guards__', RoleManagementController) as unknown[];
    expect(guards).toEqual(expect.arrayContaining([OidcAuthGuard, RolesGuard]));
  });

  it('requires a global platform_admin or security_admin role', () => {
    expect(Reflect.getMetadata(ROLE_REQUIREMENT_KEY, RoleManagementController)).toEqual({
      roles: ['platform_admin', 'security_admin'],
    });
  });

  it('exposes grant and revoke as POST and DELETE routes respectively', () => {
    const prototype = RoleManagementController.prototype;
    expect(Reflect.getMetadata('method', prototype.grant)).toBe(1);
    expect(Reflect.getMetadata('path', prototype.grant)).toBe('grants');
    expect(Reflect.getMetadata('method', prototype.revoke)).toBe(3);
    expect(Reflect.getMetadata('path', prototype.revoke)).toBe('grants/:userRoleId');
  });
});
