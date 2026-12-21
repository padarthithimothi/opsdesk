import type { NextFunction, Request, Response } from 'express';
import { getDBStatus } from '../config/db.js';
import type { UserRole } from '../config/constants.js';
import { User, type UserDocument } from '../models/User.js';
import { ApiError } from '../utils/ApiError.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { verifyAuthToken } from '../utils/generateToken.js';

declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Express {
    interface Request {
      user?: UserDocument;
    }
  }
}

export function requireDatabase(_req: Request, _res: Response, next: NextFunction): void {
  if (getDBStatus() !== 'connected') {
    next(
      new ApiError(
        503,
        'Database is not connected. Configure MONGODB_URI in your environment and restart the server.'
      )
    );
    return;
  }
  next();
}

export const protect = asyncHandler(async (req: Request, _res: Response, next: NextFunction) => {
  if (getDBStatus() !== 'connected') {
    throw new ApiError(
      503,
      'Database is not connected. Configure MONGODB_URI in your environment and restart the server.'
    );
  }

  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    throw new ApiError(401, 'Authentication required. Please log in.');
  }

  const token = authHeader.slice(7).trim();
  if (!token) {
    throw new ApiError(401, 'Authentication token missing.');
  }

  const payload = verifyAuthToken(token);
  const user = await User.findById(payload.sub);

  if (!user) {
    throw new ApiError(401, 'Account associated with this token no longer exists.');
  }

  if (!user.isActive) {
    throw new ApiError(403, 'Your account has been deactivated. Contact an administrator.');
  }

  req.user = user;
  next();
});

export function authorize(...allowedRoles: UserRole[]) {
  return (req: Request, _res: Response, next: NextFunction): void => {
    if (!req.user) {
      next(new ApiError(401, 'Authentication required.'));
      return;
    }

    if (!allowedRoles.includes(req.user.role)) {
      next(new ApiError(403, 'You do not have permission to perform this action.'));
      return;
    }

    next();
  };
}
