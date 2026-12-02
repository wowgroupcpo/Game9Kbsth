import { describe, expect, it } from '@jest/globals';
import { isAllowedGameOrigin, parseAllowedGameOrigins } from './game-origin-policy.js';

describe('GAME9K game origin policy', () => {
  it('fails closed when no game origin configuration is present', () => {
    const allowed = parseAllowedGameOrigins(undefined);
    expect(allowed.size).toBe(0);
    expect(isAllowedGameOrigin('https://games.game9k.com', allowed)).toBe(false);
  });

  it('accepts the configured exact production game origin', () => {
    const allowed = parseAllowedGameOrigins('https://games.game9k.com');
    expect(isAllowedGameOrigin('https://games.game9k.com', allowed)).toBe(true);
    expect(isAllowedGameOrigin('https://sub.games.game9k.com', allowed)).toBe(false);
  });

  it('supports an explicit comma-separated list of exact origins', () => {
    const allowed = parseAllowedGameOrigins('https://games.game9k.com, https://partner-games.example');
    expect([...allowed]).toEqual(['https://games.game9k.com', 'https://partner-games.example']);
  });

  it.each([
    'https://*.game9k.com',
    'http://games.game9k.com',
    'https://games.game9k.com/',
    'https://games.game9k.com/path',
    'https://user:pass@games.game9k.com',
    'https://games.game9k.com?next=https://attacker.example',
    'https://games.game9k.com#fragment',
    'https://games.game9k.com,,https://partner-games.example',
  ])('rejects non-exact or unsafe origin configuration: %s', (value) => {
    expect(() => parseAllowedGameOrigins(value)).toThrow();
  });

  it('does not normalize or accept origin header variations', () => {
    const allowed = parseAllowedGameOrigins('https://games.game9k.com');
    expect(isAllowedGameOrigin('HTTPS://GAMES.GAME9K.COM', allowed)).toBe(false);
    expect(isAllowedGameOrigin('https://games.game9k.com:443', allowed)).toBe(false);
    expect(isAllowedGameOrigin(undefined, allowed)).toBe(false);
  });
});
