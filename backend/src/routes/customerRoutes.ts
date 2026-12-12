import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import {
  getMe,
  getMyBookings,
  requestCode,
  requestEmailSignIn,
  signInOptions,
  updateMe,
  verifyCode,
  verifyEmailSignIn,
} from '../controllers/customerController.js';
import { requireCustomer } from '../middleware/customerAuth.js';

const router = Router();

/** Codes are cheap to ask for and to guess: keep both slow per IP (per-phone limits live in lib/otp.ts). */
const otpLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 15,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  message: { error: 'Too many attempts. Please wait a few minutes and try again.' },
});

router.get('/auth/options', signInOptions);
router.post('/auth/email/request', otpLimiter, requestEmailSignIn);
router.post('/auth/email/verify', otpLimiter, verifyEmailSignIn);
router.post('/auth/request-otp', otpLimiter, requestCode);
router.post('/auth/verify-otp', otpLimiter, verifyCode);
router.get('/me', requireCustomer, getMe);
router.patch('/me', requireCustomer, updateMe);
router.get('/bookings', requireCustomer, getMyBookings);

export default router;
