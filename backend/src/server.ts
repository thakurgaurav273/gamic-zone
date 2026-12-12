import dotenv from 'dotenv';
dotenv.config();

import { assertRequiredEnv } from './config/env.js';
assertRequiredEnv();

import express from 'express';
import cors from 'cors';
import { createServer } from 'http';
import { connectDB } from './config/database.js';
import { connectRedis } from './config/redis.js';
import { initializeWebSocket } from './websocket/server.js';
import { errorHandler, notFoundHandler } from './middleware/errorHandler.js';
import { apiLimiter } from './middleware/rateLimit.js';
import { tenantContext } from './middleware/tenantContext.js';
import { corsOrigin } from './lib/origins.js';

// Routes
import authRoutes from './routes/authRoutes.js';
import activityRoutes from './routes/activityRoutes.js';
import sessionRoutes from './routes/sessionRoutes.js';
import orderRoutes from './routes/orderRoutes.js';
import paymentRoutes from './routes/paymentRoutes.js';
import reservationRoutes from './routes/reservationRoutes.js';
import queueRoutes from './routes/queueRoutes.js';
import inventoryRoutes from './routes/inventoryRoutes.js';
import revenueRoutes from './routes/revenueRoutes.js';
import customerRoutes from './routes/customerRoutes.js';
import venueRoutes, { venuesListRouter } from './routes/venueRoutes.js';

import './jobs/sessionManager.js';
import { startKeepAlive } from './jobs/keepAlive.js';

const app = express();
const server = createServer(app);
const PORT = process.env.PORT || 3001;

connectDB().catch(console.error);
connectRedis().catch(console.error);
initializeWebSocket(server);

app.use(cors({
  // Comma-separated list, "*.domain" for venue subdomains (see lib/origins.ts)
  origin: corsOrigin(),
  credentials: true,
}));
// Behind Render / nginx / Docker proxies: use X-Forwarded-For for client IPs (rate limits)
app.set('trust proxy', 1);

// Razorpay webhooks are verified against the exact raw bytes, so this route must not
// go through the JSON parser. Must be registered before express.json().
app.use('/api/payments/webhook', express.raw({ type: '*/*', limit: '1mb' }));
app.use(express.json({ limit: '1mb' }));
app.use(express.urlencoded({ extended: true }));
app.use('/api', apiLimiter);
// Tenant for each API request (log-only isolation for now; see lib/tenancy.ts).
app.use('/api', tenantContext);

app.get('/health', (req, res) => {
  res.json({ status: 'ok', timestamp: new Date().toISOString() });
});

app.use('/api/auth', authRoutes);
app.use('/api/activities', activityRoutes);
app.use('/api/sessions', sessionRoutes);
app.use('/api/orders', orderRoutes);
app.use('/api/payments', paymentRoutes);
app.use('/api/reservations', reservationRoutes);
app.use('/api/queue', queueRoutes);
app.use('/api/inventory', inventoryRoutes);
app.use('/api/revenue', revenueRoutes);
app.use('/api/customer', customerRoutes);
app.use('/api/venue', venueRoutes);
app.use('/api/venues', venuesListRouter);

app.use(notFoundHandler);
app.use(errorHandler);

server.listen(PORT, () => {
  console.log(`🚀 Server running on port ${PORT}`);
  console.log(`📡 Environment: ${process.env.NODE_ENV || 'development'}`);
  console.log(`🌐 Frontend URL: ${process.env.FRONTEND_URL || 'http://localhost:5173'}`);
  console.log(`⚡ WebSocket server initialized`);

  startKeepAlive();
});

export default app;
