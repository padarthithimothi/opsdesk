import type { Request, Response } from 'express';
import {
  TICKET_CATEGORIES,
  TICKET_PRIORITIES,
  TICKET_STATUSES,
} from '../config/constants.js';
import { ActivityLog } from '../models/ActivityLog.js';
import { Ticket } from '../models/Ticket.js';
import { User } from '../models/User.js';
import { ApiError } from '../utils/ApiError.js';
import { asyncHandler } from '../utils/asyncHandler.js';

interface CountBucket {
  _id: string;
  count: number;
}

interface SummaryFacetResult {
  summary: Array<{
    total: number;
    open: number;
    inProgress: number;
    resolved: number;
    critical: number;
  }>;
  byPriority: CountBucket[];
  byStatus: CountBucket[];
  byCategory: CountBucket[];
}

export const getDashboardSummary = asyncHandler(async (req: Request, res: Response) => {
  const user = req.user;
  if (!user) throw new ApiError(401, 'Authentication required.');

  // Strict role-based scope for dashboard metrics
  const matchStage: Record<string, unknown> = {};
  if (user.role === 'employee') {
    matchStage.createdBy = user._id;
  } else if (user.role === 'engineer') {
    matchStage.$or = [{ assignedTo: user._id }, { createdBy: user._id }];
  }

  const [facetRows] = await Ticket.aggregate<SummaryFacetResult>([
    { $match: matchStage },
    {
      $facet: {
        summary: [
          {
            $group: {
              _id: null,
              total: { $sum: 1 },
              open: {
                $sum: {
                  $cond: [{ $in: ['$status', ['Open', 'Assigned']] }, 1, 0],
                },
              },
              inProgress: {
                $sum: {
                  $cond: [{ $in: ['$status', ['In Progress', 'On Hold']] }, 1, 0],
                },
              },
              resolved: {
                $sum: {
                  $cond: [{ $in: ['$status', ['Resolved', 'Closed']] }, 1, 0],
                },
              },
              critical: {
                $sum: {
                  $cond: [
                    {
                      $and: [
                        { $eq: ['$priority', 'Critical'] },
                        { $not: [{ $in: ['$status', ['Resolved', 'Closed']] }] },
                      ],
                    },
                    1,
                    0,
                  ],
                },
              },
            },
          },
        ],
        byPriority: [{ $group: { _id: '$priority', count: { $sum: 1 } } }],
        byStatus: [{ $group: { _id: '$status', count: { $sum: 1 } } }],
        byCategory: [{ $group: { _id: '$category', count: { $sum: 1 } } }],
      },
    },
  ]);

  const rawSummary = facetRows?.summary[0] ?? {
    total: 0,
    open: 0,
    inProgress: 0,
    resolved: 0,
    critical: 0,
  };

  const priorityMap = new Map<string, number>(
    (facetRows?.byPriority ?? []).map((item) => [item._id, item.count])
  );
  const statusMap = new Map<string, number>(
    (facetRows?.byStatus ?? []).map((item) => [item._id, item.count])
  );
  const categoryMap = new Map<string, number>(
    (facetRows?.byCategory ?? []).map((item) => [item._id, item.count])
  );

  const byPriority = TICKET_PRIORITIES.map((name) => ({
    name,
    count: priorityMap.get(name) ?? 0,
  }));

  const byStatus = TICKET_STATUSES.map((name) => ({
    name,
    count: statusMap.get(name) ?? 0,
  }));

  const byCategory = TICKET_CATEGORIES.map((name) => ({
    name,
    count: categoryMap.get(name) ?? 0,
  }));

  // Live engineer workload computed directly from MongoDB
  let engineerWorkload: Array<{
    engineerId: string;
    name: string;
    email: string;
    assigned: number;
    active: number;
    resolved: number;
    critical: number;
  }> = [];

  if (user.role === 'admin' || user.role === 'engineer') {
    const engineerMatch =
      user.role === 'admin'
        ? { assignedTo: { $ne: null } }
        : { assignedTo: user._id };

    const workloadAgg = await Ticket.aggregate<{
      _id: string;
      assigned: number;
      active: number;
      resolved: number;
      critical: number;
    }>([
      { $match: engineerMatch },
      {
        $group: {
          _id: '$assignedTo',
          assigned: { $sum: 1 },
          active: {
            $sum: {
              $cond: [{ $not: [{ $in: ['$status', ['Resolved', 'Closed']] }] }, 1, 0],
            },
          },
          resolved: {
            $sum: {
              $cond: [{ $in: ['$status', ['Resolved', 'Closed']] }, 1, 0],
            },
          },
          critical: {
            $sum: {
              $cond: [
                {
                  $and: [
                    { $eq: ['$priority', 'Critical'] },
                    { $not: [{ $in: ['$status', ['Resolved', 'Closed']] }] },
                  ],
                },
                1,
                0,
              ],
            },
          },
        },
      },
    ]);

    const workloadMap = new Map(workloadAgg.map((row) => [String(row._id), row]));

    const engineerFilter: Record<string, unknown> =
      user.role === 'admin'
        ? { role: 'engineer', isActive: true }
        : { _id: user._id };

    const engineers = await User.find(engineerFilter)
      .select('name email')
      .sort({ name: 1 })
      .lean<Array<{ _id: unknown; name: string; email: string }>>();

    engineerWorkload = engineers.map((eng) => {
      const idStr = String(eng._id);
      const stats = workloadMap.get(idStr);
      return {
        engineerId: idStr,
        name: eng.name,
        email: eng.email,
        assigned: stats?.assigned ?? 0,
        active: stats?.active ?? 0,
        resolved: stats?.resolved ?? 0,
        critical: stats?.critical ?? 0,
      };
    });
  }

  // Recent activity scoped strictly to tickets this user can access
  let activityFilter: Record<string, unknown> = {};
  if (user.role !== 'admin') {
    const accessibleTicketIds = await Ticket.find(matchStage).distinct('_id');
    activityFilter = { ticket: { $in: accessibleTicketIds } };
  }

  const recentActivity = await ActivityLog.find(activityFilter)
    .populate('ticket', 'ticketId title status priority')
    .populate('performedBy', 'name email role')
    .sort({ timestamp: -1 })
    .limit(10);

  res.status(200).json({
    success: true,
    message: 'Dashboard analytics retrieved successfully',
    data: {
      counts: {
        total: rawSummary.total,
        open: rawSummary.open,
        inProgress: rawSummary.inProgress,
        resolved: rawSummary.resolved,
        critical: rawSummary.critical,
      },
      byPriority,
      byStatus,
      byCategory,
      engineerWorkload,
      recentActivity,
    },
  });
});
