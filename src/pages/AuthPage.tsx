import { useState, type FormEvent } from 'react';
import { Navigate, useLocation, useNavigate } from 'react-router-dom';
import { Layers, Sun, Moon, RefreshCw, AlertCircle } from 'lucide-react';
import toast from 'react-hot-toast';
import { getApiErrorMessage } from '../api/axios';
import { useAuth } from '../context/AuthContext';
import { useTheme } from '../context/ThemeContext';

type AuthTab = 'login' | 'register' | 'setup';

export function AuthPage({ defaultMode = 'login' }: { defaultMode?: 'login' | 'register' }) {
  const {
    isAuthenticated,
    needsAdminSetup,
    databaseConnected,
    databaseReason,
    checkingStatus,
    login,
    register,
    bootstrapAdmin,
    refreshSetupStatus,
  } = useAuth();
  const { theme, toggleTheme } = useTheme();
  const navigate = useNavigate();
  const location = useLocation();

  const [selectedTab, setSelectedTab] = useState<AuthTab>(defaultMode);
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [department, setDepartment] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  if (isAuthenticated) {
    const state = location.state as { from?: { pathname?: string } } | null;
    const redirectTo = state?.from?.pathname || '/dashboard';
    return <Navigate to={redirectTo} replace />;
  }

  const activeTab: AuthTab =
    databaseConnected && needsAdminSetup ? 'setup' : selectedTab === 'setup' ? 'login' : selectedTab;

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setFormError(null);
    setSubmitting(true);

    try {
      if (activeTab === 'login') {
        await login(email, password);
        toast.success('Welcome back to OpsDesk.');
      } else if (activeTab === 'setup') {
        await bootstrapAdmin({
          name,
          email,
          password,
          department: department.trim() || 'IT Administration',
        });
        toast.success('Administrator account created.');
      } else {
        await register({
          name,
          email,
          password,
          department: department.trim() || 'General',
        });
        toast.success('Account created successfully.');
      }
      navigate('/dashboard', { replace: true });
    } catch (err) {
      setFormError(getApiErrorMessage(err));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 lg:grid lg:grid-cols-12 dark:bg-slate-950 dark:text-slate-100">
      {/* Left Brand / Overview Column */}
      <div className="hidden flex-col justify-between border-r border-slate-200 bg-white p-12 lg:col-span-6 lg:flex dark:border-slate-800 dark:bg-slate-900">
        <div className="flex items-center gap-2.5 text-lg font-bold tracking-tight text-slate-900 dark:text-white">
          <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-blue-600 text-white">
            <Layers className="h-5 w-5" />
          </span>
          OpsDesk
        </div>

        <div className="max-w-md space-y-6">
          <h1 className="text-3xl font-semibold leading-tight tracking-tight text-balance text-slate-900 dark:text-white">
            Centralized IT incident and service management.
          </h1>
          <p className="text-base leading-relaxed text-slate-600 dark:text-slate-300">
            Track employee requests, assign engineers, monitor priority queues, and maintain a
            complete audit trail from report to resolution.
          </p>

          <dl className="grid grid-cols-1 gap-4 border-t border-slate-200 pt-6 text-sm dark:border-slate-800">
            <div>
              <dt className="font-semibold text-slate-900 dark:text-slate-100">Employees</dt>
              <dd className="mt-0.5 text-slate-600 dark:text-slate-400">
                Report incidents, follow progress, and collaborate directly on tickets.
              </dd>
            </div>
            <div>
              <dt className="font-semibold text-slate-900 dark:text-slate-100">IT Engineers</dt>
              <dd className="mt-0.5 text-slate-600 dark:text-slate-400">
                Manage assigned queues, log troubleshooting notes, and record resolutions.
              </dd>
            </div>
            <div>
              <dt className="font-semibold text-slate-900 dark:text-slate-100">Administrators</dt>
              <dd className="mt-0.5 text-slate-600 dark:text-slate-400">
                Assign ownership, balance workloads, manage roles, and inspect live analytics.
              </dd>
            </div>
          </dl>
        </div>

        <div className="space-y-1 text-xs text-slate-500 dark:text-slate-400">
          <p>OpsDesk · Smart Incident &amp; Service Management</p>
          <p>Designed by Padarthi Thimothi</p>
        </div>
      </div>

      {/* Right Authentication Column */}
      <div className="flex min-h-screen flex-col justify-between p-6 sm:p-10 lg:col-span-6 lg:p-12">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2 text-base font-bold tracking-tight text-slate-900 lg:invisible dark:text-white">
            <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-blue-600 text-white">
              <Layers className="h-4 w-4" />
            </span>
            OpsDesk
          </div>
          <button
            type="button"
            onClick={toggleTheme}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 transition hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800 whitespace-nowrap shrink-0"
          >
            {theme === 'light' ? <Moon className="h-3.5 w-3.5" /> : <Sun className="h-3.5 w-3.5" />}
            {theme === 'light' ? 'Dark mode' : 'Light mode'}
          </button>
        </div>

        <div className="mx-auto w-full max-w-md py-10">
          {!checkingStatus && !databaseConnected ? (
            <div className="mb-6 rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900 dark:border-amber-900/60 dark:bg-amber-950/40 dark:text-amber-200">
              <div className="flex items-start gap-2.5">
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                <div className="space-y-2">
                  <p className="font-semibold">
                    {databaseReason === 'permission_denied'
                      ? 'MongoDB user lacks readWrite permission'
                      : databaseReason === 'invalid_scheme'
                        ? 'Invalid MONGODB_URI format'
                        : databaseReason === 'auth_failed'
                          ? 'MongoDB authentication failed'
                          : databaseReason === 'placeholder_uri'
                            ? 'Replace placeholder values in MONGODB_URI'
                            : databaseReason === 'network'
                              ? 'Unable to reach MongoDB Atlas'
                              : 'MongoDB connection required'}
                  </p>
                  {databaseReason === 'permission_denied' ? (
                    <p className="text-xs leading-relaxed opacity-90">
                      Connected to MongoDB Atlas, but your database user is not allowed to read or
                      write <code className="font-mono">opsdesk</code>. Open{' '}
                      <span className="font-semibold">Atlas → Security → Database Access → Edit</span>{' '}
                      on your user, set built-in role to{' '}
                      <code className="font-mono">Read and write to any database</code> (or grant{' '}
                      <code className="font-mono">readWrite</code> on{' '}
                      <code className="font-mono">opsdesk</code>), save, wait 10 seconds, then click
                      retry.
                    </p>
                  ) : databaseReason === 'invalid_scheme' ? (
                    <p className="text-xs leading-relaxed opacity-90">
                      Your <code className="font-mono">MONGODB_URI</code> value must start with{' '}
                      <code className="font-mono">mongodb+srv://</code> or{' '}
                      <code className="font-mono">mongodb://</code>. Paste only the full connection
                      string (do not paste just a password, quotes, or{' '}
                      <code className="font-mono">MONGODB_URI=</code> in the value field).
                    </p>
                  ) : databaseReason === 'auth_failed' ? (
                    <p className="text-xs leading-relaxed opacity-90">
                      Atlas rejected the database username or password. In MongoDB Atlas go to{' '}
                      <span className="font-semibold">Database Access</span> (not your Atlas login),
                      confirm the user/password, remove any <code className="font-mono">&lt; &gt;</code>{' '}
                      brackets, and URL-encode special characters in the password (for example,{' '}
                      <code className="font-mono">@</code> becomes <code className="font-mono">%40</code>
                      ). Update <code className="font-mono">MONGODB_URI</code> in your environment
                      secrets, then retry.
                    </p>
                  ) : databaseReason === 'placeholder_uri' ? (
                    <p className="text-xs leading-relaxed opacity-90">
                      Your <code className="font-mono">MONGODB_URI</code> still contains angle-bracket
                      placeholder text such as <code className="font-mono">&lt;password&gt;</code>.
                      Replace it with your actual Database Access credentials and retry.
                    </p>
                  ) : databaseReason === 'network' ? (
                    <p className="text-xs leading-relaxed opacity-90">
                      Check the cluster hostname and verify that{' '}
                      <span className="font-semibold">Network Access</span> in MongoDB Atlas allows
                      connections (e.g., <code className="font-mono">0.0.0.0/0</code> for development).
                    </p>
                  ) : (
                    <p className="text-xs leading-relaxed opacity-90">
                      Add your MongoDB Atlas URI as <code className="font-mono">MONGODB_URI</code> in
                      your environment secrets, restart the server, then click retry.
                    </p>
                  )}
                  <button
                    type="button"
                    onClick={() => void refreshSetupStatus(true)}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-amber-300 bg-white px-2.5 py-1 text-xs font-medium text-amber-900 transition hover:bg-amber-100 dark:border-amber-800 dark:bg-slate-900 dark:text-amber-200 dark:hover:bg-slate-800"
                  >
                    <RefreshCw className="h-3 w-3" />
                    Retry connection
                  </button>
                </div>
              </div>
            </div>
          ) : null}

          <div className="rounded-xl border border-slate-200 bg-white p-7 dark:border-slate-800 dark:bg-slate-900">
            {databaseConnected && needsAdminSetup ? (
              <div className="mb-6">
                <h2 className="text-xl font-semibold tracking-tight text-slate-900 dark:text-white">
                  Create Administrator Account
                </h2>
                <p className="mt-1.5 text-sm text-slate-600 dark:text-slate-400">
                  No administrator exists yet. Complete this one-time setup to claim the admin
                  workspace and start onboarding your team.
                </p>
              </div>
            ) : (
              <>
                <div className="mb-6">
                  <h2 className="text-xl font-semibold tracking-tight text-slate-900 dark:text-white">
                    {activeTab === 'login' ? 'Sign in to OpsDesk' : 'Create employee account'}
                  </h2>
                  <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
                    {activeTab === 'login'
                      ? 'Enter your credentials to access your support workspace.'
                      : 'Register to submit incidents and track resolution updates.'}
                  </p>
                </div>

                <div className="mb-6 grid grid-cols-2 gap-1 rounded-lg bg-slate-100 p-1 dark:bg-slate-800">
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedTab('login');
                      setFormError(null);
                    }}
                    className={`rounded-md py-1.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                      activeTab === 'login'
                        ? 'bg-white text-slate-900 shadow-sm dark:bg-slate-900 dark:text-white'
                        : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white'
                    }`}
                  >
                    Sign in
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedTab('register');
                      setFormError(null);
                    }}
                    className={`rounded-md py-1.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                      activeTab === 'register'
                        ? 'bg-white text-slate-900 shadow-sm dark:bg-slate-900 dark:text-white'
                        : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white'
                    }`}
                  >
                    Register
                  </button>
                </div>
              </>
            )}

            {formError ? (
              <div
                role="alert"
                className="mb-4 rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-medium text-red-700 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-300"
              >
                {formError}
              </div>
            ) : null}

            <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
              {activeTab !== 'login' ? (
                <div>
                  <label
                    htmlFor="auth-name"
                    className="mb-1.5 block text-xs font-medium text-slate-700 dark:text-slate-300"
                  >
                    Full name
                  </label>
                  <input
                    id="auth-name"
                    type="text"
                    required
                    minLength={2}
                    maxLength={80}
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="Alex Morgan"
                    className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                  />
                </div>
              ) : null}

              <div>
                <label
                  htmlFor="auth-email"
                  className="mb-1.5 block text-xs font-medium text-slate-700 dark:text-slate-300"
                >
                  Work email
                </label>
                <input
                  id="auth-email"
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="name@company.com"
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                />
              </div>

              <div>
                <label
                  htmlFor="auth-password"
                  className="mb-1.5 block text-xs font-medium text-slate-700 dark:text-slate-300"
                >
                  Password
                </label>
                <input
                  id="auth-password"
                  type="password"
                  required
                  minLength={activeTab === 'login' ? 1 : 8}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder={activeTab === 'login' ? 'Enter password' : 'Minimum 8 characters'}
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                />
              </div>

              {activeTab !== 'login' ? (
                <div>
                  <label
                    htmlFor="auth-department"
                    className="mb-1.5 block text-xs font-medium text-slate-700 dark:text-slate-300"
                  >
                    Department (optional)
                  </label>
                  <input
                    id="auth-department"
                    type="text"
                    maxLength={60}
                    value={department}
                    onChange={(e) => setDepartment(e.target.value)}
                    placeholder={activeTab === 'setup' ? 'IT Administration' : 'Engineering'}
                    className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                  />
                </div>
              ) : null}

              <button
                type="submit"
                disabled={submitting || !databaseConnected}
                className="w-full rounded-lg bg-blue-600 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-60"
              >
                {submitting
                  ? 'Please wait...'
                  : activeTab === 'login'
                    ? 'Sign in'
                    : activeTab === 'setup'
                      ? 'Create Admin Account'
                      : 'Create Account'}
              </button>
            </form>
          </div>
        </div>

        <div className="space-y-1 text-center text-xs text-slate-500 lg:hidden dark:text-slate-400">
          <p>OpsDesk · Smart Incident &amp; Service Management</p>
          <p>Designed by Padarthi Thimothi</p>
        </div>
      </div>
    </div>
  );
}
