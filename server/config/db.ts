import mongoose from 'mongoose';

export type DBConnectionState = 'connected' | 'connecting' | 'disconnecting' | 'disconnected';
export type DBErrorReason =
  | 'missing_uri'
  | 'placeholder_uri'
  | 'invalid_scheme'
  | 'auth_failed'
  | 'network'
  | 'unknown'
  | null;

const READY_STATE_MAP: Record<number, DBConnectionState> = {
  0: 'disconnected',
  1: 'connected',
  2: 'connecting',
  3: 'disconnecting',
};

let listenersRegistered = false;
let isConnecting = false;
let lastErrorReason: DBErrorReason = null;

function sanitizeUri(raw: string | undefined): string {
  if (!raw) return '';
  let trimmed = raw.trim();

  // Strip accidental surrounding quotes
  if (
    (trimmed.startsWith('"') && trimmed.endsWith('"')) ||
    (trimmed.startsWith("'") && trimmed.endsWith("'"))
  ) {
    trimmed = trimmed.slice(1, -1).trim();
  }

  // Strip accidental "MONGODB_URI=" prefix if pasted into the secret value field
  if (/^MONGODB_URI\s*=/i.test(trimmed)) {
    trimmed = trimmed.replace(/^MONGODB_URI\s*=/i, '').trim();
    if (
      (trimmed.startsWith('"') && trimmed.endsWith('"')) ||
      (trimmed.startsWith("'") && trimmed.endsWith("'"))
    ) {
      trimmed = trimmed.slice(1, -1).trim();
    }
  }

  return trimmed;
}

function classifyConnectionError(error: unknown): DBErrorReason {
  const message = error instanceof Error ? error.message.toLowerCase() : '';
  const code =
    typeof error === 'object' && error !== null && 'code' in error
      ? Number((error as { code?: unknown }).code)
      : NaN;

  if (message.includes('invalid scheme')) {
    return 'invalid_scheme';
  }
  if (
    code === 8000 ||
    code === 18 ||
    message.includes('bad auth') ||
    message.includes('authentication failed')
  ) {
    return 'auth_failed';
  }
  if (
    message.includes('enotfound') ||
    message.includes('econnrefused') ||
    message.includes('etimedout') ||
    message.includes('server selection timed out')
  ) {
    return 'network';
  }
  return 'unknown';
}

function registerConnectionListeners(): void {
  if (listenersRegistered) {
    return;
  }
  listenersRegistered = true;

  mongoose.connection.on('connected', () => {
    lastErrorReason = null;
    console.log('[MongoDB] Connected successfully.');
  });

  mongoose.connection.on('error', (err: Error) => {
    if (isConnecting) {
      // Initial connection errors are logged once in connectDB() catch block
      return;
    }
    lastErrorReason = classifyConnectionError(err);
    console.error('[MongoDB] Connection error:', err.message);
  });

  mongoose.connection.on('disconnected', () => {
    if (!isConnecting) {
      console.warn('[MongoDB] Disconnected.');
    }
  });
}

export function getDBStatus(): DBConnectionState {
  return READY_STATE_MAP[mongoose.connection.readyState] ?? 'disconnected';
}

export function getDBErrorReason(): DBErrorReason {
  return getDBStatus() === 'connected' ? null : lastErrorReason;
}

export async function connectDB(): Promise<boolean> {
  if (mongoose.connection.readyState === 1) {
    lastErrorReason = null;
    return true;
  }

  const uri = sanitizeUri(process.env.MONGODB_URI);

  if (!uri) {
    lastErrorReason = 'missing_uri';
    console.warn(
      '[MongoDB] MONGODB_URI is not set. Add it in your environment secrets to connect to MongoDB Atlas.'
    );
    return false;
  }

  if (/<[^>]+>/.test(uri)) {
    lastErrorReason = 'placeholder_uri';
    console.warn(
      '[MongoDB] MONGODB_URI still contains placeholder text (like <password> or <cluster>). Replace it with your actual MongoDB Atlas credentials.'
    );
    return false;
  }

  if (!uri.startsWith('mongodb://') && !uri.startsWith('mongodb+srv://')) {
    lastErrorReason = 'invalid_scheme';
    console.warn(
      '[MongoDB] MONGODB_URI must start with "mongodb://" or "mongodb+srv://". Paste only the full connection string value (without quotes or variable name).'
    );
    return false;
  }

  registerConnectionListeners();
  isConnecting = true;

  try {
    await mongoose.connect(uri, {
      serverSelectionTimeoutMS: 5000,
    });
    lastErrorReason = null;
    return true;
  } catch (error) {
    const reason = classifyConnectionError(error);
    lastErrorReason = reason;
    const message = error instanceof Error ? error.message : 'Unknown connection error';

    if (reason === 'auth_failed') {
      console.error(
        `[MongoDB] Authentication failed (${message}). Verify your Atlas Database Access username/password, remove any angle brackets < >, and URL-encode special characters in the password (e.g. @ -> %40).`
      );
    } else if (reason === 'network') {
      console.error(
        `[MongoDB] Network connection failed (${message}). Verify your cluster hostname and MongoDB Atlas Network Access IP allowlist.`
      );
    } else {
      console.error('[MongoDB] Failed to connect:', message);
    }
    return false;
  } finally {
    isConnecting = false;
  }
}

export async function disconnectDB(): Promise<void> {
  if (mongoose.connection.readyState !== 0) {
    await mongoose.connection.close();
  }
}
