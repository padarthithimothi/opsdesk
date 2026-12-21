import type { Request, Response } from 'express';
import { ActivityLog } from '../models/ActivityLog.js';
import { Ticket, type TicketDocument } from '../models/Ticket.js';
import { assertCanAccessTicket } from '../utils/activityLogger.js';
import { ApiError } from '../utils/ApiError.js';
import { asyncHandler } from '../utils/asyncHandler.js';

export const listTicketActivity = asyncHandler(async (req: Request, res: Response) => {
  const user = req.user;
  if (!user) throw new ApiError(401, 'Authentication required.');

  const ticket = (await Ticket.findById(req.params.id)) as TicketDocument | null;
  if (!ticket) {
    throw new ApiError(404, 'Ticket not found.');
  }

  assertCanAccessTicket(ticket, user);

  const logs = await ActivityLog.find({ ticket: ticket._id })
    .populate('performedBy', 'name email role')
    .sort({ timestamp: -1 });

  res.status(200).json({
    success: true,
    message: 'Activity log retrieved successfully',
    data: logs,
  });
});
