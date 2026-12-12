/**
 * One-time links (verify email, change email, reset password, invite). The raw token only ever exists in the
 * email; the database keeps its SHA-256, so a leaked table can't be used to sign in.
 */
import crypto from 'crypto';
import { basePrisma } from '../config/database.js';
import { AppError } from '../middleware/errorHandler.js';

export type TokenPurpose = 'verify_email' | 'change_email' | 'reset_password' | 'invite';

export const TOKEN_TTL_MS: Record<TokenPurpose, number> = {
  verify_email: 48 * 60 * 60_000,
  change_email: 48 * 60 * 60_000,
  reset_password: 60 * 60_000,
  invite: 7 * 24 * 60 * 60_000,
};

export const hashToken = (raw: string) => crypto.createHash('sha256').update(raw, 'utf8').digest('hex');
export const newRawToken = () => crypto.randomBytes(32).toString('base64url');

interface IssueInput {
  purpose: TokenPurpose;
  userId?: string | null;
  tenantId?: string | null;
  email?: string | null;
  role?: string | null;
  createdById?: string | null;
}

/**
 * Creates a token and returns the raw value for the email link. Earlier unused tokens of the same purpose for the
 * same user (or the same invitee at the same venue) stop working, so only the newest link is valid.
 */
export async function issueToken(input: IssueInput): Promise<{ raw: string; id: string; expiresAt: Date }> {
  const now = new Date();
  if (input.userId) {
    await basePrisma.authToken.updateMany({
      where: { userId: input.userId, purpose: input.purpose, usedAt: null },
      data: { usedAt: now },
    });
  } else if (input.purpose === 'invite' && input.tenantId && input.email) {
    await basePrisma.authToken.updateMany({
      where: { tenantId: input.tenantId, email: input.email, purpose: 'invite', usedAt: null },
      data: { usedAt: now },
    });
  }
  const raw = newRawToken();
  const expiresAt = new Date(now.getTime() + TOKEN_TTL_MS[input.purpose]);
  const row = await basePrisma.authToken.create({
    data: {
      purpose: input.purpose,
      tokenHash: hashToken(raw),
      userId: input.userId ?? null,
      tenantId: input.tenantId ?? null,
      email: input.email ?? null,
      role: input.role ?? null,
      createdById: input.createdById ?? null,
      expiresAt,
    },
  });
  return { raw, id: row.id, expiresAt };
}

const LINK_PROBLEM: Record<TokenPurpose, string> = {
  verify_email: 'This confirmation link has expired or was already used. Sign in to get a new one.',
  change_email: 'This confirmation link has expired or was already used. Change your email again to get a new one.',
  reset_password: 'This reset link has expired or was already used. Ask for a new one.',
  invite: 'This invite has expired or was already used. Ask the venue admin to send a new one.',
};

/** Looks up a live token without using it up (e.g. to show an invite before it is accepted). */
export async function peekToken(raw: unknown, purpose: TokenPurpose) {
  if (typeof raw !== 'string' || raw.length < 20 || raw.length > 200) throw new AppError(LINK_PROBLEM[purpose], 400);
  const row = await basePrisma.authToken.findUnique({ where: { tokenHash: hashToken(raw) } });
  if (!row || row.purpose !== purpose || row.usedAt || row.expiresAt <= new Date()) {
    throw new AppError(LINK_PROBLEM[purpose], 400);
  }
  return row;
}

/**
 * Marks a token used and returns it. Atomic: two clicks on the same link can't both succeed.
 */
export async function consumeToken(raw: unknown, purpose: TokenPurpose) {
  const row = await peekToken(raw, purpose);
  const { count } = await basePrisma.authToken.updateMany({
    where: { id: row.id, usedAt: null },
    data: { usedAt: new Date() },
  });
  if (count !== 1) throw new AppError(LINK_PROBLEM[purpose], 400);
  return row;
}
