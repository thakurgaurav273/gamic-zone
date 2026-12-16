import { Request, Response, NextFunction } from 'express';
import jwt from 'jsonwebtoken';
import { jwtSecret } from '../config/env.js';
import { basePrisma } from '../config/database.js';
import { currentContext } from '../lib/requestContext.js';
import { resolveDefaultScope } from '../lib/tenancy.js';

/**
 * Customer sign-in tokens. Sent in their own header so they never mix with staff logins
 * (which use Authorization and are cleared by the frontend on 401).
 */
export const CUSTOMER_TOKEN_HEADER = 'x-customer-token';
const AUDIENCE = 'joyrack-customer';
const TTL = '30d';

export interface CustomerClaims {
  customerId: string;
  tenantId: string;
  /** Only a phone the customer proved with a code: it unlocks every booking made with that number. */
  phone: string | null;
  email: string | null;
}

export interface CustomerRequest extends Request {
  customer?: CustomerClaims;
}

export const signCustomerToken = (c: CustomerClaims): string =>
  jwt.sign({ typ: 'customer', tid: c.tenantId, phone: c.phone ?? undefined, email: c.email ?? undefined }, jwtSecret(), {
    subject: c.customerId,
    audience: AUDIENCE,
    expiresIn: TTL,
  });

/** The tenant this request belongs to (request context, else the install default). */
export async function requestTenantId(): Promise<string | null> {
  const ctx = currentContext();
  if (ctx?.tenantId) return ctx.tenantId;
  return (await resolveDefaultScope(basePrisma))?.tenantId ?? null;
}

/** Venue of a valid customer token, whatever venue the request is for, or null. Never throws. */
export function customerTokenTenant(req: Request): string | null {
  const raw = req.headers[CUSTOMER_TOKEN_HEADER];
  const token = Array.isArray(raw) ? raw[0] : raw;
  if (!token) return null;
  try {
    const decoded = jwt.verify(token, jwtSecret(), { audience: AUDIENCE }) as jwt.JwtPayload;
    return decoded.typ === 'customer' && decoded.sub && decoded.tid ? String(decoded.tid) : null;
  } catch {
    return null;
  }
}

/** Valid customer token for this request's tenant, or null. Never throws. */
export async function resolveCustomer(req: Request): Promise<CustomerClaims | null> {
  const raw = req.headers[CUSTOMER_TOKEN_HEADER];
  const token = Array.isArray(raw) ? raw[0] : raw;
  if (!token) return null;
  try {
    const decoded = jwt.verify(token, jwtSecret(), { audience: AUDIENCE }) as jwt.JwtPayload;
    if (decoded.typ !== 'customer' || !decoded.sub || !decoded.tid || (!decoded.phone && !decoded.email)) return null;
    const tenantId = await requestTenantId();
    if (tenantId && tenantId !== decoded.tid) return null; // token from another venue
    return {
      customerId: decoded.sub,
      tenantId: decoded.tid,
      phone: decoded.phone ? String(decoded.phone) : null,
      email: decoded.email ? String(decoded.email) : null,
    };
  } catch {
    return null;
  }
}

export const requireCustomer = async (req: CustomerRequest, res: Response, next: NextFunction): Promise<void> => {
  const customer = await resolveCustomer(req);
  if (!customer) {
    res.status(401).json({ error: 'Please sign in again.', code: 'customer_auth_required' });
    return;
  }
  req.customer = customer;
  next();
};
