import { Router } from 'express';
import { z } from 'zod';
import { USER_ROLES } from '../config/constants.js';
import {
  deleteUser,
  listEngineers,
  listUsers,
  updateUserRole,
} from '../controllers/userController.js';
import { authorize, protect } from '../middleware/authMiddleware.js';
import {
  objectIdSchema,
  validateBody,
  validateParams,
  validateQuery,
} from '../middleware/validateMiddleware.js';

const router = Router();

const listUsersQuerySchema = z.object({
  search: z.string().trim().max(100).optional(),
  role: z.enum(USER_ROLES).optional(),
  isActive: z.enum(['true', 'false']).optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(10),
});

const updateUserRoleSchema = z
  .object({
    role: z.enum(USER_ROLES).optional(),
    isActive: z.boolean().optional(),
    department: z.string().trim().min(1).max(60).optional(),
  })
  .refine(
    (val) => val.role !== undefined || val.isActive !== undefined || val.department !== undefined,
    { message: 'Provide at least one field to update (role, isActive, or department).' }
  );

// All user management endpoints require Admin access
router.use(protect, authorize('admin'));

router.get('/', validateQuery(listUsersQuerySchema), listUsers);
router.get('/engineers', listEngineers);
router.patch(
  '/:id/role',
  validateParams(objectIdSchema),
  validateBody(updateUserRoleSchema),
  updateUserRole
);
router.delete('/:id', validateParams(objectIdSchema), deleteUser);

export default router;
