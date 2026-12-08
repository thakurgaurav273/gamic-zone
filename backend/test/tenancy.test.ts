import { describe, it, expect } from 'vitest';
import { stampData } from '../src/lib/tenancy.js';

const scope = { tenantId: 't-1', branchId: 'b-1' };

describe('stampData (default tenant stamping)', () => {
  it('adds tenantId and branchId to an unchecked create of a branch-scoped model', () => {
    const out = stampData('Session', { activityId: 'a', unitId: 'u', customerName: 'x' }, scope);
    expect(out.tenantId).toBe('t-1');
    expect(out.branchId).toBe('b-1');
    expect(out.tenant).toBeUndefined();
  });

  it('only adds tenantId to tenant-wide models', () => {
    const out = stampData('MenuItem', { name: 'Chai', price: 40 }, scope);
    expect(out.tenantId).toBe('t-1');
    expect(out.branchId).toBeUndefined();
  });

  it('uses relation connects when the caller used relation fields (checked input)', () => {
    const out = stampData('Session', { activity: { connect: { id: 'a' } }, customerName: 'x' }, scope);
    expect(out.tenantId).toBeUndefined();
    expect(out.tenant).toEqual({ connect: { id: 't-1' } });
    expect(out.branch).toEqual({ connect: { id: 'b-1' } });
  });

  it('stamps nested creates (activity units, order items)', () => {
    const activity = stampData('Activity', { name: 'PS5', units: { create: [{ name: 'PS5-1' }] } }, scope);
    // Nested child creates don't switch Prisma to checked input, so the parent keeps the scalar form.
    expect(activity.tenantId).toBe('t-1');
    expect(activity.tenant).toBeUndefined();
    expect(activity.units.create[0].tenantId).toBe('t-1');
    expect(activity.units.create[0].branchId).toBeUndefined();

    const order = stampData('FoodOrder', { totalAmount: 1, items: { create: [{ menuItemId: 'm', quantity: 1 }] } }, scope);
    expect(order.items.create[0].tenantId).toBe('t-1');
  });

  it('stamps every row of createMany data', () => {
    const rows = stampData('MenuCategory', [{ name: 'A', slug: 'a' }, { name: 'B', slug: 'b' }], scope);
    expect(rows.map((r: any) => r.tenantId)).toEqual(['t-1', 't-1']);
  });

  it('never overwrites a value the caller set', () => {
    const out = stampData('Reservation', { tenantId: 'other', branchId: 'other-b' }, scope);
    expect(out.tenantId).toBe('other');
    expect(out.branchId).toBe('other-b');
  });

  it('leaves platform models alone', () => {
    const out = stampData('User', { username: 'u' }, scope);
    expect(out).toEqual({ username: 'u' });
  });

  it('skips branchId when the tenant has no branch', () => {
    const out = stampData('Session', { activityId: 'a' }, { tenantId: 't-1', branchId: null });
    expect(out.tenantId).toBe('t-1');
    expect(out.branchId).toBeUndefined();
  });
});
