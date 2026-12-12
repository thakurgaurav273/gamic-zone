import { followBookingVenue } from '../middleware/bookingVenue.js';
import { Router } from 'express';
import {
  createReservation,
  confirmReservation,
  getReservation,
  joinWaitingQueue,
  exitWaitingQueue,
} from '../controllers/reservationController.js';
import { validate, createSessionSchema, joinQueueSchema, exitQueueSchema, confirmReservationSchema } from '../middleware/validator.js';

import { authenticate, requireStaff } from '../middleware/auth.js';
import { publicWriteLimiter } from '../middleware/rateLimit.js';
import { staffOrGuest, reservationTokenHash } from '../middleware/guestAccess.js';

const router = Router();

// Players open a booking by id from any venue's page: run it as the booking's venue.
router.param('id', followBookingVenue('reservation'));

router.post('/', publicWriteLimiter, validate(createSessionSchema), createReservation);
router.post('/join-queue', publicWriteLimiter, validate(joinQueueSchema), joinWaitingQueue);
// Only the customer who joined (or staff) can take a booking out of the queue.
router.post(
  '/exit-queue',
  validate(exitQueueSchema),
  staffOrGuest(reservationTokenHash, (req) => req.body?.reservationId),
  exitWaitingQueue
);
router.get('/:id', getReservation);

// Staff only: customers' bookings are confirmed by payment verification or cash approval.
router.post('/:id/confirm', authenticate, requireStaff, validate(confirmReservationSchema), confirmReservation);

export default router;

