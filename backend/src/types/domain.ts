// Shared domain types for the Postgres (Prisma) backend.
// Prisma stores these as text columns; these unions document/enforce allowed values.

export type UserRole = 'admin' | 'staff' | 'chef';
export type PricingType = 'per-minute' | 'per-hour' | 'fixed-duration';
export type UnitStatus = 'available' | 'occupied' | 'maintenance';

export type ReservationStatus =
  | 'pending_payment' | 'pending_approval' | 'payment_confirmed'
  | 'expired' | 'cancelled' | 'payment_failed'
  | 'completed'; // its session has ended

export type SessionStatus = 'scheduled' | 'active' | 'completed' | 'ended' | 'paused' | 'cancelled';
export type PaymentStatus = 'pending' | 'paid' | 'failed' | 'offline';
export type QueueStatus = 'waiting' | 'processing' | 'assigned' | 'cancelled' | 'expired';
export type OrderStatus = 'pending' | 'preparing' | 'ready' | 'served' | 'cancelled';

export interface QRContext {
  branchId?: string;
  zoneId?: string;
  tableId?: string;
}

export interface PauseEntry {
  startTime: string | Date;
  endTime?: string | Date;
  duration?: number; // minutes
  reason?: string;
  pausedBy?: 'customer' | 'admin';
}

export interface ChallengePlayer {
  name: string;
  phone?: string;
  isWinner?: boolean;
  hasVoted?: boolean;
  voteFor?: string;
}

export interface ChallengeData {
  sessionType: 'challenge';
  players: ChallengePlayer[];
  winner?: string;
  winnerSelectedBy?: 'players' | 'admin';
  winnerSelectedAt?: string | Date;
  totalPlayers: number;
  challengeStartedBy: string;
  challengeStartedByPhone: string;
}

/** Read a Json column as a typed array (Prisma returns JsonValue). */
export const asPauseHistory = (v: unknown): PauseEntry[] => (Array.isArray(v) ? (v as PauseEntry[]) : []);
export const asChallenge = (v: unknown): ChallengeData | null =>
  v && typeof v === 'object' ? (v as ChallengeData) : null;
/** Serialize typed values back for a Json column. */
export const toJson = <T>(v: T): any => JSON.parse(JSON.stringify(v));

/** True if the string looks like a UUID (used instead of mongoose.isValidObjectId). */
export const isUuid = (v: unknown): v is string =>
  typeof v === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v);
