import { Controller, Get, Req, UnauthorizedException, UseGuards } from '@nestjs/common';
import type { Request } from 'express';
import { OidcAuthGuard, type AuthenticatedRequest } from './security/oidc-auth.guard.js';
import { UserProvisioningService } from './users/user-provisioning.service.js';

@Controller('me')
@UseGuards(OidcAuthGuard)
export class MeController {
  constructor(private readonly users: UserProvisioningService) {}

  @Get()
  async getCurrentUser(@Req() request: Request & AuthenticatedRequest) {
    const claims = request.auth;
    if (!claims?.sub) throw new UnauthorizedException('Authenticated identity is missing.');
    // Only sync an email address when the identity provider explicitly marks it verified.
    const verifiedEmail = claims.email_verified === true ? claims.email : undefined;
    const user = await this.users.provisionOrSync(claims.sub, verifiedEmail, claims.name);
    return {
      user_id: user.user_id,
      identity_subject: user.identity_subject,
      display_name: user.display_name,
      status: user.status,
    };
  }
}
