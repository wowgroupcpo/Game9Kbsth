import { jest } from '@jest/globals';
import { ServiceUnavailableException, UnauthorizedException } from '@nestjs/common';
import { OidcAuthGuard } from './oidc-auth.guard.js';

describe('Supabase Auth bearer verification', () => {
  const original = {
    url: process.env.SUPABASE_URL,
    key: process.env.SUPABASE_PUBLISHABLE_KEY,
  };

  afterEach(() => {
    if (original.url === undefined) delete process.env.SUPABASE_URL;
    else process.env.SUPABASE_URL = original.url;
    if (original.key === undefined) delete process.env.SUPABASE_PUBLISHABLE_KEY;
    else process.env.SUPABASE_PUBLISHABLE_KEY = original.key;
    jest.restoreAllMocks();
  });

  function context(authorization?: string): any {
    const request = { headers: authorization ? { authorization } : {} };
    return {
      switchToHttp: () => ({
        getRequest: () => request,
      }),
    };
  }

  function configure() {
    process.env.SUPABASE_URL = 'https://project-ref.supabase.co';
    process.env.SUPABASE_PUBLISHABLE_KEY = 'sb_publishable_test';
  }

  it('fails closed when Supabase Auth configuration is missing', async () => {
    delete process.env.SUPABASE_URL;
    process.env.SUPABASE_PUBLISHABLE_KEY = 'sb_publishable_test';
    const guard = new OidcAuthGuard();
    await expect(guard.canActivate(context('Bearer token'))).rejects.toThrow(ServiceUnavailableException);
  });

  it('requires a non-empty bearer token', async () => {
    configure();
    const guard = new OidcAuthGuard();
    await expect(guard.canActivate(context())).rejects.toThrow(/Bearer token required/);
    await expect(guard.canActivate(context('Bearer   '))).rejects.toThrow(/Bearer token required/);
  });

  it('rejects non-HTTPS or non-origin Supabase URLs', async () => {
    process.env.SUPABASE_URL = 'http://project-ref.supabase.co';
    process.env.SUPABASE_PUBLISHABLE_KEY = 'sb_publishable_test';
    const guard = new OidcAuthGuard();
    await expect(guard.canActivate(context('Bearer token'))).rejects.toThrow(ServiceUnavailableException);
  });

  it('verifies the access token with Supabase Auth and maps only identity claims', async () => {
    configure();
    const fetchSpy = jest.spyOn(global, 'fetch').mockResolvedValue(
      new Response(JSON.stringify({
        id: '4a7f3c8d-7f3a-4c8d-9f3a-7f3a4c8d9f3a',
        email: 'player@example.com',
        email_confirmed_at: '2026-01-01T00:00:00Z',
        user_metadata: { full_name: 'Player One', role: 'platform_admin' },
      }), { status: 200, headers: { 'content-type': 'application/json' } }),
    );
    const ctx = context('Bearer valid-access-token');
    const guard = new OidcAuthGuard();

    await expect(guard.canActivate(ctx)).resolves.toBe(true);
    expect(fetchSpy).toHaveBeenCalledWith(
      new URL('https://project-ref.supabase.co/auth/v1/user'),
      expect.objectContaining({
        method: 'GET',
        headers: expect.objectContaining({
          apikey: 'sb_publishable_test',
          Authorization: 'Bearer valid-access-token',
        }),
      }),
    );
    const auth = ctx.switchToHttp().getRequest().auth;
    expect(auth).toMatchObject({
      sub: '4a7f3c8d-7f3a-4c8d-9f3a-7f3a4c8d9f3a',
      iss: 'https://project-ref.supabase.co/auth/v1',
      aud: 'authenticated',
      email: 'player@example.com',
      email_verified: true,
      name: 'Player One',
    });
    expect(auth).not.toHaveProperty('role');
  });

  it('rejects tokens that Supabase Auth does not recognize', async () => {
    configure();
    jest.spyOn(global, 'fetch').mockResolvedValue(new Response('{}', { status: 401 }));
    const guard = new OidcAuthGuard();
    await expect(guard.canActivate(context('Bearer invalid-token'))).rejects.toThrow(UnauthorizedException);
  });

  it('fails closed when Supabase Auth is unavailable', async () => {
    configure();
    jest.spyOn(global, 'fetch').mockRejectedValue(new Error('network unavailable'));
    const guard = new OidcAuthGuard();
    await expect(guard.canActivate(context('Bearer valid-token'))).rejects.toThrow(ServiceUnavailableException);
  });
});
