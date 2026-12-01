import { jest } from '@jest/globals';
import { UnauthorizedException, ServiceUnavailableException } from '@nestjs/common';
import { UserProvisioningService } from './user-provisioning.service.js';

describe('UserProvisioningService', () => {
  it('requires database configuration', async () => {
    const original = process.env.DATABASE_URL;
    delete process.env.DATABASE_URL;
    const service = new UserProvisioningService();
    await expect(service.provisionOrSync('sub')).rejects.toThrow(ServiceUnavailableException);
    if (original !== undefined) process.env.DATABASE_URL = original;
  });

  it('rejects non-active accounts without synchronizing their profile metadata', async () => {
    const service = new UserProvisioningService();
    const original = process.env.DATABASE_URL;
    process.env.DATABASE_URL = 'postgres://test:test@localhost/test';
    const pool = (service as any).getPool();
    const query = jest.fn<(...args: any[]) => Promise<any>>().mockResolvedValue({
      rows: [{ user_id: 'id', identity_subject: 'sub', display_name: 'Name', status: 'suspended', email_hash: null }],
    });
    pool.query = query;

    await expect(service.provisionOrSync('sub', 'new@example.com', 'New Name')).rejects.toThrow(UnauthorizedException);
    expect(query).toHaveBeenCalledWith(
      expect.stringContaining("CASE WHEN users.status = 'active' THEN EXCLUDED.display_name ELSE users.display_name END"),
      ['sub', 'new@example.com', 'New Name'],
    );
    expect(query).toHaveBeenCalledWith(
      expect.stringContaining("CASE WHEN users.status = 'active' AND $2 IS NOT NULL THEN EXCLUDED.email_hash ELSE users.email_hash END"),
      expect.any(Array),
    );

    pool.end = jest.fn<(...args: any[]) => Promise<void>>();
    await service.onModuleDestroy();
    if (original !== undefined) process.env.DATABASE_URL = original; else delete process.env.DATABASE_URL;
  });
});
