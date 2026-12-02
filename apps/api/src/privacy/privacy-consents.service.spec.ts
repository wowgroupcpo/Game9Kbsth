import { jest } from '@jest/globals';
import { ForbiddenException } from '@nestjs/common';
import { PrivacyConsentsService } from './privacy-consents.service.js';

describe('PrivacyConsentsService', () => {
  const originalUrl = process.env.DATABASE_URL;
  const originalCa = process.env.DATABASE_SSL_CA;

  afterEach(() => {
    if (originalUrl === undefined) delete process.env.DATABASE_URL;
    else process.env.DATABASE_URL = originalUrl;
    if (originalCa === undefined) delete process.env.DATABASE_SSL_CA;
    else process.env.DATABASE_SSL_CA = originalCa;
  });

  it('rejects unknown consent keys', async () => {
    const service = new PrivacyConsentsService();
    await expect(service.recordConsent('subject', {
      consent_key: 'share_everything',
      policy_version: 'v1',
      accepted: true,
    })).rejects.toThrow(ForbiddenException);
  });

  it('requires a bounded, safe policy version', async () => {
    const service = new PrivacyConsentsService();
    await expect(service.recordConsent('subject', {
      consent_key: 'privacy_notice',
      policy_version: 'v1; DROP TABLE users',
      accepted: true,
    })).rejects.toThrow(ForbiddenException);
  });

  it('requires an explicit boolean decision', async () => {
    const service = new PrivacyConsentsService();
    await expect(service.recordConsent('subject', {
      consent_key: 'leaderboard_participation',
      policy_version: '2026-12',
      accepted: 'true' as unknown as boolean,
    })).rejects.toThrow(ForbiddenException);
  });
});
