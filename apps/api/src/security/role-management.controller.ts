import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Param,
  Post,
  Req,
  UnauthorizedException,
  UseGuards,
} from '@nestjs/common';
import type { Request } from 'express';
import { OidcAuthGuard, type AuthenticatedRequest } from './oidc-auth.guard.js';
import { RequireRoles } from './roles.decorator.js';
import { RolesGuard } from './roles.guard.js';
import { RoleManagementService } from './role-management.service.js';

interface GrantRoleBody {
  target_subject: string;
  role_key: string;
  scope_type?: string;
  scope_id?: string;
  expires_at?: string;
}

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const ROLE_KEY_PATTERN = /^[a-z][a-z0-9_]{1,63}$/;
const SCOPE_TYPES = new Set(['global', 'studio', 'project']);
const GRANT_BODY_KEYS = new Set(['target_subject', 'role_key', 'scope_type', 'scope_id', 'expires_at']);

@Controller('admin/roles')
@UseGuards(OidcAuthGuard, RolesGuard)
@RequireRoles('platform_admin', 'security_admin')
export class RoleManagementController {
  constructor(private readonly roles: RoleManagementService) {}

  @Post('grants')
  async grant(@Req() request: Request & AuthenticatedRequest, @Body() body: GrantRoleBody) {
    const actorSubject = request.auth?.sub;
    if (typeof actorSubject !== 'string' || !actorSubject) {
      throw new UnauthorizedException('Authenticated identity is missing.');
    }
    if (!body || typeof body !== 'object' || Array.isArray(body)) {
      throw new BadRequestException('A role grant body is required.');
    }
    if (Object.keys(body).some((key) => !GRANT_BODY_KEYS.has(key))) {
      throw new BadRequestException('The role grant body contains unsupported fields.');
    }

    const targetSubject = typeof body.target_subject === 'string' ? body.target_subject.trim() : '';
    const roleKey = typeof body.role_key === 'string' ? body.role_key.trim() : '';
    const scopeType = body.scope_type ?? 'global';
    const scopeId = body.scope_id ?? undefined;

    if (!targetSubject || targetSubject.length > 255) {
      throw new BadRequestException('target_subject must be a non-empty string of at most 255 characters.');
    }
    if (!ROLE_KEY_PATTERN.test(roleKey)) {
      throw new BadRequestException('role_key has an invalid format.');
    }
    if (typeof scopeType !== 'string' || !SCOPE_TYPES.has(scopeType)) {
      throw new BadRequestException('scope_type must be global, studio, or project.');
    }
    if (scopeType === 'global' && scopeId !== undefined) {
      throw new BadRequestException('Global role grants must not include scope_id.');
    }
    if (scopeType !== 'global' && (typeof scopeId !== 'string' || !UUID_PATTERN.test(scopeId))) {
      throw new BadRequestException('Scoped role grants require a valid scope_id UUID.');
    }

    let expiresAt: Date | undefined;
    if (body.expires_at !== undefined) {
      if (typeof body.expires_at !== 'string' ||
          !/^\d{4}-\d{2}-\d{2}T.+(?:Z|[+-]\d{2}:\d{2})$/.test(body.expires_at)) {
        throw new BadRequestException('expires_at must be an ISO-8601 timestamp with a timezone.');
      }
      expiresAt = new Date(body.expires_at);
      if (!Number.isFinite(expiresAt.getTime()) || expiresAt.getTime() <= Date.now()) {
        throw new BadRequestException('expires_at must be a valid future timestamp.');
      }
    }

    return this.roles.grant({
      actorSubject,
      targetSubject,
      roleKey,
      scopeType,
      scopeId,
      expiresAt,
    });
  }

  @Delete('grants/:userRoleId')
  async revoke(
    @Req() request: Request & AuthenticatedRequest,
    @Param('userRoleId') userRoleId: string,
  ): Promise<{ revoked: true }> {
    const actorSubject = request.auth?.sub;
    if (typeof actorSubject !== 'string' || !actorSubject) {
      throw new UnauthorizedException('Authenticated identity is missing.');
    }
    if (!UUID_PATTERN.test(userRoleId)) {
      throw new BadRequestException('userRoleId must be a valid UUID.');
    }
    await this.roles.revoke(actorSubject, userRoleId);
    return { revoked: true };
  }
}
