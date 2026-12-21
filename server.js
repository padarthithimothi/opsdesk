// server.ts
import "dotenv/config";
import cors from "cors";
import express from "express";
import { rateLimit as rateLimit2 } from "express-rate-limit";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import helmet from "helmet";

// server/config/db.ts
import mongoose from "mongoose";
var READY_STATE_MAP = {
  0: "disconnected",
  1: "connected",
  2: "connecting",
  3: "disconnecting"
};
var listenersRegistered = false;
var isConnecting = false;
var lastErrorReason = null;
function sanitizeUri(raw) {
  if (!raw) return "";
  let trimmed = raw.trim();
  if (trimmed.startsWith('"') && trimmed.endsWith('"') || trimmed.startsWith("'") && trimmed.endsWith("'")) {
    trimmed = trimmed.slice(1, -1).trim();
  }
  if (/^MONGODB_URI\s*=/i.test(trimmed)) {
    trimmed = trimmed.replace(/^MONGODB_URI\s*=/i, "").trim();
    if (trimmed.startsWith('"') && trimmed.endsWith('"') || trimmed.startsWith("'") && trimmed.endsWith("'")) {
      trimmed = trimmed.slice(1, -1).trim();
    }
  }
  return trimmed;
}
function classifyConnectionError(error) {
  const message = error instanceof Error ? error.message.toLowerCase() : "";
  const code = typeof error === "object" && error !== null && "code" in error ? Number(error.code) : NaN;
  if (message.includes("invalid scheme")) {
    return "invalid_scheme";
  }
  if (code === 8e3 || code === 18 || message.includes("bad auth") || message.includes("authentication failed")) {
    return "auth_failed";
  }
  if (message.includes("enotfound") || message.includes("econnrefused") || message.includes("etimedout") || message.includes("server selection timed out")) {
    return "network";
  }
  return "unknown";
}
function registerConnectionListeners() {
  if (listenersRegistered) {
    return;
  }
  listenersRegistered = true;
  mongoose.connection.on("connected", () => {
    lastErrorReason = null;
    console.log("[MongoDB] Connected successfully.");
  });
  mongoose.connection.on("error", (err) => {
    if (isConnecting) {
      return;
    }
    lastErrorReason = classifyConnectionError(err);
    console.error("[MongoDB] Connection error:", err.message);
  });
  mongoose.connection.on("disconnected", () => {
    if (!isConnecting) {
      console.warn("[MongoDB] Disconnected.");
    }
  });
}
function getDBStatus() {
  return READY_STATE_MAP[mongoose.connection.readyState] ?? "disconnected";
}
function getDBErrorReason() {
  return getDBStatus() === "connected" ? null : lastErrorReason;
}
async function connectDB() {
  if (mongoose.connection.readyState === 1) {
    lastErrorReason = null;
    return true;
  }
  const uri = sanitizeUri(process.env.MONGODB_URI);
  if (!uri) {
    lastErrorReason = "missing_uri";
    console.warn(
      "[MongoDB] MONGODB_URI is not set. Add it in your environment secrets to connect to MongoDB Atlas."
    );
    return false;
  }
  if (/<[^>]+>/.test(uri)) {
    lastErrorReason = "placeholder_uri";
    console.warn(
      "[MongoDB] MONGODB_URI still contains placeholder text (like <password> or <cluster>). Replace it with your actual MongoDB Atlas credentials."
    );
    return false;
  }
  if (!uri.startsWith("mongodb://") && !uri.startsWith("mongodb+srv://")) {
    lastErrorReason = "invalid_scheme";
    console.warn(
      '[MongoDB] MONGODB_URI must start with "mongodb://" or "mongodb+srv://". Paste only the full connection string value (without quotes or variable name).'
    );
    return false;
  }
  registerConnectionListeners();
  isConnecting = true;
  try {
    await mongoose.connect(uri, {
      serverSelectionTimeoutMS: 5e3
    });
    lastErrorReason = null;
    return true;
  } catch (error) {
    const reason = classifyConnectionError(error);
    lastErrorReason = reason;
    const message = error instanceof Error ? error.message : "Unknown connection error";
    if (reason === "auth_failed") {
      console.error(
        `[MongoDB] Authentication failed (${message}). Verify your Atlas Database Access username/password, remove any angle brackets < >, and URL-encode special characters in the password (e.g. @ -> %40).`
      );
    } else if (reason === "network") {
      console.error(
        `[MongoDB] Network connection failed (${message}). Verify your cluster hostname and MongoDB Atlas Network Access IP allowlist.`
      );
    } else {
      console.error("[MongoDB] Failed to connect:", message);
    }
    return false;
  } finally {
    isConnecting = false;
  }
}
async function disconnectDB() {
  if (mongoose.connection.readyState !== 0) {
    await mongoose.connection.close();
  }
}

// server/middleware/errorMiddleware.ts
import mongoose2 from "mongoose";
import { ZodError } from "zod";

// server/utils/ApiError.ts
var ApiError = class extends Error {
  constructor(statusCode, message, errors, isOperational = true) {
    super(message);
    this.statusCode = statusCode;
    this.isOperational = isOperational;
    this.errors = errors;
    Object.setPrototypeOf(this, new.target.prototype);
    Error.captureStackTrace(this, this.constructor);
  }
};

// server/middleware/errorMiddleware.ts
function notFoundHandler(req, _res, next) {
  next(new ApiError(404, `API route not found: ${req.method} ${req.originalUrl}`));
}
function errorHandler(err, _req, res, _next) {
  let statusCode = 500;
  let message = "Internal server error";
  let errors;
  if (err instanceof ApiError) {
    statusCode = err.statusCode;
    message = err.message;
    errors = err.errors;
  } else if (err instanceof ZodError) {
    statusCode = 400;
    message = "Validation failed";
    errors = err.issues.map((issue) => ({
      field: issue.path.join(".") || "body",
      message: issue.message
    }));
  } else if (err instanceof mongoose2.Error.CastError) {
    statusCode = 400;
    message = `Invalid identifier format for field "${err.path}"`;
  } else if (err instanceof mongoose2.Error.ValidationError) {
    statusCode = 400;
    message = "Database validation failed";
    errors = Object.values(err.errors).map((item) => ({
      field: item.path,
      message: item.message
    }));
  } else if (typeof err === "object" && err !== null && "code" in err && err.code === 11e3) {
    const duplicateErr = err;
    const fields = Object.keys(duplicateErr.keyValue ?? {});
    const fieldName = fields[0] ?? "field";
    statusCode = 409;
    message = `A record with this ${fieldName} already exists`;
  } else if (typeof err === "object" && err !== null && ("code" in err && err.code === 13 || err instanceof Error && err.message.includes("not allowed to do action"))) {
    statusCode = 503;
    message = "Database user lacks readWrite permission on the opsdesk database. Grant readWrite role in MongoDB Atlas Database Access.";
    console.error(
      '[MongoDB] Permission denied on opsdesk database. Grant the "readWrite" role on "opsdesk" (or "readWriteAnyDatabase") in MongoDB Atlas -> Security -> Database Access.'
    );
  } else if (err instanceof Error) {
    if (err.name === "JsonWebTokenError") {
      statusCode = 401;
      message = "Invalid authentication token";
    } else if (err.name === "TokenExpiredError") {
      statusCode = 401;
      message = "Authentication token has expired";
    } else if (err.message === "CORS origin not allowed") {
      statusCode = 403;
      message = "Origin is not permitted by CORS policy";
    } else if (err.name === "SyntaxError" && "body" in err) {
      statusCode = 400;
      message = "Malformed JSON payload";
    } else {
      console.error("[Server Error]", err);
    }
  } else {
    console.error("[Server Error] Unknown error object:", err);
  }
  const payload = {
    success: false,
    message
  };
  if (errors && errors.length > 0) {
    payload.errors = errors;
  }
  if (process.env.NODE_ENV === "development" && err instanceof Error && statusCode >= 500) {
    payload.stack = err.stack;
  }
  res.status(statusCode).json(payload);
}

// server/routes/authRoutes.ts
import { Router } from "express";
import { rateLimit } from "express-rate-limit";
import { z as z2 } from "zod";

// server/models/User.ts
import bcrypt from "bcryptjs";
import mongoose3, { Schema } from "mongoose";

// server/config/constants.ts
var USER_ROLES = ["admin", "engineer", "employee"];
var TICKET_CATEGORIES = [
  "Hardware",
  "Software",
  "Network",
  "Security",
  "Access Management",
  "Other"
];
var TICKET_PRIORITIES = ["Low", "Medium", "High", "Critical"];
var TICKET_STATUSES = [
  "Open",
  "Assigned",
  "In Progress",
  "On Hold",
  "Resolved",
  "Closed"
];
var ACTIVITY_ACTIONS = [
  "TICKET_CREATED",
  "TICKET_UPDATED",
  "ASSIGNED",
  "UNASSIGNED",
  "PRIORITY_CHANGED",
  "STATUS_CHANGED",
  "COMMENT_ADDED"
];

// server/models/User.ts
var userSchema = new Schema(
  {
    name: {
      type: String,
      required: [true, "Name is required"],
      trim: true,
      minlength: [2, "Name must be at least 2 characters"],
      maxlength: [80, "Name cannot exceed 80 characters"]
    },
    email: {
      type: String,
      required: [true, "Email is required"],
      unique: true,
      lowercase: true,
      trim: true,
      match: [/^[^\s@]+@[^\s@]+\.[^\s@]+$/, "Please provide a valid email address"]
    },
    password: {
      type: String,
      required: [true, "Password is required"],
      minlength: [8, "Password must be at least 8 characters"],
      select: false
    },
    role: {
      type: String,
      enum: {
        values: USER_ROLES,
        message: "Invalid role specified"
      },
      default: "employee"
    },
    department: {
      type: String,
      trim: true,
      maxlength: [60, "Department cannot exceed 60 characters"],
      default: "General"
    },
    isActive: {
      type: Boolean,
      default: true
    }
  },
  {
    timestamps: true,
    toJSON: {
      transform(_doc, ret) {
        delete ret.password;
        delete ret.__v;
        return ret;
      }
    },
    toObject: {
      transform(_doc, ret) {
        delete ret.password;
        delete ret.__v;
        return ret;
      }
    }
  }
);
userSchema.index({ role: 1, isActive: 1 });
userSchema.pre("save", async function hashPasswordOnChange() {
  if (!this.isModified("password")) {
    return;
  }
  const salt = await bcrypt.genSalt(10);
  this.password = await bcrypt.hash(this.password, salt);
});
userSchema.methods.comparePassword = async function comparePassword(candidatePassword) {
  return bcrypt.compare(candidatePassword, this.password);
};
var User = mongoose3.models.User || mongoose3.model("User", userSchema);

// server/utils/asyncHandler.ts
function asyncHandler(fn) {
  return (req, res, next) => {
    Promise.resolve(fn(req, res, next)).catch(next);
  };
}

// server/utils/generateToken.ts
import crypto from "node:crypto";
import jwt from "jsonwebtoken";
var FALLBACK_SECRET = crypto.randomBytes(32).toString("hex");
var warnedFallback = false;
function getJwtSecret() {
  const configured = process.env.JWT_SECRET?.trim();
  if (configured) {
    return configured;
  }
  if (!warnedFallback) {
    warnedFallback = true;
    console.warn(
      "[Auth] JWT_SECRET is not set. Using an ephemeral runtime secret (tokens reset on server restart). Set JWT_SECRET in your environment for persistent sessions."
    );
  }
  return FALLBACK_SECRET;
}
function generateAuthToken(userId, role) {
  const expiresIn = process.env.JWT_EXPIRES_IN?.trim() || "7d";
  return jwt.sign({ sub: userId, role }, getJwtSecret(), { expiresIn });
}
function verifyAuthToken(token) {
  const decoded = jwt.verify(token, getJwtSecret());
  if (typeof decoded !== "object" || decoded === null || typeof decoded.sub !== "string" || typeof decoded.role !== "string") {
    throw new jwt.JsonWebTokenError("Malformed token payload");
  }
  return decoded;
}

// server/controllers/authController.ts
var getSetupStatus = asyncHandler(async (_req, res) => {
  const adminExists = await User.exists({ role: "admin" });
  res.status(200).json({
    success: true,
    message: "Setup status retrieved",
    data: {
      needsAdminSetup: !adminExists
    }
  });
});
var bootstrapAdmin = asyncHandler(async (req, res) => {
  const { name, email, password, department } = req.body;
  const existingAdmin = await User.exists({ role: "admin" });
  if (existingAdmin) {
    throw new ApiError(409, "Initial administrator account has already been configured.");
  }
  const normalizedEmail = email.toLowerCase().trim();
  const existingEmail = await User.exists({ email: normalizedEmail });
  if (existingEmail) {
    throw new ApiError(409, "An account with this email already exists.");
  }
  const admin = await User.create({
    name,
    email: normalizedEmail,
    password,
    role: "admin",
    department: department || "IT Administration",
    isActive: true
  });
  const adminCount = await User.countDocuments({ role: "admin" });
  if (adminCount > 1) {
    await User.findByIdAndDelete(admin._id);
    throw new ApiError(409, "Initial administrator account was already created.");
  }
  const token = generateAuthToken(admin._id.toString(), admin.role);
  res.status(201).json({
    success: true,
    message: "Initial administrator account created",
    data: {
      token,
      user: admin.toJSON()
    }
  });
});
var register = asyncHandler(async (req, res) => {
  const { name, email, password, department } = req.body;
  const normalizedEmail = email.toLowerCase().trim();
  const existing = await User.exists({ email: normalizedEmail });
  if (existing) {
    throw new ApiError(409, "An account with this email already exists.");
  }
  const user = await User.create({
    name,
    email: normalizedEmail,
    password,
    role: "employee",
    department: department || "General",
    isActive: true
  });
  const token = generateAuthToken(user._id.toString(), user.role);
  res.status(201).json({
    success: true,
    message: "Account registered successfully",
    data: {
      token,
      user: user.toJSON()
    }
  });
});
var login = asyncHandler(async (req, res) => {
  const { email, password } = req.body;
  const normalizedEmail = email.toLowerCase().trim();
  const user = await User.findOne({ email: normalizedEmail }).select("+password");
  if (!user) {
    throw new ApiError(401, "Invalid email or password.");
  }
  const passwordMatches = await user.comparePassword(password);
  if (!passwordMatches) {
    throw new ApiError(401, "Invalid email or password.");
  }
  if (!user.isActive) {
    throw new ApiError(403, "Your account has been deactivated. Contact an administrator.");
  }
  const token = generateAuthToken(user._id.toString(), user.role);
  res.status(200).json({
    success: true,
    message: "Login successful",
    data: {
      token,
      user: user.toJSON()
    }
  });
});
var getMe = asyncHandler(async (req, res) => {
  if (!req.user) {
    throw new ApiError(401, "Authentication required.");
  }
  res.status(200).json({
    success: true,
    message: "Current user profile retrieved",
    data: {
      user: req.user.toJSON()
    }
  });
});
var logout = asyncHandler(async (_req, res) => {
  res.status(200).json({
    success: true,
    message: "Logged out successfully",
    data: null
  });
});

// server/middleware/authMiddleware.ts
function requireDatabase(_req, _res, next) {
  if (getDBStatus() !== "connected") {
    next(
      new ApiError(
        503,
        "Database is not connected. Configure MONGODB_URI in your environment and restart the server."
      )
    );
    return;
  }
  next();
}
var protect = asyncHandler(async (req, _res, next) => {
  if (getDBStatus() !== "connected") {
    throw new ApiError(
      503,
      "Database is not connected. Configure MONGODB_URI in your environment and restart the server."
    );
  }
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith("Bearer ")) {
    throw new ApiError(401, "Authentication required. Please log in.");
  }
  const token = authHeader.slice(7).trim();
  if (!token) {
    throw new ApiError(401, "Authentication token missing.");
  }
  const payload = verifyAuthToken(token);
  const user = await User.findById(payload.sub);
  if (!user) {
    throw new ApiError(401, "Account associated with this token no longer exists.");
  }
  if (!user.isActive) {
    throw new ApiError(403, "Your account has been deactivated. Contact an administrator.");
  }
  req.user = user;
  next();
});
function authorize(...allowedRoles) {
  return (req, _res, next) => {
    if (!req.user) {
      next(new ApiError(401, "Authentication required."));
      return;
    }
    if (!allowedRoles.includes(req.user.role)) {
      next(new ApiError(403, "You do not have permission to perform this action."));
      return;
    }
    next();
  };
}

// server/middleware/validateMiddleware.ts
import { z } from "zod";
var objectIdSchema = z.object({
  id: z.string().regex(/^[a-fA-F0-9]{24}$/, "Invalid MongoDB ID format")
});
function formatZodIssues(error) {
  return error.issues.map((issue) => ({
    field: issue.path.join(".") || "input",
    message: issue.message
  }));
}
function validateBody(schema) {
  return (req, _res, next) => {
    const result = schema.safeParse(req.body);
    if (!result.success) {
      next(new ApiError(400, "Validation failed", formatZodIssues(result.error)));
      return;
    }
    req.body = result.data;
    next();
  };
}
function validateParams(schema) {
  return (req, _res, next) => {
    const result = schema.safeParse(req.params);
    if (!result.success) {
      next(new ApiError(400, "Invalid route parameter", formatZodIssues(result.error)));
      return;
    }
    req.params = result.data;
    next();
  };
}
function validateQuery(schema) {
  return (req, res, next) => {
    const result = schema.safeParse(req.query);
    if (!result.success) {
      next(new ApiError(400, "Invalid query parameters", formatZodIssues(result.error)));
      return;
    }
    res.locals.validatedQuery = result.data;
    next();
  };
}

// server/routes/authRoutes.ts
var router = Router();
var authLimiter = rateLimit({
  windowMs: 15 * 60 * 1e3,
  max: 25,
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    success: false,
    message: "Too many authentication attempts. Please wait 15 minutes and try again."
  }
});
var registerSchema = z2.object({
  name: z2.string().trim().min(2, "Name must be at least 2 characters").max(80, "Name cannot exceed 80 characters"),
  email: z2.string().trim().email("Please provide a valid email address").max(120),
  password: z2.string().min(8, "Password must be at least 8 characters").max(128, "Password cannot exceed 128 characters"),
  department: z2.string().trim().max(60, "Department cannot exceed 60 characters").optional()
});
var loginSchema = z2.object({
  email: z2.string().trim().email("Please provide a valid email address"),
  password: z2.string().min(1, "Password is required").max(128)
});
router.get("/setup-status", requireDatabase, getSetupStatus);
router.post("/bootstrap-admin", authLimiter, requireDatabase, validateBody(registerSchema), bootstrapAdmin);
router.post("/register", authLimiter, requireDatabase, validateBody(registerSchema), register);
router.post("/login", authLimiter, requireDatabase, validateBody(loginSchema), login);
router.get("/me", protect, getMe);
router.post("/logout", protect, logout);
var authRoutes_default = router;

// server/routes/dashboardRoutes.ts
import { Router as Router2 } from "express";

// server/models/ActivityLog.ts
import mongoose4, { Schema as Schema2 } from "mongoose";
var activityLogSchema = new Schema2(
  {
    ticket: {
      type: Schema2.Types.ObjectId,
      ref: "Ticket",
      required: true
    },
    performedBy: {
      type: Schema2.Types.ObjectId,
      ref: "User",
      required: true
    },
    action: {
      type: String,
      required: true,
      enum: {
        values: ACTIVITY_ACTIONS,
        message: "Invalid activity action"
      }
    },
    oldValue: {
      type: String,
      default: null
    },
    newValue: {
      type: String,
      default: null
    },
    timestamp: {
      type: Date,
      default: Date.now
    }
  },
  {
    versionKey: false
  }
);
activityLogSchema.index({ ticket: 1, timestamp: -1 });
activityLogSchema.index({ timestamp: -1 });
var ActivityLog = mongoose4.models.ActivityLog || mongoose4.model("ActivityLog", activityLogSchema);

// server/models/Ticket.ts
import mongoose5, { Schema as Schema3 } from "mongoose";
var ticketSchema = new Schema3(
  {
    ticketId: {
      type: String,
      required: true,
      unique: true,
      trim: true,
      uppercase: true
    },
    title: {
      type: String,
      required: [true, "Ticket title is required"],
      trim: true,
      minlength: [5, "Title must be at least 5 characters"],
      maxlength: [150, "Title cannot exceed 150 characters"]
    },
    description: {
      type: String,
      required: [true, "Ticket description is required"],
      trim: true,
      minlength: [10, "Description must be at least 10 characters"],
      maxlength: [3e3, "Description cannot exceed 3000 characters"]
    },
    category: {
      type: String,
      required: [true, "Category is required"],
      enum: {
        values: TICKET_CATEGORIES,
        message: "Invalid ticket category"
      }
    },
    priority: {
      type: String,
      required: true,
      enum: {
        values: TICKET_PRIORITIES,
        message: "Invalid ticket priority"
      },
      default: "Medium"
    },
    status: {
      type: String,
      required: true,
      enum: {
        values: TICKET_STATUSES,
        message: "Invalid ticket status"
      },
      default: "Open"
    },
    createdBy: {
      type: Schema3.Types.ObjectId,
      ref: "User",
      required: true
    },
    assignedTo: {
      type: Schema3.Types.ObjectId,
      ref: "User",
      default: null
    },
    resolutionSummary: {
      type: String,
      trim: true,
      maxlength: [2e3, "Resolution summary cannot exceed 2000 characters"],
      default: ""
    },
    resolvedAt: {
      type: Date,
      default: null
    }
  },
  {
    timestamps: true,
    toJSON: {
      transform(_doc, ret) {
        delete ret.__v;
        return ret;
      }
    }
  }
);
ticketSchema.index({ status: 1, priority: 1, category: 1 });
ticketSchema.index({ createdBy: 1, createdAt: -1 });
ticketSchema.index({ assignedTo: 1, status: 1 });
ticketSchema.index({ createdAt: -1 });
ticketSchema.index({ title: "text", ticketId: "text" });
var Ticket = mongoose5.models.Ticket || mongoose5.model("Ticket", ticketSchema);

// server/controllers/dashboardController.ts
var getDashboardSummary = asyncHandler(async (req, res) => {
  const user = req.user;
  if (!user) throw new ApiError(401, "Authentication required.");
  const matchStage = {};
  if (user.role === "employee") {
    matchStage.createdBy = user._id;
  } else if (user.role === "engineer") {
    matchStage.$or = [{ assignedTo: user._id }, { createdBy: user._id }];
  }
  const [facetRows] = await Ticket.aggregate([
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
                  $cond: [{ $in: ["$status", ["Open", "Assigned"]] }, 1, 0]
                }
              },
              inProgress: {
                $sum: {
                  $cond: [{ $in: ["$status", ["In Progress", "On Hold"]] }, 1, 0]
                }
              },
              resolved: {
                $sum: {
                  $cond: [{ $in: ["$status", ["Resolved", "Closed"]] }, 1, 0]
                }
              },
              critical: {
                $sum: {
                  $cond: [
                    {
                      $and: [
                        { $eq: ["$priority", "Critical"] },
                        { $not: [{ $in: ["$status", ["Resolved", "Closed"]] }] }
                      ]
                    },
                    1,
                    0
                  ]
                }
              }
            }
          }
        ],
        byPriority: [{ $group: { _id: "$priority", count: { $sum: 1 } } }],
        byStatus: [{ $group: { _id: "$status", count: { $sum: 1 } } }],
        byCategory: [{ $group: { _id: "$category", count: { $sum: 1 } } }]
      }
    }
  ]);
  const rawSummary = facetRows?.summary[0] ?? {
    total: 0,
    open: 0,
    inProgress: 0,
    resolved: 0,
    critical: 0
  };
  const priorityMap = new Map(
    (facetRows?.byPriority ?? []).map((item) => [item._id, item.count])
  );
  const statusMap = new Map(
    (facetRows?.byStatus ?? []).map((item) => [item._id, item.count])
  );
  const categoryMap = new Map(
    (facetRows?.byCategory ?? []).map((item) => [item._id, item.count])
  );
  const byPriority = TICKET_PRIORITIES.map((name) => ({
    name,
    count: priorityMap.get(name) ?? 0
  }));
  const byStatus = TICKET_STATUSES.map((name) => ({
    name,
    count: statusMap.get(name) ?? 0
  }));
  const byCategory = TICKET_CATEGORIES.map((name) => ({
    name,
    count: categoryMap.get(name) ?? 0
  }));
  let engineerWorkload = [];
  if (user.role === "admin" || user.role === "engineer") {
    const engineerMatch = user.role === "admin" ? { assignedTo: { $ne: null } } : { assignedTo: user._id };
    const workloadAgg = await Ticket.aggregate([
      { $match: engineerMatch },
      {
        $group: {
          _id: "$assignedTo",
          assigned: { $sum: 1 },
          active: {
            $sum: {
              $cond: [{ $not: [{ $in: ["$status", ["Resolved", "Closed"]] }] }, 1, 0]
            }
          },
          resolved: {
            $sum: {
              $cond: [{ $in: ["$status", ["Resolved", "Closed"]] }, 1, 0]
            }
          },
          critical: {
            $sum: {
              $cond: [
                {
                  $and: [
                    { $eq: ["$priority", "Critical"] },
                    { $not: [{ $in: ["$status", ["Resolved", "Closed"]] }] }
                  ]
                },
                1,
                0
              ]
            }
          }
        }
      }
    ]);
    const workloadMap = new Map(workloadAgg.map((row) => [String(row._id), row]));
    const engineerFilter = user.role === "admin" ? { role: "engineer", isActive: true } : { _id: user._id };
    const engineers = await User.find(engineerFilter).select("name email").sort({ name: 1 }).lean();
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
        critical: stats?.critical ?? 0
      };
    });
  }
  let activityFilter = {};
  if (user.role !== "admin") {
    const accessibleTicketIds = await Ticket.find(matchStage).distinct("_id");
    activityFilter = { ticket: { $in: accessibleTicketIds } };
  }
  const recentActivity = await ActivityLog.find(activityFilter).populate("ticket", "ticketId title status priority").populate("performedBy", "name email role").sort({ timestamp: -1 }).limit(10);
  res.status(200).json({
    success: true,
    message: "Dashboard analytics retrieved successfully",
    data: {
      counts: {
        total: rawSummary.total,
        open: rawSummary.open,
        inProgress: rawSummary.inProgress,
        resolved: rawSummary.resolved,
        critical: rawSummary.critical
      },
      byPriority,
      byStatus,
      byCategory,
      engineerWorkload,
      recentActivity
    }
  });
});

// server/routes/dashboardRoutes.ts
var router2 = Router2();
router2.use(protect);
router2.get("/summary", getDashboardSummary);
var dashboardRoutes_default = router2;

// server/routes/ticketRoutes.ts
import { Router as Router3 } from "express";
import { z as z3 } from "zod";

// server/utils/activityLogger.ts
async function logActivity({
  ticketId,
  performedBy,
  action,
  oldValue = null,
  newValue = null
}) {
  await ActivityLog.create({
    ticket: ticketId,
    performedBy,
    action,
    oldValue,
    newValue,
    timestamp: /* @__PURE__ */ new Date()
  });
}
function getIdString(ref) {
  if (!ref) return null;
  if (typeof ref === "string") return ref;
  if (typeof ref === "object" && ref !== null) {
    if ("_id" in ref && ref._id) {
      return String(ref._id);
    }
    if ("toString" in ref && typeof ref.toString === "function") {
      return ref.toString();
    }
  }
  return null;
}
function isTicketOwner(ticket, user) {
  return getIdString(ticket.createdBy) === user._id.toString();
}
function isAssignedEngineer(ticket, user) {
  const assignedId = getIdString(ticket.assignedTo);
  return assignedId !== null && assignedId === user._id.toString();
}
function assertCanAccessTicket(ticket, user) {
  if (user.role === "admin") {
    return;
  }
  if (user.role === "employee" && isTicketOwner(ticket, user)) {
    return;
  }
  if (user.role === "engineer" && (isAssignedEngineer(ticket, user) || isTicketOwner(ticket, user))) {
    return;
  }
  throw new ApiError(403, "You do not have permission to access this ticket.");
}
function escapeRegex(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

// server/controllers/activityController.ts
var listTicketActivity = asyncHandler(async (req, res) => {
  const user = req.user;
  if (!user) throw new ApiError(401, "Authentication required.");
  const ticket = await Ticket.findById(req.params.id);
  if (!ticket) {
    throw new ApiError(404, "Ticket not found.");
  }
  assertCanAccessTicket(ticket, user);
  const logs = await ActivityLog.find({ ticket: ticket._id }).populate("performedBy", "name email role").sort({ timestamp: -1 });
  res.status(200).json({
    success: true,
    message: "Activity log retrieved successfully",
    data: logs
  });
});

// server/models/Comment.ts
import mongoose6, { Schema as Schema4 } from "mongoose";
var commentSchema = new Schema4(
  {
    ticket: {
      type: Schema4.Types.ObjectId,
      ref: "Ticket",
      required: true
    },
    user: {
      type: Schema4.Types.ObjectId,
      ref: "User",
      required: true
    },
    message: {
      type: String,
      required: [true, "Comment message is required"],
      trim: true,
      minlength: [1, "Comment cannot be empty"],
      maxlength: [2e3, "Comment cannot exceed 2000 characters"]
    },
    createdAt: {
      type: Date,
      default: Date.now
    }
  },
  {
    versionKey: false
  }
);
commentSchema.index({ ticket: 1, createdAt: 1 });
var Comment = mongoose6.models.Comment || mongoose6.model("Comment", commentSchema);

// server/controllers/commentController.ts
var listComments = asyncHandler(async (req, res) => {
  const user = req.user;
  if (!user) throw new ApiError(401, "Authentication required.");
  const ticket = await Ticket.findById(req.params.id);
  if (!ticket) {
    throw new ApiError(404, "Ticket not found.");
  }
  assertCanAccessTicket(ticket, user);
  const comments = await Comment.find({ ticket: ticket._id }).populate("user", "name email role department").sort({ createdAt: 1 });
  res.status(200).json({
    success: true,
    message: "Comments retrieved successfully",
    data: comments
  });
});
var addComment = asyncHandler(async (req, res) => {
  const user = req.user;
  if (!user) throw new ApiError(401, "Authentication required.");
  const ticket = await Ticket.findById(req.params.id);
  if (!ticket) {
    throw new ApiError(404, "Ticket not found.");
  }
  assertCanAccessTicket(ticket, user);
  const { message } = req.body;
  const comment = await Comment.create({
    ticket: ticket._id,
    user: user._id,
    message
  });
  await logActivity({
    ticketId: ticket._id,
    performedBy: user._id,
    action: "COMMENT_ADDED",
    oldValue: null,
    newValue: message.length > 80 ? `${message.slice(0, 77)}...` : message
  });
  await comment.populate("user", "name email role department");
  res.status(201).json({
    success: true,
    message: "Comment added successfully",
    data: {
      comment
    }
  });
});

// server/models/Counter.ts
import mongoose7, { Schema as Schema5 } from "mongoose";
var counterSchema = new Schema5(
  {
    _id: {
      type: String,
      required: true
    },
    seq: {
      type: Number,
      required: true,
      default: 1e3
    }
  },
  { versionKey: false }
);
var Counter = mongoose7.models.Counter || mongoose7.model("Counter", counterSchema);
async function generateTicketId() {
  const counter = await Counter.findByIdAndUpdate(
    "ticketId",
    { $inc: { seq: 1 } },
    { new: true, upsert: true, setDefaultsOnInsert: true }
  );
  if (counter.seq < 1001) {
    const initialized = await Counter.findByIdAndUpdate(
      "ticketId",
      { $set: { seq: 1001 } },
      { new: true }
    );
    return `OPD-${initialized?.seq ?? 1001}`;
  }
  return `OPD-${counter.seq}`;
}

// server/controllers/ticketController.ts
var POPULATE_FIELDS = [
  { path: "createdBy", select: "name email role department" },
  { path: "assignedTo", select: "name email role department" }
];
var createTicket = asyncHandler(async (req, res) => {
  const user = req.user;
  if (!user) throw new ApiError(401, "Authentication required.");
  const { title, description, category, priority } = req.body;
  const ticketId = await generateTicketId();
  const initialPriority = user.role === "admin" && priority ? priority : priority ?? "Medium";
  const ticket = await Ticket.create({
    ticketId,
    title,
    description,
    category,
    priority: initialPriority,
    status: "Open",
    createdBy: user._id,
    assignedTo: null
  });
  await logActivity({
    ticketId: ticket._id,
    performedBy: user._id,
    action: "TICKET_CREATED",
    oldValue: null,
    newValue: `${ticket.ticketId} (${ticket.priority})`
  });
  await ticket.populate(POPULATE_FIELDS);
  res.status(201).json({
    success: true,
    message: "Incident ticket created successfully",
    data: {
      ticket: ticket.toJSON()
    }
  });
});
var listTickets = asyncHandler(async (req, res) => {
  const user = req.user;
  if (!user) throw new ApiError(401, "Authentication required.");
  const {
    search,
    status,
    priority,
    category,
    assignedTo,
    dateFrom,
    dateTo,
    sortBy,
    order,
    page,
    limit
  } = res.locals.validatedQuery;
  const filter = {};
  if (user.role === "employee") {
    filter.createdBy = user._id;
  } else if (user.role === "engineer") {
    filter.$or = [{ assignedTo: user._id }, { createdBy: user._id }];
  } else if (assignedTo === "unassigned") {
    filter.assignedTo = null;
  } else if (assignedTo) {
    filter.assignedTo = assignedTo;
  }
  if (status) filter.status = status;
  if (priority) filter.priority = priority;
  if (category) filter.category = category;
  if (search && search.trim()) {
    const safePattern = new RegExp(escapeRegex(search.trim()), "i");
    const searchClause = [{ title: safePattern }, { ticketId: safePattern }];
    if (filter.$or) {
      filter.$and = [{ $or: filter.$or }, { $or: searchClause }];
      delete filter.$or;
    } else {
      filter.$or = searchClause;
    }
  }
  if (dateFrom || dateTo) {
    const createdRange = {};
    if (dateFrom) {
      const start = new Date(dateFrom);
      if (!Number.isNaN(start.getTime())) {
        createdRange.$gte = start;
      }
    }
    if (dateTo) {
      const end = new Date(dateTo);
      if (!Number.isNaN(end.getTime())) {
        if (/^\d{4}-\d{2}-\d{2}$/.test(dateTo)) {
          end.setUTCHours(23, 59, 59, 999);
        }
        createdRange.$lte = end;
      }
    }
    if (Object.keys(createdRange).length > 0) {
      filter.createdAt = createdRange;
    }
  }
  const allowedSortFields = /* @__PURE__ */ new Set([
    "createdAt",
    "updatedAt",
    "priority",
    "status",
    "ticketId"
  ]);
  const safeSortField = allowedSortFields.has(sortBy) ? sortBy : "createdAt";
  const sortDirection = order === "asc" ? 1 : -1;
  const skip = (page - 1) * limit;
  const [tickets, total] = await Promise.all([
    Ticket.find(filter).populate(POPULATE_FIELDS).sort({ [safeSortField]: sortDirection }).skip(skip).limit(limit),
    Ticket.countDocuments(filter)
  ]);
  res.status(200).json({
    success: true,
    message: "Tickets retrieved successfully",
    data: tickets.map((t) => t.toJSON()),
    meta: {
      page,
      limit,
      total,
      totalPages: Math.max(1, Math.ceil(total / limit))
    }
  });
});
var getTicketById = asyncHandler(async (req, res) => {
  const user = req.user;
  if (!user) throw new ApiError(401, "Authentication required.");
  const ticket = await Ticket.findById(req.params.id).populate(
    POPULATE_FIELDS
  );
  if (!ticket) {
    throw new ApiError(404, "Ticket not found.");
  }
  assertCanAccessTicket(ticket, user);
  res.status(200).json({
    success: true,
    message: "Ticket retrieved successfully",
    data: {
      ticket: ticket.toJSON()
    }
  });
});
var updateTicket = asyncHandler(async (req, res) => {
  const user = req.user;
  if (!user) throw new ApiError(401, "Authentication required.");
  const ticket = await Ticket.findById(req.params.id);
  if (!ticket) {
    throw new ApiError(404, "Ticket not found.");
  }
  const canEdit = user.role === "admin" || isTicketOwner(ticket, user) && ticket.status === "Open";
  if (!canEdit) {
    throw new ApiError(
      403,
      "Only administrators or the ticket creator (while status is Open) can edit ticket details."
    );
  }
  const { title, description, category } = req.body;
  const changedFields = [];
  if (title !== void 0 && title !== ticket.title) {
    await logActivity({
      ticketId: ticket._id,
      performedBy: user._id,
      action: "TICKET_UPDATED",
      oldValue: `Title: ${ticket.title}`,
      newValue: `Title: ${title}`
    });
    ticket.title = title;
    changedFields.push("title");
  }
  if (description !== void 0 && description !== ticket.description) {
    await logActivity({
      ticketId: ticket._id,
      performedBy: user._id,
      action: "TICKET_UPDATED",
      oldValue: "Description updated",
      newValue: "New description saved"
    });
    ticket.description = description;
    changedFields.push("description");
  }
  if (category !== void 0 && category !== ticket.category) {
    await logActivity({
      ticketId: ticket._id,
      performedBy: user._id,
      action: "TICKET_UPDATED",
      oldValue: `Category: ${ticket.category}`,
      newValue: `Category: ${category}`
    });
    ticket.category = category;
    changedFields.push("category");
  }
  if (changedFields.length > 0) {
    await ticket.save();
  }
  await ticket.populate(POPULATE_FIELDS);
  res.status(200).json({
    success: true,
    message: changedFields.length > 0 ? "Ticket updated successfully" : "No changes detected",
    data: {
      ticket: ticket.toJSON()
    }
  });
});
var assignTicket = asyncHandler(async (req, res) => {
  const user = req.user;
  if (!user) throw new ApiError(401, "Authentication required.");
  const { assignedTo } = req.body;
  const ticket = await Ticket.findById(req.params.id);
  if (!ticket) {
    throw new ApiError(404, "Ticket not found.");
  }
  const previousAssignee = ticket.assignedTo ? await User.findById(ticket.assignedTo).select("name") : null;
  const previousName = previousAssignee ? previousAssignee.name : "Unassigned";
  if (assignedTo === null) {
    if (ticket.assignedTo !== null) {
      ticket.assignedTo = null;
      await logActivity({
        ticketId: ticket._id,
        performedBy: user._id,
        action: "UNASSIGNED",
        oldValue: previousName,
        newValue: "Unassigned"
      });
      if (ticket.status === "Assigned") {
        ticket.status = "Open";
        await logActivity({
          ticketId: ticket._id,
          performedBy: user._id,
          action: "STATUS_CHANGED",
          oldValue: "Assigned",
          newValue: "Open"
        });
      }
      await ticket.save();
    }
  } else {
    const engineer = await User.findById(assignedTo).select("name role isActive");
    if (!engineer) {
      throw new ApiError(404, "Selected engineer was not found.");
    }
    if (!engineer.isActive) {
      throw new ApiError(400, "Cannot assign a ticket to a deactivated user.");
    }
    if (engineer.role !== "engineer") {
      throw new ApiError(400, "Tickets can only be assigned to users with the IT Engineer role.");
    }
    const sameAssignee = ticket.assignedTo && ticket.assignedTo.toString() === engineer._id.toString();
    if (!sameAssignee) {
      ticket.assignedTo = engineer._id;
      await logActivity({
        ticketId: ticket._id,
        performedBy: user._id,
        action: "ASSIGNED",
        oldValue: previousName,
        newValue: engineer.name
      });
      if (ticket.status === "Open") {
        ticket.status = "Assigned";
        await logActivity({
          ticketId: ticket._id,
          performedBy: user._id,
          action: "STATUS_CHANGED",
          oldValue: "Open",
          newValue: "Assigned"
        });
      }
      await ticket.save();
    }
  }
  await ticket.populate(POPULATE_FIELDS);
  res.status(200).json({
    success: true,
    message: assignedTo ? "Ticket assigned successfully" : "Ticket unassigned successfully",
    data: {
      ticket: ticket.toJSON()
    }
  });
});
var updateTicketPriority = asyncHandler(async (req, res) => {
  const user = req.user;
  if (!user) throw new ApiError(401, "Authentication required.");
  const { priority } = req.body;
  const ticket = await Ticket.findById(req.params.id);
  if (!ticket) {
    throw new ApiError(404, "Ticket not found.");
  }
  if (ticket.priority !== priority) {
    const oldPriority = ticket.priority;
    ticket.priority = priority;
    await ticket.save();
    await logActivity({
      ticketId: ticket._id,
      performedBy: user._id,
      action: "PRIORITY_CHANGED",
      oldValue: oldPriority,
      newValue: priority
    });
  }
  await ticket.populate(POPULATE_FIELDS);
  res.status(200).json({
    success: true,
    message: "Ticket priority updated successfully",
    data: {
      ticket: ticket.toJSON()
    }
  });
});
var updateTicketStatus = asyncHandler(async (req, res) => {
  const user = req.user;
  if (!user) throw new ApiError(401, "Authentication required.");
  const { status, resolutionSummary } = req.body;
  const ticket = await Ticket.findById(req.params.id);
  if (!ticket) {
    throw new ApiError(404, "Ticket not found.");
  }
  const canUpdateStatus = user.role === "admin" || user.role === "engineer" && isAssignedEngineer(ticket, user);
  if (!canUpdateStatus) {
    throw new ApiError(
      403,
      "Only administrators or the assigned IT engineer can update ticket status."
    );
  }
  const oldStatus = ticket.status;
  const statusChanged = oldStatus !== status;
  ticket.status = status;
  if (resolutionSummary !== void 0) {
    ticket.resolutionSummary = resolutionSummary;
  }
  if (status === "Resolved" || status === "Closed") {
    if (!ticket.resolvedAt) {
      ticket.resolvedAt = /* @__PURE__ */ new Date();
    }
  } else {
    ticket.resolvedAt = null;
  }
  await ticket.save();
  if (statusChanged) {
    await logActivity({
      ticketId: ticket._id,
      performedBy: user._id,
      action: "STATUS_CHANGED",
      oldValue: oldStatus,
      newValue: status
    });
  }
  await ticket.populate(POPULATE_FIELDS);
  res.status(200).json({
    success: true,
    message: "Ticket status updated successfully",
    data: {
      ticket: ticket.toJSON()
    }
  });
});
var deleteTicket = asyncHandler(async (req, res) => {
  const ticket = await Ticket.findById(req.params.id);
  if (!ticket) {
    throw new ApiError(404, "Ticket not found.");
  }
  await Promise.all([
    Comment.deleteMany({ ticket: ticket._id }),
    ActivityLog.deleteMany({ ticket: ticket._id }),
    ticket.deleteOne()
  ]);
  res.status(200).json({
    success: true,
    message: `Ticket ${ticket.ticketId} deleted successfully`,
    data: null
  });
});

// server/routes/ticketRoutes.ts
var router3 = Router3();
var createTicketSchema = z3.object({
  title: z3.string().trim().min(5, "Title must be at least 5 characters").max(150, "Title cannot exceed 150 characters"),
  description: z3.string().trim().min(10, "Description must be at least 10 characters").max(3e3, "Description cannot exceed 3000 characters"),
  category: z3.enum(TICKET_CATEGORIES),
  priority: z3.enum(TICKET_PRIORITIES).optional()
});
var updateTicketSchema = z3.object({
  title: z3.string().trim().min(5).max(150).optional(),
  description: z3.string().trim().min(10).max(3e3).optional(),
  category: z3.enum(TICKET_CATEGORIES).optional()
}).refine(
  (val) => val.title !== void 0 || val.description !== void 0 || val.category !== void 0,
  { message: "Provide at least one field to update (title, description, or category)." }
);
var assignTicketSchema = z3.object({
  assignedTo: z3.string().regex(/^[a-fA-F0-9]{24}$/, "Invalid engineer ID format").nullable()
});
var updatePrioritySchema = z3.object({
  priority: z3.enum(TICKET_PRIORITIES)
});
var updateStatusSchema = z3.object({
  status: z3.enum(TICKET_STATUSES),
  resolutionSummary: z3.string().trim().max(2e3).optional()
});
var commentSchema2 = z3.object({
  message: z3.string().trim().min(1, "Comment cannot be empty").max(2e3, "Comment cannot exceed 2000 characters")
});
var listTicketsQuerySchema = z3.object({
  search: z3.string().trim().max(100).optional(),
  status: z3.enum(TICKET_STATUSES).optional(),
  priority: z3.enum(TICKET_PRIORITIES).optional(),
  category: z3.enum(TICKET_CATEGORIES).optional(),
  assignedTo: z3.string().refine(
    (val) => val === "unassigned" || /^[a-fA-F0-9]{24}$/.test(val),
    "Invalid assignedTo filter"
  ).optional(),
  dateFrom: z3.string().trim().optional(),
  dateTo: z3.string().trim().optional(),
  sortBy: z3.enum(["createdAt", "updatedAt", "priority", "status", "ticketId"]).default("createdAt"),
  order: z3.enum(["asc", "desc"]).default("desc"),
  page: z3.coerce.number().int().min(1).default(1),
  limit: z3.coerce.number().int().min(1).max(100).default(10)
});
router3.use(protect);
router3.post("/", validateBody(createTicketSchema), createTicket);
router3.get("/", validateQuery(listTicketsQuerySchema), listTickets);
router3.get("/:id", validateParams(objectIdSchema), getTicketById);
router3.patch("/:id", validateParams(objectIdSchema), validateBody(updateTicketSchema), updateTicket);
router3.patch(
  "/:id/assign",
  authorize("admin"),
  validateParams(objectIdSchema),
  validateBody(assignTicketSchema),
  assignTicket
);
router3.patch(
  "/:id/priority",
  authorize("admin"),
  validateParams(objectIdSchema),
  validateBody(updatePrioritySchema),
  updateTicketPriority
);
router3.patch(
  "/:id/status",
  authorize("admin", "engineer"),
  validateParams(objectIdSchema),
  validateBody(updateStatusSchema),
  updateTicketStatus
);
router3.delete("/:id", authorize("admin"), validateParams(objectIdSchema), deleteTicket);
router3.get("/:id/comments", validateParams(objectIdSchema), listComments);
router3.post(
  "/:id/comments",
  validateParams(objectIdSchema),
  validateBody(commentSchema2),
  addComment
);
router3.get("/:id/activity", validateParams(objectIdSchema), listTicketActivity);
var ticketRoutes_default = router3;

// server/routes/userRoutes.ts
import { Router as Router4 } from "express";
import { z as z4 } from "zod";

// server/controllers/userController.ts
function escapeRegex2(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}
var listUsers = asyncHandler(async (_req, res) => {
  const { search, role, isActive, page, limit } = res.locals.validatedQuery;
  const filter = {};
  if (role) {
    filter.role = role;
  }
  if (isActive === "true") {
    filter.isActive = true;
  } else if (isActive === "false") {
    filter.isActive = false;
  }
  if (search && search.trim()) {
    const safePattern = new RegExp(escapeRegex2(search.trim()), "i");
    filter.$or = [{ name: safePattern }, { email: safePattern }, { department: safePattern }];
  }
  const skip = (page - 1) * limit;
  const [users, total] = await Promise.all([
    User.find(filter).sort({ createdAt: -1 }).skip(skip).limit(limit),
    User.countDocuments(filter)
  ]);
  res.status(200).json({
    success: true,
    message: "Users retrieved successfully",
    data: users.map((u) => u.toJSON()),
    meta: {
      page,
      limit,
      total,
      totalPages: Math.max(1, Math.ceil(total / limit))
    }
  });
});
var listEngineers = asyncHandler(async (_req, res) => {
  const engineers = await User.find({ role: "engineer", isActive: true }).select("name email department role").sort({ name: 1 });
  res.status(200).json({
    success: true,
    message: "Active IT engineers retrieved successfully",
    data: engineers.map((e) => e.toJSON())
  });
});
var updateUserRole = asyncHandler(async (req, res) => {
  const targetId = req.params.id;
  const { role, isActive, department } = req.body;
  const user = await User.findById(targetId);
  if (!user) {
    throw new ApiError(404, "User not found.");
  }
  const isSelf = req.user && req.user._id.toString() === user._id.toString();
  if (isSelf && role && role !== "admin") {
    throw new ApiError(400, "You cannot remove your own administrator role.");
  }
  if (isSelf && isActive === false) {
    throw new ApiError(400, "You cannot deactivate your own account.");
  }
  const demotingOrDeactivatingAdmin = user.role === "admin" && user.isActive && (role && role !== "admin" || isActive === false);
  if (demotingOrDeactivatingAdmin) {
    const activeAdminCount = await User.countDocuments({ role: "admin", isActive: true });
    if (activeAdminCount <= 1) {
      throw new ApiError(400, "At least one active administrator must remain in OpsDesk.");
    }
  }
  if (role !== void 0) {
    user.role = role;
  }
  if (isActive !== void 0) {
    user.isActive = isActive;
  }
  if (department !== void 0) {
    user.department = department;
  }
  await user.save();
  res.status(200).json({
    success: true,
    message: "User updated successfully",
    data: {
      user: user.toJSON()
    }
  });
});
var deleteUser = asyncHandler(async (req, res) => {
  const targetId = req.params.id;
  const user = await User.findById(targetId);
  if (!user) {
    throw new ApiError(404, "User not found.");
  }
  if (req.user && req.user._id.toString() === user._id.toString()) {
    throw new ApiError(400, "You cannot delete your own account.");
  }
  if (user.role === "admin" && user.isActive) {
    const activeAdminCount = await User.countDocuments({ role: "admin", isActive: true });
    if (activeAdminCount <= 1) {
      throw new ApiError(400, "Cannot delete the last active administrator.");
    }
  }
  await user.deleteOne();
  res.status(200).json({
    success: true,
    message: "User deleted successfully",
    data: null
  });
});

// server/routes/userRoutes.ts
var router4 = Router4();
var listUsersQuerySchema = z4.object({
  search: z4.string().trim().max(100).optional(),
  role: z4.enum(USER_ROLES).optional(),
  isActive: z4.enum(["true", "false"]).optional(),
  page: z4.coerce.number().int().min(1).default(1),
  limit: z4.coerce.number().int().min(1).max(100).default(10)
});
var updateUserRoleSchema = z4.object({
  role: z4.enum(USER_ROLES).optional(),
  isActive: z4.boolean().optional(),
  department: z4.string().trim().min(1).max(60).optional()
}).refine(
  (val) => val.role !== void 0 || val.isActive !== void 0 || val.department !== void 0,
  { message: "Provide at least one field to update (role, isActive, or department)." }
);
router4.use(protect, authorize("admin"));
router4.get("/", validateQuery(listUsersQuerySchema), listUsers);
router4.get("/engineers", listEngineers);
router4.patch(
  "/:id/role",
  validateParams(objectIdSchema),
  validateBody(updateUserRoleSchema),
  updateUserRole
);
router4.delete("/:id", validateParams(objectIdSchema), deleteUser);
var userRoutes_default = router4;

// server.ts
var __filename = fileURLToPath(import.meta.url);
var __dirname = path.dirname(__filename);
var PORT = Number(process.env.PORT) || 3e3;
var IS_PRODUCTION = process.env.NODE_ENV === "production";
function buildAllowedOrigins() {
  const origins = /* @__PURE__ */ new Set();
  const envOrigins = [
    process.env.CLIENT_URL,
    process.env.APP_URL,
    process.env.RENDER_EXTERNAL_URL
  ];
  for (const raw of envOrigins) {
    if (!raw) continue;
    for (const part of raw.split(",")) {
      const trimmed = part.trim().replace(/\/+$/, "");
      if (trimmed && trimmed !== "MY_APP_URL") {
        origins.add(trimmed);
      }
    }
  }
  if (!IS_PRODUCTION) {
    origins.add(`http://localhost:${PORT}`);
    origins.add(`http://127.0.0.1:${PORT}`);
    origins.add("http://localhost:5173");
    origins.add("http://127.0.0.1:5173");
  }
  return origins;
}
var allowedOrigins = buildAllowedOrigins();
function isSameOriginRequest(origin, hostHeader) {
  if (!hostHeader) return false;
  try {
    const parsedOrigin = new URL(origin);
    const primaryHost = hostHeader.split(",")[0].trim().toLowerCase();
    return parsedOrigin.host.toLowerCase() === primaryHost;
  } catch {
    return false;
  }
}
async function startServer() {
  await connectDB();
  const app = express();
  app.set("trust proxy", 1);
  app.use(
    helmet({
      contentSecurityPolicy: false,
      crossOriginEmbedderPolicy: false,
      frameguard: false
    })
  );
  app.use(express.json({ limit: "100kb" }));
  app.use(express.urlencoded({ extended: true, limit: "100kb" }));
  app.use("/api", (req, res, next) => {
    const hostHeader = req.headers["x-forwarded-host"] || req.headers.host;
    const corsMiddleware = cors({
      origin(origin, callback) {
        if (!origin) {
          callback(null, true);
          return;
        }
        const normalized = origin.replace(/\/+$/, "");
        if (allowedOrigins.has(normalized) || isSameOriginRequest(normalized, hostHeader)) {
          callback(null, true);
          return;
        }
        callback(new Error("CORS origin not allowed"));
      },
      credentials: true,
      methods: ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
      allowedHeaders: ["Content-Type", "Authorization"]
    });
    corsMiddleware(req, res, next);
  });
  const apiLimiter = rateLimit2({
    windowMs: 15 * 60 * 1e3,
    max: 300,
    standardHeaders: true,
    legacyHeaders: false,
    message: {
      success: false,
      message: "Too many requests from this IP. Please try again shortly."
    }
  });
  app.use("/api", apiLimiter);
  app.get("/api/health", (_req, res) => {
    const database = getDBStatus();
    res.status(200).json({
      success: true,
      message: "OpsDesk API is running",
      data: {
        service: "OpsDesk API",
        environment: IS_PRODUCTION ? "production" : "development",
        database,
        databaseReason: getDBErrorReason(),
        timestamp: (/* @__PURE__ */ new Date()).toISOString()
      }
    });
  });
  const reconnectLimiter = rateLimit2({
    windowMs: 60 * 1e3,
    max: 10,
    standardHeaders: true,
    legacyHeaders: false,
    message: {
      success: false,
      message: "Please wait a moment before retrying the database connection."
    }
  });
  app.post("/api/health/reconnect", reconnectLimiter, async (_req, res) => {
    if (getDBStatus() !== "connected") {
      await connectDB();
    }
    const database = getDBStatus();
    res.status(200).json({
      success: true,
      message: database === "connected" ? "Database connected" : "Database still disconnected",
      data: {
        database,
        databaseReason: getDBErrorReason()
      }
    });
  });
  app.use("/api/auth", authRoutes_default);
  app.use("/api/users", userRoutes_default);
  app.use("/api/tickets", ticketRoutes_default);
  app.use("/api/dashboard", dashboardRoutes_default);
  app.use("/api/*", notFoundHandler);
  if (!IS_PRODUCTION) {
    const { createServer: createViteServer } = await import("vite");
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa"
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, "dist");
    const indexHtml = path.join(distPath, "index.html");
    if (fs.existsSync(distPath)) {
      app.use(express.static(distPath));
      app.get("*", (_req, res) => {
        res.sendFile(indexHtml);
      });
    }
  }
  app.use(errorHandler);
  const server = app.listen(PORT, "0.0.0.0", () => {
    console.log(`[OpsDesk] Server listening on http://localhost:${PORT} (${IS_PRODUCTION ? "production" : "development"})`);
  });
  const gracefulShutdown = async (signal) => {
    console.log(`[OpsDesk] Received ${signal}. Closing server...`);
    server.close(async () => {
      await disconnectDB();
      process.exit(0);
    });
  };
  process.on("SIGINT", () => {
    void gracefulShutdown("SIGINT");
  });
  process.on("SIGTERM", () => {
    void gracefulShutdown("SIGTERM");
  });
}
startServer().catch((error) => {
  console.error("[OpsDesk] Fatal startup error:", error);
  process.exit(1);
});
