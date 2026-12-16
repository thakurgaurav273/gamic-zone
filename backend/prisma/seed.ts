/**
 * Seed script — idempotent, safe to run on every container start.
 *   - Admin user (ADMIN_USERNAME / ADMIN_PASSWORD, defaults admin / admin123)
 *   - Demo tenant (SEED_TENANT_SLUG / SEED_TENANT_NAME) with a "main" branch and a membership per user
 *   - Sample activities + units, menu categories + items, inventory categories
 *     (only inserted when the respective table is empty)
 */
import bcrypt from 'bcryptjs';
// The app's client: rows created below get the demo tenant/branch stamped (src/lib/tenancy.ts).
import { prisma, basePrisma } from '../src/config/database.js';
import { resolveDefaultScope } from '../src/lib/tenancy.js';

/** Users created by this run of the seed (they join the seed venue). */
const seededUserIds: string[] = [];
/** Accounts older than per-venue teams (invites) were never given a venue explicitly. */
const TEAMS_RELEASED_AT = new Date('2026-12-12T09:00:00Z');

async function seedUsers() {
  const username = process.env.ADMIN_USERNAME || 'admin';
  const password = process.env.ADMIN_PASSWORD || 'admin123';
  const email = process.env.ADMIN_EMAIL?.trim() || null; // optional; login is by username

  // The first admin is created once. Later changes to ADMIN_USERNAME / ADMIN_PASSWORD don't create a
  // second admin or reset the password (change those in the admin panel), so a restart can never fail here.
  const anyAdmin = await prisma.user.findFirst({ where: { role: 'admin' }, select: { username: true } });
  if (anyAdmin) {
    if (anyAdmin.username !== username) {
      console.log(`👤 Admin already set up as "${anyAdmin.username}"; ADMIN_USERNAME="${username}" ignored`);
    } else {
      console.log(`👤 Admin user "${username}" already exists`);
    }
  } else {
    const emailTaken = email ? await prisma.user.findUnique({ where: { email }, select: { id: true } }) : null;
    const admin = await prisma.user.create({
      data: {
        username,
        password: await bcrypt.hash(password, 10),
        name: 'Administrator',
        role: 'admin',
        email: emailTaken ? null : email,
        emailVerifiedAt: new Date(), // set by whoever runs the server, nothing to confirm
      },
    });
    seededUserIds.push(admin.id);
    console.log(`👤 Created admin user "${username}"`);
  }

  // Demo staff/kitchen logins only come with the sample data, never on a real install.
  if (process.env.SEED_SAMPLE_DATA !== 'false') {
    const now = new Date();
    const created = await prisma.user.createMany({
      data: [
        { username: 'staff', password: await bcrypt.hash('staff123', 10), name: 'Front Desk', role: 'staff', emailVerifiedAt: now },
        { username: 'chef', password: await bcrypt.hash('chef123', 10), name: 'Kitchen', role: 'chef', emailVerifiedAt: now },
      ],
      skipDuplicates: true,
    });
    if (created.count > 0) {
      const demo = await prisma.user.findMany({ where: { username: { in: ['staff', 'chef'] }, createdAt: { gte: now } }, select: { id: true } });
      seededUserIds.push(...demo.map((u) => u.id));
      console.log(`👤 Created ${created.count} demo login(s) (staff, chef). Change their passwords before going live.`);
    }
  }
}

async function seedTenant() {
  const slug = process.env.SEED_TENANT_SLUG || 'a3-house';
  const name = process.env.SEED_TENANT_NAME || 'A3 House of Friends';

  const tenant = await prisma.tenant.upsert({ where: { slug }, update: {}, create: { slug, name } });
  await prisma.branch.upsert({
    where: { tenantId_slug: { tenantId: tenant.id, slug: 'main' } },
    update: {},
    create: { tenantId: tenant.id, slug: 'main', name: 'Main' },
  });

  // Logins this seed just made, and accounts from before venues had their own teams, join this venue.
  // Nobody else does: someone removed from a venue's team must not come back on the next restart.
  const users = await prisma.user.findMany({
    where: {
      memberships: { none: {} },
      OR: [{ id: { in: seededUserIds } }, { createdAt: { lt: TEAMS_RELEASED_AT } }],
    },
    select: { id: true, role: true },
  });
  if (users.length) {
    await prisma.membership.createMany({
      data: users.map((u) => ({ userId: u.id, tenantId: tenant.id, role: u.role })),
      skipDuplicates: true,
    });
  }
  console.log(`🏢 Tenant "${slug}" ready (${users.length} new membership(s))`);
  await resolveDefaultScope(basePrisma, { force: true });
}

async function seedActivities() {
  if ((await prisma.activity.count()) > 0) {
    console.log('🎮 Activities already present, skipping');
    return;
  }

  const activities = [
    {
      type: 'playstation',
      name: 'PlayStation 5',
      description: 'PS5 consoles with the latest titles, 2 controllers per station',
      pricingType: 'per-hour',
      baseRate: 150,
      minimumDuration: 30,
      peakMultiplier: 1.2,
      bufferTime: 5,
      units: ['PS5-1', 'PS5-2', 'PS5-3', 'PS5-4'],
    },
    {
      type: 'snooker',
      name: 'Snooker',
      description: 'Full-size snooker tables',
      pricingType: 'per-hour',
      baseRate: 300,
      minimumDuration: 30,
      peakMultiplier: 1.25,
      bufferTime: 10,
      units: ['Table 1', 'Table 2'],
    },
    {
      type: 'racing',
      name: 'Racing Simulator',
      description: 'Cockpit racing rigs with wheel and pedals',
      pricingType: 'fixed-duration',
      baseRate: 100,
      duration: 15,
      minimumDuration: 15,
      bufferTime: 5,
      units: ['Rig 1', 'Rig 2'],
    },
  ];

  for (const { units, ...activity } of activities) {
    await prisma.activity.create({
      data: { ...activity, units: { create: units.map((name) => ({ name })) } },
    });
  }
  console.log(`🎮 Created ${activities.length} activities with units`);
}

async function seedMenu() {
  if ((await prisma.menuItem.count()) > 0) {
    console.log('🍜 Menu already present, skipping');
    return;
  }

  await prisma.menuCategory.createMany({
    data: [
      { name: 'Chinese', slug: 'chinese', order: 1 },
      { name: 'Sandwiches', slug: 'sandwiches', order: 2 },
      { name: 'Pasta', slug: 'pasta', order: 3 },
      { name: 'Beverages', slug: 'beverages', order: 4 },
    ],
    skipDuplicates: true,
  });

  await prisma.menuItem.createMany({
    data: [
      { name: 'Veg Hakka Noodles', category: 'chinese', price: 160, description: 'Wok-tossed noodles with vegetables' },
      { name: 'Chilli Paneer', category: 'chinese', price: 220 },
      { name: 'Veg Manchurian', category: 'chinese', price: 180 },
      { name: 'Grilled Cheese Sandwich', category: 'sandwiches', price: 140 },
      { name: 'Club Sandwich', category: 'sandwiches', price: 190 },
      { name: 'Penne Arrabbiata', category: 'pasta', price: 230 },
      { name: 'White Sauce Pasta', category: 'pasta', price: 240 },
      { name: 'Cold Coffee', category: 'beverages', price: 120 },
      { name: 'Fresh Lime Soda', category: 'beverages', price: 80 },
      { name: 'Masala Chai', category: 'beverages', price: 40 },
    ],
  });
  console.log('🍜 Created menu categories and items');
}

async function seedInventory() {
  if ((await prisma.inventoryCategory.count()) > 0) {
    console.log('📦 Inventory categories already present, skipping');
    return;
  }

  const gaming = await prisma.inventoryCategory.create({
    data: { name: 'Gaming Equipment', type: 'gaming-equipment', description: 'Consoles, controllers, wheels' },
  });
  const consumables = await prisma.inventoryCategory.create({
    data: { name: 'Kitchen Consumables', type: 'food-beverages' },
  });
  await prisma.inventoryCategory.create({ data: { name: 'Furniture', type: 'furniture' } });

  await prisma.inventoryItem.createMany({
    data: [
      { name: 'DualSense Controller', sku: 'DUA-0001', categoryId: gaming.id, type: 'equipment', brand: 'Sony', stockTracking: 'quantity', currentStock: 10, minStockLevel: 4 },
      { name: 'Snooker Cue', sku: 'CUE-0001', categoryId: gaming.id, type: 'equipment', stockTracking: 'quantity', currentStock: 8, minStockLevel: 4 },
      { name: 'Coffee Beans (1kg)', sku: 'COF-0001', categoryId: consumables.id, type: 'consumable', unit: 'kg', stockTracking: 'quantity', currentStock: 2, minStockLevel: 3 },
    ],
  });
  console.log('📦 Created inventory categories and items');
}

/**
 * Test-only second tenant for the cross-tenant isolation suite (e2e/tests/isolation.api.spec.ts).
 * Enabled with SEED_ISOLATION_FIXTURE=true (CI only). Every row passes tenantId explicitly.
 * Requires DEFAULT_TENANT_SLUG, otherwise the app can't pick a default among two tenants.
 */
async function seedIsolationFixture() {
  if (process.env.SEED_ISOLATION_FIXTURE !== 'true') return;
  const slug = 'e2e-other';
  const tenant = await prisma.tenant.upsert({
    where: { slug }, update: {}, create: { slug, name: 'E2E Other Venue', status: 'active' },
  });
  const branch = await prisma.branch.upsert({
    where: { tenantId_slug: { tenantId: tenant.id, slug: 'main' } },
    update: {},
    create: { tenantId: tenant.id, slug: 'main', name: 'Other Main' },
  });
  await prisma.tenantDomain.upsert({
    where: { hostname: 'other.e2e.test' },
    update: {},
    create: { tenantId: tenant.id, branchId: branch.id, hostname: 'other.e2e.test', verifiedAt: new Date() },
  });

  const username = 'other-staff';
  let user = await prisma.user.findUnique({ where: { username } });
  if (!user) {
    user = await prisma.user.create({
      data: {
        username, password: await bcrypt.hash('other123', 10), name: 'Other Front Desk', role: 'staff',
        emailVerifiedAt: new Date(), // unverified accounts cannot sign in
      },
    });
  } else if (!user.emailVerifiedAt) {
    user = await prisma.user.update({ where: { id: user.id }, data: { emailVerifiedAt: new Date() } });
  }
  await prisma.membership.upsert({
    where: { userId_tenantId: { userId: user.id, tenantId: tenant.id } },
    update: {},
    create: { userId: user.id, tenantId: tenant.id, role: 'staff' },
  });

  if ((await prisma.activity.count({ where: { tenantId: tenant.id } })) > 0) return;
  const t = { tenantId: tenant.id };
  const tb = { tenantId: tenant.id, branchId: branch.id };
  const activity = await prisma.activity.create({
    data: {
      ...tb, type: 'other-arcade', name: 'Other Arcade', pricingType: 'per-hour', baseRate: 999, minimumDuration: 30,
      units: { create: [{ ...t, name: 'OA-1' }, { ...t, name: 'OA-2', status: 'occupied' }] },
    },
    include: { units: true },
  });
  const busy = activity.units.find((u) => u.name === 'OA-2')!;
  await prisma.session.create({
    data: {
      ...tb, activityId: activity.id, activityType: activity.type, unitId: busy.id,
      customerName: 'Other Guest', customerPhone: '9000000002',
      endTime: new Date(Date.now() + 24 * 3600_000), duration: 1440, baseAmount: 999, amount: 999,
      status: 'active', paymentStatus: 'offline', qrContext: { branchId: 'e2e-other' },
    },
  });
  await prisma.menuCategory.create({ data: { ...t, name: 'Other Snacks', slug: 'other-snacks' } });
  const item = await prisma.menuItem.create({ data: { ...t, name: 'Other Fries', category: 'other-snacks', price: 777 } });
  await prisma.foodOrder.create({
    data: {
      ...tb, totalAmount: 777, customerName: 'Other Diner', customerPhone: '9000000002', paymentStatus: 'offline',
      items: { create: [{ ...t, menuItemId: item.id, quantity: 1, price: 777 }] },
    },
  });
  console.log('🧪 Isolation fixture tenant "e2e-other" ready');
}

async function main() {
  await seedUsers();
  await seedTenant();
  if (process.env.SEED_SAMPLE_DATA !== 'false') {
    await seedActivities();
    await seedMenu();
    await seedInventory();
  }
  await seedIsolationFixture();
}

main()
  .then(() => console.log('✅ Seed complete'))
  .catch((err) => {
    console.error('❌ Seed failed:', err);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
