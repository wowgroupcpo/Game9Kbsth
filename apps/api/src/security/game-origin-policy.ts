/**
 * Exact HTTPS origin policy for externally hosted GAME9K game builds.
 *
 * This helper is intentionally isolated until launch/session credential decisions
 * are approved. It does not issue tickets, authenticate sessions, or enable runtime.
 */
export function parseAllowedGameOrigins(value: string | undefined): ReadonlySet<string> {
  if (value === undefined || value.trim() === '') return new Set<string>();

  const entries = value.split(',').map((entry) => entry.trim());
  if (entries.some((entry) => entry.length === 0)) {
    throw new Error('GAME9K_ALLOWED_GAME_ORIGINS contains an empty origin.');
  }

  const origins = entries.map((entry) => {
    let parsed: URL;
    try {
      parsed = new URL(entry);
    } catch {
      throw new Error(`Invalid GAME9K game origin: ${entry}`);
    }

    if (
      parsed.protocol !== 'https:' ||
      parsed.hostname.includes('*') ||
      parsed.origin !== entry ||
      parsed.username ||
      parsed.password ||
      parsed.pathname !== '/' ||
      parsed.search ||
      parsed.hash
    ) {
      throw new Error(`GAME9K game origins must be exact HTTPS origins without paths or credentials: ${entry}`);
    }
    return parsed.origin;
  });

  return new Set(origins);
}

/** Compare a request Origin header against the configured exact-origin allowlist. */
export function isAllowedGameOrigin(
  requestOrigin: string | undefined,
  allowedOrigins: ReadonlySet<string>,
): boolean {
  if (!requestOrigin || allowedOrigins.size === 0) return false;
  return allowedOrigins.has(requestOrigin);
}
