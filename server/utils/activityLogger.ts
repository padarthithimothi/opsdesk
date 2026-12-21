import type mongoose from 'mongoose';
import type { ActivityAction } from '../config/constants.js';
import { ActivityLog } from '../models/ActivityLog.js';
import type { TicketDocument } from '../models/Ticket.js';
import type { UserDocument } from '../models/User.js';
import { ApiError } from './ApiError.js';

interface LogActivityInput {
  ticketId: mongoose.Types.ObjectId;
  performedBy: mongoose.Types.ObjectId;
  action: ActivityAction;
  oldValue?: string | null;
  newValue?: string | null;
}

export async function logActivity({
  ticketId,
  performedBy,
  action,
  oldValue = null,
  newValue = null,
}: LogActivityInput): Promise<void> {
  await ActivityLog.create({
    ticket: ticketId,
    performedBy,
    action,
    oldValue,
    newValue,
    timestamp: new Date(),
  });
}

function getIdString(ref: unknown): string | null {
  if (!ref) return null;
  if (typeof ref === 'string') return ref;
  if (typeof ref === 'object' && ref !== null) {
    if ('_id' in ref && ref._id) {
      return String(ref._id);
    }
    if ('toString' in ref && typeof ref.toString === 'function') {
      return ref.toString();
    }
  }
  return null;
}

export function isTicketOwner(ticket: TicketDocument, user: UserDocument): boolean {
  return getIdString(ticket.createdBy) === user._id.toString();
}

export function isAssignedEngineer(ticket: TicketDocument, user: UserDocument): boolean {
  const assignedId = getIdString(ticket.assignedTo);
  return assignedId !== null && assignedId === user._id.toString();
}

/**
 * Enforces role- and ownership-based read/comment access to a ticket.
 */
export function assertCanAccessTicket(ticket: TicketDocument, user: UserDocument): void {
  if (user.role === 'admin') {
    return;
  }
  if (user.role === 'employee' && isTicketOwner(ticket, user)) {
    return;
  }
  if (user.role === 'engineer' && (isAssignedEngineer(ticket, user) || isTicketOwner(ticket, user))) {
    return;
  }
  throw new ApiError(403, 'You do not have permission to access this ticket.');
}

export function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}
