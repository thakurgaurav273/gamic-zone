import { describe, expect, it } from 'vitest';
import { guestTokensMatch, hashGuestToken, issueGuestToken, parseGuestTokens } from '../src/lib/guestAccess.js';

describe('guest access tokens', () => {
  it('issues long random tokens and stores only the hash', () => {
    const a = issueGuestToken();
    const b = issueGuestToken();
    expect(a.token).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(a.token).not.toBe(b.token);
    expect(a.hash).toBe(hashGuestToken(a.token));
    expect(a.hash).not.toContain(a.token);
  });

  it('matches only the token that was issued', () => {
    const mine = issueGuestToken();
    const other = issueGuestToken();
    expect(guestTokensMatch(mine.hash, [other.token, mine.token])).toBe(true);
    expect(guestTokensMatch(mine.hash, [other.token])).toBe(false);
  });

  it('never matches a record without a token (legacy rows are staff-only)', () => {
    expect(guestTokensMatch(null, [issueGuestToken().token])).toBe(false);
  });

  it('parses the header, dropping malformed values and capping the count', () => {
    const t = issueGuestToken().token;
    expect(parseGuestTokens(`${t}, nope ,${'x'.repeat(10)}`)).toEqual([t]);
    const many = Array.from({ length: 40 }, () => issueGuestToken().token).join(',');
    expect(parseGuestTokens(many)).toHaveLength(30);
    expect(parseGuestTokens(undefined)).toEqual([]);
    expect(parseGuestTokens([t])).toEqual([t]);
  });
});
