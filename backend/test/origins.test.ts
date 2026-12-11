import { describe, expect, it } from 'vitest';
import { originAllowed, parseOrigins } from '../src/lib/origins.js';

describe('allowed origins', () => {
  const rules = parseOrigins('https://app.rentrik.in, https://*.rentrik.in,http://localhost:8081/');

  it('allows exact origins and subdomains of a wildcard', () => {
    expect(originAllowed('https://app.rentrik.in', rules)).toBe(true);
    expect(originAllowed('https://a3.rentrik.in', rules)).toBe(true);
    expect(originAllowed('http://localhost:8081', rules)).toBe(true);
  });

  it('rejects other hosts, look-alikes and the wrong scheme', () => {
    expect(originAllowed('https://evil.com', rules)).toBe(false);
    expect(originAllowed('https://rentrik.in.evil.com', rules)).toBe(false);
    expect(originAllowed('https://notrentrik.in', rules)).toBe(false);
    expect(originAllowed('http://app.rentrik.in', rules)).toBe(false);
  });

  it('lets requests without an Origin through (webhooks, server calls)', () => {
    expect(originAllowed(undefined, rules)).toBe(true);
  });

  it('falls back to the default when unset', () => {
    expect(originAllowed('http://localhost:5173', parseOrigins(undefined))).toBe(true);
  });
});
