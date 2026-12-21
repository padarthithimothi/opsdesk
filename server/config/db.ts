import mongoose from 'mongoose';

export type DBConnectionState = 'connected' | 'connecting' | 'disconnecting' | 'disconnected';

const READY_STATE_MAP: Record<number, DBConnectionState> = {
  0: 'disconnected',
  1: 'connected',
  2: 'connecting',
  3: 'disconnecting',
};

let listenersRegistered = false;

function registerConnectionListeners(): void {
  if (listenersRegistered) {
    return;
  }
  listenersRegistered = true;

  mongoose.connection.on('connected', () => {
    console.log('[MongoDB] Connected successfully.');
  });

  mongoose.connection.on('error', (err: Error) => {
    console.error('[MongoDB] Connection error:', err.message);
  });

  mongoose.connection.on('disconnected', () => {
    console.warn('[MongoDB] Disconnected.');
  });
}

export function getDBStatus(): DBConnectionState {
  return READY_STATE_MAP[mongoose.connection.readyState] ?? 'disconnected';
}

export async function connectDB(): Promise<boolean> {
  const uri = process.env.MONGODB_URI?.trim();

  if (!uri) {
    console.warn(
      '[MongoDB] MONGODB_URI is not set. Add it in your environment secrets to connect to MongoDB Atlas.'
    );
    return false;
  }

  registerConnectionListeners();

  try {
    await mongoose.connect(uri, {
      serverSelectionTimeoutMS: 5000,
    });
    return true;
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Unknown connection error';
    console.error('[MongoDB] Failed to connect:', message);
    return false;
  }
}

export async function disconnectDB(): Promise<void> {
  if (mongoose.connection.readyState !== 0) {
    await mongoose.connection.close();
  }
}
