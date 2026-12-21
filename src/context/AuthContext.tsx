import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from 'react';
import toast from 'react-hot-toast';
import { apiClient, setAuthToken, setUnauthorizedHandler } from '../api/axios';
import type { ApiResponse, UserSummary } from '../types';

interface AuthResult {
  token: string;
  user: UserSummary;
}

interface RegisterPayload {
  name: string;
  email: string;
  password: string;
  department?: string;
}

export type DBErrorReason =
  | 'missing_uri'
  | 'placeholder_uri'
  | 'invalid_scheme'
  | 'auth_failed'
  | 'permission_denied'
  | 'network'
  | 'unknown'
  | null;

interface AuthContextValue {
  user: UserSummary | null;
  isAuthenticated: boolean;
  needsAdminSetup: boolean;
  databaseConnected: boolean;
  databaseReason: DBErrorReason;
  checkingStatus: boolean;
  login: (email: string, password: string) => Promise<void>;
  register: (payload: RegisterPayload) => Promise<void>;
  bootstrapAdmin: (payload: RegisterPayload) => Promise<void>;
  logout: () => Promise<void>;
  refreshSetupStatus: (attemptReconnect?: boolean) => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<UserSummary | null>(null);
  const [needsAdminSetup, setNeedsAdminSetup] = useState(false);
  const [databaseConnected, setDatabaseConnected] = useState(false);
  const [databaseReason, setDatabaseReason] = useState<DBErrorReason>(null);
  const [checkingStatus, setCheckingStatus] = useState(true);

  const refreshSetupStatus = useCallback(async (attemptReconnect = false) => {
    setCheckingStatus(true);
    try {
      const healthRes = attemptReconnect
        ? await apiClient.post<ApiResponse<{ database: string; databaseReason: DBErrorReason }>>(
            '/health/reconnect'
          )
        : await apiClient.get<ApiResponse<{ database: string; databaseReason: DBErrorReason }>>(
            '/health'
          );
      const connected = healthRes.data.data.database === 'connected';
      setDatabaseConnected(connected);
      setDatabaseReason(healthRes.data.data.databaseReason ?? null);

      if (connected) {
        try {
          const setupRes = await apiClient.get<
            ApiResponse<{ needsAdminSetup: boolean }>
          >('/auth/setup-status');
          setNeedsAdminSetup(setupRes.data.data.needsAdminSetup);
        } catch (setupErr) {
          const msg =
            typeof setupErr === 'object' &&
            setupErr !== null &&
            'response' in setupErr &&
            typeof (setupErr as { response?: { data?: { message?: string } } }).response?.data?.message === 'string'
              ? (setupErr as { response: { data: { message: string } } }).response.data.message
              : '';
          if (msg.toLowerCase().includes('readwrite') || msg.toLowerCase().includes('permission')) {
            setDatabaseConnected(false);
            setDatabaseReason('permission_denied');
          }
          setNeedsAdminSetup(false);
        }
      } else {
        setNeedsAdminSetup(false);
      }
    } catch {
      setDatabaseConnected(false);
      setDatabaseReason('unknown');
      setNeedsAdminSetup(false);
    } finally {
      setCheckingStatus(false);
    }
  }, []);

  useEffect(() => {
    setUnauthorizedHandler(() => {
      setUser(null);
      toast.error('Your session expired. Please sign in again.');
    });
    void refreshSetupStatus();

    return () => {
      setUnauthorizedHandler(null);
    };
  }, [refreshSetupStatus]);

  const login = async (email: string, password: string) => {
    const res = await apiClient.post<ApiResponse<AuthResult>>('/auth/login', {
      email,
      password,
    });
    setAuthToken(res.data.data.token);
    setUser(res.data.data.user);
  };

  const register = async (payload: RegisterPayload) => {
    const res = await apiClient.post<ApiResponse<AuthResult>>('/auth/register', payload);
    setAuthToken(res.data.data.token);
    setUser(res.data.data.user);
  };

  const bootstrapAdmin = async (payload: RegisterPayload) => {
    const res = await apiClient.post<ApiResponse<AuthResult>>('/auth/bootstrap-admin', payload);
    setAuthToken(res.data.data.token);
    setUser(res.data.data.user);
    setNeedsAdminSetup(false);
  };

  const logout = async () => {
    try {
      await apiClient.post('/auth/logout');
    } catch {
      // Ignore network errors during sign-out cleanup
    } finally {
      setAuthToken(null);
      setUser(null);
    }
  };

  return (
    <AuthContext.Provider
      value={{
        user,
        isAuthenticated: user !== null,
        needsAdminSetup,
        databaseConnected,
        databaseReason,
        checkingStatus,
        login,
        register,
        bootstrapAdmin,
        logout,
        refreshSetupStatus,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used within AuthProvider');
  }
  return ctx;
}
