import { Router } from 'express';
import { rateLimit } from 'express-rate-limit';
import { z } from 'zod';
import {
  bootstrapAdmin,
  getMe,
  getSetupStatus,
  login,
  logout,
  register,
} from '../controllers/authController.js';
import { protect, requireDatabase } from '../middleware/authMiddleware.js';
import { validateBody } from '../middleware/validateMiddleware.js';

const router = Router();

const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 25,
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    success: false,
    message: 'Too many authentication attempts. Please wait 15 minutes and try again.',
  },
});

const registerSchema = z.object({
  name: z
    .string()
    .trim()
    .min(2, 'Name must be at least 2 characters')
    .max(80, 'Name cannot exceed 80 characters'),
  email: z.string().trim().email('Please provide a valid email address').max(120),
  password: z
    .string()
    .min(8, 'Password must be at least 8 characters')
    .max(128, 'Password cannot exceed 128 characters'),
  department: z.string().trim().max(60, 'Department cannot exceed 60 characters').optional(),
});

const loginSchema = z.object({
  email: z.string().trim().email('Please provide a valid email address'),
  password: z.string().min(1, 'Password is required').max(128),
});

router.get('/setup-status', requireDatabase, getSetupStatus);
router.post('/bootstrap-admin', authLimiter, requireDatabase, validateBody(registerSchema), bootstrapAdmin);
router.post('/register', authLimiter, requireDatabase, validateBody(registerSchema), register);
router.post('/login', authLimiter, requireDatabase, validateBody(loginSchema), login);
router.get('/me', protect, getMe);
router.post('/logout', protect, logout);

export default router;
