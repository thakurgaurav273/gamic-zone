import { Router } from 'express';
import { login, register, getProfile } from '../controllers/authController.js';
import { authenticate, requireAdmin } from '../middleware/auth.js';
import { authLimiter } from '../middleware/rateLimit.js';
import { validate, loginSchema, registerSchema } from '../middleware/validator.js';

const router = Router();

// Only an existing admin can create accounts (the first admin comes from the seed).
router.post('/register', authLimiter, authenticate, requireAdmin, validate(registerSchema), register);
router.post('/login', authLimiter, validate(loginSchema), login);
router.get('/profile', authenticate, getProfile);

export default router;

