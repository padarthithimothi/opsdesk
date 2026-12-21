import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Cell,
} from 'recharts';
import { RefreshCw, ArrowRight } from 'lucide-react';
import { apiClient, getApiErrorMessage } from '../api/axios';
import { useAuth } from '../context/AuthContext';
import { useTheme } from '../context/ThemeContext';
import type { ApiResponse, DashboardSummary } from '../types';
import { formatActivityAction, formatDateTime } from '../components/common/StatusIndicators';
import { EmptyState } from '../components/common/EmptyState';

const PRIORITY_COLORS: Record<string, string> = {
  Low: '#64748B',
  Medium: '#2563EB',
  High: '#D97706',
  Critical: '#DC2626',
};

const STATUS_COLORS: Record<string, string> = {
  Open: '#2563EB',
  Assigned: '#4F46E5',
  'In Progress': '#D97706',
  'On Hold': '#64748B',
  Resolved: '#16A34A',
  Closed: '#475569',
};

export function DashboardPage() {
  const { user } = useAuth();
  const { theme } = useTheme();
  const [summary, setSummary] = useState<DashboardSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadSummary = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await apiClient.get<ApiResponse<DashboardSummary>>('/dashboard/summary');
      setSummary(res.data.data);
    } catch (err) {
      setError(getApiErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadSummary();
  }, [loadSummary]);

  const gridColor = theme === 'dark' ? '#1E293B' : '#E2E8F0';
  const axisTextColor = theme === 'dark' ? '#94A3B8' : '#475569';
  const tooltipStyle = {
    backgroundColor: theme === 'dark' ? '#0F172A' : '#FFFFFF',
    border: `1px solid ${theme === 'dark' ? '#334155' : '#E2E8F0'}`,
    borderRadius: '8px',
    color: theme === 'dark' ? '#F8FAFC' : '#0F172A',
    fontSize: '12px',
  };

  const scopeLabel =
    user?.role === 'admin'
      ? 'Organization overview across all incidents and engineers'
      : user?.role === 'engineer'
        ? 'Your assigned queue, resolution progress, and recent activity'
        : 'Summary of incidents you have reported';

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h2 className="text-2xl font-semibold tracking-tight text-slate-900 dark:text-white">
            Welcome, {user?.name?.split(' ')[0] ?? 'there'}
          </h2>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">{scopeLabel}</p>
        </div>

        <button
          type="button"
          onClick={() => void loadSummary()}
          disabled={loading}
          className="inline-flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 transition hover:bg-slate-50 disabled:opacity-60 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800 whitespace-nowrap shrink-0"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
          Refresh
        </button>
      </div>

      {error ? (
        <div
          role="alert"
          className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-300"
        >
          {error}
        </div>
      ) : null}

      {/* KPI Strip */}
      <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-5">
        {[
          {
            label: 'Total Tickets',
            value: summary?.counts.total ?? 0,
            tone: 'text-slate-900 dark:text-white',
          },
          {
            label: 'Open & Assigned',
            value: summary?.counts.open ?? 0,
            tone: 'text-blue-700 dark:text-blue-400',
          },
          {
            label: 'In Progress',
            value: summary?.counts.inProgress ?? 0,
            tone: 'text-amber-700 dark:text-amber-400',
          },
          {
            label: 'Resolved',
            value: summary?.counts.resolved ?? 0,
            tone: 'text-emerald-700 dark:text-emerald-400',
          },
          {
            label: 'Active Critical',
            value: summary?.counts.critical ?? 0,
            tone: 'text-red-700 dark:text-red-400',
          },
        ].map((kpi) => (
          <div
            key={kpi.label}
            className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900"
          >
            <p className="text-xs font-medium text-slate-500 dark:text-slate-400">{kpi.label}</p>
            {loading ? (
              <div className="mt-3 h-8 w-16 animate-pulse rounded bg-slate-200 dark:bg-slate-800" />
            ) : (
              <p className={`mt-2 font-mono text-3xl font-semibold tabular-nums ${kpi.tone}`}>
                {kpi.value}
              </p>
            )}
          </div>
        ))}
      </div>

      {/* Charts */}
      <div className="grid gap-6 lg:grid-cols-2">
        <section className="rounded-xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900">
          <div className="mb-5">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
              Tickets by Priority
            </h3>
            <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
              Live distribution across urgency levels
            </p>
          </div>
          <div className="h-64 w-full">
            {loading ? (
              <div className="h-full w-full animate-pulse rounded-lg bg-slate-100 dark:bg-slate-800" />
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart
                  data={summary?.byPriority ?? []}
                  margin={{ top: 8, right: 12, left: -16, bottom: 0 }}
                >
                  <CartesianGrid strokeDasharray="3 3" stroke={gridColor} vertical={false} />
                  <XAxis
                    dataKey="name"
                    tick={{ fill: axisTextColor, fontSize: 12 }}
                    axisLine={{ stroke: gridColor }}
                    tickLine={false}
                  />
                  <YAxis
                    allowDecimals={false}
                    tick={{ fill: axisTextColor, fontSize: 12 }}
                    axisLine={false}
                    tickLine={false}
                  />
                  <Tooltip contentStyle={tooltipStyle} cursor={{ fill: 'rgba(148,163,184,0.12)' }} />
                  <Bar dataKey="count" name="Tickets" radius={[6, 6, 0, 0]} maxBarSize={48}>
                    {(summary?.byPriority ?? []).map((entry) => (
                      <Cell key={entry.name} fill={PRIORITY_COLORS[entry.name] ?? '#2563EB'} />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            )}
          </div>
        </section>

        <section className="rounded-xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900">
          <div className="mb-5">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
              Tickets by Status
            </h3>
            <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
              Current stage breakdown from MongoDB
            </p>
          </div>
          <div className="h-64 w-full">
            {loading ? (
              <div className="h-full w-full animate-pulse rounded-lg bg-slate-100 dark:bg-slate-800" />
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart
                  data={summary?.byStatus ?? []}
                  layout="vertical"
                  margin={{ top: 0, right: 16, left: 16, bottom: 0 }}
                >
                  <CartesianGrid strokeDasharray="3 3" stroke={gridColor} horizontal={false} />
                  <XAxis
                    type="number"
                    allowDecimals={false}
                    tick={{ fill: axisTextColor, fontSize: 12 }}
                    axisLine={{ stroke: gridColor }}
                    tickLine={false}
                  />
                  <YAxis
                    type="category"
                    dataKey="name"
                    width={84}
                    tick={{ fill: axisTextColor, fontSize: 12 }}
                    axisLine={false}
                    tickLine={false}
                  />
                  <Tooltip contentStyle={tooltipStyle} cursor={{ fill: 'rgba(148,163,184,0.12)' }} />
                  <Bar dataKey="count" name="Tickets" radius={[0, 6, 6, 0]} maxBarSize={22}>
                    {(summary?.byStatus ?? []).map((entry) => (
                      <Cell key={entry.name} fill={STATUS_COLORS[entry.name] ?? '#2563EB'} />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            )}
          </div>
        </section>
      </div>

      {/* Workload & Recent Activity */}
      <div
        className={`grid gap-6 ${
          user?.role === 'admin' || user?.role === 'engineer' ? 'lg:grid-cols-12' : ''
        }`}
      >
        {user?.role === 'admin' || user?.role === 'engineer' ? (
          <section className="overflow-hidden rounded-xl border border-slate-200 bg-white lg:col-span-6 dark:border-slate-800 dark:bg-slate-900">
            <div className="flex items-center justify-between border-b border-slate-200 px-6 py-4 dark:border-slate-800">
              <div>
                <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                  {user.role === 'admin' ? 'Engineer Workload' : 'My Workload'}
                </h3>
                <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                  Live assigned, active, and resolved counts
                </p>
              </div>
              {user.role === 'admin' ? (
                <Link
                  to="/users"
                  className="text-xs font-medium text-blue-700 hover:underline dark:text-blue-400 whitespace-nowrap shrink-0"
                >
                  Manage team
                </Link>
              ) : null}
            </div>

            {!loading && (summary?.engineerWorkload.length ?? 0) === 0 ? (
              <EmptyState
                title="No IT engineers yet"
                description="Promote a registered user to the IT Engineer role in Team Users to start assigning tickets."
              />
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead>
                    <tr className="border-b border-slate-100 text-xs font-medium text-slate-500 dark:border-slate-800 dark:text-slate-400">
                      <th className="px-6 py-3">Engineer</th>
                      <th className="px-4 py-3 text-right">Assigned</th>
                      <th className="px-4 py-3 text-right">Active</th>
                      <th className="px-4 py-3 text-right">Resolved</th>
                      <th className="px-6 py-3 text-right">Critical</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {(summary?.engineerWorkload ?? []).map((eng) => (
                      <tr
                        key={eng.engineerId}
                        className="hover:bg-slate-50 dark:hover:bg-slate-800/40"
                      >
                        <td className="px-6 py-3">
                          <p className="font-medium text-slate-900 dark:text-slate-100">
                            {eng.name}
                          </p>
                          <p className="text-xs text-slate-500 dark:text-slate-400">{eng.email}</p>
                        </td>
                        <td className="px-4 py-3 text-right font-mono tabular-nums text-slate-700 dark:text-slate-300">
                          {eng.assigned}
                        </td>
                        <td className="px-4 py-3 text-right font-mono tabular-nums text-amber-700 dark:text-amber-400">
                          {eng.active}
                        </td>
                        <td className="px-4 py-3 text-right font-mono tabular-nums text-emerald-700 dark:text-emerald-400">
                          {eng.resolved}
                        </td>
                        <td className="px-6 py-3 text-right font-mono tabular-nums text-red-700 dark:text-red-400">
                          {eng.critical}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        ) : null}

        <section
          className={`overflow-hidden rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900 ${
            user?.role === 'admin' || user?.role === 'engineer' ? 'lg:col-span-6' : ''
          }`}
        >
          <div className="flex items-center justify-between border-b border-slate-200 px-6 py-4 dark:border-slate-800">
            <div>
              <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                Recent Activity
              </h3>
              <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                Latest updates across your accessible tickets
              </p>
            </div>
            <Link
              to="/tickets"
              className="inline-flex items-center gap-1 text-xs font-medium text-blue-700 hover:underline dark:text-blue-400 whitespace-nowrap shrink-0"
            >
              View all
              <ArrowRight className="h-3 w-3" />
            </Link>
          </div>

          {loading ? (
            <div className="space-y-3 p-6">
              {[1, 2, 3, 4].map((row) => (
                <div key={row} className="h-10 animate-pulse rounded bg-slate-100 dark:bg-slate-800" />
              ))}
            </div>
          ) : (summary?.recentActivity.length ?? 0) === 0 ? (
            <EmptyState
              title="No activity yet"
              description="Once tickets are created and updated, every change will appear here."
              action={
                <Link
                  to="/tickets/new"
                  className="inline-flex items-center rounded-lg bg-blue-600 px-3.5 py-2 text-xs font-semibold text-white transition hover:bg-blue-700"
                >
                  Create First Ticket
                </Link>
              }
            />
          ) : (
            <ul className="divide-y divide-slate-100 dark:divide-slate-800">
              {(summary?.recentActivity ?? []).map((entry) => {
                const ticketObj = typeof entry.ticket === 'object' ? entry.ticket : null;
                return (
                  <li
                    key={entry._id}
                    className="flex flex-wrap items-start justify-between gap-2 px-6 py-3.5 hover:bg-slate-50 dark:hover:bg-slate-800/40"
                  >
                    <div className="min-w-0">
                      <p className="text-sm text-slate-800 dark:text-slate-200">
                        <span className="font-semibold text-slate-900 dark:text-white">
                          {entry.performedBy?.name ?? 'User'}
                        </span>{' '}
                        <span className="text-slate-600 dark:text-slate-400">
                          {formatActivityAction(entry.action).toLowerCase()}
                        </span>{' '}
                        {ticketObj ? (
                          <Link
                            to={`/tickets/${ticketObj._id}`}
                            className="font-mono text-xs font-medium text-blue-700 hover:underline dark:text-blue-400"
                          >
                            {ticketObj.ticketId}
                          </Link>
                        ) : null}
                      </p>
                      {entry.newValue ? (
                        <p className="mt-0.5 truncate text-xs text-slate-500 dark:text-slate-400">
                          {entry.oldValue ? `${entry.oldValue} → ${entry.newValue}` : entry.newValue}
                        </p>
                      ) : null}
                    </div>
                    <time className="font-mono text-xs tabular-nums text-slate-500 dark:text-slate-400 whitespace-nowrap shrink-0">
                      {formatDateTime(entry.timestamp)}
                    </time>
                  </li>
                );
              })}
            </ul>
          )}
        </section>
      </div>
    </div>
  );
}
