import type { Request, Response } from 'express';
import { Comment } from '../models/Comment.js';
import { Ticket, type TicketDocument } from '../models/Ticket.js';
import { assertCanAccessTicket, logActivity } from '../utils/activityLogger.js';
import { ApiError } from '../utils/ApiError.js';
import { asyncHandler } from '../utils/asyncHandler.js';

interface AddCommentBody {
  message: string;
}

export const listComments = asyncHandler(async (req: Request, res: Response) => {
  const user = req.user;
  if (!user) throw new ApiError(401, 'Authentication required.');

  const ticket = (await Ticket.findById(req.params.id)) as TicketDocument | null;
  if (!ticket) {
    throw new ApiError(404, 'Ticket not found.');
  }

  assertCanAccessTicket(ticket, user);

  const comments = await Comment.find({ ticket: ticket._id })
    .populate('user', 'name email role department')
    .sort({ createdAt: 1 });

  res.status(200).json({
    success: true,
    message: 'Comments retrieved successfully',
    data: comments,
  });
});

export const addComment = asyncHandler(async (req: Request, res: Response) => {
  const user = req.user;
  if (!user) throw new ApiError(401, 'Authentication required.');

  const ticket = (await Ticket.findById(req.params.id)) as TicketDocument | null;
  if (!ticket) {
    throw new ApiError(404, 'Ticket not found.');
  }

  assertCanAccessTicket(ticket, user);

  const { message } = req.body as AddCommentBody;

  const comment = await Comment.create({
    ticket: ticket._id,
    user: user._id,
    message,
  });

  await logActivity({
    ticketId: ticket._id,
    performedBy: user._id,
    action: 'COMMENT_ADDED',
    oldValue: null,
    newValue: message.length > 80 ? `${message.slice(0, 77)}...` : message,
  });

  await comment.populate('user', 'name email role department');

  res.status(201).json({
    success: true,
    message: 'Comment added successfully',
    data: {
      comment,
    },
  });
});
