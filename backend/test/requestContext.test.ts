import { describe, it, expect } from 'vitest';
import { chooseTenant, hostnameOf, runWithContext, currentContext } from '../src/lib/requestContext.js';
import { foreignTenantIds } from '../src/lib/tenancy.js';

const A = 'tenant-a';
const B = 'tenant-b';

describe('hostnameOf', () => {
  it('reads Origin URLs and Host values, lower-cased, without port', () => {
    expect(hostnameOf('https://A3.Example.com:8443')).toBe('a3.example.com');
    expect(hostnameOf('localhost:8081')).toBe('localhost');
    expect(hostnameOf('')).toBeNull();
    expect(hostnameOf(undefined)).toBeNull();
  });
});

describe('chooseTenant', () => {
  it('guest on a mapped domain gets that tenant', () => {
    expect(chooseTenant({ memberships: [], domainTenant: { tenantId: B, branchId: 'b1' } }))
      .toEqual({ tenantId: B, branchId: 'b1', source: 'domain' });
  });

  it('guest on an unknown domain falls back to the install default', () => {
    expect(chooseTenant({ memberships: [], defaultScope: { tenantId: A, branchId: null } }))
      .toEqual({ tenantId: A, branchId: null, source: 'default' });
  });

  it('staff with one membership gets it, whatever the domain says', () => {
    const c = chooseTenant({ memberships: [{ tenantId: A }], domainTenant: { tenantId: B, branchId: null } });
    expect(c?.tenantId).toBe(A);
    expect(c?.source).toBe('membership');
  });

  it('X-Tenant only selects among the user\'s own memberships', () => {
    const memberships = [{ tenantId: A }, { tenantId: B }];
    expect(chooseTenant({ memberships, requestedTenantId: B })?.tenantId).toBe(B);
    expect(chooseTenant({ memberships: [{ tenantId: A }], requestedTenantId: B })?.tenantId).toBe(A);
  });

  it('staff in several tenants with nothing selecting one gets no context (never a guess)', () => {
    expect(chooseTenant({ memberships: [{ tenantId: A }, { tenantId: B }], defaultScope: { tenantId: A, branchId: null } }))
      .toBeNull();
  });

  it('the domain selects among several memberships', () => {
    expect(chooseTenant({ memberships: [{ tenantId: A }, { tenantId: B }], domainTenant: { tenantId: B, branchId: 'x' } }))
      .toEqual({ tenantId: B, branchId: 'x', source: 'membership' });
  });
});

describe('request context storage', () => {
  it('is visible inside the run and gone outside it', async () => {
    await runWithContext({ tenantId: A, branchId: null, source: 'default' }, async () => {
      await Promise.resolve();
      expect(currentContext()?.tenantId).toBe(A);
    });
    expect(currentContext()).toBeUndefined();
  });
});

describe('foreignTenantIds (log-only check)', () => {
  it('reports rows of other tenants, ignores rows without tenantId', () => {
    expect(foreignTenantIds([{ tenantId: A }, { tenantId: B }, { id: 1 }], A)).toEqual([B]);
    expect(foreignTenantIds({ tenantId: A }, A)).toEqual([]);
    expect(foreignTenantIds(null, A)).toEqual([]);
  });
});
