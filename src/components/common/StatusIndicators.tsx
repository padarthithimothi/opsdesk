import type { TicketPriority, TicketStatus, UserRole } from '../../types';

const STATUS_CLASS: Record<TicketStatus, string> = {
  Open: 'text-blue-700 dark:text-blue-400',
  Assigned: 'text-indigo-700 dark:text-indigo-400',
  'In Progress': 'text-amber-700 dark:text-amber-400',
  'On Hold': 'text-slate-600 dark:text-slate-400',
  Resolved: 'text-emerald-700 dark:text-emerald-400',
  Closed: 'text-slate-500 dark:text-slate-400',
};

const PRIORITY_CLASS: Record<TicketPriority, string> = {
  Low: 'text-slate-600 dark:text-slate-400',
  Medium: 'text-blue-700 dark:text-blue-400',
  High: 'text-amber-700 dark:text-amber-400',
  Critical: 'text-red-700 dark:text-red-400',
};

const ROLE_LABELS: Record<UserRole, string> = {
  admin: 'Administrator',
  engineer: 'IT Engineer',
  employee: 'Employee',
};

export function StatusText({ status }: { status: TicketStatus }) {
  return (
    <span className={`whitespace-nowrap text-xs font-semibold ${STATUS_CLASS[status]}`}>
      {status}
    </span>
  );
}

export function PriorityText({ priority }: { priority: TicketPriority }) {
  return (
    <span className={`whitespace-nowrap text-xs font-semibold ${PRIORITY_CLASS[priority]}`}>
      {priority}
    </span>
  );
}

export function RoleText({ role }: { role: UserRole }) {
  return (
    <span className="whitespace-nowrap text-xs font-medium text-slate-600 dark:text-slate-300">
      {ROLE_LABELS[role]}
    </span>
  );
}

export function formatShortDate(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '—';
  return date.toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
}

export function formatDateTime(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '—';
  return date.toLocaleString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  });
}

export function formatActivityAction(action: string): string {
  switch (action) {
    case 'TICKET_CREATED':
      return 'Created ticket';
    case 'TICKET_UPDATED':
      return 'Updated ticket';
    case 'ASSIGNED':
      return 'Assigned engineer';
    case 'UNASSIGNED':
      return 'Unassigned engineer';
    case 'PRIORITY_CHANGED':
      return 'Changed priority';
    case 'STATUS_CHANGED':
      return 'Updated status';
    case 'COMMENT_ADDED':
      return 'Added comment';
    default:
      return action;
  }
}
