import { Request, Response, NextFunction } from 'express';
import { Activity, ActivityUnit } from '@prisma/client';
import { prisma } from '../config/database.js';
import { AppError } from '../middleware/errorHandler.js';
import { isUuid } from '../types/domain.js';
import { ProfileError, cleanActivityExtras } from '../lib/venueProfile.js';

const ACTIVE_SESSION_STATUSES = ['active', 'paused', 'scheduled'];
const UNIT_STATUSES = ['available', 'occupied', 'maintenance'];

const ACTIVITY_FIELDS = [
  'type', 'name', 'description', 'pricingType', 'baseRate', 'duration',
  'minimumDuration', 'peakMultiplier', 'bufferTime', 'enabled',
] as const;

const INT_FIELDS = new Set(['duration', 'minimumDuration', 'bufferTime']);
const FLOAT_FIELDS = new Set(['baseRate', 'peakMultiplier']);

/**
 * Only pass known columns to Prisma, coercing numbers the way Mongoose used to
 * (Mongoose silently dropped unknown keys and cast "30" -> 30; Prisma rejects both).
 */
const pickActivityData = (body: any) => {
  const data: any = {};
  for (const key of ACTIVITY_FIELDS) {
    const value = body[key];
    if (value === undefined) continue;
    if (INT_FIELDS.has(key) || FLOAT_FIELDS.has(key)) {
      const n = value === null || value === '' ? null : Number(value);
      data[key] = n === null || Number.isNaN(n) ? null : INT_FIELDS.has(key) ? Math.round(n) : n;
    } else {
      data[key] = value;
    }
  }
  try {
    Object.assign(data, cleanActivityExtras(body ?? {}));
  } catch (e) {
    if (e instanceof ProfileError) throw new AppError(e.message, 400, 'invalid_activity', { field: e.field });
    throw e;
  }
  return data;
};

const serializeActivity = (activity: Activity & { units: ActivityUnit[] }) => ({
  id: activity.id,
  type: activity.type,
  name: activity.name,
  description: activity.description,
  pricingType: activity.pricingType,
  baseRate: activity.baseRate,
  duration: activity.duration,
  minimumDuration: activity.minimumDuration,
  peakMultiplier: activity.peakMultiplier,
  bufferTime: activity.bufferTime,
  enabled: activity.enabled,
  features: activity.features ?? [],
  games: activity.games ?? [],
  units: activity.units.map((unit) => ({
    id: unit.id,
    name: unit.name,
    status: unit.status,
    activityId: activity.id,
  })),
});

const serializeUnit = (unit: ActivityUnit) => ({
  id: unit.id,
  activityId: unit.activityId,
  name: unit.name,
  status: unit.status,
  location: unit.location,
  notes: unit.notes,
});

export const getAllActivities = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  try {
    const enabledOnly = req.query.enabled === 'true';
    const activities = await prisma.activity.findMany({
      where: enabledOnly ? { enabled: true } : undefined,
      orderBy: { name: 'asc' },
      include: { units: { orderBy: { name: 'asc' } } },
    });
    res.json(activities.map(serializeActivity));
  } catch (error) {
    next(error);
  }
};

export const getActivityById = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  try {
    const { id } = req.params;
    // Accept either a UUID or the activity "type" slug
    const activity = await prisma.activity.findFirst({
      where: isUuid(id) ? { id } : { type: id },
      include: { units: { orderBy: { name: 'asc' } } },
    });

    if (!activity) {
      throw new AppError('Activity not found', 404);
    }
    res.json(serializeActivity(activity));
  } catch (error) {
    next(error);
  }
};

export const createActivity = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  try {
    const activity = await prisma.activity.create({ data: pickActivityData(req.body) as any });
    res.status(201).json(activity);
  } catch (error) {
    next(error);
  }
};

export const updateActivity = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  try {
    const { id } = req.params;
    const exists = await prisma.activity.findUnique({ where: { id } });
    if (!exists) {
      throw new AppError('Activity not found', 404);
    }
    const activity = await prisma.activity.update({ where: { id }, data: pickActivityData(req.body) });
    res.json(activity);
  } catch (error) {
    next(error);
  }
};

export const deleteActivity = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  try {
    const { id } = req.params;

    const activity = await prisma.activity.findUnique({ where: { id } });
    if (!activity) {
      throw new AppError('Activity not found', 404);
    }

    const activeSessions = await prisma.session.count({
      where: { activityId: id, status: { in: ACTIVE_SESSION_STATUSES } },
    });
    if (activeSessions > 0) {
      throw new AppError('Cannot delete service: One or more units have active or scheduled sessions', 400);
    }

    // Historical sessions/reservations/queue rows reference the activity, so remove them with it
    // (Mongo allowed dangling references; Postgres enforces them).
    await prisma.$transaction([
      prisma.foodOrder.updateMany({ where: { session: { activityId: id } }, data: { sessionId: null } }),
      prisma.waitingQueue.deleteMany({ where: { activityId: id } }),
      prisma.session.deleteMany({ where: { activityId: id } }),
      prisma.reservation.deleteMany({ where: { activityId: id } }),
      prisma.activityUnit.deleteMany({ where: { activityId: id } }),
      prisma.activity.delete({ where: { id } }),
    ]);

    res.json({ message: 'Activity deleted successfully' });
  } catch (error) {
    next(error);
  }
};

export const createUnit = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  try {
    const { activityId } = req.params;
    const { name, status, notes } = req.body;

    if (!name) {
      throw new AppError('Unit name is required', 400);
    }

    // The add-station form lets you add one straight into maintenance; anything else starts available.
    const unit = await prisma.activityUnit.create({
      data: {
        activityId,
        name: String(name).trim(),
        status: status === 'maintenance' ? 'maintenance' : 'available',
        ...(typeof notes === 'string' && notes.trim() ? { notes: notes.trim().slice(0, 500) } : {}),
        ...(typeof req.body.location === 'string' && req.body.location.trim() ? { location: req.body.location.trim().slice(0, 120) } : {}),
      },
    });
    res.status(201).json({ id: unit.id, activityId: unit.activityId, name: unit.name, status: unit.status });
  } catch (error) {
    next(error);
  }
};

export const updateUnitStatus = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  try {
    const { unitId } = req.params;
    const { status } = req.body;

    if (!UNIT_STATUSES.includes(status)) {
      throw new AppError('Invalid status', 400);
    }
    const exists = await prisma.activityUnit.findUnique({ where: { id: unitId } });
    if (!exists) {
      throw new AppError('Unit not found', 404);
    }

    const unit = await prisma.activityUnit.update({ where: { id: unitId }, data: { status } });
    res.json(serializeUnit(unit));
  } catch (error) {
    next(error);
  }
};

export const updateUnit = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  try {
    const { unitId } = req.params;
    const { name, status, location, notes } = req.body;

    const data: any = {};
    if (name !== undefined) data.name = name;
    if (status !== undefined) {
      if (!UNIT_STATUSES.includes(status)) {
        throw new AppError('Invalid status', 400);
      }
      data.status = status;
    }
    if (location !== undefined) data.location = location;
    if (notes !== undefined) data.notes = notes;

    const exists = await prisma.activityUnit.findUnique({ where: { id: unitId } });
    if (!exists) {
      throw new AppError('Unit not found', 404);
    }

    const unit = await prisma.activityUnit.update({ where: { id: unitId }, data });
    res.json(serializeUnit(unit));
  } catch (error) {
    next(error);
  }
};

export const deleteUnit = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  try {
    const { unitId } = req.params;

    const unit = await prisma.activityUnit.findUnique({ where: { id: unitId } });
    if (!unit) {
      throw new AppError('Unit not found', 404);
    }

    const activeSessions = await prisma.session.count({
      where: { unitId, status: { in: ACTIVE_SESSION_STATUSES } },
    });
    if (activeSessions > 0) {
      throw new AppError('Cannot delete unit: It has active or scheduled sessions', 400);
    }

    const sessionCount = await prisma.session.count({ where: { unitId } });
    if (sessionCount > 0) {
      // Past sessions keep a required reference to the unit; keep history and retire the unit instead.
      await prisma.activityUnit.update({ where: { id: unitId }, data: { status: 'maintenance', notes: 'Retired' } });
      res.json({ message: 'Unit has session history, so it was retired (set to maintenance) instead of deleted' });
      return;
    }

    await prisma.activityUnit.delete({ where: { id: unitId } });
    res.json({ message: 'Unit deleted successfully' });
  } catch (error) {
    next(error);
  }
};
