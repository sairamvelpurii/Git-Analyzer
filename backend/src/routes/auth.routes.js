import { Router } from 'express';
import { z } from 'zod';
import * as authController from '../controllers/auth.controller.js';
import { requireAuth } from '../middleware/authenticate.js';
import { authRateLimiter } from '../middleware/rateLimiter.js';
import { validate } from '../middleware/validate.js';
import { LLM_PROVIDERS } from '../utils/constants.js';

const router = Router();

// Zod validation schemas aligned with docs/14-API-REFERENCE.md
const registerSchema = {
  body: z.object({
    name: z.string().trim().min(2, 'Name must be at least 2 characters').max(80),
    email: z.string().trim().email('Must be a valid email address'),
    password: z
      .string()
      .min(8, 'Password must be at least 8 characters')
      .max(128)
      .regex(/[A-Z]/, 'Password must include at least 1 uppercase letter')
      .regex(/[a-z]/, 'Password must include at least 1 lowercase letter')
      .regex(/\d/, 'Password must include at least 1 number'),
  }),
};

const loginSchema = {
  body: z.object({
    email: z.string().trim().email('Must be a valid email address'),
    password: z.string().min(1, 'Password is required'),
  }),
};

const updateProfileSchema = {
  body: z
    .object({
      name: z.string().trim().min(2).max(80).optional(),
      preferredLlmProvider: z.enum(LLM_PROVIDERS).optional(),
      preferredLlmModel: z.string().trim().min(1).max(100).optional(),
    })
    .refine((data) => Object.keys(data).length > 0, {
      message: 'At least one field must be provided to update',
    }),
};

router.post(
  '/register',
  authRateLimiter,
  validate(registerSchema),
  authController.register,
);

router.post('/login', authRateLimiter, validate(loginSchema), authController.login);

router.post('/logout', requireAuth, authController.logout);

router.get('/me', requireAuth, authController.getMe);

router.patch(
  '/me',
  requireAuth,
  validate(updateProfileSchema),
  authController.updateMe,
);

export default router;
