export type UserRole = 'admin' | 'engineer' | 'employee';

export type TicketCategory =
  | 'Hardware'
  | 'Software'
  | 'Network'
  | 'Security'
  | 'Access Management'
  | 'Other';

export type TicketPriority = 'Low' | 'Medium' | 'High' | 'Critical';

export type TicketStatus =
  | 'Open'
  | 'Assigned'
  | 'In Progress'
  | 'On Hold'
  | 'Resolved'
  | 'Closed';

export type ActivityAction =
  | 'TICKET_CREATED'
  | 'TICKET_UPDATED'
  | 'ASSIGNED'
  | 'UNASSIGNED'
  | 'PRIORITY_CHANGED'
  | 'STATUS_CHANGED'
  | 'COMMENT_ADDED';

export const TICKET_CATEGORIES: readonly TicketCategory[] = [
  'Hardware',
  'Software',
  'Network',
  'Security',
  'Access Management',
  'Other',
];

export const TICKET_PRIORITIES: readonly TicketPriority[] = [
  'Low',
  'Medium',
  'High',
  'Critical',
];

export const TICKET_STATUSES: readonly TicketStatus[] = [
  'Open',
  'Assigned',
  'In Progress',
  'On Hold',
  'Resolved',
  'Closed',
];

export const USER_ROLES: readonly UserRole[] = ['admin', 'engineer', 'employee'];

export interface UserSummary {
  _id: string;
  name: string;
  email: string;
  role: UserRole;
  department?: string;
  isActive?: boolean;
  createdAt?: string;
}

export interface Ticket {
  _id: string;
  ticketId: string;
  title: string;
  description: string;
  category: TicketCategory;
  priority: TicketPriority;
  status: TicketStatus;
  createdBy: UserSummary;
  assignedTo: UserSummary | null;
  resolutionSummary: string;
  resolvedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface TicketComment {
  _id: string;
  ticket: string;
  user: UserSummary;
  message: string;
  createdAt: string;
}

export interface ActivityLogEntry {
  _id: string;
  ticket: string | Pick<Ticket, '_id' | 'ticketId' | 'title' | 'status' | 'priority'>;
  performedBy: UserSummary;
  action: ActivityAction;
  oldValue: string | null;
  newValue: string | null;
  timestamp: string;
}

export interface PaginationMeta {
  page: number;
  limit: number;
  total: number;
  totalPages: number;
}

export interface ApiResponse<T> {
  success: boolean;
  message: string;
  data: T;
  meta?: PaginationMeta;
}

export interface DashboardSummary {
  counts: {
    total: number;
    open: number;
    inProgress: number;
    resolved: number;
    critical: number;
  };
  byPriority: Array<{ name: TicketPriority; count: number }>;
  byStatus: Array<{ name: TicketStatus; count: number }>;
  byCategory: Array<{ name: TicketCategory; count: number }>;
  engineerWorkload: Array<{
    engineerId: string;
    name: string;
    email: string;
    assigned: number;
    active: number;
    resolved: number;
    critical: number;
  }>;
  recentActivity: ActivityLogEntry[];
}
