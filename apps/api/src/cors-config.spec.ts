import { resolveWebOrigin } from './cors-config.js';

describe('resolveWebOrigin', () => {
  it('defaults to localhost outside production', () => {
    expect(resolveWebOrigin('development', undefined)).toBe('http://localhost:3000');
  });

  it('requires WEB_ORIGIN in production', () => {
    expect(() => resolveWebOrigin('production', undefined)).toThrow(/must be configured/);
    expect(() => resolveWebOrigin('production', '  ')).toThrow(/must be configured/);
  });

  it('accepts HTTPS origins', () => {
    expect(resolveWebOrigin('production', 'https://game9k.example')).toBe('https://game9k.example');
  });

  it('accepts local HTTP for development', () => {
    expect(resolveWebOrigin('development', 'http://localhost:3000')).toBe('http://localhost:3000');
  });

  it('rejects remote HTTP and malformed URLs', () => {
    expect(() => resolveWebOrigin('production', 'http://game9k.example')).toThrow(/HTTPS/);
    expect(() => resolveWebOrigin('development', 'not-a-url')).toThrow(/absolute URL/);
  });

  it('rejects origins with paths, credentials, query, or fragment', () => {
    for (const value of [
      'https://game9k.example/path',
      'https://user:pass@game9k.example',
      'https://game9k.example?x=1',
      'https://game9k.example#fragment',
    ]) {
      expect(() => resolveWebOrigin('production', value)).toThrow(/only an origin/);
    }
  });
});
