import { PrismaClient } from '@prisma/client';
import dotenv from 'dotenv';
import { resolveDefaultScope, tenancyExtension } from '../lib/tenancy.js';

dotenv.config();

/** Unextended client: tenancy lookups only (avoids the extension calling itself). */
export const basePrisma = new PrismaClient({
  log: process.env.NODE_ENV === 'development' ? ['warn', 'error'] : ['error'],
});

/** App client: stamps the default tenant/branch on new rows (see lib/tenancy.ts). */
export const prisma = basePrisma.$extends(tenancyExtension(basePrisma));

export const connectDB = async (): Promise<void> => {
  try {
    await prisma.$connect();
    console.log('✅ PostgreSQL connected (Prisma)');
    await resolveDefaultScope(basePrisma, { force: true });
  } catch (error) {
    console.error('❌ PostgreSQL connection error:', error);
    throw error;
  }
};

export const disconnectDB = async (): Promise<void> => {
  await prisma.$disconnect();
  console.log('PostgreSQL disconnected');
};

process.on('SIGINT', async () => {
  await prisma.$disconnect();
  process.exit(0);
});

export default prisma;
