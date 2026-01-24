import { Request, Response, NextFunction } from 'express';
import { SessionModel } from '../models/Session.js';
import { FoodOrderModel } from '../models/Order.js';
import { ActivityModel } from '../models/Activity.js';
import { stringify } from 'csv-stringify/sync';

export const exportRevenueData = async (
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const { startDate: startDateParam, endDate: endDateParam } = req.query;

    const sessionQuery: any = {
      paymentStatus: { $in: ['paid', 'offline'] },
    };

    const orderQuery: any = {
      paymentStatus: { $in: ['paid', 'offline'] },
    };

    let start = startDateParam ? new Date(startDateParam as string) : new Date(0);
    let end = endDateParam ? new Date(endDateParam as string) : new Date();

    if (startDateParam && endDateParam) {
      const start = new Date(`${startDateParam}T00:00:00`);
      const end = new Date(`${endDateParam}T23:59:59.999`);

      sessionQuery.createdAt = { $gte: start, $lte: end };
      orderQuery.createdAt = { $gte: start, $lte: end };
    }

    const pageSize = 100;
    let allSessions: any[] = [];
    let allOrders: any[] = [];

    const sessionCount = await SessionModel.countDocuments(sessionQuery);
    const orderCount = await FoodOrderModel.countDocuments(orderQuery);

    const sessionPages = Math.ceil(sessionCount / pageSize);
    const orderPages = Math.ceil(orderCount / pageSize);

    for (let page = 0; page < sessionPages; page++) {
      const sessions = await SessionModel.find(sessionQuery)
        .populate('activityId', 'type name')
        .sort({ createdAt: 1 })
        .skip(page * pageSize)
        .limit(pageSize);

      allSessions = allSessions.concat(sessions);
    }

    for (let page = 0; page < orderPages; page++) {
      const orders = await FoodOrderModel.find(orderQuery)
        .sort({ createdAt: 1 })
        .skip(page * pageSize)
        .limit(pageSize);

      allOrders = allOrders.concat(orders);
    }

    const activityMap = new Map();
    const activityIds = [...new Set(allSessions.map(s => s.activityId?.toString()))];
    const activities = await ActivityModel.find({
      _id: { $in: activityIds.filter(id => id).map(id => id as any) },
    });
    activities.forEach(a => activityMap.set(a._id.toString(), a.type || a.name));

    const csvData: any[] = [];

    allSessions.forEach((session: any) => {
      csvData.push({
        date: new Date(session.createdAt).toISOString().split('T')[0],
        type: 'Session',
        category: activityMap.get(session.activityId?.toString()) || session.activityType || 'Unknown',
        customerName: session.customerName || '',
        customerPhone: session.customerPhone || '',
        description: `${session.duration || 0} minutes`,
        paymentMethod: session.paymentStatus === 'offline' ? 'Offline' : 'Online',
        amount: session.finalAmount || session.amount || 0,
        paymentStatus: session.paymentStatus || '',
      });
    });

    allOrders.forEach((order: any) => {
      const itemsList = order.items?.map((item: any) =>
        `${item.menuItemId?.name || 'Unknown'} x${item.quantity || 1}`
      ).join(', ') || '';

      csvData.push({
        date: new Date(order.createdAt).toISOString().split('T')[0],
        type: 'Food & Beverages',
        category: 'Food & Beverages',
        customerName: order.customerName || '',
        customerPhone: order.customerPhone || '',
        description: itemsList,
        paymentMethod: order.paymentStatus === 'offline' ? 'Offline' : 'Online',
        amount: order.totalAmount || 0,
        paymentStatus: order.paymentStatus || '',
      });
    });

    csvData.sort((a, b) => {
      const dateA = new Date(a.date);
      const dateB = new Date(b.date);
      return dateA.getTime() - dateB.getTime();
    });

    const csv = stringify(csvData, {
      header: true,
      columns: ['date', 'type', 'category', 'customerName', 'customerPhone', 'description', 'paymentMethod', 'amount', 'paymentStatus'],
    });

    const filename = `revenue-export-${start.toISOString().split('T')[0]}-to-${end.toISOString().split('T')[0]}.csv`;

    res.setHeader('Content-Type', 'text/csv');
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
    res.send(csv);
  } catch (error) {
    next(error);
  }
};

export const getRevenueData = async (
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const { startDate, endDate, page = '1', limit = '50' } = req.query;

    const pageNum = parseInt(page as string, 10);
    const limitNum = parseInt(limit as string, 10);
    const skip = (pageNum - 1) * limitNum;

    // Build filters
    const sessionMatch: any = { paymentStatus: { $in: ['paid', 'offline'] } };
    const orderMatch: any = { paymentStatus: { $in: ['paid', 'offline'] } };

    if (startDate && endDate) {
      const start = new Date(`${startDate}T00:00:00`);
      const end = new Date(`${endDate}T23:59:59.999`);
      sessionMatch.createdAt = { $gte: start, $lte: end };
      orderMatch.createdAt = { $gte: start, $lte: end };
    }

    // Pipeline for paginated data
    const pipeline: any[] = [
      { $match: sessionMatch },
      {
        $project: {
          id: { $toString: '$_id' },
          date: '$createdAt',
          type: { $literal: 'session' },
          category: { $ifNull: ['$activityType', 'Unknown'] },
          customerName: '$customerName',
          customerPhone: '$customerPhone',
          description: { $concat: [{ $toString: { $ifNull: ['$duration', 0] } }, ' minutes'] },
          amount: { $ifNull: ['$finalAmount', { $ifNull: ['$amount', { $ifNull: ['$baseAmount', 0] }] }] },
          paymentStatus: '$paymentStatus',
          paymentMethod: { $cond: [{ $eq: ['$paymentStatus', 'offline'] }, 'Offline', 'Online'] },
          activityId: 1
        }
      },
      {
        $unionWith: {
          coll: 'foodorders',
          pipeline: [
            { $match: orderMatch },
            {
              $project: {
                id: { $toString: '$_id' },
                date: '$createdAt',
                type: { $literal: 'order' },
                category: { $literal: 'Food & Beverages' },
                customerName: '$customerName',
                customerPhone: '$customerPhone',
                description: { $concat: [{ $toString: { $size: { $ifNull: ['$items', []] } } }, ' items'] },
                amount: { $ifNull: ['$totalAmount', 0] },
                paymentStatus: '$paymentStatus',
                paymentMethod: { $cond: [{ $eq: ['$paymentStatus', 'offline'] }, 'Offline', 'Online'] }
              }
            }
          ]
        }
      },
      { $sort: { date: -1 } }
    ];

    // Data execution
    const dataPipeline = [...pipeline, { $skip: skip }, { $limit: limitNum }];
    const allData = await SessionModel.aggregate(dataPipeline);

    // Populate activity names for session types (aggregation doesn't populate automatically)
    const activityIds = allData.filter(d => d.type === 'session' && d.activityId).map(d => d.activityId);
    const activities = await ActivityModel.find({ _id: { $in: activityIds } });
    const activityMap = new Map(activities.map(a => [a._id.toString(), a.type || a.name]));

    const formattedData = allData.map(d => ({
      ...d,
      category: d.type === 'session' ? (activityMap.get(d.activityId?.toString()) || d.category) : d.category
    }));

    // Summary/Stats execution
    const summaryPipeline: any[] = [
      { $match: sessionMatch },
      {
        $project: {
          type: { $literal: 'session' },
          amount: { $ifNull: ['$finalAmount', { $ifNull: ['$amount', { $ifNull: ['$baseAmount', 0] }] }] }
        }
      },
      {
        $unionWith: {
          coll: 'foodorders',
          pipeline: [
            { $match: orderMatch },
            {
              $project: {
                type: { $literal: 'order' },
                amount: { $ifNull: ['$totalAmount', 0] }
              }
            }
          ]
        }
      },
      {
        $group: {
          _id: null,
          totalRevenue: { $sum: '$amount' },
          sessionRevenue: { $sum: { $cond: [{ $eq: ['$type', 'session'] }, '$amount', 0] } },
          orderRevenue: { $sum: { $cond: [{ $eq: ['$type', 'order'] }, '$amount', 0] } },
          sessionCount: { $sum: { $cond: [{ $eq: ['$type', 'session'] }, 1, 0] } },
          orderCount: { $sum: { $cond: [{ $eq: ['$type', 'order'] }, 1, 0] } }
        }
      }
    ];

    const summaryResults = await SessionModel.aggregate(summaryPipeline);
    const summary = summaryResults[0] || {
      totalRevenue: 0, sessionRevenue: 0, orderRevenue: 0, sessionCount: 0, orderCount: 0
    };
    if (summary._id) delete summary._id;

    // Breakdown aggregation
    const breakdownPipeline: any[] = [
      { $match: sessionMatch },
      {
        $project: {
          category: { $ifNull: ['$activityType', 'Unknown'] },
          amount: { $ifNull: ['$finalAmount', { $ifNull: ['$amount', { $ifNull: ['$baseAmount', 0] }] }] },
          activityId: 1
        }
      },
      {
        $unionWith: {
          coll: 'foodorders',
          pipeline: [
            { $match: orderMatch },
            {
              $project: {
                category: { $literal: 'Food & Beverages' },
                amount: { $ifNull: ['$totalAmount', 0] }
              }
            }
          ]
        }
      },
      {
        $group: {
          _id: '$category',
          amount: { $sum: '$amount' },
          activityId: { $first: '$activityId' }
        }
      }
    ];

    const breakdownData = await SessionModel.aggregate(breakdownPipeline);

    // Resolve activity names for breakdown
    const breakdownActivityIds = breakdownData.filter(d => d.activityId).map(d => d.activityId);
    const breakdownActivities = await ActivityModel.find({ _id: { $in: breakdownActivityIds } });
    const breakdownActivityMap = new Map(breakdownActivities.map(a => [a._id.toString(), a.type || a.name]));

    const formattedBreakdown = breakdownData.map(d => ({
      label: d._id === 'Unknown' && d.activityId ? (breakdownActivityMap.get(d.activityId.toString()) || 'Unknown') : d._id,
      amount: d.amount
    })).sort((a, b) => b.amount - a.amount);

    // Daily trend aggregation
    const trendPipeline: any[] = [
      { $match: sessionMatch },
      {
        $project: {
          date: { $dateToString: { format: '%Y-%m-%d', date: '$createdAt' } },
          amount: { $ifNull: ['$finalAmount', { $ifNull: ['$amount', { $ifNull: ['$baseAmount', 0] }] }] }
        }
      },
      {
        $unionWith: {
          coll: 'foodorders',
          pipeline: [
            { $match: orderMatch },
            {
              $project: {
                date: { $dateToString: { format: '%Y-%m-%d', date: '$createdAt' } },
                amount: { $ifNull: ['$totalAmount', 0] }
              }
            }
          ]
        }
      },
      {
        $group: {
          _id: '$date',
          revenue: { $sum: '$amount' }
        }
      },
      { $sort: { _id: 1 } },
      {
        $project: {
          date: '$_id',
          revenue: 1,
          _id: 0
        }
      }
    ];

    const trendData = await SessionModel.aggregate(trendPipeline);

    const totalRecords = summary.sessionCount + summary.orderCount;

    res.json({
      data: formattedData,
      pagination: {
        page: pageNum,
        limit: limitNum,
        total: totalRecords,
        pages: Math.ceil(totalRecords / limitNum),
      },
      summary: {
        ...summary,
        breakdown: formattedBreakdown,
        trend: trendData
      }
    });
  } catch (error) {
    next(error);
  }
};
