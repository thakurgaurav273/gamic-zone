import { Request, Response, NextFunction } from 'express';
import { RateError, cleanUnitPricing } from '../lib/rates.js';
import { Prisma } from '@prisma/client';
import { parse } from 'csv-parse/sync';
import { stringify } from 'csv-stringify/sync';
import { AuthRequest } from '../middleware/auth.js';
import { prisma } from '../config/database.js';
import { AppError } from '../middleware/errorHandler.js';
import { isUuid } from '../types/domain.js';
import { defaultScopeOrThrow } from '../lib/tenantScope.js';

// ─── Shared helpers ─────────────────────────────────────────

const userSelect = { select: { id: true, name: true, username: true } } as const;
const categorySelect = { select: { id: true, name: true, type: true } } as const;

const ITEM_STRING_FIELDS = [
  'name', 'sku', 'categoryId', 'type', 'description', 'brand', 'itemModel', 'status',
  'stockTracking', 'unit', 'location', 'serialNumber', 'barcode', 'imageUrl', 'notes',
] as const;
const ITEM_NUMBER_FIELDS = ['currentStock', 'minStockLevel', 'maxStockLevel', 'costPrice', 'sellingPrice'] as const;
const ITEM_DATE_FIELDS = ['purchaseDate', 'warrantyExpiry'] as const;

const toNumber = (v: unknown): number | null => {
  if (v === null || v === '' || v === undefined) return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
};
const toDate = (v: unknown): Date | null => {
  if (!v) return null;
  const d = new Date(v as string);
  return Number.isNaN(d.getTime()) ? null : d;
};

/**
 * Whitelist + coerce request bodies (Mongoose used to cast "12" -> 12 and "2024-01-01" -> Date,
 * and silently drop unknown keys; Prisma rejects all of those).
 */
const normalizeItemData = (body: any) => {
  const data: any = {};
  for (const key of ITEM_STRING_FIELDS) if (body[key] !== undefined) data[key] = body[key] === null ? null : String(body[key]).trim();
  for (const key of ITEM_NUMBER_FIELDS) if (body[key] !== undefined) data[key] = toNumber(body[key]);
  for (const key of ITEM_DATE_FIELDS) if (body[key] !== undefined) data[key] = toDate(body[key]);
  if (data.sku) data.sku = data.sku.toUpperCase();
  if (data.serialNumber) data.serialNumber = data.serialNumber.toUpperCase();
  return data;
};

const normalizeMaintenanceData = (body: any) => {
  const data: any = {};
  for (const key of ['inventoryItemId', 'serviceInstanceId', 'type', 'status', 'title', 'description', 'notes']) {
    if (body[key] !== undefined) data[key] = body[key] === '' ? null : body[key];
  }
  for (const key of ['scheduledDate', 'completedDate', 'nextMaintenanceDate']) {
    if (body[key] !== undefined) data[key] = toDate(body[key]);
  }
  if (body.cost !== undefined) data.cost = toNumber(body.cost);
  if (body.partsReplaced !== undefined) {
    data.partsReplaced = Array.isArray(body.partsReplaced) ? body.partsReplaced.map((p: any) => String(p).trim()) : [];
  }
  return data;
};

/** Shared search/filter for item listing and stats. */
const itemWhere = (q: Record<string, unknown>): Prisma.InventoryItemWhereInput => {
  const where: Prisma.InventoryItemWhereInput = {};
  if (q.categoryId) where.categoryId = String(q.categoryId);
  if (q.type) where.type = String(q.type);
  if (q.status) where.status = String(q.status);
  if (q.search) {
    const contains = String(q.search);
    where.OR = [
      { name: { contains, mode: 'insensitive' } },
      { sku: { contains, mode: 'insensitive' } },
      { description: { contains, mode: 'insensitive' } },
    ];
  }
  return where;
};

/** currentStock <= minStockLevel (column-to-column comparison). */
const lowStockWhere: Prisma.InventoryItemWhereInput = {
  stockTracking: 'quantity',
  currentStock: { lte: prisma.inventoryItem.fields.minStockLevel },
};

const assignmentInclude = {
  inventoryItem: { select: { id: true, name: true, sku: true, type: true, status: true } },
  serviceInstance: { select: { id: true, name: true, status: true } },
  assignedBy: userSelect,
  unassignedBy: userSelect,
} as const;

const maintenanceInclude = {
  inventoryItem: { select: { id: true, name: true, sku: true } },
  serviceInstance: { select: { id: true, name: true } },
  performedBy: userSelect,
} as const;

const paginate = (page: unknown, limit: unknown) => {
  const pageNum = parseInt(String(page ?? '1'), 10) || 1;
  const limitNum = parseInt(String(limit ?? '50'), 10) || 50;
  return { pageNum, limitNum, skip: (pageNum - 1) * limitNum };
};

// ─── Categories ─────────────────────────────────────────────

export const getAllCategories = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  try {
    res.json(await prisma.inventoryCategory.findMany({ orderBy: { name: 'asc' } }));
  } catch (error) {
    next(error);
  }
};

export const createCategory = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  try {
    const { name, type, description } = req.body;
    const category = await prisma.inventoryCategory.create({ data: { name: String(name).trim(), type, description } });
    res.status(201).json(category);
  } catch (error) {
    next(error);
  }
};

export const updateCategory = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  try {
    const { id } = req.params;
    const existing = await prisma.inventoryCategory.findUnique({ where: { id } });
    if (!existing) {
      throw new AppError('Category not found', 404);
    }
    const { name, type, description } = req.body;
    const category = await prisma.inventoryCategory.update({ where: { id }, data: { name, type, description } });
    res.json(category);
  } catch (error) {
    next(error);
  }
};

export const deleteCategory = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  try {
    const { id } = req.params;

    const itemsCount = await prisma.inventoryItem.count({ where: { categoryId: id } });
    if (itemsCount > 0) {
      throw new AppError(`Cannot delete category: ${itemsCount} item(s) are using this category`, 400);
    }

    const existing = await prisma.inventoryCategory.findUnique({ where: { id } });
    if (!existing) {
      throw new AppError('Category not found', 404);
    }

    await prisma.inventoryCategory.delete({ where: { id } });
    res.json({ message: 'Category deleted successfully' });
  } catch (error) {
    next(error);
  }
};

// ─── Items ──────────────────────────────────────────────────

export const getInventoryStats = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  try {
    const where = itemWhere(req.query);

    const [totalItems, equipment, consumables, lowStock] = await Promise.all([
      prisma.inventoryItem.count({ where }),
      prisma.inventoryItem.count({ where: { ...where, type: 'equipment' } }),
      prisma.inventoryItem.count({ where: { ...where, type: 'consumable' } }),
      prisma.inventoryItem.count({ where: { AND: [where, lowStockWhere] } }),
    ]);

    res.json({ totalItems, equipment, consumables, lowStock });
  } catch (error) {
    next(error);
  }
};

export const getAllInventoryItems = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  try {
    const { lowStock, page, limit } = req.query;
    const where = itemWhere(req.query);
    const { pageNum, limitNum, skip } = paginate(page, limit);

    const [items, total, lowStockItems] = await Promise.all([
      prisma.inventoryItem.findMany({
        where,
        include: { category: categorySelect },
        orderBy: { name: 'asc' },
        skip,
        take: limitNum,
      }),
      prisma.inventoryItem.count({ where }),
      lowStock === 'true'
        ? prisma.inventoryItem.findMany({
            where: lowStockWhere,
            include: { category: categorySelect },
            orderBy: { currentStock: 'asc' },
          })
        : Promise.resolve(undefined),
    ]);

    res.json({
      items,
      pagination: { page: pageNum, limit: limitNum, total, pages: Math.ceil(total / limitNum) },
      lowStockItems,
    });
  } catch (error) {
    next(error);
  }
};

export const getInventoryItemById = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  try {
    const { id } = req.params;
    const item = await prisma.inventoryItem.findUnique({
      where: { id },
      include: {
        category: categorySelect,
        assignments: {
          where: { isActive: true },
          include: { serviceInstance: { select: { id: true, name: true, status: true } } },
        },
        maintenanceLogs: { orderBy: { createdAt: 'desc' }, take: 10, include: { performedBy: userSelect } },
        stockTransactions: { orderBy: { createdAt: 'desc' }, take: 20, include: { performedBy: userSelect } },
      },
    });

    if (!item) {
      throw new AppError('Inventory item not found', 404);
    }

    res.json(item);
  } catch (error) {
    next(error);
  }
};

export const createInventoryItem = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  try {
    const data = normalizeItemData(req.body);
    if (!data.name) {
      throw new AppError('Name is required', 400);
    }
    if (!data.sku) {
      const prefix = data.name.substring(0, 3).toUpperCase().replace(/\s/g, '');
      const random = Math.floor(Math.random() * 10000).toString().padStart(4, '0');
      data.sku = `${prefix}-${random}`;
    }

    const item = await prisma.inventoryItem.create({
      data: data as Prisma.InventoryItemUncheckedCreateInput,
      include: { category: categorySelect },
    });
    res.status(201).json(item);
  } catch (error) {
    next(error);
  }
};

export const updateInventoryItem = async (req: AuthRequest, res: Response, next: NextFunction): Promise<void> => {
  try {
    const { id } = req.params;

    let data: any = normalizeItemData(req.body);
    if (req.user?.role === 'chef') {
      if (Object.keys(req.body).length > 1 || !('currentStock' in req.body)) {
        throw new AppError('Chefs can only update currentStock field', 403);
      }
      data = { currentStock: toNumber(req.body.currentStock) };
    }

    const existing = await prisma.inventoryItem.findUnique({ where: { id } });
    if (!existing) {
      throw new AppError('Inventory item not found', 404);
    }

    const item = await prisma.inventoryItem.update({
      where: { id },
      data,
      include: { category: categorySelect },
    });
    res.json(item);
  } catch (error) {
    next(error);
  }
};

export const deleteInventoryItem = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  try {
    const { id } = req.params;

    const activeAssignments = await prisma.equipmentAssignment.count({ where: { inventoryItemId: id, isActive: true } });
    if (activeAssignments > 0) {
      throw new AppError('Cannot delete item: It has active equipment assignments', 400);
    }

    const existing = await prisma.inventoryItem.findUnique({ where: { id } });
    if (!existing) {
      throw new AppError('Inventory item not found', 404);
    }

    // Assignment history, maintenance logs and stock transactions cascade with the item
    await prisma.inventoryItem.delete({ where: { id } });
    res.json({ message: 'Inventory item deleted successfully' });
  } catch (error) {
    next(error);
  }
};

export const bulkDeleteItems = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  try {
    const { ids } = req.body;

    if (!Array.isArray(ids) || ids.length === 0) {
      throw new AppError('Array of item IDs is required', 400);
    }

    const validIds = ids.filter(isUuid);
    if (validIds.length === 0) {
      throw new AppError('No valid item IDs provided', 400);
    }

    const activeAssignments = await prisma.equipmentAssignment.count({
      where: { inventoryItemId: { in: validIds }, isActive: true },
    });
    if (activeAssignments > 0) {
      throw new AppError(`Cannot delete ${activeAssignments} item(s): They have active equipment assignments`, 400);
    }

    const result = await prisma.inventoryItem.deleteMany({ where: { id: { in: validIds } } });

    res.json({ message: `${result.count} item(s) deleted successfully`, deletedCount: result.count });
  } catch (error) {
    next(error);
  }
};

// ─── Equipment assignments ──────────────────────────────────

export const getEquipmentAssignments = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  try {
    const { serviceInstanceId, inventoryItemId, active } = req.query;

    const assignments = await prisma.equipmentAssignment.findMany({
      where: {
        ...(serviceInstanceId ? { serviceInstanceId: String(serviceInstanceId) } : {}),
        ...(inventoryItemId ? { inventoryItemId: String(inventoryItemId) } : {}),
        ...(active !== undefined ? { isActive: active === 'true' } : {}),
      },
      include: assignmentInclude,
      orderBy: { assignedAt: 'desc' },
    });

    res.json(assignments);
  } catch (error) {
    next(error);
  }
};

export const assignEquipment = async (req: AuthRequest, res: Response, next: NextFunction): Promise<void> => {
  try {
    const { inventoryItemId, serviceInstanceId, notes } = req.body;

    if (!inventoryItemId || !serviceInstanceId) {
      throw new AppError('inventoryItemId and serviceInstanceId are required', 400);
    }

    const item = await prisma.inventoryItem.findUnique({ where: { id: inventoryItemId } });
    if (!item) {
      throw new AppError('Inventory item not found', 404);
    }
    if (item.status === 'retired' || item.status === 'maintenance') {
      throw new AppError(`Cannot assign item: Item status is ${item.status}`, 400);
    }

    const serviceInstance = await prisma.activityUnit.findUnique({ where: { id: serviceInstanceId } });
    if (!serviceInstance) {
      throw new AppError('Service instance not found', 404);
    }

    const existingAssignment = await prisma.equipmentAssignment.findFirst({
      where: { inventoryItemId, isActive: true },
    });
    if (existingAssignment) {
      throw new AppError('Item is already assigned to another service instance', 400);
    }

    const assignment = await prisma.equipmentAssignment.create({
      data: { inventoryItemId, serviceInstanceId, assignedById: req.user?.id ?? null, notes },
      include: assignmentInclude,
    });

    res.status(201).json(assignment);
  } catch (error) {
    next(error);
  }
};

export const unassignEquipment = async (req: AuthRequest, res: Response, next: NextFunction): Promise<void> => {
  try {
    const { id } = req.params;

    const assignment = await prisma.equipmentAssignment.findUnique({ where: { id } });
    if (!assignment) {
      throw new AppError('Assignment not found', 404);
    }
    if (!assignment.isActive) {
      throw new AppError('Assignment is already inactive', 400);
    }

    const updated = await prisma.equipmentAssignment.update({
      where: { id },
      data: { isActive: false, unassignedAt: new Date(), unassignedById: req.user?.id ?? null },
      include: assignmentInclude,
    });

    res.json(updated);
  } catch (error) {
    next(error);
  }
};

// ─── Maintenance ────────────────────────────────────────────

export const getMaintenanceLogs = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  try {
    const { inventoryItemId, serviceInstanceId, status, type, page, limit } = req.query;
    const { pageNum, limitNum, skip } = paginate(page, limit);

    const where: Prisma.MaintenanceLogWhereInput = {
      ...(inventoryItemId ? { inventoryItemId: String(inventoryItemId) } : {}),
      ...(serviceInstanceId ? { serviceInstanceId: String(serviceInstanceId) } : {}),
      ...(status ? { status: String(status) } : {}),
      ...(type ? { type: String(type) } : {}),
    };

    const [logs, total] = await Promise.all([
      prisma.maintenanceLog.findMany({
        where,
        include: maintenanceInclude,
        orderBy: { createdAt: 'desc' },
        skip,
        take: limitNum,
      }),
      prisma.maintenanceLog.count({ where }),
    ]);

    res.json({
      logs,
      pagination: { page: pageNum, limit: limitNum, total, pages: Math.ceil(total / limitNum) },
    });
  } catch (error) {
    next(error);
  }
};

export const createMaintenanceLog = async (req: AuthRequest, res: Response, next: NextFunction): Promise<void> => {
  try {
    const log = await prisma.maintenanceLog.create({
      data: { ...normalizeMaintenanceData(req.body), performedById: req.user?.id ?? null } as Prisma.MaintenanceLogUncheckedCreateInput,
      include: maintenanceInclude,
    });
    res.status(201).json(log);
  } catch (error) {
    next(error);
  }
};

export const updateMaintenanceLog = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  try {
    const { id } = req.params;
    const existing = await prisma.maintenanceLog.findUnique({ where: { id } });
    if (!existing) {
      throw new AppError('Maintenance log not found', 404);
    }

    const log = await prisma.maintenanceLog.update({
      where: { id },
      data: normalizeMaintenanceData(req.body),
      include: maintenanceInclude,
    });
    res.json(log);
  } catch (error) {
    next(error);
  }
};

// ─── Stock transactions ─────────────────────────────────────

export const getStockTransactions = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  try {
    const { inventoryItemId, type, reason, startDate, endDate, page, limit } = req.query;
    const { pageNum, limitNum, skip } = paginate(page, limit);

    const where: Prisma.StockTransactionWhereInput = {
      ...(inventoryItemId ? { inventoryItemId: String(inventoryItemId) } : {}),
      ...(type ? { type: String(type) } : {}),
      ...(reason ? { reason: String(reason) } : {}),
      ...(startDate || endDate
        ? {
            createdAt: {
              ...(startDate ? { gte: new Date(startDate as string) } : {}),
              ...(endDate ? { lte: new Date(endDate as string) } : {}),
            },
          }
        : {}),
    };

    const [transactions, total] = await Promise.all([
      prisma.stockTransaction.findMany({
        where,
        include: {
          inventoryItem: { select: { id: true, name: true, sku: true, unit: true } },
          performedBy: userSelect,
        },
        orderBy: { createdAt: 'desc' },
        skip,
        take: limitNum,
      }),
      prisma.stockTransaction.count({ where }),
    ]);

    res.json({
      transactions,
      pagination: { page: pageNum, limit: limitNum, total, pages: Math.ceil(total / limitNum) },
    });
  } catch (error) {
    next(error);
  }
};

export const createStockTransaction = async (req: AuthRequest, res: Response, next: NextFunction): Promise<void> => {
  try {
    const { inventoryItemId, type, reason, notes } = req.body;
    const quantity = toNumber(req.body.quantity);
    const unitPrice = toNumber(req.body.unitPrice);

    if (!inventoryItemId || !quantity || !type || !reason) {
      throw new AppError('inventoryItemId, quantity, type, and reason are required', 400);
    }

    // Stock check + transaction + stock update are atomic (the Mongo version could log a
    // transaction and then fail the stock check, leaving the two out of sync).
    const transaction = await prisma.$transaction(async (tx) => {
      const item = await tx.inventoryItem.findUnique({ where: { id: inventoryItemId } });
      if (!item) {
        throw new AppError('Inventory item not found', 404);
      }

      if (item.stockTracking === 'quantity' && item.currentStock != null) {
        const newStock = item.currentStock + quantity;
        if (newStock < 0) {
          throw new AppError('Insufficient stock', 400);
        }
        await tx.inventoryItem.update({ where: { id: item.id }, data: { currentStock: newStock } });
      }

      return tx.stockTransaction.create({
        data: {
          inventoryItemId,
          quantity,
          type,
          reason,
          unitPrice,
          totalAmount: unitPrice ? unitPrice * Math.abs(quantity) : null,
          performedById: req.user?.id ?? null,
          notes,
        },
        include: {
          inventoryItem: { select: { id: true, name: true, sku: true, unit: true, currentStock: true } },
          performedBy: userSelect,
        },
      });
    });

    res.status(201).json(transaction);
  } catch (error) {
    next(error);
  }
};

// ─── Service instances (activity units) ─────────────────────

export const updateServiceInstance = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  try {
    const { id } = req.params;
    const existing = await prisma.activityUnit.findUnique({ where: { id } });
    if (!existing) {
      throw new AppError('Service instance not found', 404);
    }

    const data: any = {};
    for (const key of ['name', 'status', 'location', 'notes']) {
      if (req.body[key] !== undefined) data[key] = req.body[key];
    }
    try {
      Object.assign(data, cleanUnitPricing(req.body ?? {}));
    } catch (e) {
      if (e instanceof RateError) throw new AppError(e.message, 400, 'invalid_station', { field: e.field });
      throw e;
    }

    const unit = await prisma.activityUnit.update({
      where: { id },
      data,
      include: {
        activity: { select: { id: true, name: true, type: true } },
        equipmentAssignments: {
          where: { isActive: true },
          include: { inventoryItem: { select: { id: true, name: true, sku: true, type: true, status: true } } },
        },
      },
    });

    const { equipmentAssignments, ...rest } = unit;
    res.json({ ...rest, assignedEquipment: equipmentAssignments.map((a) => a.inventoryItem) });
  } catch (error) {
    next(error);
  }
};

export const getServiceInstanceDetails = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  try {
    const unit = await prisma.activityUnit.findUnique({
      where: { id: req.params.id },
      include: {
        activity: { select: { id: true, name: true, type: true } },
        equipmentAssignments: {
          where: { isActive: true },
          include: {
            inventoryItem: {
              select: { id: true, name: true, sku: true, type: true, status: true, brand: true, itemModel: true },
            },
            assignedBy: userSelect,
          },
        },
        maintenanceLogs: { orderBy: { createdAt: 'desc' }, take: 10, include: { performedBy: userSelect } },
      },
    });

    if (!unit) {
      throw new AppError('Service instance not found', 404);
    }

    const { equipmentAssignments, ...rest } = unit;
    res.json({ ...rest, assignedEquipment: equipmentAssignments });
  } catch (error) {
    next(error);
  }
};

// ─── CSV import / export ────────────────────────────────────

const isoDate = (d: Date | null) => (d ? d.toISOString().split('T')[0] : '');

export const exportInventoryItems = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  try {
    const items = await prisma.inventoryItem.findMany({
      include: { category: { select: { name: true } } },
      orderBy: { name: 'asc' },
    });

    const csvData = items.map((item) => ({
      name: item.name || '',
      sku: item.sku || '',
      category: item.category?.name || '',
      type: item.type || '',
      description: item.description || '',
      brand: item.brand || '',
      itemModel: item.itemModel || '',
      status: item.status || '',
      stockTracking: item.stockTracking || '',
      currentStock: item.currentStock ?? '',
      minStockLevel: item.minStockLevel ?? '',
      maxStockLevel: item.maxStockLevel ?? '',
      unit: item.unit || '',
      location: item.location || '',
      costPrice: item.costPrice ?? '',
      sellingPrice: item.sellingPrice ?? '',
      purchaseDate: isoDate(item.purchaseDate),
      warrantyExpiry: isoDate(item.warrantyExpiry),
      serialNumber: item.serialNumber || '',
      barcode: item.barcode || '',
      notes: item.notes || '',
    }));

    const csv = stringify(csvData, {
      header: true,
      columns: [
        'name', 'sku', 'category', 'type', 'description', 'brand', 'itemModel',
        'status', 'stockTracking', 'currentStock', 'minStockLevel', 'maxStockLevel',
        'unit', 'location', 'costPrice', 'sellingPrice', 'purchaseDate',
        'warrantyExpiry', 'serialNumber', 'barcode', 'notes',
      ],
    });

    res.setHeader('Content-Type', 'text/csv');
    res.setHeader('Content-Disposition', 'attachment; filename=inventory-export.csv');
    res.send(csv);
  } catch (error) {
    next(error);
  }
};

export const importInventoryItems = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  try {
    if (!req.file) {
      throw new AppError('No file uploaded', 400);
    }

    const records = parse(req.file.buffer.toString('utf-8'), {
      columns: true,
      skip_empty_lines: true,
      trim: true,
    }) as any[];

    const results = { success: 0, failed: 0, errors: [] as string[] };

    for (let i = 0; i < records.length; i++) {
      const record = records[i];
      try {
        if (!record.name || !record.sku) {
          results.failed++;
          results.errors.push(`Row ${i + 2}: Missing required fields (name or SKU)`);
          continue;
        }

        const { tenantId } = await defaultScopeOrThrow();
        let category = record.category
          ? await prisma.inventoryCategory.findUnique({ where: { tenantId_name: { tenantId, name: record.category } } })
          : null;
        if (!category && record.category) {
          category = await prisma.inventoryCategory.create({
            data: { name: record.category, type: record.type === 'equipment' ? 'gaming-equipment' : 'other' },
          });
        }

        if (!category) {
          results.failed++;
          results.errors.push(`Row ${i + 2}: Category not found and could not be created`);
          continue;
        }

        const itemData = normalizeItemData({
          name: record.name,
          sku: record.sku,
          categoryId: category.id,
          type: record.type || 'other',
          description: record.description || '',
          brand: record.brand || '',
          itemModel: record.itemModel || record.model || '',
          status: record.status || 'active',
          stockTracking: record.stockTracking || 'none',
          location: record.location || '',
          unit: record.unit || 'pieces',
          notes: record.notes || '',
          ...(record.currentStock ? { currentStock: record.currentStock } : {}),
          ...(record.minStockLevel ? { minStockLevel: record.minStockLevel } : {}),
          ...(record.maxStockLevel ? { maxStockLevel: record.maxStockLevel } : {}),
          ...(record.costPrice ? { costPrice: record.costPrice } : {}),
          ...(record.sellingPrice ? { sellingPrice: record.sellingPrice } : {}),
          ...(record.purchaseDate ? { purchaseDate: record.purchaseDate } : {}),
          ...(record.warrantyExpiry ? { warrantyExpiry: record.warrantyExpiry } : {}),
          ...(record.serialNumber ? { serialNumber: record.serialNumber } : {}),
          ...(record.barcode ? { barcode: record.barcode } : {}),
        });

        await prisma.inventoryItem.upsert({
          where: { tenantId_sku: { tenantId, sku: itemData.sku } },
          update: itemData,
          create: itemData as Prisma.InventoryItemUncheckedCreateInput,
        });

        results.success++;
      } catch (error: any) {
        results.failed++;
        results.errors.push(`Row ${i + 2}: ${error.message || 'Unknown error'}`);
      }
    }

    res.json({ message: `Import completed: ${results.success} succeeded, ${results.failed} failed`, results });
  } catch (error) {
    next(error);
  }
};
