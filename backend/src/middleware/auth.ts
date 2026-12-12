import { Request, Response, NextFunction } from 'express';
import jwt from 'jsonwebtoken';
import { basePrisma } from '../config/database.js';
import { currentContext } from '../lib/requestContext.js';
import { tenancyEnforced } from '../lib/tenancy.js';

export interface AuthRequest extends Request {
  user?: {
    id: string;
    username: string;
    role: string;
    name: string;
    branchId: string | null;
  };
}

/**
 * Staff user for a raw token, or null. Rejects tokens issued before the last password change, and takes the role
 * from the user's membership in `tenantId` (their role at this venue) when there is one.
 */
export async function staffFromToken(token: string, tenantId?: string | null): Promise<AuthRequest['user'] | null> {
  const secret = process.env.JWT_SECRET;
  if (!token || !secret) return null;
  let decoded: { userId?: string; iat?: number };
  try {
    decoded = jwt.verify(token, secret) as { userId?: string; iat?: number };
  } catch {
    return null;
  }
  if (!decoded.userId) return null;
  const user = await basePrisma.user.findUnique({ where: { id: decoded.userId } });
  if (!user) return null;
  if (user.passwordChangedAt && decoded.iat && decoded.iat * 1000 < user.passwordChangedAt.getTime() - 1000) return null;

  let role = user.role;
  if (tenantId) {
    const m = await basePrisma.membership.findUnique({
      where: { userId_tenantId: { userId: user.id, tenantId } },
      select: { role: true },
    });
    if (m) role = m.role;
  }
  return { id: user.id, username: user.username, role, name: user.name, branchId: user.branchId || null };
}

const bearer = (req: Request) => {
  const h = req.headers.authorization;
  return h && h.startsWith('Bearer ') ? h.substring(7) : null;
};

export const authenticate = async (req: AuthRequest, res: Response, next: NextFunction): Promise<void> => {
  try {
    const token = bearer(req);
    if (!token) {
      res.status(401).json({ error: 'Please sign in.' });
      return;
    }
    if (!process.env.JWT_SECRET) {
      res.status(500).json({ error: 'JWT secret not configured' });
      return;
    }
    const ctx = currentContext();
    const user = await staffFromToken(token, ctx?.source === 'membership' ? ctx.tenantId : null);
    if (!user) {
      res.status(401).json({ error: 'Your sign-in has expired. Please sign in again.' });
      return;
    }
    // With isolation on, staff only ever act inside a venue they belong to.
    if (tenancyEnforced() && ctx?.source !== 'membership') {
      res.status(403).json({ error: "This account isn't part of a venue. Ask your venue admin for an invite.", code: 'no_venue' });
      return;
    }
    req.user = user;
    next();
  } catch (error) {
    next(error);
  }
};

/**
 * Returns the staff user for a valid Bearer token, or null. Never throws and never responds:
 * used where either staff or a guest (with a booking token) may proceed.
 */
export const resolveStaffUser = async (req: Request): Promise<AuthRequest['user'] | null> => {
  const token = bearer(req);
  if (!token) return null;
  try {
    const ctx = currentContext();
    // Inside a request for a venue they don't belong to, staff are treated like anyone else.
    if (ctx && tenancyEnforced() && ctx.source !== 'membership') return null;
    return await staffFromToken(token, ctx?.source === 'membership' ? ctx.tenantId : null);
  } catch {
    return null;
  }
};

export const requireRole = (...roles: string[]) => {
  return (req: AuthRequest, res: Response, next: NextFunction): void => {
    if (!req.user) {
      res.status(401).json({ error: 'Authentication required' });
      return;
    }

    if (!roles.includes(req.user.role)) {
      res.status(403).json({ error: 'Insufficient permissions' });
      return;
    }

    next();
  };
};

export const requireAdmin = requireRole('admin');
export const requireStaff = requireRole('admin', 'staff');
export const requireChef = requireRole('admin', 'chef');