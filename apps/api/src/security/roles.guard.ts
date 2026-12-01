import { CanActivate, ExecutionContext, ForbiddenException, Injectable, UnauthorizedException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { Request } from 'express';
import { RolesAuthorizationService } from './roles-authorization.service.js';
import { ROLE_REQUIREMENT_KEY, type RoleRequirement } from './roles.decorator.js';
import type { AuthenticatedRequest } from './oidc-auth.guard.js';

@Injectable()
export class RolesGuard implements CanActivate {
  constructor(private readonly reflector: Reflector, private readonly authorization: RolesAuthorizationService) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const requirement = this.reflector.getAllAndOverride<RoleRequirement>(
      ROLE_REQUIREMENT_KEY, [context.getHandler(), context.getClass()],
    );
    if (!requirement?.roles?.length) return true;

    const request = context.switchToHttp().getRequest<Request & AuthenticatedRequest>();
    const subject = request.auth?.sub;
    if (typeof subject !== 'string' || !subject) throw new UnauthorizedException('Authenticated identity is missing.');

    let scope: { type: string; id: string } | undefined;
    if (requirement.scopeType) {
      if (requirement.scopeType !== 'studio' && requirement.scopeType !== 'project') {
        throw new ForbiddenException('Unsupported resource scope type.');
      }
      const rawScopeId = request.params?.[requirement.scopeParam ?? 'scopeId'];
      const scopeId = Array.isArray(rawScopeId) ? rawScopeId[0] : rawScopeId;
      if (!scopeId || !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(scopeId)) {
        throw new ForbiddenException('A valid resource scope identifier is required.');
      }
      scope = { type: requirement.scopeType, id: scopeId };
    }
    if (!(await this.authorization.hasAnyRole(subject, requirement.roles, scope))) {
      throw new ForbiddenException('Insufficient role for this resource.');
    }
    return true;
  }
}
