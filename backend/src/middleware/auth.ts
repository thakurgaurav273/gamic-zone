import { Request, Response, NextFunction } from 'express';
import jwt from 'jsonwebtoken';
import { prisma } from '../config/database.js';

export interface AuthRequest extends Request {
  user?: {
    id: string;
    username: string;
    role: string;
    name: string;
    branchId: string | null;
  };
}

export const authenticate = async (
  req: AuthRequest,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const authHeader = req.headers.authorization;

    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      res.status(401).json({ error: 'No token provided' });
      return;
    }

    const token = authHeader.substring(7);
    const secret = process.env.JWT_SECRET;

    if (!secret) {
      res.status(500).json({ error: 'JWT secret not configured' });
      return;
    }

    const decoded = jwt.verify(token, secret) as { userId: string };
    const user = await prisma.user.findUnique({ where: { id: decoded.userId } });

    if (!user) {
      res.status(401).json({ error: 'User not found' });
      return;
    }

    req.user = {
      id: user.id,
      username: user.username,
      role: user.role,
      name: user.name,
      branchId: user.branchId || null,
    };

    next();
  } catch (error) {
    res.status(401).json({ error: 'Invalid token' });
  }
};

/**
 * Returns the staff user for a valid Bearer token, or null. Never throws and never responds:
 * used where either staff or a guest (with a booking token) may proceed.
 */
export const resolveStaffUser = async (req: Request): Promise<AuthRequest['user'] | null> => {
  const authHeader = req.headers.authorization;
  const secret = process.env.JWT_SECRET;
  if (!authHeader || !authHeader.startsWith('Bearer ') || !secret) return null;
  try {
    const decoded = jwt.verify(authHeader.substring(7), secret) as { userId: string };
    const user = await prisma.user.findUnique({ where: { id: decoded.userId } });
    if (!user) return null;
    return { id: user.id, username: user.username, role: user.role, name: user.name, branchId: user.branchId || null };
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