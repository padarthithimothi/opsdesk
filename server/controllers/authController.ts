import type { Request, Response } from 'express';
import { User } from '../models/User.js';
import { ApiError } from '../utils/ApiError.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { generateAuthToken } from '../utils/generateToken.js';

interface RegisterInput {
  name: string;
  email: string;
  password: string;
  department?: string;
}

interface LoginInput {
  email: string;
  password: string;
}

export const getSetupStatus = asyncHandler(async (_req: Request, res: Response) => {
  const adminExists = await User.exists({ role: 'admin' });
  res.status(200).json({
    success: true,
    message: 'Setup status retrieved',
    data: {
      needsAdminSetup: !adminExists,
    },
  });
});

export const bootstrapAdmin = asyncHandler(async (req: Request, res: Response) => {
  const { name, email, password, department } = req.body as RegisterInput;

  const existingAdmin = await User.exists({ role: 'admin' });
  if (existingAdmin) {
    throw new ApiError(409, 'Initial administrator account has already been configured.');
  }

  const normalizedEmail = email.toLowerCase().trim();
  const existingEmail = await User.exists({ email: normalizedEmail });
  if (existingEmail) {
    throw new ApiError(409, 'An account with this email already exists.');
  }

  const admin = await User.create({
    name,
    email: normalizedEmail,
    password,
    role: 'admin',
    department: department || 'IT Administration',
    isActive: true,
  });

  // Guard against simultaneous bootstrap race conditions
  const adminCount = await User.countDocuments({ role: 'admin' });
  if (adminCount > 1) {
    await User.findByIdAndDelete(admin._id);
    throw new ApiError(409, 'Initial administrator account was already created.');
  }

  const token = generateAuthToken(admin._id.toString(), admin.role);

  res.status(201).json({
    success: true,
    message: 'Initial administrator account created',
    data: {
      token,
      user: admin.toJSON(),
    },
  });
});

export const register = asyncHandler(async (req: Request, res: Response) => {
  const { name, email, password, department } = req.body as RegisterInput;
  const normalizedEmail = email.toLowerCase().trim();

  const existing = await User.exists({ email: normalizedEmail });
  if (existing) {
    throw new ApiError(409, 'An account with this email already exists.');
  }

  // Public registration always creates an employee account to prevent privilege escalation
  const user = await User.create({
    name,
    email: normalizedEmail,
    password,
    role: 'employee',
    department: department || 'General',
    isActive: true,
  });

  const token = generateAuthToken(user._id.toString(), user.role);

  res.status(201).json({
    success: true,
    message: 'Account registered successfully',
    data: {
      token,
      user: user.toJSON(),
    },
  });
});

export const login = asyncHandler(async (req: Request, res: Response) => {
  const { email, password } = req.body as LoginInput;
  const normalizedEmail = email.toLowerCase().trim();

  // Explicitly select password because the schema hides it by default
  const user = await User.findOne({ email: normalizedEmail }).select('+password');
  if (!user) {
    throw new ApiError(401, 'Invalid email or password.');
  }

  const passwordMatches = await user.comparePassword(password);
  if (!passwordMatches) {
    throw new ApiError(401, 'Invalid email or password.');
  }

  if (!user.isActive) {
    throw new ApiError(403, 'Your account has been deactivated. Contact an administrator.');
  }

  const token = generateAuthToken(user._id.toString(), user.role);

  res.status(200).json({
    success: true,
    message: 'Login successful',
    data: {
      token,
      user: user.toJSON(),
    },
  });
});

export const getMe = asyncHandler(async (req: Request, res: Response) => {
  if (!req.user) {
    throw new ApiError(401, 'Authentication required.');
  }

  res.status(200).json({
    success: true,
    message: 'Current user profile retrieved',
    data: {
      user: req.user.toJSON(),
    },
  });
});

export const logout = asyncHandler(async (_req: Request, res: Response) => {
  // With Bearer JWT auth, the client discards the token in memory
  res.status(200).json({
    success: true,
    message: 'Logged out successfully',
    data: null,
  });
});
