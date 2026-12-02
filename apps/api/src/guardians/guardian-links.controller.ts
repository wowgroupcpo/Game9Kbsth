import {
  Body,
  ConflictException,
  Controller,
  Delete,
  Get,
  Param,
  Post,
  Req,
  UnauthorizedException,
  UseGuards,
} from '@nestjs/common';
import type { Request } from 'express';
import { OidcAuthGuard, type AuthenticatedRequest } from '../security/oidc-auth.guard.js';
import { GuardianLinksService } from './guardian-links.service.js';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const RELATIONSHIPS = new Set(['parent', 'legal_guardian', 'caregiver', 'other']);

@Controller('guardian-links')
@UseGuards(OidcAuthGuard)
export class GuardianLinksController {
  constructor(private readonly guardians: GuardianLinksService) {}

  private subject(request: Request & AuthenticatedRequest): string {
    const subject = request.auth?.sub;
    if (typeof subject !== 'string' || !subject) throw new UnauthorizedException('Authenticated identity is missing.');
    return subject;
  }

  @Post('invitations')
  createInvitation(
    @Req() request: Request & AuthenticatedRequest,
    @Body() body: Record<string, unknown>,
  ) {
    if (!body || typeof body !== 'object' || Array.isArray(body) ||
        Object.keys(body).some((key) => key !== 'relationship_type')) {
      throw new ConflictException('Only relationship_type is accepted.');
    }
    const relationship = typeof body.relationship_type === 'string' ? body.relationship_type : '';
    if (!RELATIONSHIPS.has(relationship)) throw new ConflictException('Unsupported guardian relationship type.');
    return this.guardians.createInvitation(this.subject(request), relationship);
  }

  @Post('invitations/accept')
  acceptInvitation(
    @Req() request: Request & AuthenticatedRequest,
    @Body() body: Record<string, unknown>,
  ) {
    if (!body || typeof body !== 'object' || Array.isArray(body) ||
        Object.keys(body).some((key) => key !== 'invitation_code') ||
        typeof body.invitation_code !== 'string') {
      throw new ConflictException('A valid invitation_code is required.');
    }
    return this.guardians.acceptInvitation(this.subject(request), body.invitation_code);
  }

  @Get()
  list(@Req() request: Request & AuthenticatedRequest) {
    return this.guardians.listRelationships(this.subject(request));
  }

  @Delete(':relationshipId')
  revoke(
    @Req() request: Request & AuthenticatedRequest,
    @Param('relationshipId') relationshipId: string,
  ) {
    if (!UUID.test(relationshipId)) throw new ConflictException('relationshipId must be a valid UUID.');
    return this.guardians.revoke(this.subject(request), relationshipId);
  }
}
