export const USER_ROLES = ['admin', 'engineer', 'employee'] as const;
export type UserRole = (typeof USER_ROLES)[number];

export const TICKET_CATEGORIES = [
  'Hardware',
  'Software',
  'Network',
  'Security',
  'Access Management',
  'Other',
] as const;
export type TicketCategory = (typeof TICKET_CATEGORIES)[number];

export const TICKET_PRIORITIES = ['Low', 'Medium', 'High', 'Critical'] as const;
export type TicketPriority = (typeof TICKET_PRIORITIES)[number];

export const TICKET_STATUSES = [
  'Open',
  'Assigned',
  'In Progress',
  'On Hold',
  'Resolved',
  'Closed',
] as const;
export type TicketStatus = (typeof TICKET_STATUSES)[number];

export const ACTIVITY_ACTIONS = [
  'TICKET_CREATED',
  'TICKET_UPDATED',
  'ASSIGNED',
  'UNASSIGNED',
  'PRIORITY_CHANGED',
  'STATUS_CHANGED',
  'COMMENT_ADDED',
] as const;
export type ActivityAction = (typeof ACTIVITY_ACTIONS)[number];
