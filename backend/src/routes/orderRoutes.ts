import { followBookingVenue } from '../middleware/bookingVenue.js';
import { Router } from 'express';
import {
  getAllCategories,
  createCategory,
  updateCategory,
  deleteCategory,
  getAllMenuItems,
  getMenuItem,
  createMenuItem,
  updateMenuItem,
  deleteMenuItem,
  createOrder,
  getOrder,
  getAllOrders,
  getPendingOrders,
  updateOrderStatus,
  getOrdersByPhone,
} from '../controllers/orderController.js';
import { authenticate, requireAdmin, requireStaff, requireChef } from '../middleware/auth.js';
import { validate, createOrderSchema } from '../middleware/validator.js';

import { publicWriteLimiter } from '../middleware/rateLimit.js';

const router = Router();

// Players open a booking by id from any venue's page: run it as the booking's venue.
router.param('id', followBookingVenue('foodOrder'));

router.get('/menu', getAllMenuItems);
router.get('/menu/categories', getAllCategories);
router.get('/menu/:id', getMenuItem);
router.post('/', publicWriteLimiter, validate(createOrderSchema), createOrder);
// Staff-only: phone numbers are guessable, so they must not unlock someone's order history.
router.get('/phone/:phone', authenticate, requireStaff, getOrdersByPhone);

router.get('/', authenticate, requireStaff, getAllOrders);
router.get('/pending', authenticate, requireChef, getPendingOrders);
router.put('/:id/status', authenticate, requireChef, updateOrderStatus);

router.get('/:id', getOrder);

router.post('/menu', authenticate, requireAdmin, createMenuItem);
router.put('/menu/:id', authenticate, requireAdmin, updateMenuItem);
router.delete('/menu/:id', authenticate, requireAdmin, deleteMenuItem);

router.post('/menu/categories', authenticate, requireAdmin, createCategory);
router.put('/menu/categories/:id', authenticate, requireAdmin, updateCategory);
router.delete('/menu/categories/:id', authenticate, requireAdmin, deleteCategory);

export default router;

