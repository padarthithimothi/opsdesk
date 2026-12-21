import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { ArrowLeft, Edit2, Trash2, Send } from 'lucide-react';
import toast from 'react-hot-toast';
import { apiClient, getApiErrorMessage } from '../api/axios';
import { useAuth } from '../context/AuthContext';
import {
  TICKET_CATEGORIES,
  TICKET_PRIORITIES,
  TICKET_STATUSES,
  type ActivityLogEntry,
  type ApiResponse,
  type Ticket,
  type TicketCategory,
  type TicketComment,
  type TicketPriority,
  type TicketStatus,
  type UserSummary,
} from '../types';
import {
  PriorityText,
  RoleText,
  StatusText,
  formatActivityAction,
  formatDateTime,
} from '../components/common/StatusIndicators';
import { Modal } from '../components/common/Modal';

export function TicketDetailPage() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const { user } = useAuth();

  const [ticket, setTicket] = useState<Ticket | null>(null);
  const [comments, setComments] = useState<TicketComment[]>([]);
  const [activity, setActivity] = useState<ActivityLogEntry[]>([]);
  const [engineers, setEngineers] = useState<UserSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [activeTab, setActiveTab] = useState<'comments' | 'activity'>('comments');
  const [commentText, setCommentText] = useState('');
  const [postingComment, setPostingComment] = useState(false);

  const [statusDraft, setStatusDraft] = useState<TicketStatus>('Open');
  const [resolutionDraft, setResolutionDraft] = useState('');
  const [updatingStatus, setUpdatingStatus] = useState(false);
  const [updatingAssign, setUpdatingAssign] = useState(false);
  const [updatingPriority, setUpdatingPriority] = useState(false);

  const [editOpen, setEditOpen] = useState(false);
  const [editTitle, setEditTitle] = useState('');
  const [editDescription, setEditDescription] = useState('');
  const [editCategory, setEditCategory] = useState<TicketCategory>('Software');
  const [savingEdit, setSavingEdit] = useState(false);

  const [deleteOpen, setDeleteOpen] = useState(false);
  const [deleting, setDeleting] = useState(false);

  const loadTicketData = useCallback(async () => {
    if (!id) return;
    setLoading(true);
    setError(null);
    try {
      const [ticketRes, commentsRes, activityRes] = await Promise.all([
        apiClient.get<ApiResponse<{ ticket: Ticket }>>(`/tickets/${id}`),
        apiClient.get<ApiResponse<TicketComment[]>>(`/tickets/${id}/comments`),
        apiClient.get<ApiResponse<ActivityLogEntry[]>>(`/tickets/${id}/activity`),
      ]);
      const loaded = ticketRes.data.data.ticket;
      setTicket(loaded);
      setStatusDraft(loaded.status);
      setResolutionDraft(loaded.resolutionSummary || '');
      setComments(commentsRes.data.data);
      setActivity(activityRes.data.data);

      if (user?.role === 'admin') {
        const engRes = await apiClient.get<ApiResponse<UserSummary[]>>('/users/engineers');
        setEngineers(engRes.data.data);
      }
    } catch (err) {
      setError(getApiErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }, [id, user?.role]);

  useEffect(() => {
    void loadTicketData();
  }, [loadTicketData]);

  const refreshActivity = async () => {
    if (!id) return;
    const res = await apiClient.get<ApiResponse<ActivityLogEntry[]>>(`/tickets/${id}/activity`);
    setActivity(res.data.data);
  };

  const canEditTicket =
    ticket &&
    user &&
    (user.role === 'admin' ||
      (ticket.createdBy?._id === user._id && ticket.status === 'Open'));

  const canUpdateStatus =
    ticket &&
    user &&
    (user.role === 'admin' ||
      (user.role === 'engineer' && ticket.assignedTo?._id === user._id));

  const openEditModal = () => {
    if (!ticket) return;
    setEditTitle(ticket.title);
    setEditDescription(ticket.description);
    setEditCategory(ticket.category);
    setEditOpen(true);
  };

  const handleSaveEdit = async (e: FormEvent) => {
    e.preventDefault();
    if (!id) return;
    setSavingEdit(true);
    try {
      const res = await apiClient.patch<ApiResponse<{ ticket: Ticket }>>(`/tickets/${id}`, {
        title: editTitle.trim(),
        description: editDescription.trim(),
        category: editCategory,
      });
      setTicket(res.data.data.ticket);
      setEditOpen(false);
      await refreshActivity();
      toast.success('Ticket details updated.');
    } catch (err) {
      toast.error(getApiErrorMessage(err));
    } finally {
      setSavingEdit(false);
    }
  };

  const handleAssignChange = async (assignedTo: string) => {
    if (!id) return;
    setUpdatingAssign(true);
    try {
      const res = await apiClient.patch<ApiResponse<{ ticket: Ticket }>>(
        `/tickets/${id}/assign`,
        { assignedTo: assignedTo || null }
      );
      setTicket(res.data.data.ticket);
      setStatusDraft(res.data.data.ticket.status);
      await refreshActivity();
      toast.success(assignedTo ? 'Engineer assigned.' : 'Ticket unassigned.');
    } catch (err) {
      toast.error(getApiErrorMessage(err));
    } finally {
      setUpdatingAssign(false);
    }
  };

  const handlePriorityChange = async (priority: TicketPriority) => {
    if (!id) return;
    setUpdatingPriority(true);
    try {
      const res = await apiClient.patch<ApiResponse<{ ticket: Ticket }>>(
        `/tickets/${id}/priority`,
        { priority }
      );
      setTicket(res.data.data.ticket);
      await refreshActivity();
      toast.success(`Priority set to ${priority}.`);
    } catch (err) {
      toast.error(getApiErrorMessage(err));
    } finally {
      setUpdatingPriority(false);
    }
  };

  const handleStatusSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!id) return;
    setUpdatingStatus(true);
    try {
      const res = await apiClient.patch<ApiResponse<{ ticket: Ticket }>>(
        `/tickets/${id}/status`,
        {
          status: statusDraft,
          resolutionSummary: resolutionDraft.trim(),
        }
      );
      setTicket(res.data.data.ticket);
      await refreshActivity();
      toast.success(`Status updated to ${statusDraft}.`);
    } catch (err) {
      toast.error(getApiErrorMessage(err));
    } finally {
      setUpdatingStatus(false);
    }
  };

  const handleAddComment = async (e: FormEvent) => {
    e.preventDefault();
    if (!id || !commentText.trim()) return;
    setPostingComment(true);
    try {
      const res = await apiClient.post<ApiResponse<{ comment: TicketComment }>>(
        `/tickets/${id}/comments`,
        { message: commentText.trim() }
      );
      setComments((prev) => [...prev, res.data.data.comment]);
      setCommentText('');
      await refreshActivity();
      toast.success('Comment posted.');
    } catch (err) {
      toast.error(getApiErrorMessage(err));
    } finally {
      setPostingComment(false);
    }
  };

  const handleDelete = async () => {
    if (!id) return;
    setDeleting(true);
    try {
      await apiClient.delete(`/tickets/${id}`);
      toast.success('Ticket deleted.');
      navigate('/tickets', { replace: true });
    } catch (err) {
      toast.error(getApiErrorMessage(err));
    } finally {
      setDeleting(false);
    }
  };

  if (loading) {
    return (
      <div className="space-y-4">
        <div className="h-6 w-32 animate-pulse rounded bg-slate-200 dark:bg-slate-800" />
        <div className="h-44 animate-pulse rounded-xl bg-slate-200 dark:bg-slate-800" />
        <div className="h-64 animate-pulse rounded-xl bg-slate-200 dark:bg-slate-800" />
      </div>
    );
  }

  if (error || !ticket) {
    return (
      <div className="rounded-xl border border-red-200 bg-red-50 p-6 text-sm text-red-700 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-300">
        <p className="font-semibold">Unable to load ticket</p>
        <p className="mt-1">{error || 'Ticket not found.'}</p>
        <Link
          to="/tickets"
          className="mt-4 inline-flex items-center gap-1.5 text-xs font-semibold underline"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          Back to Incidents
        </Link>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="min-w-0">
          <Link
            to="/tickets"
            className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 transition hover:text-slate-900 dark:text-slate-400 dark:hover:text-white"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Back to Incidents
          </Link>
          <div className="mt-3 flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
            <span className="font-mono font-medium text-slate-700 dark:text-slate-300">
              {ticket.ticketId}
            </span>
            <span aria-hidden="true">·</span>
            <span>{ticket.category}</span>
            <span aria-hidden="true">·</span>
            <PriorityText priority={ticket.priority} />
            <span aria-hidden="true">·</span>
            <StatusText status={ticket.status} />
          </div>
          <h2 className="mt-1.5 text-2xl font-semibold tracking-tight text-balance text-slate-900 dark:text-white">
            {ticket.title}
          </h2>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {canEditTicket ? (
            <button
              type="button"
              onClick={openEditModal}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700 transition hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800 whitespace-nowrap shrink-0"
            >
              <Edit2 className="h-3.5 w-3.5" />
              Edit
            </button>
          ) : null}
          {user?.role === 'admin' ? (
            <button
              type="button"
              onClick={() => setDeleteOpen(true)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-red-200 bg-white px-3 py-2 text-xs font-semibold text-red-700 transition hover:bg-red-50 dark:border-red-900/60 dark:bg-slate-900 dark:text-red-400 dark:hover:bg-red-950/40 whitespace-nowrap shrink-0"
            >
              <Trash2 className="h-3.5 w-3.5" />
              Delete
            </button>
          ) : null}
        </div>
      </div>

      {/* Main Split */}
      <div className="grid gap-6 lg:grid-cols-12">
        <div className="space-y-6 lg:col-span-8">
          {/* Description */}
          <section className="rounded-xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900">
            <h3 className="text-xs font-semibold text-slate-500 dark:text-slate-400">
              Description
            </h3>
            <p className="mt-3 whitespace-pre-wrap text-sm leading-relaxed text-slate-800 dark:text-slate-200">
              {ticket.description}
            </p>

            {ticket.resolutionSummary ? (
              <div className="mt-6 border-t border-slate-200 pt-5 dark:border-slate-800">
                <h4 className="text-xs font-semibold text-emerald-700 dark:text-emerald-400">
                  Resolution Summary
                </h4>
                <p className="mt-2 whitespace-pre-wrap text-sm leading-relaxed text-slate-800 dark:text-slate-200">
                  {ticket.resolutionSummary}
                </p>
              </div>
            ) : null}
          </section>

          {/* Comments / Activity Tabs */}
          <section className="overflow-hidden rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
            <div className="flex items-center gap-6 border-b border-slate-200 px-6 dark:border-slate-800">
              <button
                type="button"
                onClick={() => setActiveTab('comments')}
                className={`border-b-2 py-3.5 text-sm font-semibold transition-colors whitespace-nowrap shrink-0 ${
                  activeTab === 'comments'
                    ? 'border-blue-600 text-slate-900 dark:text-white'
                    : 'border-transparent text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200'
                }`}
              >
                Comments ({comments.length})
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('activity')}
                className={`border-b-2 py-3.5 text-sm font-semibold transition-colors whitespace-nowrap shrink-0 ${
                  activeTab === 'activity'
                    ? 'border-blue-600 text-slate-900 dark:text-white'
                    : 'border-transparent text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200'
                }`}
              >
                Activity History ({activity.length})
              </button>
            </div>

            {activeTab === 'comments' ? (
              <div className="p-6">
                {comments.length === 0 ? (
                  <p className="pb-5 text-sm text-slate-500 dark:text-slate-400">
                    No comments yet. Add troubleshooting notes or follow-up details below.
                  </p>
                ) : (
                  <ul className="mb-6 divide-y divide-slate-100 dark:divide-slate-800">
                    {comments.map((comment) => (
                      <li key={comment._id} className="py-4 first:pt-0">
                        <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                          <div className="flex items-center gap-2">
                            <span className="font-semibold text-slate-900 dark:text-slate-100">
                              {comment.user?.name ?? 'User'}
                            </span>
                            <span aria-hidden="true" className="text-slate-300 dark:text-slate-600">
                              ·
                            </span>
                            <RoleText role={comment.user?.role ?? 'employee'} />
                          </div>
                          <time className="font-mono tabular-nums text-slate-500 dark:text-slate-400">
                            {formatDateTime(comment.createdAt)}
                          </time>
                        </div>
                        <p className="mt-2 whitespace-pre-wrap text-sm leading-relaxed text-slate-700 dark:text-slate-300">
                          {comment.message}
                        </p>
                      </li>
                    ))}
                  </ul>
                )}

                <form
                  onSubmit={(e) => void handleAddComment(e)}
                  className="space-y-3 border-t border-slate-100 pt-5 dark:border-slate-800"
                >
                  <label
                    htmlFor="new-comment"
                    className="block text-xs font-semibold text-slate-700 dark:text-slate-300"
                  >
                    Add a comment
                  </label>
                  <textarea
                    id="new-comment"
                    rows={3}
                    required
                    maxLength={2000}
                    value={commentText}
                    onChange={(e) => setCommentText(e.target.value)}
                    placeholder="Share an update, workaround, or diagnostic detail..."
                    className="w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                  />
                  <div className="flex justify-end">
                    <button
                      type="submit"
                      disabled={postingComment || !commentText.trim()}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-4 py-2 text-xs font-semibold text-white transition hover:bg-blue-700 disabled:opacity-60 whitespace-nowrap shrink-0"
                    >
                      <Send className="h-3.5 w-3.5" />
                      {postingComment ? 'Posting...' : 'Post Comment'}
                    </button>
                  </div>
                </form>
              </div>
            ) : (
              <ul className="divide-y divide-slate-100 px-6 py-2 dark:divide-slate-800">
                {activity.map((entry) => (
                  <li key={entry._id} className="flex flex-wrap items-start justify-between gap-2 py-3.5">
                    <div className="min-w-0">
                      <p className="text-sm text-slate-800 dark:text-slate-200">
                        <span className="font-semibold text-slate-900 dark:text-white">
                          {entry.performedBy?.name ?? 'User'}
                        </span>{' '}
                        <span className="text-slate-600 dark:text-slate-400">
                          {formatActivityAction(entry.action).toLowerCase()}
                        </span>
                      </p>
                      {entry.newValue ? (
                        <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                          {entry.oldValue ? `${entry.oldValue} → ${entry.newValue}` : entry.newValue}
                        </p>
                      ) : null}
                    </div>
                    <time className="font-mono text-xs tabular-nums text-slate-500 dark:text-slate-400 whitespace-nowrap shrink-0">
                      {formatDateTime(entry.timestamp)}
                    </time>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>

        {/* Right Details & Workflow Sidebar */}
        <aside className="space-y-6 lg:col-span-4">
          <section className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-white">Ticket Details</h3>
            <dl className="mt-4 space-y-3 text-sm">
              <div className="flex justify-between gap-4">
                <dt className="text-slate-500 dark:text-slate-400">Reporter</dt>
                <dd className="text-right font-medium text-slate-900 dark:text-slate-100">
                  {ticket.createdBy?.name ?? 'Unknown'}
                </dd>
              </div>
              <div className="flex justify-between gap-4">
                <dt className="text-slate-500 dark:text-slate-400">Assigned to</dt>
                <dd className="text-right font-medium text-slate-900 dark:text-slate-100">
                  {ticket.assignedTo ? ticket.assignedTo.name : 'Unassigned'}
                </dd>
              </div>
              <div className="flex justify-between gap-4">
                <dt className="text-slate-500 dark:text-slate-400">Created</dt>
                <dd className="text-right font-mono text-xs tabular-nums text-slate-700 dark:text-slate-300">
                  {formatDateTime(ticket.createdAt)}
                </dd>
              </div>
              <div className="flex justify-between gap-4">
                <dt className="text-slate-500 dark:text-slate-400">Updated</dt>
                <dd className="text-right font-mono text-xs tabular-nums text-slate-700 dark:text-slate-300">
                  {formatDateTime(ticket.updatedAt)}
                </dd>
              </div>
              {ticket.resolvedAt ? (
                <div className="flex justify-between gap-4">
                  <dt className="text-slate-500 dark:text-slate-400">Resolved</dt>
                  <dd className="text-right font-mono text-xs tabular-nums text-emerald-700 dark:text-emerald-400">
                    {formatDateTime(ticket.resolvedAt)}
                  </dd>
                </div>
              ) : null}
            </dl>
          </section>

          {user?.role === 'admin' ? (
            <section className="space-y-4 rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
              <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                Admin Controls
              </h3>

              <div>
                <label
                  htmlFor="assign-engineer"
                  className="mb-1.5 block text-xs font-medium text-slate-600 dark:text-slate-400"
                >
                  Assign IT Engineer
                </label>
                <select
                  id="assign-engineer"
                  disabled={updatingAssign}
                  value={ticket.assignedTo?._id ?? ''}
                  onChange={(e) => void handleAssignChange(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-blue-600 focus:outline-none disabled:opacity-60 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                >
                  <option value="">Unassigned</option>
                  {engineers.map((eng) => (
                    <option key={eng._id} value={eng._id}>
                      {eng.name} ({eng.email})
                    </option>
                  ))}
                </select>
                {engineers.length === 0 ? (
                  <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                    No active engineers yet. Update a user role in Team Users.
                  </p>
                ) : null}
              </div>

              <div>
                <label
                  htmlFor="ticket-priority-ctrl"
                  className="mb-1.5 block text-xs font-medium text-slate-600 dark:text-slate-400"
                >
                  Priority
                </label>
                <select
                  id="ticket-priority-ctrl"
                  disabled={updatingPriority}
                  value={ticket.priority}
                  onChange={(e) => void handlePriorityChange(e.target.value as TicketPriority)}
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-blue-600 focus:outline-none disabled:opacity-60 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                >
                  {TICKET_PRIORITIES.map((p) => (
                    <option key={p} value={p}>
                      {p}
                    </option>
                  ))}
                </select>
              </div>
            </section>
          ) : null}

          {canUpdateStatus ? (
            <form
              onSubmit={(e) => void handleStatusSubmit(e)}
              className="space-y-4 rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900"
            >
              <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                Update Status
              </h3>

              <div>
                <label
                  htmlFor="status-select"
                  className="mb-1.5 block text-xs font-medium text-slate-600 dark:text-slate-400"
                >
                  Workflow status
                </label>
                <select
                  id="status-select"
                  value={statusDraft}
                  onChange={(e) => setStatusDraft(e.target.value as TicketStatus)}
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-blue-600 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                >
                  {TICKET_STATUSES.map((s) => (
                    <option key={s} value={s}>
                      {s}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label
                  htmlFor="resolution-summary"
                  className="mb-1.5 block text-xs font-medium text-slate-600 dark:text-slate-400"
                >
                  Resolution summary (optional)
                </label>
                <textarea
                  id="resolution-summary"
                  rows={3}
                  maxLength={2000}
                  value={resolutionDraft}
                  onChange={(e) => setResolutionDraft(e.target.value)}
                  placeholder="Document root cause and fix..."
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                />
              </div>

              <button
                type="submit"
                disabled={updatingStatus}
                className="w-full rounded-lg bg-slate-900 px-4 py-2 text-xs font-semibold text-white transition hover:bg-slate-800 disabled:opacity-60 dark:bg-blue-600 dark:hover:bg-blue-700"
              >
                {updatingStatus ? 'Saving...' : 'Save Status Update'}
              </button>
            </form>
          ) : null}
        </aside>
      </div>

      {/* Edit Modal */}
      <Modal open={editOpen} title="Edit Ticket Details" onClose={() => setEditOpen(false)}>
        <form onSubmit={(e) => void handleSaveEdit(e)} className="space-y-4">
          <div>
            <label
              htmlFor="edit-title"
              className="mb-1.5 block text-xs font-semibold text-slate-700 dark:text-slate-300"
            >
              Title
            </label>
            <input
              id="edit-title"
              type="text"
              required
              minLength={5}
              maxLength={150}
              value={editTitle}
              onChange={(e) => setEditTitle(e.target.value)}
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-blue-600 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
            />
          </div>
          <div>
            <label
              htmlFor="edit-category"
              className="mb-1.5 block text-xs font-semibold text-slate-700 dark:text-slate-300"
            >
              Category
            </label>
            <select
              id="edit-category"
              value={editCategory}
              onChange={(e) => setEditCategory(e.target.value as TicketCategory)}
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-blue-600 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
            >
              {TICKET_CATEGORIES.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label
              htmlFor="edit-description"
              className="mb-1.5 block text-xs font-semibold text-slate-700 dark:text-slate-300"
            >
              Description
            </label>
            <textarea
              id="edit-description"
              rows={5}
              required
              minLength={10}
              maxLength={3000}
              value={editDescription}
              onChange={(e) => setEditDescription(e.target.value)}
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-blue-600 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
            />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setEditOpen(false)}
              className="rounded-lg border border-slate-300 px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={savingEdit}
              className="rounded-lg bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-700 disabled:opacity-60"
            >
              {savingEdit ? 'Saving...' : 'Save Changes'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Delete Confirmation Modal */}
      <Modal
        open={deleteOpen}
        title="Delete Incident Ticket"
        onClose={() => setDeleteOpen(false)}
        maxWidthClass="max-w-md"
      >
        <p className="text-sm text-slate-600 dark:text-slate-300">
          Are you sure you want to permanently delete{' '}
          <span className="font-mono font-semibold text-slate-900 dark:text-white">
            {ticket.ticketId}
          </span>
          ? All associated comments and activity history will also be removed.
        </p>
        <div className="mt-5 flex justify-end gap-2">
          <button
            type="button"
            onClick={() => setDeleteOpen(false)}
            className="rounded-lg border border-slate-300 px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={deleting}
            onClick={() => void handleDelete()}
            className="rounded-lg bg-red-600 px-4 py-2 text-xs font-semibold text-white hover:bg-red-700 disabled:opacity-60"
          >
            {deleting ? 'Deleting...' : 'Delete Permanently'}
          </button>
        </div>
      </Modal>
    </div>
  );
}
