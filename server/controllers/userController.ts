import type { Request, Response } from 'express';
import type { UserRole } from '../config/constants.js';
import { User } from '../models/User.js';
import { ApiError } from '../utils/ApiError.js';
import { asyncHandler } from '../utils/asyncHandler.js';

interface ListUsersQuery {
  search?: string;
  role?: UserRole;
  isActive?: 'true' | 'false';
  page: number;
  limit: number;
}

interface UpdateUserRoleInput {
  role?: UserRole;
  isActive?: boolean;
  department?: string;
}

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

export const listUsers = asyncHandler(async (_req: Request, res: Response) => {
  const { search, role, isActive, page, limit } = res.locals.validatedQuery as ListUsersQuery;

  const filter: Record<string, unknown> = {};

  if (role) {
    filter.role = role;
  }

  if (isActive === 'true') {
    filter.isActive = true;
  } else if (isActive === 'false') {
    filter.isActive = false;
  }

  if (search && search.trim()) {
    const safePattern = new RegExp(escapeRegex(search.trim()), 'i');
    filter.$or = [{ name: safePattern }, { email: safePattern }, { department: safePattern }];
  }

  const skip = (page - 1) * limit;

  const [users, total] = await Promise.all([
    User.find(filter).sort({ createdAt: -1 }).skip(skip).limit(limit),
    User.countDocuments(filter),
  ]);

  res.status(200).json({
    success: true,
    message: 'Users retrieved successfully',
    data: users.map((u) => u.toJSON()),
    meta: {
      page,
      limit,
      total,
      totalPages: Math.max(1, Math.ceil(total / limit)),
    },
  });
});

export const listEngineers = asyncHandler(async (_req: Request, res: Response) => {
  const engineers = await User.find({ role: 'engineer', isActive: true })
    .select('name email department role')
    .sort({ name: 1 });

  res.status(200).json({
    success: true,
    message: 'Active IT engineers retrieved successfully',
    data: engineers.map((e) => e.toJSON()),
  });
});

export const updateUserRole = asyncHandler(async (req: Request, res: Response) => {
  const targetId = req.params.id;
  const { role, isActive, department } = req.body as UpdateUserRoleInput;

  const user = await User.findById(targetId);
  if (!user) {
    throw new ApiError(404, 'User not found.');
  }

  const isSelf = req.user && req.user._id.toString() === user._id.toString();

  if (isSelf && role && role !== 'admin') {
    throw new ApiError(400, 'You cannot remove your own administrator role.');
  }

  if (isSelf && isActive === false) {
    throw new ApiError(400, 'You cannot deactivate your own account.');
  }

  // Ensure at least one active administrator remains
  const demotingOrDeactivatingAdmin =
    user.role === 'admin' &&
    user.isActive &&
    ((role && role !== 'admin') || isActive === false);

  if (demotingOrDeactivatingAdmin) {
    const activeAdminCount = await User.countDocuments({ role: 'admin', isActive: true });
    if (activeAdminCount <= 1) {
      throw new ApiError(400, 'At least one active administrator must remain in OpsDesk.');
    }
  }

  if (role !== undefined) {
    user.role = role;
  }
  if (isActive !== undefined) {
    user.isActive = isActive;
  }
  if (department !== undefined) {
    user.department = department;
  }

  await user.save();

  res.status(200).json({
    success: true,
    message: 'User updated successfully',
    data: {
      user: user.toJSON(),
    },
  });
});

export const deleteUser = asyncHandler(async (req: Request, res: Response) => {
  const targetId = req.params.id;

  const user = await User.findById(targetId);
  if (!user) {
    throw new ApiError(404, 'User not found.');
  }

  if (req.user && req.user._id.toString() === user._id.toString()) {
    throw new ApiError(400, 'You cannot delete your own account.');
  }

  if (user.role === 'admin' && user.isActive) {
    const activeAdminCount = await User.countDocuments({ role: 'admin', isActive: true });
    if (activeAdminCount <= 1) {
      throw new ApiError(400, 'Cannot delete the last active administrator.');
    }
  }

  await user.deleteOne();

  res.status(200).json({
    success: true,
    message: 'User deleted successfully',
    data: null,
  });
});
