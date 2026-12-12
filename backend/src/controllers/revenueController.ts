import { currentContext } from '../lib/requestContext.js';
import { Request, Response, NextFunction } from 'express';
import { Prisma } from '@prisma/client';
import { stringify } from 'csv-stringify/sync';
import { prisma } from '../config/database.js';

const PAID = ['paid', 'offline'];

/** Inclusive local-day range from YYYY-MM-DD query params (same semantics as the Mongo version). */
const parseRange = (startDate?: unknown, endDate?: unknown) => {
  if (!startDate || !endDate) return null;
  return {
    start: new Date(`${startDate}T00:00:00`),
    end: new Date(`${endDate}T23:59:59.999`),
  };
};

/** SQL condition for one half of the revenue UNION; `alias` is the table alias (s = sessions, o = food_orders). */
const paidWhere = (alias: 's' | 'o', range: ReturnType<typeof parseRange>) => {
  const t = Prisma.raw(alias);
  // Raw SQL bypasses the Prisma tenancy extension, so the venue filter is written out here.
  const ctx = currentContext();
  const venue = ctx ? Prisma.sql` AND ${t}."tenantId" = ${ctx.tenantId}::uuid` : Prisma.empty;
  return range
    ? Prisma.sql`${t}."paymentStatus" IN ('paid', 'offline') AND ${t}."createdAt" >= ${range.start}::timestamp AND ${t}."createdAt" <= ${range.end}::timestamp${venue}`
    : Prisma.sql`${t}."paymentStatus" IN ('paid', 'offline')${venue}`;
};

const SESSION_AMOUNT = Prisma.sql`COALESCE(s."finalAmount", s."amount", s."baseAmount", 0)`;

export const exportRevenueData = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  try {
    const { startDate, endDate } = req.query;
    const range = parseRange(startDate, endDate);
    const createdAt = range ? { gte: range.start, lte: range.end } : undefined;

    const [sessions, orders] = await Promise.all([
      prisma.session.findMany({
        where: { paymentStatus: { in: PAID }, createdAt },
        include: { activity: { select: { type: true, name: true } } },
        orderBy: { createdAt: 'asc' },
      }),
      prisma.foodOrder.findMany({
        where: { paymentStatus: { in: PAID }, createdAt },
        include: { items: { include: { menuItem: { select: { name: true } } } } },
        orderBy: { createdAt: 'asc' },
      }),
    ]);

    const csvData = [
      ...sessions.map((session) => ({
        date: session.createdAt.toISOString().split('T')[0],
        type: 'Session',
        category: session.activity?.type || session.activity?.name || session.activityType || 'Unknown',
        customerName: session.customerName || '',
        customerPhone: session.customerPhone || '',
        description: `${session.duration || 0} minutes`,
        paymentMethod: session.paymentStatus === 'offline' ? 'Offline' : 'Online',
        amount: session.finalAmount || session.amount || 0,
        paymentStatus: session.paymentStatus || '',
      })),
      ...orders.map((order) => ({
        date: order.createdAt.toISOString().split('T')[0],
        type: 'Food & Beverages',
        category: 'Food & Beverages',
        customerName: order.customerName || '',
        customerPhone: order.customerPhone || '',
        description: order.items.map((item) => `${item.menuItem?.name || 'Unknown'} x${item.quantity || 1}`).join(', '),
        paymentMethod: order.paymentStatus === 'offline' ? 'Offline' : 'Online',
        amount: order.totalAmount || 0,
        paymentStatus: order.paymentStatus || '',
      })),
    ].sort((a, b) => a.date.localeCompare(b.date));

    const csv = stringify(csvData, {
      header: true,
      columns: ['date', 'type', 'category', 'customerName', 'customerPhone', 'description', 'paymentMethod', 'amount', 'paymentStatus'],
    });

    const startLabel = (startDate as string) || new Date(0).toISOString().split('T')[0];
    const endLabel = (endDate as string) || new Date().toISOString().split('T')[0];
    const filename = `revenue-export-${startLabel}-to-${endLabel}.csv`;

    res.setHeader('Content-Type', 'text/csv');
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
    res.send(csv);
  } catch (error) {
    next(error);
  }
};

interface RevenueRow {
  id: string;
  date: Date;
  type: 'session' | 'order';
  category: string;
  customerName: string;
  customerPhone: string;
  description: string;
  amount: number;
  paymentStatus: string;
  paymentMethod: string;
  activityId: string | null;
}

export const getRevenueData = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  try {
    const { startDate, endDate, page = '1', limit = '50' } = req.query;

    const pageNum = parseInt(page as string, 10) || 1;
    const limitNum = parseInt(limit as string, 10) || 50;
    const skip = (pageNum - 1) * limitNum;

    const range = parseRange(startDate, endDate);

    // One row per paid session or order. Session category = activity type (falls back to stored activityType).
    const revenueUnion = Prisma.sql`
      SELECT s."id"::text AS "id", s."createdAt" AS "date", 'session' AS "type",
             COALESCE(a."type", s."activityType", 'Unknown') AS "category",
             s."customerName", s."customerPhone",
             COALESCE(s."duration", 0)::text || ' minutes' AS "description",
             ${SESSION_AMOUNT}::float8 AS "amount",
             s."paymentStatus",
             CASE WHEN s."paymentStatus" = 'offline' THEN 'Offline' ELSE 'Online' END AS "paymentMethod",
             s."activityId"::text AS "activityId"
      FROM "sessions" s
      LEFT JOIN "activities" a ON a."id" = s."activityId"
      WHERE ${paidWhere('s', range)}
      UNION ALL
      SELECT o."id"::text, o."createdAt", 'order', 'Food & Beverages',
             o."customerName", o."customerPhone",
             (SELECT COUNT(*) FROM "food_order_items" i WHERE i."orderId" = o."id")::text || ' items',
             COALESCE(o."totalAmount", 0)::float8,
             o."paymentStatus",
             CASE WHEN o."paymentStatus" = 'offline' THEN 'Offline' ELSE 'Online' END,
             NULL
      FROM "food_orders" o
      WHERE ${paidWhere('o', range)}
    `;

    const [data, summaryRows, breakdown, trend] = await Promise.all([
      prisma.$queryRaw<RevenueRow[]>`
        SELECT * FROM (${revenueUnion}) r
        ORDER BY r."date" DESC
        OFFSET ${skip} LIMIT ${limitNum}
      `,
      prisma.$queryRaw<
        { totalRevenue: number; sessionRevenue: number; orderRevenue: number; sessionCount: number; orderCount: number }[]
      >`
        SELECT
          COALESCE(SUM(r."amount"), 0)::float8 AS "totalRevenue",
          COALESCE(SUM(r."amount") FILTER (WHERE r."type" = 'session'), 0)::float8 AS "sessionRevenue",
          COALESCE(SUM(r."amount") FILTER (WHERE r."type" = 'order'), 0)::float8 AS "orderRevenue",
          COUNT(*) FILTER (WHERE r."type" = 'session')::int AS "sessionCount",
          COUNT(*) FILTER (WHERE r."type" = 'order')::int AS "orderCount"
        FROM (${revenueUnion}) r
      `,
      prisma.$queryRaw<{ label: string; amount: number }[]>`
        SELECT r."category" AS "label", SUM(r."amount")::float8 AS "amount"
        FROM (${revenueUnion}) r
        GROUP BY r."category"
        ORDER BY "amount" DESC
      `,
      prisma.$queryRaw<{ date: string; revenue: number }[]>`
        SELECT to_char(r."date" AT TIME ZONE 'UTC', 'YYYY-MM-DD') AS "date", SUM(r."amount")::float8 AS "revenue"
        FROM (${revenueUnion}) r
        GROUP BY 1
        ORDER BY 1 ASC
      `,
    ]);

    const summary = summaryRows[0] || { totalRevenue: 0, sessionRevenue: 0, orderRevenue: 0, sessionCount: 0, orderCount: 0 };
    const totalRecords = summary.sessionCount + summary.orderCount;

    res.json({
      data,
      pagination: {
        page: pageNum,
        limit: limitNum,
        total: totalRecords,
        pages: Math.ceil(totalRecords / limitNum),
      },
      summary: {
        ...summary,
        breakdown,
        trend,
      },
    });
  } catch (error) {
    next(error);
  }
};
