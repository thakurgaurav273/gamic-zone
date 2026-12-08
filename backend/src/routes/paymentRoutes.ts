import { Router } from 'express';
import {
  createPaymentOrder,
  verifyPayment,
  markOfflinePayment,
  handleWebhook,
} from '../controllers/paymentController.js';

import { publicWriteLimiter } from '../middleware/rateLimit.js';

const router = Router();

router.post('/create-order', publicWriteLimiter, createPaymentOrder);
router.post('/verify', publicWriteLimiter, verifyPayment);
// Customers may only declare "cash at counter" (reservations -> pending staff approval).
router.post('/offline', publicWriteLimiter, markOfflinePayment);
router.post('/webhook', handleWebhook);

export default router;

