import { afterEach, describe, it, expect } from 'vitest';
import { normalizeEmail, passwordProblem, signupOpen, slugify } from '../src/controllers/authController.js';
import { hashToken, newRawToken, TOKEN_TTL_MS } from '../src/lib/authTokens.js';

const env = { ...process.env };
afterEach(() => {
  process.env = { ...env };
});

describe('account input', () => {
  it('normalizes emails and rejects junk', () => {
    expect(normalizeEmail('  Owner@Venue.IN ')).toBe('owner@venue.in');
    for (const bad of ['', 'owner', 'a@b', 'a b@c.in', 42, null]) expect(normalizeEmail(bad), String(bad)).toBeNull();
  });

  it('asks for a sensible password', () => {
    expect(passwordProblem('short')).toMatch(/8 characters/);
    expect(passwordProblem(' padded-password')).toMatch(/space/);
    expect(passwordProblem('x'.repeat(129))).toMatch(/128/);
    expect(passwordProblem('good-enough-1')).toBeNull();
  });

  it('turns venue names into slugs for the player link', () => {
    expect(slugify('A3 House of Friends')).toBe('a3-house-of-friends');
    expect(slugify('  Café Pixel!! ')).toBe('cafe-pixel');
    expect(slugify('***')).toBe('venue');
  });
});

describe('sign-up switch', () => {
  it('is open only while venues are isolated', () => {
    delete process.env.VENUE_SIGNUP;
    delete process.env.TENANCY_MODE;
    expect(signupOpen()).toBe(true);
    process.env.TENANCY_MODE = 'log';
    expect(signupOpen()).toBe(false);
    process.env.TENANCY_MODE = 'enforce';
    process.env.VENUE_SIGNUP = 'closed';
    expect(signupOpen()).toBe(false);
  });
});

describe('one-time links', () => {
  it('are long, random and stored only as a hash', () => {
    const a = newRawToken();
    const b = newRawToken();
    expect(a).not.toBe(b);
    expect(a.length).toBeGreaterThanOrEqual(40);
    expect(hashToken(a)).toMatch(/^[0-9a-f]{64}$/);
    expect(hashToken(a)).toBe(hashToken(a));
  });

  it('expire sooner for password resets than for invites', () => {
    expect(TOKEN_TTL_MS.reset_password).toBeLessThan(TOKEN_TTL_MS.verify_email);
    expect(TOKEN_TTL_MS.verify_email).toBeLessThan(TOKEN_TTL_MS.invite);
  });
});
