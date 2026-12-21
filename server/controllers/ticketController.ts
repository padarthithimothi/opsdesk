import type { Request, Response } from 'express';
import type {
  TicketCategory,
  TicketPriority,
  TicketStatus,
} from '../config/constants.js';
import { ActivityLog } from '../models/ActivityLog.js';
import { Comment } from '../models/Comment.js';
import { generateTicketId } from '../models/Counter.js';
import { Ticket, type TicketDocument } from '../models/Ticket.js';
import { User } from '../models/User.js';
import {
  assertCanAccessTicket,
  escapeRegex,
  isAssignedEngineer,
  isTicketOwner,
  logActivity,
} from '../utils/activityLogger.js';
import { ApiError } from '../utils/ApiError.js';
import { asyncHandler } from '../utils/asyncHandler.js';

interface CreateTicketBody {
  title: string;
  description: string;
  category: TicketCategory;
  priority?: TicketPriority;
}

interface UpdateTicketBody {
  title?: string;
  description?: string;
  category?: TicketCategory;
}

interface AssignTicketBody {
  assignedTo: string | null;
}

interface UpdatePriorityBody {
  priority: TicketPriority;
}

interface UpdateStatusBody {
  status: TicketStatus;
  resolutionSummary?: string;
}

interface ListTicketsQuery {
  search?: string;
  status?: TicketStatus;
  priority?: TicketPriority;
  category?: TicketCategory;
  assignedTo?: string;
  dateFrom?: string;
  dateTo?: string;
  sortBy: 'createdAt' | 'updatedAt' | 'priority' | 'status' | 'ticketId';
  order: 'asc' | 'desc';
  page: number;
  limit: number;
}

const POPULATE_FIELDS = [
  { path: 'createdBy', select: 'name email role department' },
  { path: 'assignedTo', select: 'name email role department' },
];

export const createTicket = asyncHandler(async (req: Request, res: Response) => {
  const user = req.user;
  if (!user) throw new ApiError(401, 'Authentication required.');

  const { title, description, category, priority } = req.body as CreateTicketBody;
  const ticketId = await generateTicketId();

  // Priority defaults to Medium for employees unless explicitly requested (admin can override anytime)
  const initialPriority: TicketPriority =
    user.role === 'admin' && priority ? priority : priority ?? 'Medium';

  const ticket = await Ticket.create({
    ticketId,
    title,
    description,
    category,
    priority: initialPriority,
    status: 'Open',
    createdBy: user._id,
    assignedTo: null,
  });

  await logActivity({
    ticketId: ticket._id,
    performedBy: user._id,
    action: 'TICKET_CREATED',
    oldValue: null,
    newValue: `${ticket.ticketId} (${ticket.priority})`,
  });

  await ticket.populate(POPULATE_FIELDS);

  res.status(201).json({
    success: true,
    message: 'Incident ticket created successfully',
    data: {
      ticket: ticket.toJSON(),
    },
  });
});

export const listTickets = asyncHandler(async (req: Request, res: Response) => {
  const user = req.user;
  if (!user) throw new ApiError(401, 'Authentication required.');

  const {
    search,
    status,
    priority,
    category,
    assignedTo,
    dateFrom,
    dateTo,
    sortBy,
    order,
    page,
    limit,
  } = res.locals.validatedQuery as ListTicketsQuery;

  const filter: Record<string, unknown> = {};

  // Enforce strict role-based data scoping
  if (user.role === 'employee') {
    filter.createdBy = user._id;
  } else if (user.role === 'engineer') {
    filter.$or = [{ assignedTo: user._id }, { createdBy: user._id }];
  } else if (assignedTo === 'unassigned') {
    filter.assignedTo = null;
  } else if (assignedTo) {
    filter.assignedTo = assignedTo;
  }

  if (status) filter.status = status;
  if (priority) filter.priority = priority;
  if (category) filter.category = category;

  if (search && search.trim()) {
    const safePattern = new RegExp(escapeRegex(search.trim()), 'i');
    const searchClause = [{ title: safePattern }, { ticketId: safePattern }];
    if (filter.$or) {
      filter.$and = [{ $or: filter.$or }, { $or: searchClause }];
      delete filter.$or;
    } else {
      filter.$or = searchClause;
    }
  }

  if (dateFrom || dateTo) {
    const createdRange: Record<string, Date> = {};
    if (dateFrom) {
      const start = new Date(dateFrom);
      if (!Number.isNaN(start.getTime())) {
        createdRange.$gte = start;
      }
    }
    if (dateTo) {
      const end = new Date(dateTo);
      if (!Number.isNaN(end.getTime())) {
        // Include entire day when YYYY-MM-DD is supplied
        if (/^\d{4}-\d{2}-\d{2}$/.test(dateTo)) {
          end.setUTCHours(23, 59, 59, 999);
        }
        createdRange.$lte = end;
      }
    }
    if (Object.keys(createdRange).length > 0) {
      filter.createdAt = createdRange;
    }
  }

  const allowedSortFields = new Set([
    'createdAt',
    'updatedAt',
    'priority',
    'status',
    'ticketId',
  ]);
  const safeSortField = allowedSortFields.has(sortBy) ? sortBy : 'createdAt';
  const sortDirection = order === 'asc' ? 1 : -1;

  const skip = (page - 1) * limit;

  const [tickets, total] = await Promise.all([
    Ticket.find(filter)
      .populate(POPULATE_FIELDS)
      .sort({ [safeSortField]: sortDirection })
      .skip(skip)
      .limit(limit),
    Ticket.countDocuments(filter),
  ]);

  res.status(200).json({
    success: true,
    message: 'Tickets retrieved successfully',
    data: tickets.map((t) => t.toJSON()),
    meta: {
      page,
      limit,
      total,
      totalPages: Math.max(1, Math.ceil(total / limit)),
    },
  });
});

export const getTicketById = asyncHandler(async (req: Request, res: Response) => {
  const user = req.user;
  if (!user) throw new ApiError(401, 'Authentication required.');

  const ticket = (await Ticket.findById(req.params.id).populate(
    POPULATE_FIELDS
  )) as TicketDocument | null;

  if (!ticket) {
    throw new ApiError(404, 'Ticket not found.');
  }

  assertCanAccessTicket(ticket, user);

  res.status(200).json({
    success: true,
    message: 'Ticket retrieved successfully',
    data: {
      ticket: ticket.toJSON(),
    },
  });
});

export const updateTicket = asyncHandler(async (req: Request, res: Response) => {
  const user = req.user;
  if (!user) throw new ApiError(401, 'Authentication required.');

  const ticket = (await Ticket.findById(req.params.id)) as TicketDocument | null;
  if (!ticket) {
    throw new ApiError(404, 'Ticket not found.');
  }

  const canEdit =
    user.role === 'admin' || (isTicketOwner(ticket, user) && ticket.status === 'Open');

  if (!canEdit) {
    throw new ApiError(
      403,
      'Only administrators or the ticket creator (while status is Open) can edit ticket details.'
    );
  }

  const { title, description, category } = req.body as UpdateTicketBody;
  const changedFields: string[] = [];

  if (title !== undefined && title !== ticket.title) {
    await logActivity({
      ticketId: ticket._id,
      performedBy: user._id,
      action: 'TICKET_UPDATED',
      oldValue: `Title: ${ticket.title}`,
      newValue: `Title: ${title}`,
    });
    ticket.title = title;
    changedFields.push('title');
  }

  if (description !== undefined && description !== ticket.description) {
    await logActivity({
      ticketId: ticket._id,
      performedBy: user._id,
      action: 'TICKET_UPDATED',
      oldValue: 'Description updated',
      newValue: 'New description saved',
    });
    ticket.description = description;
    changedFields.push('description');
  }

  if (category !== undefined && category !== ticket.category) {
    await logActivity({
      ticketId: ticket._id,
      performedBy: user._id,
      action: 'TICKET_UPDATED',
      oldValue: `Category: ${ticket.category}`,
      newValue: `Category: ${category}`,
    });
    ticket.category = category;
    changedFields.push('category');
  }

  if (changedFields.length > 0) {
    await ticket.save();
  }

  await ticket.populate(POPULATE_FIELDS);

  res.status(200).json({
    success: true,
    message:
      changedFields.length > 0 ? 'Ticket updated successfully' : 'No changes detected',
    data: {
      ticket: ticket.toJSON(),
    },
  });
});

export const assignTicket = asyncHandler(async (req: Request, res: Response) => {
  const user = req.user;
  if (!user) throw new ApiError(401, 'Authentication required.');

  const { assignedTo } = req.body as AssignTicketBody;
  const ticket = (await Ticket.findById(req.params.id)) as TicketDocument | null;
  if (!ticket) {
    throw new ApiError(404, 'Ticket not found.');
  }

  const previousAssignee = ticket.assignedTo
    ? await User.findById(ticket.assignedTo).select('name')
    : null;
  const previousName = previousAssignee ? previousAssignee.name : 'Unassigned';

  if (assignedTo === null) {
    if (ticket.assignedTo !== null) {
      ticket.assignedTo = null;
      await logActivity({
        ticketId: ticket._id,
        performedBy: user._id,
        action: 'UNASSIGNED',
        oldValue: previousName,
        newValue: 'Unassigned',
      });
      if (ticket.status === 'Assigned') {
        ticket.status = 'Open';
        await logActivity({
          ticketId: ticket._id,
          performedBy: user._id,
          action: 'STATUS_CHANGED',
          oldValue: 'Assigned',
          newValue: 'Open',
        });
      }
      await ticket.save();
    }
  } else {
    const engineer = await User.findById(assignedTo).select('name role isActive');
    if (!engineer) {
      throw new ApiError(404, 'Selected engineer was not found.');
    }
    if (!engineer.isActive) {
      throw new ApiError(400, 'Cannot assign a ticket to a deactivated user.');
    }
    if (engineer.role !== 'engineer') {
      throw new ApiError(400, 'Tickets can only be assigned to users with the IT Engineer role.');
    }

    const sameAssignee =
      ticket.assignedTo && ticket.assignedTo.toString() === engineer._id.toString();

    if (!sameAssignee) {
      ticket.assignedTo = engineer._id;
      await logActivity({
        ticketId: ticket._id,
        performedBy: user._id,
        action: 'ASSIGNED',
        oldValue: previousName,
        newValue: engineer.name,
      });

      if (ticket.status === 'Open') {
        ticket.status = 'Assigned';
        await logActivity({
          ticketId: ticket._id,
          performedBy: user._id,
          action: 'STATUS_CHANGED',
          oldValue: 'Open',
          newValue: 'Assigned',
        });
      }
      await ticket.save();
    }
  }

  await ticket.populate(POPULATE_FIELDS);

  res.status(200).json({
    success: true,
    message: assignedTo ? 'Ticket assigned successfully' : 'Ticket unassigned successfully',
    data: {
      ticket: ticket.toJSON(),
    },
  });
});

export const updateTicketPriority = asyncHandler(async (req: Request, res: Response) => {
  const user = req.user;
  if (!user) throw new ApiError(401, 'Authentication required.');

  const { priority } = req.body as UpdatePriorityBody;
  const ticket = (await Ticket.findById(req.params.id)) as TicketDocument | null;
  if (!ticket) {
    throw new ApiError(404, 'Ticket not found.');
  }

  if (ticket.priority !== priority) {
    const oldPriority = ticket.priority;
    ticket.priority = priority;
    await ticket.save();
    await logActivity({
      ticketId: ticket._id,
      performedBy: user._id,
      action: 'PRIORITY_CHANGED',
      oldValue: oldPriority,
      newValue: priority,
    });
  }

  await ticket.populate(POPULATE_FIELDS);

  res.status(200).json({
    success: true,
    message: 'Ticket priority updated successfully',
    data: {
      ticket: ticket.toJSON(),
    },
  });
});

export const updateTicketStatus = asyncHandler(async (req: Request, res: Response) => {
  const user = req.user;
  if (!user) throw new ApiError(401, 'Authentication required.');

  const { status, resolutionSummary } = req.body as UpdateStatusBody;
  const ticket = (await Ticket.findById(req.params.id)) as TicketDocument | null;
  if (!ticket) {
    throw new ApiError(404, 'Ticket not found.');
  }

  const canUpdateStatus =
    user.role === 'admin' || (user.role === 'engineer' && isAssignedEngineer(ticket, user));

  if (!canUpdateStatus) {
    throw new ApiError(
      403,
      'Only administrators or the assigned IT engineer can update ticket status.'
    );
  }

  const oldStatus = ticket.status;
  const statusChanged = oldStatus !== status;

  ticket.status = status;

  if (resolutionSummary !== undefined) {
    ticket.resolutionSummary = resolutionSummary;
  }

  if (status === 'Resolved' || status === 'Closed') {
    if (!ticket.resolvedAt) {
      ticket.resolvedAt = new Date();
    }
  } else {
    ticket.resolvedAt = null;
  }

  await ticket.save();

  if (statusChanged) {
    await logActivity({
      ticketId: ticket._id,
      performedBy: user._id,
      action: 'STATUS_CHANGED',
      oldValue: oldStatus,
      newValue: status,
    });
  }

  await ticket.populate(POPULATE_FIELDS);

  res.status(200).json({
    success: true,
    message: 'Ticket status updated successfully',
    data: {
      ticket: ticket.toJSON(),
    },
  });
});

export const deleteTicket = asyncHandler(async (req: Request, res: Response) => {
  const ticket = await Ticket.findById(req.params.id);
  if (!ticket) {
    throw new ApiError(404, 'Ticket not found.');
  }

  await Promise.all([
    Comment.deleteMany({ ticket: ticket._id }),
    ActivityLog.deleteMany({ ticket: ticket._id }),
    ticket.deleteOne(),
  ]);

  res.status(200).json({
    success: true,
    message: `Ticket ${ticket.ticketId} deleted successfully`,
    data: null,
  });
});
