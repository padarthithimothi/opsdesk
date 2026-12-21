import 'dotenv/config';
import cors from 'cors';
import express from 'express';
import { rateLimit } from 'express-rate-limit';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import helmet from 'helmet';
import { connectDB, disconnectDB, getDBErrorReason, getDBStatus } from './server/config/db.js';
import { errorHandler, notFoundHandler } from './server/middleware/errorMiddleware.js';
import authRoutes from './server/routes/authRoutes.js';
import dashboardRoutes from './server/routes/dashboardRoutes.js';
import ticketRoutes from './server/routes/ticketRoutes.js';
import userRoutes from './server/routes/userRoutes.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const IS_PRODUCTION = process.env.NODE_ENV === 'production';

function buildAllowedOrigins(): Set<string> {
  const origins = new Set<string>();
  const envOrigins = [
    process.env.CLIENT_URL,
    process.env.APP_URL,
    process.env.RENDER_EXTERNAL_URL,
  ];

  for (const raw of envOrigins) {
    if (!raw) continue;
    for (const part of raw.split(',')) {
      const trimmed = part.trim().replace(/\/+$/, '');
      if (trimmed && trimmed !== 'MY_APP_URL') {
        origins.add(trimmed);
      }
    }
  }

  if (!IS_PRODUCTION) {
    origins.add(`http://localhost:${PORT}`);
    origins.add(`http://127.0.0.1:${PORT}`);
    origins.add('http://localhost:5173');
    origins.add('http://127.0.0.1:5173');
  }

  return origins;
}

const allowedOrigins = buildAllowedOrigins();

function isSameOriginRequest(origin: string, hostHeader: string | undefined): boolean {
  if (!hostHeader) return false;
  try {
    const parsedOrigin = new URL(origin);
    const primaryHost = hostHeader.split(',')[0].trim().toLowerCase();
    return parsedOrigin.host.toLowerCase() === primaryHost;
  } catch {
    return false;
  }
}

async function startServer(): Promise<void> {
  await connectDB();

  const app = express();
  app.set('trust proxy', 1);

  // Security headers tuned to allow Vite dev scripts and preview embedding safely
  app.use(
    helmet({
      contentSecurityPolicy: false,
      crossOriginEmbedderPolicy: false,
      frameguard: false,
    })
  );

  // Body parsing with conservative size limits
  app.use(express.json({ limit: '100kb' }));
  app.use(express.urlencoded({ extended: true, limit: '100kb' }));

  // Scoped CORS for /api only (static JS/CSS assets must never be blocked by API CORS)
  app.use('/api', (req, res, next) => {
    const hostHeader = (req.headers['x-forwarded-host'] as string | undefined) || req.headers.host;
    const corsMiddleware = cors({
      origin(origin, callback) {
        if (!origin) {
          // Allow direct browser loads, curl, and Postman
          callback(null, true);
          return;
        }
        const normalized = origin.replace(/\/+$/, '');
        if (allowedOrigins.has(normalized) || isSameOriginRequest(normalized, hostHeader)) {
          callback(null, true);
          return;
        }
        callback(new Error('CORS origin not allowed'));
      },
      credentials: true,
      methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
      allowedHeaders: ['Content-Type', 'Authorization'],
    });
    corsMiddleware(req, res, next);
  });

  // Global rate limiter for API routes
  const apiLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    max: 300,
    standardHeaders: true,
    legacyHeaders: false,
    message: {
      success: false,
      message: 'Too many requests from this IP. Please try again shortly.',
    },
  });
  app.use('/api', apiLimiter);

  // Health check endpoint
  app.get('/api/health', (_req, res) => {
    const database = getDBStatus();
    res.status(200).json({
      success: true,
      message: 'OpsDesk API is running',
      data: {
        service: 'OpsDesk API',
        environment: IS_PRODUCTION ? 'production' : 'development',
        database,
        databaseReason: getDBErrorReason(),
        timestamp: new Date().toISOString(),
      },
    });
  });

  // Safe manual reconnect trigger (never exposes URI or raw credentials)
  const reconnectLimiter = rateLimit({
    windowMs: 60 * 1000,
    max: 10,
    standardHeaders: true,
    legacyHeaders: false,
    message: {
      success: false,
      message: 'Please wait a moment before retrying the database connection.',
    },
  });
  app.post('/api/health/reconnect', reconnectLimiter, async (_req, res) => {
    if (getDBStatus() !== 'connected') {
      await connectDB();
    }
    const database = getDBStatus();
    res.status(200).json({
      success: true,
      message: database === 'connected' ? 'Database connected' : 'Database still disconnected',
      data: {
        database,
        databaseReason: getDBErrorReason(),
      },
    });
  });

  // Module 2 & 3 routes: Auth, Users, Tickets, Comments, Activity Logs & Dashboard
  app.use('/api/auth', authRoutes);
  app.use('/api/users', userRoutes);
  app.use('/api/tickets', ticketRoutes);
  app.use('/api/dashboard', dashboardRoutes);

  // Unknown API routes return clean JSON 404 instead of HTML
  app.use('/api/*', notFoundHandler);

  // Serve frontend (Vite middleware in dev, built dist/ in production)
  if (!IS_PRODUCTION) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    const indexHtml = path.join(distPath, 'index.html');
    if (fs.existsSync(distPath)) {
      app.use(express.static(distPath));
      app.get('*', (_req, res) => {
        res.sendFile(indexHtml);
      });
    }
  }

  // Centralized error handler (must be registered last)
  app.use(errorHandler);

  const server = app.listen(PORT, '0.0.0.0', () => {
    console.log(`[OpsDesk] Server listening on http://localhost:${PORT} (${IS_PRODUCTION ? 'production' : 'development'})`);
  });

  const gracefulShutdown = async (signal: string): Promise<void> => {
    console.log(`[OpsDesk] Received ${signal}. Closing server...`);
    server.close(async () => {
      await disconnectDB();
      process.exit(0);
    });
  };

  process.on('SIGINT', () => {
    void gracefulShutdown('SIGINT');
  });
  process.on('SIGTERM', () => {
    void gracefulShutdown('SIGTERM');
  });
}

startServer().catch((error) => {
  console.error('[OpsDesk] Fatal startup error:', error);
  process.exit(1);
});
