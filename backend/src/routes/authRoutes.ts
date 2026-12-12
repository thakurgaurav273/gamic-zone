import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import {
  acceptInvite,
  changePassword,
  confirmEmailChange,
  createInvite,
  forgotPassword,
  getInvite,
  getProfile,
  listTeam,
  login,
  removeMember,
  resendInvite,
  resendVerification,
  resetPassword,
  revokeInvite,
  signup,
  signupStatus,
  updateMemberRole,
  updateProfile,
  verifyEmail,
} from '../controllers/authController.js';
import { authenticate, requireAdmin } from '../middleware/auth.js';
import { authLimiter } from '../middleware/rateLimit.js';

const router = Router();

/** Endpoints that send email: slow per IP on top of the per-address cooldown. */
const mailLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 10,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  message: { error: 'Too many emails asked for. Please wait a few minutes and try again.' },
});

// Sign in / sign up
router.post('/login', authLimiter, login);
router.get('/signup', signupStatus);
router.post('/signup', mailLimiter, signup);
router.post('/verify-email', authLimiter, verifyEmail);
router.post('/resend-verification', mailLimiter, resendVerification);

// Passwords
router.post('/forgot-password', mailLimiter, forgotPassword);
router.post('/reset-password', authLimiter, resetPassword);
router.post('/password', authLimiter, authenticate, changePassword);

// Own profile
router.get('/profile', authenticate, getProfile);
router.patch('/profile', mailLimiter, authenticate, updateProfile);
router.post('/confirm-email', authLimiter, confirmEmailChange);

// Team (admins of the current venue)
router.get('/team', authenticate, requireAdmin, listTeam);
router.patch('/team/:userId', authenticate, requireAdmin, updateMemberRole);
router.delete('/team/:userId', authenticate, requireAdmin, removeMember);
router.post('/invites', mailLimiter, authenticate, requireAdmin, createInvite);
router.post('/invites/:id/resend', mailLimiter, authenticate, requireAdmin, resendInvite);
router.delete('/invites/:id', authenticate, requireAdmin, revokeInvite);

// Invite links (public)
router.get('/invite', authLimiter, getInvite);
router.post('/invite/accept', authLimiter, acceptInvite);

export default router;
