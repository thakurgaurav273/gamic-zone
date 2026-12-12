import { resolveCustomer } from '../middleware/customerAuth.js';
import { Request, Response, NextFunction } from 'express';
import { Prisma, FoodOrder, FoodOrderItem } from '@prisma/client';
import { prisma } from '../config/database.js';
import { issueGuestToken } from '../lib/guestAccess.js';
import { AppError } from '../middleware/errorHandler.js';
import { isUuid } from '../types/domain.js';

const ORDER_STATUSES = ['pending', 'preparing', 'ready', 'served', 'cancelled'];

const CATEGORY_FIELDS = ['name', 'slug', 'description', 'order', 'isActive'] as const;
const MENU_ITEM_FIELDS = ['name', 'category', 'description', 'price', 'available', 'imageUrl'] as const;

const pick = <K extends string>(body: any, keys: readonly K[]) => {
  const data: any = {};
  for (const key of keys) if (body?.[key] !== undefined) data[key] = body[key];
  return data;
};

const itemInclude = { items: { include: { menuItem: { select: { name: true } } } } } as const;
type OrderWithItems = FoodOrder & { items: (FoodOrderItem & { menuItem?: { name: string } | null })[] };

const serializeItems = (order: OrderWithItems) =>
  order.items.map((item) => ({
    id: item.id,
    menuItemId: item.menuItemId,
    name: item.menuItem?.name,
    quantity: item.quantity,
    price: item.price,
    notes: item.notes,
  }));

// ─── Categories ─────────────────────────────────────────────

export const getAllCategories = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  try {
    const orderBy = [{ order: 'asc' as const }, { name: 'asc' as const }];
    let categories = await prisma.menuCategory.findMany({ orderBy });

    // Seed default categories if none exist
    if (categories.length === 0) {
      await prisma.menuCategory.createMany({
        data: [
          { name: 'Chinese', slug: 'chinese', order: 1 },
          { name: 'Sandwiches', slug: 'sandwiches', order: 2 },
          { name: 'Pasta', slug: 'pasta', order: 3 },
          { name: 'Beverages', slug: 'beverages', order: 4 },
        ],
        skipDuplicates: true,
      });
      categories = await prisma.menuCategory.findMany({ orderBy });
    }

    res.json(categories);
  } catch (error) {
    next(error);
  }
};

export const createCategory = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  try {
    const { name, slug, description, order } = req.body;
    const category = await prisma.menuCategory.create({
      data: {
        name: String(name).trim(),
        slug: (slug || String(name).toLowerCase().replace(/\s+/g, '-')).trim().toLowerCase(),
        description,
        order: order || 0,
      },
    });
    res.status(201).json(category);
  } catch (error) {
    next(error);
  }
};

export const updateCategory = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  try {
    const { id } = req.params;
    const existing = await prisma.menuCategory.findUnique({ where: { id } });
    if (!existing) {
      throw new AppError('Category not found', 404);
    }
    const data = pick(req.body, CATEGORY_FIELDS);
    if (data.slug) data.slug = String(data.slug).trim().toLowerCase();

    const category = await prisma.$transaction(async (tx) => {
      const updated = await tx.menuCategory.update({ where: { id }, data });
      // Menu items reference categories by slug; keep them in sync on rename
      if (data.slug && data.slug !== existing.slug) {
        await tx.menuItem.updateMany({ where: { category: existing.slug }, data: { category: data.slug } });
      }
      return updated;
    });

    res.json(category);
  } catch (error) {
    next(error);
  }
};

export const deleteCategory = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  try {
    const { id } = req.params;

    const category = await prisma.menuCategory.findUnique({ where: { id } });
    if (!category) {
      throw new AppError('Category not found', 404);
    }

    const itemsCount = await prisma.menuItem.count({ where: { category: category.slug } });
    if (itemsCount > 0) {
      throw new AppError(
        `Cannot delete category "${category.name}" as it is being used by ${itemsCount} menu items.`,
        400
      );
    }

    await prisma.menuCategory.delete({ where: { id } });
    res.json({ message: 'Category deleted successfully' });
  } catch (error) {
    next(error);
  }
};

// ─── Menu items ─────────────────────────────────────────────

export const getAllMenuItems = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  try {
    const availableOnly = req.query.available === 'true';
    const page = parseInt(req.query.page as string) || 1;
    const limit = parseInt(req.query.limit as string) || 20;
    const search = req.query.search as string;
    const category = req.query.category as string;

    const where: Prisma.MenuItemWhereInput = {
      ...(availableOnly ? { available: true } : {}),
      ...(search ? { name: { contains: search, mode: 'insensitive' } } : {}),
      ...(category && category !== 'all' ? { category } : {}),
    };

    const [total, items] = await Promise.all([
      prisma.menuItem.count({ where }),
      prisma.menuItem.findMany({
        where,
        orderBy: [{ category: 'asc' }, { name: 'asc' }],
        skip: (page - 1) * limit,
        take: limit,
      }),
    ]);

    res.json({
      items: items.map((item) => ({
        id: item.id,
        name: item.name,
        category: item.category,
        description: item.description,
        price: item.price,
        available: item.available,
        imageUrl: item.imageUrl,
      })),
      total,
      page,
      limit,
      totalPages: Math.ceil(total / limit),
    });
  } catch (error) {
    next(error);
  }
};

export const getMenuItem = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  try {
    const item = await prisma.menuItem.findUnique({ where: { id: req.params.id } });
    if (!item) {
      throw new AppError('Menu item not found', 404);
    }
    res.json({
      id: item.id,
      name: item.name,
      category: item.category,
      description: item.description,
      price: item.price,
      available: item.available,
      imageUrl: item.imageUrl,
    });
  } catch (error) {
    next(error);
  }
};

export const createMenuItem = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  try {
    const item = await prisma.menuItem.create({ data: pick(req.body, MENU_ITEM_FIELDS) as any });
    res.status(201).json(item);
  } catch (error) {
    next(error);
  }
};

export const updateMenuItem = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  try {
    const { id } = req.params;
    const existing = await prisma.menuItem.findUnique({ where: { id } });
    if (!existing) {
      throw new AppError('Menu item not found', 404);
    }
    const item = await prisma.menuItem.update({ where: { id }, data: pick(req.body, MENU_ITEM_FIELDS) });
    res.json(item);
  } catch (error) {
    next(error);
  }
};

export const deleteMenuItem = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  try {
    const { id } = req.params;
    const existing = await prisma.menuItem.findUnique({ where: { id } });
    if (!existing) {
      throw new AppError('Menu item not found', 404);
    }

    const orderLines = await prisma.foodOrderItem.count({ where: { menuItemId: id } });
    if (orderLines > 0) {
      // Past orders reference this item; hide it from the menu instead of breaking order history
      await prisma.menuItem.update({ where: { id }, data: { available: false } });
      res.json({ message: 'Menu item has past orders, so it was marked unavailable instead of deleted' });
      return;
    }

    await prisma.menuItem.delete({ where: { id } });
    res.json({ message: 'Menu item deleted successfully' });
  } catch (error) {
    next(error);
  }
};

// ─── Orders ─────────────────────────────────────────────────

/** Resolve a menu item by UUID, or by a slug/name such as "veg-fried-rice". */
const resolveMenuItem = async (ref: string) => {
  if (isUuid(ref)) {
    return prisma.menuItem.findUnique({ where: { id: ref } });
  }
  // isUuid narrows a plain string to never in this branch, so widen it back.
  const spaced = String(ref as unknown).replace(/-/g, ' ');
  return prisma.menuItem.findFirst({
    where: {
      OR: [
        { name: { equals: spaced, mode: 'insensitive' } },
        { name: { contains: spaced, mode: 'insensitive' } },
        { name: ref },
      ],
    },
  });
};

export const createOrder = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  try {
    const { items, customerName, customerPhone, qrContext, sessionId } = req.body;

    if (!Array.isArray(items) || items.length === 0) {
      throw new AppError('Order must have at least one item', 400);
    }

    const orderItems = await Promise.all(
      items.map(async (item: any) => {
        const menuItem = await resolveMenuItem(String(item.menuItemId));

        if (!menuItem) {
          throw new AppError(`Menu item ${item.menuItemId} not found`, 404);
        }
        if (!menuItem.available) {
          throw new AppError(`Menu item ${menuItem.name} is not available`, 400);
        }

        return {
          menuItemId: menuItem.id,
          quantity: item.quantity,
          price: menuItem.price,
          notes: item.notes || null,
        };
      })
    );

    const totalAmount = orderItems.reduce((sum, item) => sum + item.price * item.quantity, 0);

    const guest = issueGuestToken();
    const signedIn = await resolveCustomer(req);
    const order = await prisma.foodOrder.create({
      data: {
        accessTokenHash: guest.hash,
        customerId: signedIn?.customerId ?? null,
        totalAmount,
        customerName,
        customerPhone,
        qrContext: qrContext || {},
        sessionId: isUuid(sessionId) ? sessionId : undefined,
        items: { create: orderItems },
      },
      include: itemInclude,
    });

    const { getIO, broadcastQueueUpdate, toAdmins } = await import('../websocket/server.js');
    const io = getIO();
    if (io) {
      toAdmins(io)?.emit('order_created', {
        orderId: order.id,
        customerName: order.customerName,
        customerPhone: order.customerPhone,
        amount: order.totalAmount,
        itemCount: order.items.length,
        qrContext: order.qrContext,
        timestamp: new Date().toISOString(),
      });
      broadcastQueueUpdate();
    }

    res.status(201).json({
      id: order.id,
      items: serializeItems(order),
      totalAmount: order.totalAmount,
      customerName: order.customerName,
      customerPhone: order.customerPhone,
      qrContext: order.qrContext,
      sessionId: order.sessionId,
      status: order.status,
      paymentStatus: order.paymentStatus,
      createdAt: order.createdAt,
      accessToken: guest.token,
    });
  } catch (error) {
    next(error);
  }
};

export const getOrder = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  try {
    const order = await prisma.foodOrder.findUnique({ where: { id: req.params.id }, include: itemInclude });

    if (!order) {
      throw new AppError('Order not found', 404);
    }

    res.json({
      id: order.id,
      items: serializeItems(order),
      totalAmount: order.totalAmount,
      customerName: order.customerName,
      customerPhone: order.customerPhone,
      qrContext: order.qrContext,
      sessionId: order.sessionId,
      status: order.status,
      paymentStatus: order.paymentStatus,
      paymentId: order.paymentId,
      razorpayOrderId: order.razorpayOrderId,
      estimatedReadyTime: order.estimatedReadyTime,
      createdAt: order.createdAt,
    });
  } catch (error) {
    next(error);
  }
};

export const getAllOrders = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  try {
    const limit = parseInt(req.query.limit as string) || 100;
    const offset = parseInt(req.query.offset as string) || 0;

    const orders = await prisma.foodOrder.findMany({
      orderBy: { createdAt: 'desc' },
      take: limit,
      skip: offset,
      include: itemInclude,
    });

    res.json(
      orders.map((order) => ({
        id: order.id,
        items: serializeItems(order),
        totalAmount: order.totalAmount,
        customerName: order.customerName,
        customerPhone: order.customerPhone,
        status: order.status,
        paymentStatus: order.paymentStatus,
        createdAt: order.createdAt,
      }))
    );
  } catch (error) {
    next(error);
  }
};

export const getPendingOrders = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  try {
    const orders = await prisma.foodOrder.findMany({
      where: { status: { in: ['pending', 'preparing', 'ready'] } },
      orderBy: { createdAt: 'asc' },
      include: itemInclude,
    });

    res.json(
      orders.map((order) => ({
        id: order.id,
        items: serializeItems(order),
        totalAmount: order.totalAmount,
        customerName: order.customerName,
        customerPhone: order.customerPhone,
        status: order.status,
        createdAt: order.createdAt,
        paymentStatus: order.paymentStatus,
      }))
    );
  } catch (error) {
    next(error);
  }
};

export const updateOrderStatus = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  try {
    const { id } = req.params;
    const { status, estimatedReadyTime } = req.body;

    if (status && !ORDER_STATUSES.includes(status)) {
      throw new AppError('Invalid status', 400);
    }

    const data: Prisma.FoodOrderUpdateInput = {};
    if (status) data.status = status;
    if (estimatedReadyTime) data.estimatedReadyTime = new Date(estimatedReadyTime);

    const existing = await prisma.foodOrder.findUnique({ where: { id } });
    if (!existing) {
      throw new AppError('Order not found', 404);
    }

    const order = await prisma.foodOrder.update({ where: { id }, data });

    if (status) {
      const { getIO, notifyCustomerByPhone, notifyCustomerById, toAdmins } = await import('../websocket/server.js');
      const io = getIO();

      const statusMessages: Record<string, string> = {
        preparing: 'Your order is now being prepared!',
        ready: 'Your order is ready for pickup!',
        served: 'Your order has been served!',
        cancelled: 'Your order has been cancelled.',
      };

      const message = statusMessages[status] || 'Your order status has been updated.';
      const payload = {
        type: 'order',
        orderId: order.id,
        status: order.status,
        message,
        timestamp: new Date().toISOString(),
      };

      notifyCustomerByPhone(order.customerPhone, 'order_status_update', payload);
      notifyCustomerById(order.id, 'order', 'order_status_update', payload);

      if (io) {
        toAdmins(io)?.emit('queue_updated', { type: 'order', orderId: order.id, status: order.status });
      }
    }

    res.json({ id: order.id, status: order.status, estimatedReadyTime: order.estimatedReadyTime });
  } catch (error) {
    next(error);
  }
};

export const getOrdersByPhone = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  try {
    const { phone } = req.params;
    const orders = await prisma.foodOrder.findMany({
      where: { customerPhone: phone },
      orderBy: { createdAt: 'desc' },
      take: 10,
      include: itemInclude,
    });

    res.json(
      orders.map((order) => ({
        id: order.id,
        items: serializeItems(order),
        totalAmount: order.totalAmount,
        status: order.status,
        paymentStatus: order.paymentStatus,
        createdAt: order.createdAt,
      }))
    );
  } catch (error) {
    next(error);
  }
};
