import { prisma } from '../config/database.js';
import { isUuid } from '../types/domain.js';

/** Find an activity by UUID or by its `type` slug (Mongo version accepted ObjectId or type). */
export const findActivityByIdOrType = (idOrType: string) =>
  prisma.activity.findFirst({ where: isUuid(idOrType) ? { id: idOrType } : { type: idOrType } });

/** Find a unit by UUID, or by name within an activity. */
export const findUnitByIdOrName = (idOrName: string, activityId: string) =>
  prisma.activityUnit.findFirst({
    where: isUuid(idOrName) ? { id: idOrName } : { name: idOrName, activityId },
  });
