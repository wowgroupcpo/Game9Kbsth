import { CanActivate, ExecutionContext, Injectable, ServiceUnavailableException, UnauthorizedException } from '@nestjs/common';
import type { Request } from 'express';
import type { JWTPayload } from 'jose';

interface SupabaseAuthUser {
  id?: string;
  email?: string;
  email_confirmed_at?: string | null;
  user_metadata?: Record<string, unknown> | null;
}

export interface AuthenticatedRequest extends Request {
  auth?: JWTPayload & { email?: string; email_verified?: boolean; name?: string };
}

@Injectable()
export class OidcAuthGuard implements CanActivate {
  private readonly supabaseUrl = process.env.SUPABASE_URL;
  private readonly publishableKey = process.env.SUPABASE_PUBLISHABLE_KEY;

  canActivate = async (context: ExecutionContext): Promise<boolean> => {
    if (!this.supabaseUrl?.trim() || !this.publishableKey?.trim()) {
      throw new ServiceUnavailableException('Supabase Auth is not configured.');
    }

    const request = context.switchToHttp().getRequest<AuthenticatedRequest>();
    const authorization = request.headers.authorization;
    const match = authorization?.match(/^Bearer\s+(.+)$/i);
    const accessToken = match?.[1]?.trim();
    if (!accessToken) throw new UnauthorizedException('Bearer token required.');

    let authUrl: URL;
    try {
      authUrl = new URL(this.supabaseUrl);
      if (authUrl.protocol !== 'https:' || authUrl.username || authUrl.password ||
          authUrl.search || authUrl.hash || authUrl.pathname !== '/') {
        throw new Error('Invalid Supabase URL');
      }
      authUrl.pathname = '/auth/v1/user';
    } catch {
      throw new ServiceUnavailableException('Supabase Auth configuration is invalid.');
    }

    let response: Response;
    try {
      response = await fetch(authUrl, {
        method: 'GET',
        headers: {
          apikey: this.publishableKey,
          Authorization: 'Bearer ' + accessToken,
          Accept: 'application/json',
        },
        signal: AbortSignal.timeout(5000),
      });
    } catch {
      throw new ServiceUnavailableException('Supabase Auth verification is unavailable.');
    }

    if (response.status === 401 || response.status === 403) {
      throw new UnauthorizedException('Invalid or expired access token.');
    }
    if (!response.ok) {
      throw new ServiceUnavailableException('Supabase Auth verification failed.');
    }

    let user: SupabaseAuthUser;
    try {
      user = await response.json() as SupabaseAuthUser;
    } catch {
      throw new ServiceUnavailableException('Supabase Auth returned an invalid response.');
    }
    if (typeof user.id !== 'string' || !user.id) {
      throw new UnauthorizedException('Authenticated identity is missing.');
    }

    const metadata = user.user_metadata ?? {};
    const displayName = metadata.full_name ?? metadata.name ?? metadata.display_name;
    request.auth = {
      sub: user.id,
      iss: new URL('/auth/v1', this.supabaseUrl).toString().replace(/\/$/, ''),
      aud: 'authenticated',
      email: user.email,
      email_verified: Boolean(user.email_confirmed_at),
      name: typeof displayName === 'string' ? displayName : undefined,
    };
    return true;
  };
}
