import { Router, type Request } from 'express';
import { Prisma } from '@prisma/client';
import multer from 'multer';
import { basePrisma } from '../config/database.js';
import { currentContext } from '../lib/requestContext.js';
import { authenticate, requireAdmin } from '../middleware/auth.js';
import { AppError } from '../middleware/errorHandler.js';
import { isUuid } from '../types/domain.js';
import { LIMITS, ProfileError, cleanVenueProfile, readImageInfo } from '../lib/venueProfile.js';
import { RateError, cleanHappyHours, happyHoursOf } from '../lib/rates.js';
import { forgetVenueRates } from '../lib/bookingPrice.js';

/**
 * Venue info.
 *   GET   /api/venue          the venue this request is for (domain, ?v= link, staff sign-in or the default)
 *   PATCH /api/venue          an admin renames their venue, sets its address or edits the public venue page
 *   GET   /api/venues?q=      public list of venues, for the player app's "where are you playing?" picker
 *
 * Venue page photos (admin writes, public reads):
 *   POST   /api/venue/photos            multipart "photo" (JPEG/PNG/WebP, resized by the app before upload)
 *   PATCH  /api/venue/photos/order      { ids: [...] } new order
 *   PATCH  /api/venue/photos/:id        { caption }
 *   DELETE /api/venue/photos/:id
 *   GET    /api/venue/photos/:id        the image itself, cached for a year (a photo never changes)
 */
const router = Router();

const PROFILE_SELECT = {
  id: true, address: true, timezone: true,
  about: true, phone: true, whatsapp: true, email: true, mapUrl: true, instagram: true,
  hours: true, amenities: true, rules: true, faq: true, happyHours: true,
} as const;

async function mainBranch(tenantId: string) {
  return basePrisma.branch.findFirst({
    where: { tenantId, status: 'active' },
    orderBy: { createdAt: 'asc' },
    select: PROFILE_SELECT,
  });
}

type Branch = NonNullable<Awaited<ReturnType<typeof mainBranch>>>;

/** API path of a photo; the app prefixes its API base URL. */
const photoPath = (id: string) => `/venue/photos/${id}`;

async function photosOf(branchId: string) {
  const rows = await basePrisma.venuePhoto.findMany({
    where: { branchId },
    orderBy: [{ position: 'asc' }, { createdAt: 'asc' }],
    select: { id: true, width: true, height: true, caption: true },
  });
  return rows.map((p) => ({ ...p, url: photoPath(p.id) }));
}

const profileOf = (branch: Branch | null) => ({
  about: branch?.about ?? null,
  phone: branch?.phone ?? null,
  whatsapp: branch?.whatsapp ?? null,
  email: branch?.email ?? null,
  mapUrl: branch?.mapUrl ?? null,
  instagram: branch?.instagram ?? null,
  hours: branch?.hours ?? null,
  amenities: branch?.amenities ?? [],
  rules: branch?.rules ?? [],
  faq: branch?.faq ?? [],
  happyHours: happyHoursOf(branch?.happyHours),
});

/** The signed-in admin's venue and its main branch (all venue page writes go here). */
async function adminVenue() {
  const ctx = currentContext();
  if (!ctx || ctx.source !== 'membership') throw new AppError('Choose a venue first.', 403);
  const branch = await mainBranch(ctx.tenantId);
  if (!branch) throw new AppError('This venue has no active branch yet.', 409);
  return { tenantId: ctx.tenantId, branch };
}

router.get('/', async (_req, res, next) => {
  try {
    const ctx = currentContext();
    const tenant = ctx
      ? await basePrisma.tenant.findUnique({
          where: { id: ctx.tenantId },
          select: { id: true, name: true, slug: true, timezone: true, currency: true, status: true },
        })
      : null;
    if (!tenant || tenant.status === 'suspended') {
      res.status(404).json({ error: 'This venue is not on Joyrack.' });
      return;
    }
    const branch = await mainBranch(tenant.id);
    res.set('Cache-Control', 'private, max-age=60');
    res.json({
      name: tenant.name,
      slug: tenant.slug,
      timezone: branch?.timezone || tenant.timezone,
      currency: tenant.currency,
      address: branch?.address ?? null,
      branchId: branch?.id ?? null,
      ...profileOf(branch),
      photos: branch ? await photosOf(branch.id) : [],
    });
  } catch (error) {
    next(error);
  }
});

router.patch('/', authenticate, requireAdmin, async (req, res, next) => {
  try {
    const ctx = currentContext();
    if (!ctx || ctx.source !== 'membership') throw new AppError('Choose a venue first.', 403);
    const body = (req.body ?? {}) as Record<string, unknown>;
    const name = typeof body.name === 'string' ? body.name.trim().replace(/\s+/g, ' ').slice(0, 80) : undefined;
    const address = typeof body.address === 'string' ? body.address.trim().slice(0, 200) : undefined;
    if (name !== undefined && name.length < 2) throw new AppError('Enter your venue’s name.', 400);
    let profile: Record<string, unknown>;
    try {
      profile = { ...cleanVenueProfile(body) };
      if (Object.prototype.hasOwnProperty.call(body, 'happyHours')) {
        const ids = await basePrisma.activity.findMany({ where: { tenantId: ctx.tenantId }, select: { id: true } });
        profile.happyHours = cleanHappyHours(body.happyHours, new Set(ids.map((a) => a.id)));
      }
    } catch (e) {
      if (e instanceof ProfileError || e instanceof RateError) {
        throw new AppError(e.message, 400, 'invalid_profile', { field: e.field });
      }
      throw e;
    }

    const tenant = name !== undefined
      ? await basePrisma.tenant.update({ where: { id: ctx.tenantId }, data: { name }, select: { name: true, slug: true } })
      : await basePrisma.tenant.findUniqueOrThrow({ where: { id: ctx.tenantId }, select: { name: true, slug: true } });
    let branch = await mainBranch(ctx.tenantId);
    const data: Record<string, unknown> = { ...profile };
    if (address !== undefined) data.address = address || null;
    if (data.hours === null) data.hours = Prisma.DbNull;
    if (branch && Object.keys(data).length > 0) {
      branch = await basePrisma.branch.update({ where: { id: branch.id }, data, select: PROFILE_SELECT });
      forgetVenueRates(ctx.tenantId);
    }
    res.json({
      name: tenant.name,
      slug: tenant.slug,
      address: branch?.address ?? null,
      ...profileOf(branch),
      photos: branch ? await photosOf(branch.id) : [],
    });
  } catch (error) {
    next(error);
  }
});

// ─── Photos ──────────────────────────────────────────────────────────────────

const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: LIMITS.photoBytes, files: 1 } });

const receivePhoto = (req: Request, res: any) =>
  new Promise<void>((resolve, reject) =>
    upload.single('photo')(req, res, (err: unknown) => {
      if (err && (err as { code?: string }).code === 'LIMIT_FILE_SIZE') {
        reject(new AppError('That photo is too large (3 MB at most).', 413));
      } else if (err) reject(err);
      else resolve();
    })
  );

router.post('/photos', authenticate, requireAdmin, async (req, res, next) => {
  try {
    const { tenantId, branch } = await adminVenue();
    await receivePhoto(req, res);
    const file = (req as Request & { file?: Express.Multer.File }).file;
    if (!file) throw new AppError('Choose a photo to upload.', 400);
    const info = readImageInfo(file.buffer);
    if (!info) throw new AppError('Use a JPEG, PNG or WebP photo.', 415);
    const count = await basePrisma.venuePhoto.count({ where: { branchId: branch.id } });
    if (count >= LIMITS.photos) throw new AppError(`You can have up to ${LIMITS.photos} photos. Remove one first.`, 409);
    const caption = typeof req.body?.caption === 'string' ? req.body.caption.trim().slice(0, LIMITS.caption) || null : null;
    const photo = await basePrisma.venuePhoto.create({
      data: {
        tenantId, branchId: branch.id, mime: info.mime, data: file.buffer,
        width: info.width, height: info.height, bytes: file.size, position: count, caption,
      },
      select: { id: true, width: true, height: true, caption: true },
    });
    res.status(201).json({ ...photo, url: photoPath(photo.id) });
  } catch (error) {
    next(error);
  }
});

router.patch('/photos/order', authenticate, requireAdmin, async (req, res, next) => {
  try {
    const { branch } = await adminVenue();
    const ids: unknown = req.body?.ids;
    if (!Array.isArray(ids) || !ids.every((id) => typeof id === 'string' && isUuid(id))) {
      throw new AppError('Send the photo ids in their new order.', 400);
    }
    const existing = await basePrisma.venuePhoto.findMany({ where: { branchId: branch.id }, select: { id: true } });
    const known = new Set(existing.map((p) => p.id));
    if (ids.length !== known.size || !ids.every((id) => known.has(id))) {
      throw new AppError('The photos changed. Reload and try again.', 409);
    }
    await basePrisma.$transaction(
      ids.map((id, position) => basePrisma.venuePhoto.update({ where: { id }, data: { position } }))
    );
    res.json({ photos: await photosOf(branch.id) });
  } catch (error) {
    next(error);
  }
});

router.patch('/photos/:id', authenticate, requireAdmin, async (req, res, next) => {
  try {
    const { branch } = await adminVenue();
    const { id } = req.params;
    const caption = typeof req.body?.caption === 'string' ? req.body.caption.trim().slice(0, LIMITS.caption) || null : null;
    const { count } = await basePrisma.venuePhoto.updateMany({
      where: { id: isUuid(id) ? id : undefined, branchId: branch.id },
      data: { caption },
    });
    if (!isUuid(id) || count === 0) throw new AppError('Photo not found', 404);
    res.json({ photos: await photosOf(branch.id) });
  } catch (error) {
    next(error);
  }
});

router.delete('/photos/:id', authenticate, requireAdmin, async (req, res, next) => {
  try {
    const { branch } = await adminVenue();
    const { id } = req.params;
    if (!isUuid(id)) throw new AppError('Photo not found', 404);
    const { count } = await basePrisma.venuePhoto.deleteMany({ where: { id, branchId: branch.id } });
    if (count === 0) throw new AppError('Photo not found', 404);
    res.json({ photos: await photosOf(branch.id) });
  } catch (error) {
    next(error);
  }
});

/** Public: photos are shown on the venue page and the venue picker, whichever venue the app is set to. */
router.get('/photos/:id', async (req, res, next) => {
  try {
    const { id } = req.params;
    if (!isUuid(id)) throw new AppError('Photo not found', 404);
    const etag = `"${id}"`;
    if (req.headers['if-none-match'] === etag) {
      res.status(304).end();
      return;
    }
    const photo = await basePrisma.venuePhoto.findUnique({ where: { id }, select: { mime: true, data: true } });
    if (!photo) throw new AppError('Photo not found', 404);
    res.set({
      'Content-Type': photo.mime,
      'Cache-Control': 'public, max-age=31536000, immutable',
      ETag: etag,
      'X-Content-Type-Options': 'nosniff',
      // The app (another origin) shows these in <img>.
      'Cross-Origin-Resource-Policy': 'cross-origin',
      'Content-Security-Policy': "default-src 'none'",
    });
    res.send(Buffer.from(photo.data));
  } catch (error) {
    next(error);
  }
});

export const venuesListRouter = Router();

venuesListRouter.get('/', async (req, res, next) => {
  try {
    const q = typeof req.query.q === 'string' ? req.query.q.trim().slice(0, 60) : '';
    const tenants = await basePrisma.tenant.findMany({
      where: {
        status: { not: 'suspended' },
        // Only venues that can actually be booked: at least one station.
        activities: { some: { enabled: true, units: { some: {} } } },
        ...(q ? { OR: [{ name: { contains: q, mode: 'insensitive' } }, { branches: { some: { address: { contains: q, mode: 'insensitive' } } } }] } : {}),
      },
      select: {
        name: true, slug: true,
        branches: {
          where: { status: 'active' }, orderBy: { createdAt: 'asc' }, take: 1,
          select: { address: true, photos: { orderBy: [{ position: 'asc' }, { createdAt: 'asc' }], take: 1, select: { id: true } } },
        },
      },
      orderBy: { name: 'asc' },
      take: 100,
    });
    res.set('Cache-Control', 'public, max-age=60');
    res.json({
      venues: tenants.map((t) => {
        const cover = t.branches[0]?.photos[0];
        return { name: t.name, slug: t.slug, address: t.branches[0]?.address ?? null, coverUrl: cover ? photoPath(cover.id) : null };
      }),
    });
  } catch (error) {
    next(error);
  }
});

export default router;
