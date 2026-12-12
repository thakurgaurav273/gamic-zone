/**
 * Staff accounts: sign in, venue sign-up, email confirmation, password reset, profile, and team invites.
 * Every "is there an account for this email?" answer is withheld from the public endpoints (forgot password,
 * resend confirmation) so they can't be used to find out who has an account.
 */
import { Request, Response, NextFunction } from 'express';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { basePrisma } from '../config/database.js';
import { redisUtils } from '../config/redis.js';
import { jwtSecret } from '../config/env.js';
import { AppError } from '../middleware/errorHandler.js';
import { AuthRequest } from '../middleware/auth.js';
import { currentContext } from '../lib/requestContext.js';
import { consumeToken, issueToken, peekToken } from '../lib/authTokens.js';
import { appLink, emailEnabled, sendEmail } from '../lib/email.js';
import {
  changeEmailMessage,
  inviteMessage,
  resetPasswordMessage,
  verifyEmailMessage,
} from '../lib/emailTemplates.js';
import { tenancyEnforced } from '../lib/tenancy.js';

// ─── helpers ──────────────────────────────────────────────────────────────────────────────────────

const ROLES = ['admin', 'staff', 'chef'] as const;
type Role = (typeof ROLES)[number];
const isRole = (v: unknown): v is Role => typeof v === 'string' && (ROLES as readonly string[]).includes(v);

export function normalizeEmail(v: unknown): string | null {
  if (typeof v !== 'string') return null;
  const e = v.trim().toLowerCase();
  if (e.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(e)) return null;
  return e;
}

export function passwordProblem(pw: unknown): string | null {
  if (typeof pw !== 'string' || pw.length < 8) return 'Use at least 8 characters for your password.';
  if (pw.length > 128) return 'Use at most 128 characters for your password.';
  if (/^\s|\s$/.test(pw)) return "Your password can't start or end with a space.";
  return null;
}

const cleanName = (v: unknown, max = 80) => (typeof v === 'string' ? v.trim().replace(/\s+/g, ' ').slice(0, max) : '');

/** A real bcrypt hash so a missing user costs the same time as a wrong password. */
const DUMMY_HASH = bcrypt.hashSync('joyrack-no-such-user', 10);

export const signStaffToken = (user: { id: string; username: string; role: string }) =>
  jwt.sign({ userId: user.id, username: user.username, role: user.role }, jwtSecret(), { expiresIn: '7d' });

type UserRow = {
  id: string;
  username: string;
  email: string | null;
  pendingEmail?: string | null;
  role: string;
  name: string;
  branchId: string | null;
};

async function venueFor(userId: string, preferTenantId?: string | null) {
  const memberships = await basePrisma.membership.findMany({
    where: { userId },
    include: { tenant: { select: { id: true, name: true, slug: true, status: true } } },
    orderBy: { createdAt: 'asc' },
  });
  const m = memberships.find((x) => x.tenantId === preferTenantId) ?? memberships[0];
  return m ? { venue: m.tenant, role: m.role, count: memberships.length } : null;
}

async function authPayload(user: UserRow, preferTenantId?: string | null) {
  const v = await venueFor(user.id, preferTenantId);
  const role = v?.role ?? user.role;
  return {
    token: signStaffToken({ ...user, role }),
    user: publicUser(user, role),
    venue: v?.venue ?? null,
  };
}

export const publicUser = (u: UserRow, role?: string) => ({
  id: u.id,
  username: u.username,
  email: u.email,
  pendingEmail: u.pendingEmail ?? null,
  role: role ?? u.role,
  name: u.name,
  branchId: u.branchId,
});

/** Only one email per address per minute from the public endpoints. */
async function cooldown(kind: string, email: string, seconds = 60): Promise<boolean> {
  try {
    return await redisUtils.acquireLock(`mailcool:${kind}:${email}`, '1', seconds);
  } catch {
    return true; // Redis down: don't block the user, the IP rate limit still applies.
  }
}

export function slugify(name: string): string {
  return (
    name
      .normalize('NFKD')
      .replace(/[̀-ͯ]/g, '')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 40)
      .replace(/-+$/g, '') || 'venue'
  );
}

const RESERVED_SLUGS = new Set(['admin', 'api', 'app', 'www', 'chef', 'login', 'signup', 'joyrack', 'help', 'support']);

async function uniqueSlug(name: string): Promise<string> {
  const base = slugify(name);
  for (let i = 0; i < 50; i++) {
    const slug = i === 0 && !RESERVED_SLUGS.has(base) ? base : `${base}-${i + 1}`;
    if (!(await basePrisma.tenant.findUnique({ where: { slug }, select: { id: true } }))) return slug;
  }
  return `${base}-${Date.now().toString(36)}`;
}

async function uniqueUsername(email: string): Promise<string> {
  const base = email.split('@')[0].toLowerCase().replace(/[^a-z0-9._-]/g, '').slice(0, 40) || 'user';
  for (let i = 0; i < 50; i++) {
    const username = i === 0 ? base : `${base}${i + 1}`;
    if (!(await basePrisma.user.findUnique({ where: { username }, select: { id: true } }))) return username;
  }
  return `${base}-${Date.now().toString(36)}`;
}

async function emailInUse(email: string, exceptUserId?: string) {
  const u = await basePrisma.user.findFirst({
    where: { OR: [{ email }, { pendingEmail: email }], ...(exceptUserId ? { NOT: { id: exceptUserId } } : {}) },
    select: { id: true },
  });
  return Boolean(u);
}

/** Tenant of the signed-in admin's current venue. */
function staffTenantId(): string {
  const ctx = currentContext();
  if (!ctx || ctx.source !== 'membership') throw new AppError('Choose a venue first.', 403);
  return ctx.tenantId;
}

export function signupOpen(): boolean {
  const mode = (process.env.VENUE_SIGNUP || 'open').trim().toLowerCase();
  return mode === 'open' && tenancyEnforced();
}

// ─── sign in ──────────────────────────────────────────────────────────────────────────────────────

/** POST /api/auth/login { username | email, password } — username or email both work. */
export const login = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  try {
    const identifier = String(req.body?.username ?? req.body?.email ?? '').trim();
    const password = String(req.body?.password ?? '');
    if (!identifier || !password) throw new AppError('Enter your email or username and your password.', 400);

    const email = identifier.includes('@') ? normalizeEmail(identifier) : null;
    const user = email
      ? await basePrisma.user.findUnique({ where: { email } })
      : (await basePrisma.user.findUnique({ where: { username: identifier } })) ??
        (await basePrisma.user.findUnique({ where: { username: identifier.toLowerCase() } }));

    const ok = await bcrypt.compare(password, user?.password ?? DUMMY_HASH);
    if (!user || !ok) throw new AppError("That email/username and password don't match.", 401, 'bad_credentials');

    if (!user.emailVerifiedAt) {
      throw new AppError('Confirm your email to sign in. We sent you a link.', 403, 'email_unverified', {
        email: user.email,
      });
    }

    const memberships = await basePrisma.membership.count({ where: { userId: user.id } });
    if (memberships === 0 && tenancyEnforced()) {
      throw new AppError("This account isn't part of a venue. Ask your venue admin for an invite.", 403, 'no_venue');
    }

    res.json(await authPayload(user, typeof req.headers['x-tenant'] === 'string' ? req.headers['x-tenant'] : null));
  } catch (error) {
    next(error);
  }
};

/** GET /api/auth/profile */
export const getProfile = async (req: AuthRequest, res: Response, next: NextFunction): Promise<void> => {
  try {
    const user = await basePrisma.user.findUnique({ where: { id: req.user!.id } });
    if (!user) throw new AppError('Please sign in again.', 401);
    const v = await venueFor(user.id, currentContext()?.tenantId);
    res.json({ ...publicUser(user, req.user!.role), venue: v?.venue ?? null, venueCount: v?.count ?? 0 });
  } catch (error) {
    next(error);
  }
};

// ─── venue sign-up ────────────────────────────────────────────────────────────────────────────────

/** GET /api/auth/signup — whether sign-up is open (the sign-up page asks first). */
export const signupStatus = (_req: Request, res: Response) => {
  res.json({ open: signupOpen(), emailEnabled: emailEnabled() });
};

/** POST /api/auth/signup { venueName, name, email, password } */
export const signup = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  try {
    if (!signupOpen()) throw new AppError('New venues can’t sign up right now. Write to us and we’ll set you up.', 403, 'signup_closed');

    const venueName = cleanName(req.body?.venueName, 80);
    const name = cleanName(req.body?.name, 80);
    const email = normalizeEmail(req.body?.email);
    if (venueName.length < 2) throw new AppError('Enter your venue’s name.', 400);
    if (!name) throw new AppError('Enter your name.', 400);
    if (!email) throw new AppError('Enter a valid email address.', 400);
    const pwProblem = passwordProblem(req.body?.password);
    if (pwProblem) throw new AppError(pwProblem, 400);

    if (await emailInUse(email)) {
      throw new AppError('There’s already an account with this email. Sign in, or reset your password.', 409, 'email_taken');
    }

    const [slug, username, hash] = await Promise.all([
      uniqueSlug(venueName),
      uniqueUsername(email),
      bcrypt.hash(req.body.password, 10),
    ]);

    const { user, tenant } = await basePrisma.$transaction(async (tx) => {
      const tenant = await tx.tenant.create({ data: { slug, name: venueName, status: 'trial' } });
      await tx.branch.create({ data: { tenantId: tenant.id, slug: 'main', name: 'Main' } });
      const user = await tx.user.create({
        data: { username, email, password: hash, name, role: 'admin', emailVerifiedAt: null },
      });
      await tx.membership.create({ data: { userId: user.id, tenantId: tenant.id, role: 'admin' } });
      return { user, tenant };
    });

    const { raw } = await issueToken({ purpose: 'verify_email', userId: user.id });
    await sendEmail(
      verifyEmailMessage(email, { name, venueName: tenant.name, url: appLink('/admin/verify', { token: raw }) })
    );
    console.log(`🆕 Venue "${tenant.slug}" signed up`);
    res.status(201).json({ email, verificationSent: true });
  } catch (error) {
    next(error);
  }
};

/** POST /api/auth/verify-email { token } — signs the user in. */
export const verifyEmail = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  try {
    const row = await consumeToken(req.body?.token, 'verify_email');
    const user = await basePrisma.user.update({
      where: { id: row.userId! },
      data: { emailVerifiedAt: new Date() },
    });
    res.json(await authPayload(user));
  } catch (error) {
    next(error);
  }
};

/** POST /api/auth/resend-verification { email } — always answers the same way. */
export const resendVerification = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  try {
    const email = normalizeEmail(req.body?.email);
    if (!email) throw new AppError('Enter a valid email address.', 400);
    if (await cooldown('verify', email)) {
      const user = await basePrisma.user.findUnique({ where: { email } });
      if (user && !user.emailVerifiedAt) {
        const v = await venueFor(user.id);
        const { raw } = await issueToken({ purpose: 'verify_email', userId: user.id });
        await sendEmail(
          verifyEmailMessage(email, {
            name: user.name,
            venueName: v?.venue.name ?? 'your venue',
            url: appLink('/admin/verify', { token: raw }),
          })
        );
      }
    }
    res.json({ sent: true });
  } catch (error) {
    next(error);
  }
};

// ─── password ─────────────────────────────────────────────────────────────────────────────────────

/** POST /api/auth/forgot-password { email } — always answers the same way. */
export const forgotPassword = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  try {
    const email = normalizeEmail(req.body?.email);
    if (!email) throw new AppError('Enter a valid email address.', 400);
    if (await cooldown('reset', email)) {
      const user = await basePrisma.user.findUnique({ where: { email } });
      if (user) {
        const { raw } = await issueToken({ purpose: 'reset_password', userId: user.id });
        await sendEmail(resetPasswordMessage(email, { name: user.name, url: appLink('/admin/reset-password', { token: raw }) }));
      }
    }
    res.json({ sent: true });
  } catch (error) {
    next(error);
  }
};

/** POST /api/auth/reset-password { token, password } — signs the user in and signs out other devices. */
export const resetPassword = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  try {
    const pwProblem = passwordProblem(req.body?.password);
    if (pwProblem) throw new AppError(pwProblem, 400);
    const row = await consumeToken(req.body?.token, 'reset_password');
    const now = new Date();
    const existing = await basePrisma.user.findUnique({ where: { id: row.userId! } });
    if (!existing) throw new AppError('This account no longer exists.', 404);
    const user = await basePrisma.user.update({
      where: { id: existing.id },
      data: {
        password: await bcrypt.hash(req.body.password, 10),
        passwordChangedAt: now,
        // The link reached their inbox, so the address is theirs.
        emailVerifiedAt: existing.emailVerifiedAt ?? now,
      },
    });
    res.json(await authPayload(user));
  } catch (error) {
    next(error);
  }
};

/** POST /api/auth/password { currentPassword, newPassword } — signed in. */
export const changePassword = async (req: AuthRequest, res: Response, next: NextFunction): Promise<void> => {
  try {
    const user = await basePrisma.user.findUnique({ where: { id: req.user!.id } });
    if (!user) throw new AppError('Please sign in again.', 401);
    if (!(await bcrypt.compare(String(req.body?.currentPassword ?? ''), user.password))) {
      throw new AppError('Your current password isn’t right.', 400);
    }
    const pwProblem = passwordProblem(req.body?.newPassword);
    if (pwProblem) throw new AppError(pwProblem, 400);
    const updated = await basePrisma.user.update({
      where: { id: user.id },
      data: { password: await bcrypt.hash(req.body.newPassword, 10), passwordChangedAt: new Date() },
    });
    // New token: the old one stops working with the password change.
    res.json(await authPayload(updated, currentContext()?.tenantId));
  } catch (error) {
    next(error);
  }
};

// ─── profile ──────────────────────────────────────────────────────────────────────────────────────

/** PATCH /api/auth/profile { name?, email? } — a new email only takes over once its link is clicked. */
export const updateProfile = async (req: AuthRequest, res: Response, next: NextFunction): Promise<void> => {
  try {
    const user = await basePrisma.user.findUnique({ where: { id: req.user!.id } });
    if (!user) throw new AppError('Please sign in again.', 401);

    const data: { name?: string; pendingEmail?: string | null } = {};
    if (req.body?.name !== undefined) {
      const name = cleanName(req.body.name);
      if (!name) throw new AppError('Enter your name.', 400);
      data.name = name;
    }

    let confirmationSentTo: string | null = null;
    if (req.body?.email !== undefined) {
      const email = normalizeEmail(req.body.email);
      if (!email) throw new AppError('Enter a valid email address.', 400);
      if (email !== user.email) {
        if (await emailInUse(email, user.id)) throw new AppError('Another account already uses this email.', 409);
        const { raw } = await issueToken({ purpose: 'change_email', userId: user.id, email });
        await sendEmail(changeEmailMessage(email, { name: data.name ?? user.name, url: appLink('/admin/confirm-email', { token: raw }) }));
        data.pendingEmail = email;
        confirmationSentTo = email;
      } else if (user.pendingEmail) {
        data.pendingEmail = null; // changed their mind
      }
    }

    const updated = await basePrisma.user.update({ where: { id: user.id }, data });
    res.json({ user: publicUser(updated, req.user!.role), confirmationSentTo });
  } catch (error) {
    next(error);
  }
};

/** POST /api/auth/confirm-email { token } */
export const confirmEmailChange = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  try {
    const row = await consumeToken(req.body?.token, 'change_email');
    const email = row.email!;
    if (await emailInUse(email, row.userId!)) throw new AppError('Another account already uses this email.', 409);
    const user = await basePrisma.user.update({
      where: { id: row.userId! },
      data: { email, pendingEmail: null, emailVerifiedAt: new Date() },
    });
    res.json({ user: publicUser(user), email });
  } catch (error) {
    next(error);
  }
};

// ─── team & invites (admins of the current venue) ────────────────────────────────────────────────

/** GET /api/auth/team */
export const listTeam = async (req: AuthRequest, res: Response, next: NextFunction): Promise<void> => {
  try {
    const tenantId = staffTenantId();
    const [members, invites] = await Promise.all([
      basePrisma.membership.findMany({
        where: { tenantId },
        include: { user: { select: { id: true, name: true, username: true, email: true, emailVerifiedAt: true } } },
        orderBy: { createdAt: 'asc' },
      }),
      basePrisma.authToken.findMany({
        where: { tenantId, purpose: 'invite', usedAt: null, expiresAt: { gt: new Date() } },
        orderBy: { createdAt: 'desc' },
        select: { id: true, email: true, role: true, createdAt: true, expiresAt: true },
      }),
    ]);
    res.json({
      members: members.map((m) => ({
        userId: m.user.id,
        name: m.user.name,
        username: m.user.username,
        email: m.user.email,
        role: m.role,
        joinedAt: m.createdAt,
        isYou: m.user.id === req.user!.id,
      })),
      invites,
    });
  } catch (error) {
    next(error);
  }
};

async function sendInvite(tenantId: string, email: string, role: Role, inviter: { id: string; name: string }) {
  const tenant = await basePrisma.tenant.findUnique({ where: { id: tenantId }, select: { name: true } });
  const { raw, id, expiresAt } = await issueToken({ purpose: 'invite', tenantId, email, role, createdById: inviter.id });
  await sendEmail(
    inviteMessage(email, {
      venueName: tenant?.name ?? 'your venue',
      inviterName: inviter.name,
      role,
      url: appLink('/admin/invite', { token: raw }),
    })
  );
  return { id, email, role, expiresAt };
}

/** POST /api/auth/invites { email, role } */
export const createInvite = async (req: AuthRequest, res: Response, next: NextFunction): Promise<void> => {
  try {
    const tenantId = staffTenantId();
    const email = normalizeEmail(req.body?.email);
    if (!email) throw new AppError('Enter a valid email address.', 400);
    const role = req.body?.role;
    if (!isRole(role)) throw new AppError('Choose a role: admin, staff or chef.', 400);

    const member = await basePrisma.membership.findFirst({ where: { tenantId, user: { email } }, select: { id: true } });
    if (member) throw new AppError('This person is already on your team.', 409);

    const invite = await sendInvite(tenantId, email, role, req.user!);
    res.status(201).json({ invite });
  } catch (error) {
    next(error);
  }
};

/** POST /api/auth/invites/:id/resend */
export const resendInvite = async (req: AuthRequest, res: Response, next: NextFunction): Promise<void> => {
  try {
    const tenantId = staffTenantId();
    const old = await basePrisma.authToken.findFirst({ where: { id: req.params.id, tenantId, purpose: 'invite' } });
    if (!old?.email || !isRole(old.role)) throw new AppError('Invite not found.', 404);
    const invite = await sendInvite(tenantId, old.email, old.role, req.user!);
    res.json({ invite });
  } catch (error) {
    next(error);
  }
};

/** DELETE /api/auth/invites/:id */
export const revokeInvite = async (req: AuthRequest, res: Response, next: NextFunction): Promise<void> => {
  try {
    const tenantId = staffTenantId();
    const { count } = await basePrisma.authToken.updateMany({
      where: { id: req.params.id, tenantId, purpose: 'invite', usedAt: null },
      data: { usedAt: new Date() },
    });
    if (!count) throw new AppError('Invite not found.', 404);
    res.json({ revoked: true });
  } catch (error) {
    next(error);
  }
};

async function adminCount(tenantId: string) {
  return basePrisma.membership.count({ where: { tenantId, role: 'admin' } });
}

/** PATCH /api/auth/team/:userId { role } */
export const updateMemberRole = async (req: AuthRequest, res: Response, next: NextFunction): Promise<void> => {
  try {
    const tenantId = staffTenantId();
    const role = req.body?.role;
    if (!isRole(role)) throw new AppError('Choose a role: admin, staff or chef.', 400);
    const m = await basePrisma.membership.findFirst({ where: { tenantId, userId: req.params.userId } });
    if (!m) throw new AppError('Team member not found.', 404);
    if (m.role === 'admin' && role !== 'admin' && (await adminCount(tenantId)) <= 1) {
      throw new AppError('Your venue needs at least one admin. Make someone else admin first.', 400);
    }
    await basePrisma.membership.update({ where: { id: m.id }, data: { role } });
    // Keep the account's own role in step while people belong to one venue.
    if ((await basePrisma.membership.count({ where: { userId: m.userId } })) === 1) {
      await basePrisma.user.update({ where: { id: m.userId }, data: { role } });
    }
    res.json({ userId: m.userId, role });
  } catch (error) {
    next(error);
  }
};

/** DELETE /api/auth/team/:userId */
export const removeMember = async (req: AuthRequest, res: Response, next: NextFunction): Promise<void> => {
  try {
    const tenantId = staffTenantId();
    if (req.params.userId === req.user!.id) throw new AppError("You can't remove yourself.", 400);
    const m = await basePrisma.membership.findFirst({ where: { tenantId, userId: req.params.userId } });
    if (!m) throw new AppError('Team member not found.', 404);
    if (m.role === 'admin' && (await adminCount(tenantId)) <= 1) {
      throw new AppError('Your venue needs at least one admin.', 400);
    }
    await basePrisma.membership.delete({ where: { id: m.id } });
    res.json({ removed: true });
  } catch (error) {
    next(error);
  }
};

/** GET /api/auth/invite?token= — public: what the invite is for. */
export const getInvite = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  try {
    const row = await peekToken(req.query.token, 'invite');
    const [tenant, existing] = await Promise.all([
      basePrisma.tenant.findUnique({ where: { id: row.tenantId! }, select: { name: true } }),
      basePrisma.user.findUnique({ where: { email: row.email! }, select: { id: true } }),
    ]);
    res.json({ venueName: tenant?.name ?? 'your venue', email: row.email, role: row.role, hasAccount: Boolean(existing) });
  } catch (error) {
    next(error);
  }
};

/**
 * POST /api/auth/invite/accept { token, name?, password }
 * New person: creates the account with this password. Existing account: the password must be theirs.
 */
export const acceptInvite = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  try {
    const row = await peekToken(req.body?.token, 'invite');
    const email = row.email!;
    const role = isRole(row.role) ? row.role : 'staff';
    const existing = await basePrisma.user.findUnique({ where: { email } });

    let user;
    if (existing) {
      if (!(await bcrypt.compare(String(req.body?.password ?? ''), existing.password))) {
        throw new AppError('Enter the password you already use for this email.', 400);
      }
      await consumeToken(req.body.token, 'invite');
      await basePrisma.membership.upsert({
        where: { userId_tenantId: { userId: existing.id, tenantId: row.tenantId! } },
        create: { userId: existing.id, tenantId: row.tenantId!, role },
        update: { role },
      });
      user = await basePrisma.user.update({
        where: { id: existing.id },
        data: { emailVerifiedAt: existing.emailVerifiedAt ?? new Date() },
      });
    } else {
      const name = cleanName(req.body?.name);
      if (!name) throw new AppError('Enter your name.', 400);
      const pwProblem = passwordProblem(req.body?.password);
      if (pwProblem) throw new AppError(pwProblem, 400);
      const [username, hash] = await Promise.all([uniqueUsername(email), bcrypt.hash(req.body.password, 10)]);
      await consumeToken(req.body.token, 'invite');
      user = await basePrisma.$transaction(async (tx) => {
        const u = await tx.user.create({
          data: { username, email, password: hash, name, role, emailVerifiedAt: new Date() },
        });
        await tx.membership.create({ data: { userId: u.id, tenantId: row.tenantId!, role } });
        return u;
      });
    }
    res.json(await authPayload(user, row.tenantId));
  } catch (error) {
    next(error);
  }
};
