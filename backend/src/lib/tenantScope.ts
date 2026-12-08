import { basePrisma } from '../config/database.js';
import { AppError } from '../middleware/errorHandler.js';
import { resolveDefaultScope, type Scope } from './tenancy.js';

/**
 * The tenant this single-venue install runs as. Needed where a lookup uses a per-tenant unique key
 * (e.g. SKU). Replaced by the request's tenant once the request context lands (Phase 1, step 5/6).
 */
export async function defaultScopeOrThrow(): Promise<Scope> {
  const scope = await resolveDefaultScope(basePrisma);
  if (!scope) throw new AppError('No tenant is configured for this installation.', 500);
  return scope;
}
