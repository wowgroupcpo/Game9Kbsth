import { jest } from '@jest/globals';
import { ConflictException, ForbiddenException } from '@nestjs/common';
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

  it('rejects a syntactically valid policy version that is not active', async () => {
    process.env.DATABASE_URL = 'postgres://test:test@localhost/test';
    process.env.DATABASE_SSL_CA = 'MIIB-test-certificate-body';
    const service = new PrivacyConsentsService();
    const pool = (service as any).pool();
    const client = {
      query: jest.fn<(...args: any[]) => Promise<any>>()
        .mockResolvedValueOnce({ rows: [] }) // BEGIN
        .mockResolvedValueOnce({ rows: [{ user_id: '00000000-0000-4000-8000-000000000001' }] })
        .mockResolvedValueOnce({ rows: [] }) // No active policy version.
        .mockResolvedValue({ rows: [] }),
      release: jest.fn(),
    };
    pool.connect = jest.fn<() => Promise<any>>().mockResolvedValue(client);
    pool.end = jest.fn<() => Promise<void>>().mockResolvedValue(undefined);

    await expect(service.recordConsent('active-subject', {
      consent_key: 'privacy_notice',
      policy_version: 'v999',
      accepted: true,
    })).rejects.toThrow(ConflictException);
    expect(client.query).toHaveBeenCalledWith('ROLLBACK');
    expect(client.release).toHaveBeenCalled();
    await service.onModuleDestroy();
  });
});
