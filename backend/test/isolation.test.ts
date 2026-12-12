import { afterEach, describe, it, expect } from 'vitest';
import { restrictToTenant, scopeWhere, tenancyMode, tenancyEnforced, SCOPED_OPS } from '../src/lib/tenancy.js';
import { runWithContext } from '../src/lib/requestContext.js';
import { eventTenantId } from '../src/websocket/server.js';

const T = 'tenant-a';

describe('scopeWhere', () => {
  it('adds the tenant without touching the unique field', () => {
    expect(scopeWhere({ id: 'x' }, T)).toEqual({ id: 'x', AND: [{ tenantId: T }] });
  });

  it('works with no where at all', () => {
    expect(scopeWhere(undefined, T)).toEqual({ AND: [{ tenantId: T }] });
  });

  it('keeps an existing AND, array or single', () => {
    expect(scopeWhere({ AND: [{ a: 1 }] }, T)).toEqual({ AND: [{ a: 1 }, { tenantId: T }] });
    expect(scopeWhere({ AND: { a: 1 } }, T)).toEqual({ AND: [{ a: 1 }, { tenantId: T }] });
  });

  it("can't be widened by the caller: their tenantId must match as well", () => {
    expect(scopeWhere({ tenantId: 'tenant-b' }, T)).toEqual({ tenantId: 'tenant-b', AND: [{ tenantId: T }] });
    expect(scopeWhere({ OR: [{ tenantId: 'tenant-b' }, { id: 'y' }] }, T).AND).toEqual([{ tenantId: T }]);
  });
});

describe('restrictToTenant', () => {
  it('filters reads, updates, deletes, counts and aggregates of tenant models', () => {
    for (const op of ['findUnique', 'findFirst', 'findMany', 'count', 'aggregate', 'groupBy', 'update', 'updateMany', 'delete', 'deleteMany', 'upsert']) {
      expect(SCOPED_OPS.has(op), op).toBe(true);
      const args = restrictToTenant('Session', op, { where: { id: 's' } }, T, 'enforce');
      expect(args.where.AND, op).toEqual([{ tenantId: T }]);
    }
  });

  it('leaves creates alone (they are stamped instead)', () => {
    const args = restrictToTenant('Session', 'create', { data: { a: 1 } }, T, 'enforce');
    expect(args.where).toBeUndefined();
  });

  it('leaves models without a tenant alone (users, tenants, memberships)', () => {
    for (const model of ['User', 'Tenant', 'Membership', 'AuthToken']) {
      expect(restrictToTenant(model, 'findMany', { where: {} }, T, 'enforce').where).toEqual({});
    }
  });

  it('does nothing outside a request, or in log/off mode', () => {
    expect(restrictToTenant('Session', 'findMany', { where: {} }, null, 'enforce').where).toEqual({});
    expect(restrictToTenant('Session', 'findMany', { where: {} }, T, 'log').where).toEqual({});
    expect(restrictToTenant('Session', 'findMany', { where: {} }, T, 'off').where).toEqual({});
  });

  it('covers customers and every booking table', () => {
    for (const model of ['Customer', 'Reservation', 'Session', 'FoodOrder', 'Activity', 'MenuItem', 'InventoryItem', 'PaymentEvent']) {
      expect(restrictToTenant(model, 'findMany', {}, T, 'enforce').where, model).toEqual({ AND: [{ tenantId: T }] });
    }
  });
});

describe('tenancy mode', () => {
  const saved = process.env.TENANCY_MODE;
  afterEach(() => {
    if (saved === undefined) delete process.env.TENANCY_MODE;
    else process.env.TENANCY_MODE = saved;
  });

  it('enforces unless told otherwise', () => {
    delete process.env.TENANCY_MODE;
    expect(tenancyMode()).toBe('enforce');
    expect(tenancyEnforced()).toBe(true);
    process.env.TENANCY_MODE = 'nonsense';
    expect(tenancyMode()).toBe('enforce');
    process.env.TENANCY_MODE = 'log';
    expect(tenancyEnforced()).toBe(false);
  });
});

describe('staff socket events', () => {
  it("go to the request's venue", () => {
    const tid = runWithContext({ tenantId: T, branchId: null, source: 'membership' }, () => eventTenantId());
    expect(tid).toBe(T);
  });

  it('prefer an explicit venue', () => {
    const tid = runWithContext({ tenantId: T, branchId: null, source: 'membership' }, () => eventTenantId('tenant-b'));
    expect(tid).toBe('tenant-b');
  });
});
