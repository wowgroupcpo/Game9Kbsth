import { jest } from '@jest/globals';
import { ForbiddenException, NotFoundException } from '@nestjs/common';
import { GuardianLinksService } from './guardian-links.service.js';

describe('GuardianLinksService', () => {
  const originalUrl = process.env.DATABASE_URL;
  const originalCa = process.env.DATABASE_SSL_CA;

  afterEach(() => {
    if (originalUrl === undefined) delete process.env.DATABASE_URL;
    else process.env.DATABASE_URL = originalUrl;
    if (originalCa === undefined) delete process.env.DATABASE_SSL_CA;
    else process.env.DATABASE_SSL_CA = originalCa;
  });

  it('requires an active account before creating an invitation', async () => {
    process.env.DATABASE_URL = 'postgres://test:test@localhost/test';
    process.env.DATABASE_SSL_CA = 'MIIB-test-certificate-body';
    const service = new GuardianLinksService();
    const pool = (service as any).pool();
    const client = {
      query: jest.fn<(...args: any[]) => Promise<any>>()
        .mockResolvedValueOnce({ rows: [], rowCount: 0 })
        .mockResolvedValue({ rows: [] }),
      release: jest.fn(),
    };
    pool.connect = jest.fn<() => Promise<any>>().mockResolvedValue(client);

    await expect(service.createInvitation('inactive-subject', 'parent')).rejects.toThrow(ForbiddenException);
    expect(client.query).toHaveBeenCalledWith('BEGIN');
    expect(client.query).toHaveBeenCalledWith('ROLLBACK');
    expect(client.release).toHaveBeenCalled();
    pool.end = jest.fn<() => Promise<void>>().mockResolvedValue(undefined);
    await service.onModuleDestroy();
  });

  it('rejects malformed or expired invitation codes without querying the database', async () => {
    process.env.DATABASE_URL = 'postgres://test:test@localhost/test';
    process.env.DATABASE_SSL_CA = 'MIIB-test-certificate-body';
    const service = new GuardianLinksService();
    await expect(service.acceptInvitation('guardian-subject', 'not-a-valid-code')).rejects.toThrow(NotFoundException);
    const pool = (service as any).pool();
    pool.end = jest.fn<() => Promise<void>>().mockResolvedValue(undefined);
    await service.onModuleDestroy();
  });

  it('rejects unsupported relationship types', async () => {
    const service = new GuardianLinksService();
    await expect(service.createInvitation('subject', 'friend')).rejects.toThrow('Unsupported guardian relationship type.');
  });
});
