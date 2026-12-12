import { corsOrigin } from '../lib/origins.js';
import { Server as HTTPServer } from 'http';
import { Server as SocketIOServer, Namespace } from 'socket.io';
import { createAdapter } from '@socket.io/redis-adapter';
import { getRedis } from '../config/redis.js';
import jwt from 'jsonwebtoken';
import { jwtSecret } from '../config/env.js';
import { prisma } from '../config/database.js';
import { parseGuestTokens, hashGuestToken, guestTokensMatch } from '../lib/guestAccess.js';
import { isUuid } from '../types/domain.js';
import { basePrisma } from '../config/database.js';
import { currentContext } from '../lib/requestContext.js';
import { cachedDefaultScope, resolveDefaultScope, tenancyEnforced } from '../lib/tenancy.js';
import { staffFromToken } from '../middleware/auth.js';
import { tenantForVenueSlug } from '../middleware/tenantContext.js';

let io: SocketIOServer | null = null;

// ─── Venue rooms ─────────────────────────────────────────────────────────────────────────────────
// Staff sockets only join their own venue's rooms, and every staff-facing event goes to one venue's room.

const venueRoom = (tenantId: string) => `t:${tenantId}`;
const branchRoom = (tenantId: string, branchId: string | null | undefined) => `t:${tenantId}:branch:${branchId || 'all'}`;

/** Venue an event belongs to: the request's, else the install default. */
export function eventTenantId(explicit?: string | null): string | null {
  return explicit ?? currentContext()?.tenantId ?? cachedDefaultScope()?.tenantId ?? null;
}

/** The admin panels of one venue. Null when there is no server or no venue to send to. */
export function toAdmins(server: SocketIOServer | null | undefined, tenantId?: string | null) {
  const tid = eventTenantId(tenantId);
  if (!server || !tid) return null;
  return server.of('/admin').to(venueRoom(tid));
}

/** Venue a staff socket works in: the one it asked for if it belongs there, else its first. */
async function staffSocketTenant(token: unknown, requested: unknown): Promise<{ user: any; tenantId: string } | null> {
  if (typeof token !== 'string') return null;
  const user = await staffFromToken(token);
  if (!user) return null;
  const memberships = await basePrisma.membership.findMany({
    where: { userId: user.id },
    select: { tenantId: true, role: true },
    orderBy: { createdAt: 'asc' },
  });
  const m = memberships.find((x) => x.tenantId === requested) ?? memberships[0];
  if (m) return { user: { ...user, role: m.role }, tenantId: m.tenantId };
  if (tenancyEnforced()) return null;
  const fallback = (await resolveDefaultScope(basePrisma))?.tenantId;
  return fallback ? { user, tenantId: fallback } : null;
}

export const initializeWebSocket = (server: HTTPServer): SocketIOServer => {
  io = new SocketIOServer(server, {
    cors: {
      origin: corsOrigin(),
      credentials: true,
    },
    transports: ['websocket', 'polling'],
  });

  const pubClient = getRedis().duplicate();
  const subClient = getRedis().duplicate();
  io.adapter(createAdapter(pubClient, subClient));

  const customerNS = io.of('/customer');
  setupCustomerNamespace(customerNS);

  const adminNS = io.of('/admin');
  setupAdminNamespace(adminNS);

  const staffNS = io.of('/staff');
  setupStaffNamespace(staffNS);

  console.log('✅ WebSocket server initialized');
  return io;
};

const customerSocketMap = new Map<string, Set<string>>();

function setupCustomerNamespace(namespace: Namespace) {
  namespace.use(async (socket, next) => {
    const { token, venue } = socket.handshake.auth ?? {};
    if (token) {
      try {
        const decoded = jwt.verify(token, jwtSecret()) as any;
        socket.data.qrContext = decoded;
      } catch (error) {
      }
    }
    try {
      const picked = typeof venue === 'string' ? await tenantForVenueSlug(venue.trim().toLowerCase()) : null;
      socket.data.tenantId = picked?.tenantId ?? (await resolveDefaultScope(basePrisma))?.tenantId ?? null;
    } catch {
      socket.data.tenantId = null;
    }
    next();
  });

  namespace.on('connection', (socket) => {
    console.log('Customer connected:', socket.id);

    if (io) {
      toAdmins(io, socket.data.tenantId)?.emit('visitor_connected', {
        socketId: socket.id,
        timestamp: new Date().toISOString(),
      });
    }

    // Private notifications go to a phone number, so the socket must prove it holds a guest
    // token for a booking/order/session made with that phone. Activity rooms stay public
    // (they only carry availability).
    socket.on('register_customer', async ({ phone, guest_tokens }: { phone?: string; guest_tokens?: unknown } = {}) => {
      try {
        if (!phone) return;
        const normalizedPhone = String(phone).replace(/\D/g, '');
        const hashes = parseGuestTokens(guest_tokens).map(hashGuestToken);
        if (!normalizedPhone || hashes.length === 0) {
          socket.emit('access_denied', { scope: 'phone' });
          return;
        }
        const where = { customerPhone: normalizedPhone, accessTokenHash: { in: hashes } };
        const [r, s, o] = await Promise.all([
          prisma.reservation.count({ where }),
          prisma.session.count({ where }),
          prisma.foodOrder.count({ where }),
        ]);
        if (r + s + o === 0) {
          socket.emit('access_denied', { scope: 'phone' });
          return;
        }
        if (!customerSocketMap.has(normalizedPhone)) {
          customerSocketMap.set(normalizedPhone, new Set());
        }
        customerSocketMap.get(normalizedPhone)!.add(socket.id);
        socket.data.customerPhone = normalizedPhone;
      } catch (error) {
        console.error('register_customer failed:', error);
      }
    });

    socket.on('join_activity', ({ activity_id }) => {
      socket.join(`activity:${activity_id}`);
    });

    const joinOwnedRoom = async (
      kind: 'session' | 'order' | 'reservation',
      id: unknown,
      guestTokens: unknown
    ) => {
      try {
        if (!isUuid(id)) return;
        const tokens = parseGuestTokens(guestTokens);
        const row =
          kind === 'session'
            ? await prisma.session.findUnique({ where: { id }, select: { accessTokenHash: true } })
            : kind === 'order'
              ? await prisma.foodOrder.findUnique({ where: { id }, select: { accessTokenHash: true } })
              : await prisma.reservation.findUnique({ where: { id }, select: { accessTokenHash: true } });
        if (row && guestTokensMatch(row.accessTokenHash, tokens)) {
          socket.join(`${kind}:${id}`);
        } else {
          socket.emit('access_denied', { scope: kind, id });
        }
      } catch (error) {
        console.error(`join_${kind} failed:`, error);
      }
    };

    socket.on('join_session', ({ session_id, guest_tokens } = {}) => joinOwnedRoom('session', session_id, guest_tokens));
    socket.on('join_order', ({ order_id, guest_tokens } = {}) => joinOwnedRoom('order', order_id, guest_tokens));
    socket.on('join_reservation', ({ reservation_id, guest_tokens } = {}) =>
      joinOwnedRoom('reservation', reservation_id, guest_tokens));

    // Customer sockets must never be able to push events into the staff panel.
    // Admin notifications (booking_created, order_created, payment_completed, …) are
    // emitted by the server after the state change has been committed.

    socket.on('ping', ({ session_id, timestamp }) => {
      socket.emit('pong', { timestamp: Date.now() });
    });

    socket.on('disconnect', () => {
      console.log('Customer disconnected:', socket.id);
      
      if (socket.data.customerPhone) {
        const phoneSet = customerSocketMap.get(socket.data.customerPhone);
        if (phoneSet) {
          phoneSet.delete(socket.id);
          if (phoneSet.size === 0) {
            customerSocketMap.delete(socket.data.customerPhone);
          }
        }
      }
      
      if (io) {
        toAdmins(io, socket.data.tenantId)?.emit('visitor_disconnected', {
          socketId: socket.id,
          timestamp: new Date().toISOString(),
        });
      }
    });
  });
}

export function notifyCustomerByPhone(phone: string, event: string, data: any) {
  if (!io) return;
  
  const normalizedPhone = phone.replace(/\D/g, ''); // Remove non-digits
  const socketIds = customerSocketMap.get(normalizedPhone);
  
  if (socketIds && socketIds.size > 0) {
    socketIds.forEach(socketId => {
      io!.of('/customer').to(socketId).emit(event, data);
    });
    console.log(`Notified customer ${normalizedPhone} (${socketIds.size} socket(s)): ${event}`);
  } else {
    console.log(`No active sockets found for customer phone: ${normalizedPhone}`);
  }
}

export function notifyCustomerById(id: string, type: 'reservation' | 'order' | 'session', event: string, data: any) {
  if (!io) return;
  
  const room = type === 'reservation' ? `reservation:${id}` :
               type === 'order' ? `order:${id}` :
               `session:${id}`;
  
  io.of('/customer').to(room).emit(event, data);
  console.log(`Notified customer in room ${room}: ${event}`);
}

function setupAdminNamespace(namespace: Namespace) {
  namespace.use(async (socket, next) => {
    const { authToken, tenantId } = socket.handshake.auth ?? {};
    if (!authToken) return next(new Error('Unauthorized'));
    try {
      const found = await staffSocketTenant(authToken, tenantId);
      if (!found || !['admin', 'staff'].includes(found.user.role)) return next(new Error('Invalid token'));
      socket.data.admin = found.user;
      socket.data.tenantId = found.tenantId;
      next();
    } catch (error) {
      next(new Error('Invalid token'));
    }
  });

  namespace.on('connection', (socket) => {
    console.log('Admin connected:', socket.id, socket.data.admin?.username);

    const tid = socket.data.tenantId as string;
    socket.join(venueRoom(tid));
    socket.join(branchRoom(tid, socket.data.admin?.branchId));

    socket.on('force_end_session', ({ session_id }) => {
      // Not implemented over sockets: ending a session re-prices it and must go through
      // the authenticated REST endpoint (POST /api/sessions/:id/end).
      socket.emit('command_error', {
        action: 'force_end_session',
        session_id,
        error: 'Use POST /api/sessions/:id/end',
      });
    });

    socket.on('disconnect', () => {
      console.log('Admin disconnected:', socket.id);
    });
  });
}

function setupStaffNamespace(namespace: Namespace) {
  namespace.use(async (socket, next) => {
    const { authToken, tenantId } = socket.handshake.auth ?? {};
    if (!authToken) return next(new Error('Unauthorized'));
    try {
      const found = await staffSocketTenant(authToken, tenantId);
      if (!found) return next(new Error('Invalid token'));
      socket.data.staff = found.user;
      socket.data.tenantId = found.tenantId;
      next();
    } catch (error) {
      next(new Error('Invalid token'));
    }
  });

  namespace.on('connection', (socket) => {
    console.log('Staff connected:', socket.id);

    const tid = socket.data.tenantId as string;
    socket.join(venueRoom(tid));
    socket.join(branchRoom(tid, socket.data.staff?.branchId));

    socket.on('disconnect', () => {
      console.log('Staff disconnected:', socket.id);
    });
  });
}

export function broadcastAvailabilityChange(activityId: string, status: string) {
  if (!io) return;
  io.of('/customer').to(`activity:${activityId}`).emit('availability_changed', {
    activity_id: activityId,
    status,
    timestamp: Date.now(),
  });
}

export function broadcastTimerUpdate(sessionId: string, elapsed: number, remaining: number) {
  if (!io) return;
  
  const data = {
    session_id: sessionId,
    elapsed_seconds: elapsed,
    remaining_seconds: remaining,
    timestamp: Date.now(),
  };

  io.of('/customer').to(`session:${sessionId}`).emit('timer_update', data);

  toAdmins(io)?.emit('timer_update', data);
}

export function broadcastSessionEvent(event: string, data: any) {
  if (!io) return;
  // Only the people following this session, never every customer of every venue.
  if (data?.session_id) io.of('/customer').to(`session:${data.session_id}`).emit(event, data);
  toAdmins(io)?.emit(event, data);
}

export function broadcastFoodOrder(order: any) {
  if (!io) return;
  
  const tid = eventTenantId(order.tenantId);
  if (!tid) return;
  const room = branchRoom(tid, order.qrContext?.branchId);

  io.of('/staff').to(room).emit('food_order_received', order);
  io.of('/admin').to(room).emit('food_order_received', order);
}

export function broadcastQueueUpdate() {
  if (!io) return;
  toAdmins(io)?.emit('queue_updated', {
    timestamp: new Date().toISOString(),
  });
}

export function getIO(): SocketIOServer | null {
  return io;
}

