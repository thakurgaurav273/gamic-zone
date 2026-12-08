import { Router } from 'express';
import {
  createPaymentOrder,
  verifyPayment,
  markOfflinePayment,
  handleWebhook,
} from '../controllers/paymentController.js';

import { publicWriteLimiter } from '../middleware/rateLimit.js';
import { paymentEntityAccess } from '../middleware/guestAccess.js';

const router = Router();

router.post('/create-order', publicWriteLimiter, createPaymentOrder);
router.post('/verify', publicWriteLimiter, verifyPayment);
// Customers may only declare "cash at counter" (reservations -> pending staff approval), and only for
// their own booking/session/order (guest token) — staff may do it for anyone.
router.post('/offline', publicWriteLimiter, (req, res, next) => paymentEntityAccess(req)(req, res, next), markOfflinePayment);
router.post('/webhook', handleWebhook);

export default router;

