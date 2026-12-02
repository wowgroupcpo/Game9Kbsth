import {
  Body,
  ConflictException,
  Controller,
  Get,
  Post,
  Req,
  UnauthorizedException,
  UseGuards,
} from '@nestjs/common';
import type { Request } from 'express';
import { OidcAuthGuard, type AuthenticatedRequest } from '../security/oidc-auth.guard.js';
import { CONSENT_KEYS, PrivacyConsentsService } from './privacy-consents.service.js';

@Controller('privacy/consents')
@UseGuards(OidcAuthGuard)
export class PrivacyConsentsController {
  constructor(private readonly consents: PrivacyConsentsService) {}

  private subject(request: Request & AuthenticatedRequest): string {
    const subject = request.auth?.sub;
    if (typeof subject !== 'string' || !subject) {
      throw new UnauthorizedException('Authenticated identity is missing.');
    }
    return subject;
  }

  @Get()
  get(@Req() request: Request & AuthenticatedRequest) {
    return this.consents.getConsents(this.subject(request));
  }

  @Post()
  record(
    @Req() request: Request & AuthenticatedRequest,
    @Body() body: Record<string, unknown>,
  ) {
    if (!body || typeof body !== 'object' || Array.isArray(body) ||
        Object.keys(body).some((key) => !['consent_key', 'policy_version', 'accepted'].includes(key)) ||
        typeof body.consent_key !== 'string' || !CONSENT_KEYS.has(body.consent_key) ||
        typeof body.policy_version !== 'string' || typeof body.accepted !== 'boolean') {
      throw new ConflictException('consent_key, policy_version and accepted are required.');
    }
    return this.consents.recordConsent(this.subject(request), {
      consent_key: body.consent_key,
      policy_version: body.policy_version,
      accepted: body.accepted,
    });
  }
}
