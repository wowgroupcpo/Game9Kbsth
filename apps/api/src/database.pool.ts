import { ServiceUnavailableException } from '@nestjs/common';
import { Pool } from 'pg';

let sharedPool: Pool | undefined;

export function getDatabasePool(
  missingUrlMessage = 'Database connection is not configured.',
): Pool {
  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) throw new ServiceUnavailableException(missingUrlMessage);

  const configuredCa = process.env.DATABASE_SSL_CA?.trim();
  if (!configuredCa) {
    throw new ServiceUnavailableException(
      'Database TLS CA certificate is not configured.',
    );
  }
  // Vercel env values may contain only the base64 certificate body. Node TLS
  // expects PEM framing; preserve complete PEM bundles and frame body-only CA.
  const ca = configuredCa.includes('-----BEGIN CERTIFICATE-----')
    ? configuredCa
    : `-----BEGIN CERTIFICATE-----\n${configuredCa}\n-----END CERTIFICATE-----`;

  // Remove libpq SSL query options so node-postgres uses the explicit trusted CA.
  const databaseUrl = new URL(connectionString);
  databaseUrl.searchParams.delete('sslmode');
  databaseUrl.searchParams.delete('sslrootcert');

  sharedPool ??= new Pool({
    connectionString: databaseUrl.toString(),
    max: 1,
    idleTimeoutMillis: 5_000,
    connectionTimeoutMillis: 5_000,
    keepAlive: true,
    ssl: { ca, rejectUnauthorized: true },
  });

  return sharedPool;
}

export async function closeDatabasePool(): Promise<void> {
  const pool = sharedPool;
  sharedPool = undefined;
  await pool?.end();
}
