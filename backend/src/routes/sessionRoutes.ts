import { followBookingVenue } from '../middleware/bookingVenue.js';
import { Router } from 'express';
import {
  createSession,
  createChallengeSession,
  getSession,
  getActiveSessions,
  getAllSessions,
  extendSession,
  settleSession,
  endSession,
  getSessionsByPhone,
  pauseSession,
  resumeSession,
  voteWinner,
  selectWinner,
  deleteSession,
  checkInSession,
} from '../controllers/sessionController.js';
import { authenticate, requireStaff } from '../middleware/auth.js';
import { validate, createSessionSchema } from '../middleware/validator.js';

import { publicWriteLimiter } from '../middleware/rateLimit.js';
import { staffOrGuest, sessionTokenHash } from '../middleware/guestAccess.js';

const router = Router();

// Players open a booking by id from any venue's page: run it as the booking's venue.
router.param('id', followBookingVenue('session'));

router.post('/', publicWriteLimiter, validate(createSessionSchema), createSession);
router.post('/challenge', publicWriteLimiter, createChallengeSession);
// Looking up history by phone number is staff-only (phone numbers are guessable).
router.get('/phone/:phone', authenticate, requireStaff, getSessionsByPhone);

// Staff, or the guest holding this booking's access token.
const ownerOrStaff = staffOrGuest(sessionTokenHash);
router.post('/:id/pause', ownerOrStaff, pauseSession);
router.post('/:id/resume', ownerOrStaff, resumeSession);
router.post('/:id/vote-winner', ownerOrStaff, voteWinner);
router.post('/:id/end', ownerOrStaff, endSession);
router.post('/:id/check-in', publicWriteLimiter, ownerOrStaff, checkInSession);

router.get('/history', authenticate, requireStaff, getAllSessions);
router.get('/', authenticate, requireStaff, getActiveSessions);
router.post('/:id/extend', authenticate, requireStaff, extendSession);
router.post('/:id/settle', authenticate, requireStaff, settleSession);
router.post('/:id/select-winner', authenticate, requireStaff, selectWinner);
router.delete('/:id', authenticate, requireStaff, deleteSession);

router.get('/:id', getSession);

export default router;

