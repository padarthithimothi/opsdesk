import { Router } from 'express';
import { z } from 'zod';
import {
  TICKET_CATEGORIES,
  TICKET_PRIORITIES,
  TICKET_STATUSES,
} from '../config/constants.js';
import { listTicketActivity } from '../controllers/activityController.js';
import { addComment, listComments } from '../controllers/commentController.js';
import {
  assignTicket,
  createTicket,
  deleteTicket,
  getTicketById,
  listTickets,
  updateTicket,
  updateTicketPriority,
  updateTicketStatus,
} from '../controllers/ticketController.js';
import { authorize, protect } from '../middleware/authMiddleware.js';
import {
  objectIdSchema,
  validateBody,
  validateParams,
  validateQuery,
} from '../middleware/validateMiddleware.js';

const router = Router();

const createTicketSchema = z.object({
  title: z
    .string()
    .trim()
    .min(5, 'Title must be at least 5 characters')
    .max(150, 'Title cannot exceed 150 characters'),
  description: z
    .string()
    .trim()
    .min(10, 'Description must be at least 10 characters')
    .max(3000, 'Description cannot exceed 3000 characters'),
  category: z.enum(TICKET_CATEGORIES),
  priority: z.enum(TICKET_PRIORITIES).optional(),
});

const updateTicketSchema = z
  .object({
    title: z.string().trim().min(5).max(150).optional(),
    description: z.string().trim().min(10).max(3000).optional(),
    category: z.enum(TICKET_CATEGORIES).optional(),
  })
  .refine(
    (val) =>
      val.title !== undefined || val.description !== undefined || val.category !== undefined,
    { message: 'Provide at least one field to update (title, description, or category).' }
  );

const assignTicketSchema = z.object({
  assignedTo: z
    .string()
    .regex(/^[a-fA-F0-9]{24}$/, 'Invalid engineer ID format')
    .nullable(),
});

const updatePrioritySchema = z.object({
  priority: z.enum(TICKET_PRIORITIES),
});

const updateStatusSchema = z.object({
  status: z.enum(TICKET_STATUSES),
  resolutionSummary: z.string().trim().max(2000).optional(),
});

const commentSchema = z.object({
  message: z
    .string()
    .trim()
    .min(1, 'Comment cannot be empty')
    .max(2000, 'Comment cannot exceed 2000 characters'),
});

const listTicketsQuerySchema = z.object({
  search: z.string().trim().max(100).optional(),
  status: z.enum(TICKET_STATUSES).optional(),
  priority: z.enum(TICKET_PRIORITIES).optional(),
  category: z.enum(TICKET_CATEGORIES).optional(),
  assignedTo: z
    .string()
    .refine(
      (val) => val === 'unassigned' || /^[a-fA-F0-9]{24}$/.test(val),
      'Invalid assignedTo filter'
    )
    .optional(),
  dateFrom: z.string().trim().optional(),
  dateTo: z.string().trim().optional(),
  sortBy: z
    .enum(['createdAt', 'updatedAt', 'priority', 'status', 'ticketId'])
    .default('createdAt'),
  order: z.enum(['asc', 'desc']).default('desc'),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(10),
});

// All ticket endpoints require authentication
router.use(protect);

router.post('/', validateBody(createTicketSchema), createTicket);
router.get('/', validateQuery(listTicketsQuerySchema), listTickets);
router.get('/:id', validateParams(objectIdSchema), getTicketById);
router.patch('/:id', validateParams(objectIdSchema), validateBody(updateTicketSchema), updateTicket);

router.patch(
  '/:id/assign',
  authorize('admin'),
  validateParams(objectIdSchema),
  validateBody(assignTicketSchema),
  assignTicket
);

router.patch(
  '/:id/priority',
  authorize('admin'),
  validateParams(objectIdSchema),
  validateBody(updatePrioritySchema),
  updateTicketPriority
);

router.patch(
  '/:id/status',
  authorize('admin', 'engineer'),
  validateParams(objectIdSchema),
  validateBody(updateStatusSchema),
  updateTicketStatus
);

router.delete('/:id', authorize('admin'), validateParams(objectIdSchema), deleteTicket);

// Comments & activity logs
router.get('/:id/comments', validateParams(objectIdSchema), listComments);
router.post(
  '/:id/comments',
  validateParams(objectIdSchema),
  validateBody(commentSchema),
  addComment
);
router.get('/:id/activity', validateParams(objectIdSchema), listTicketActivity);

export default router;
