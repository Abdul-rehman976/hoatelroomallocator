import React, { useEffect, useState } from 'react';
import { ArrowRight, Lock, ShieldCheck, UserCheck, UserPlus } from 'lucide-react';
import { apiRequest, setAuthToken } from '../lib/api';
import type { UserProfile } from '../types';
import { AppLogo, ToastBanner } from './ui';

interface AuthStatusResponse {
  adminConfigured: boolean;
  adminViaEnv: boolean;
  adminHintEmail?: string;
  unclaimedStudents: Array<{
    roll_number: string;
    name: string;
    department: string | null;
    is_allocated: number;
  }>;
}

type AuthRoleTab = 'student' | 'admin';
type StudentMode = 'signin' | 'activate' | 'register';

export function AuthScreen({ onAuthenticated }: { onAuthenticated: (user: UserProfile) => void }) {
  const [roleTab, setRoleTab] = useState<AuthRoleTab>('student');
  const [studentMode, setStudentMode] = useState<StudentMode>('signin');
  const [status, setStatus] = useState<AuthStatusResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Login fields
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');

  // Activate seeded student fields
  const [selectedRoll, setSelectedRoll] = useState('');
  const [activatePassword, setActivatePassword] = useState('');

  // Register new student fields
  const [regName, setRegName] = useState('');
  const [regRoll, setRegRoll] = useState('');
  const [regEmail, setRegEmail] = useState('');
  const [regDept, setRegDept] = useState('Computer Science');
  const [regYear, setRegYear] = useState(2);
  const [regPassword, setRegPassword] = useState('');

  // Initial admin setup fields
  const [adminName, setAdminName] = useState('Hostel Warden');
  const [adminEmail, setAdminEmail] = useState('admin@hostel.edu');
  const [adminPassword, setAdminPassword] = useState('');
  const [adminConfirm, setAdminConfirm] = useState('');

  async function refreshStatus() {
    try {
      const data = await apiRequest<AuthStatusResponse>('/api/auth/status');
      setStatus(data);
      if (data.unclaimedStudents.length > 0 && !selectedRoll) {
        setSelectedRoll(data.unclaimedStudents[0].roll_number);
      }
      if (data.adminHintEmail) {
        setIdentifier((prev) => prev || data.adminHintEmail!);
      }
    } catch {
      setError('Unable to reach server. Please try again.');
    }
  }

  useEffect(() => {
    refreshStatus();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function handleLogin(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const res = await apiRequest<{ token: string; user: UserProfile }>('/api/auth/login', {
        method: 'POST',
        body: JSON.stringify({ identifier, password }),
      });
      setAuthToken(res.token);
      onAuthenticated(res.user);
    } catch (err: unknown) {
      const e2 = err as { message?: string; data?: { needsActivation?: boolean; roll_number?: string } };
      if (e2.data?.needsActivation && e2.data?.roll_number) {
        setRoleTab('student');
        setStudentMode('activate');
        setSelectedRoll(e2.data.roll_number);
      }
      setError(e2.message || 'Sign in failed.');
    } finally {
      setLoading(false);
    }
  }

  async function handleActivateStudent(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const res = await apiRequest<{ token: string; user: UserProfile }>('/api/auth/claim-student', {
        method: 'POST',
        body: JSON.stringify({ roll_number: selectedRoll, password: activatePassword }),
      });
      setAuthToken(res.token);
      onAuthenticated(res.user);
    } catch (err: unknown) {
      setError((err as Error).message || 'Could not activate profile.');
    } finally {
      setLoading(false);
    }
  }

  async function handleRegisterStudent(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const res = await apiRequest<{ token: string; user: UserProfile }>('/api/auth/register-student', {
        method: 'POST',
        body: JSON.stringify({
          name: regName,
          roll_number: regRoll,
          email: regEmail,
          department: regDept,
          year: regYear,
          password: regPassword,
        }),
      });
      setAuthToken(res.token);
      onAuthenticated(res.user);
    } catch (err: unknown) {
      setError((err as Error).message || 'Registration failed.');
    } finally {
      setLoading(false);
    }
  }

  async function handleSetupAdmin(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    if (adminPassword !== adminConfirm) {
      setError('Admin passwords do not match.');
      return;
    }
    setLoading(true);
    try {
      const res = await apiRequest<{ token: string; user: UserProfile }>('/api/auth/setup-admin', {
        method: 'POST',
        body: JSON.stringify({
          name: adminName,
          email: adminEmail,
          password: adminPassword,
        }),
      });
      setAuthToken(res.token);
      onAuthenticated(res.user);
    } catch (err: unknown) {
      setError((err as Error).message || 'Could not configure administrator account.');
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="min-h-screen flex flex-col lg:flex-row bg-[#F4F6FA]">
      {/* Left Institutional Brand Panel */}
      <div className="lg:w-[46%] xl:w-[44%] bg-[#0F1E3A] text-white px-8 py-10 lg:px-14 lg:py-14 flex flex-col justify-between">
        <div>
          <div className="flex items-center gap-3">
            <AppLogo className="w-9 h-9 text-white shrink-0" />
            <span className="font-display font-bold text-xl tracking-tight">
              Hostel Room Allocator
            </span>
          </div>
          <p className="text-blue-200/80 text-xs mt-3">
            AL351 — Artificial Intelligence Lab · Smart Allocation & Better Living
          </p>

          <h1 className="font-display font-bold text-3xl lg:text-4xl leading-tight tracking-tight mt-10 max-w-md text-white">
            Fair, transparent hostel room allocation powered by search algorithms.
          </h1>
          <p className="text-slate-300 text-sm lg:text-base leading-relaxed mt-4 max-w-md">
            View live bed availability, submit ranked room preferences for three tailored recommendations, manage controlled room swaps, and verify final assignments under administrator approval.
          </p>
        </div>

        {/* 5-step System Workflow from PDF Figure 1 */}
        <div className="mt-10 pt-8 border-t border-white/10">
          <p className="text-xs font-semibold text-blue-200 mb-4">Allocation Workflow</p>
          <ol className="space-y-3 text-sm text-slate-200">
            {[
              ['1', 'Check live room & bed availability (Full, Partial, Empty)'],
              ['2', 'Submit ranked room preferences, floor, AC, and roommate choice'],
              ['3', 'Review top 3 eligible room recommendations'],
              ['4', 'Submit a pending request or match a room swap proposal'],
              ['5', 'Admin revalidates capacity and commits changes atomically'],
            ].map(([num, desc]) => (
              <li key={num} className="flex items-start gap-3">
                <span className="w-5 h-5 rounded-full bg-blue-500/25 border border-blue-400/40 text-blue-100 text-xs font-mono font-semibold flex items-center justify-center shrink-0 mt-0.5 tabular-nums">
                  {num}
                </span>
                <span className="leading-snug text-slate-200/95">{desc}</span>
              </li>
            ))}
          </ol>
          <p className="text-xs text-slate-400 mt-8">
            Uses A*, GBFS, UCS, and BFS search engines with SQLite atomic transactions.
          </p>
        </div>
      </div>

      {/* Right Authentication Form Panel */}
      <div className="flex-1 flex items-center justify-center px-6 py-10 lg:px-12">
        <div className="w-full max-w-md bg-white border border-slate-200 rounded-2xl p-7 lg:p-8 shadow-sm">
          {/* Role Switch */}
          <div className="grid grid-cols-2 gap-1 p-1 bg-slate-100 rounded-lg mb-6" role="tablist">
            <button
              type="button"
              role="tab"
              aria-selected={roleTab === 'student'}
              onClick={() => { setRoleTab('student'); setError(null); }}
              className={`py-2 px-3 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
                roleTab === 'student'
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Student Portal
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={roleTab === 'admin'}
              onClick={() => { setRoleTab('admin'); setError(null); }}
              className={`py-2 px-3 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
                roleTab === 'admin'
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Admin Portal
            </button>
          </div>

          {error && (
            <div className="mb-5">
              <ToastBanner type="error" message={error} onDismiss={() => setError(null)} />
            </div>
          )}

          {roleTab === 'student' ? (
            <>
              <div className="mb-5">
                <h2 className="text-xl font-bold text-slate-900">
                  {studentMode === 'signin'
                    ? 'Student Sign In'
                    : studentMode === 'activate'
                    ? 'Activate Student Profile'
                    : 'Create Student Account'}
                </h2>
                <p className="text-xs text-slate-500 mt-1">
                  {studentMode === 'signin'
                    ? 'Sign in with your university email or roll number.'
                    : studentMode === 'activate'
                    ? 'Choose a password to claim an existing hostel roster profile.'
                    : 'Register a new student account to request rooms.'}
                </p>
              </div>

              <div className="flex items-center gap-4 border-b border-slate-200 mb-5 text-xs font-semibold">
                <button
                  type="button"
                  onClick={() => { setStudentMode('signin'); setError(null); }}
                  className={`pb-2.5 border-b-2 transition-colors whitespace-nowrap ${
                    studentMode === 'signin'
                      ? 'border-royal-600 text-royal-600'
                      : 'border-transparent text-slate-500 hover:text-slate-800'
                  }`}
                >
                  Sign In
                </button>
                <button
                  type="button"
                  onClick={() => { setStudentMode('activate'); setError(null); }}
                  className={`pb-2.5 border-b-2 transition-colors whitespace-nowrap ${
                    studentMode === 'activate'
                      ? 'border-royal-600 text-royal-600'
                      : 'border-transparent text-slate-500 hover:text-slate-800'
                  }`}
                >
                  Activate Profile
                </button>
                <button
                  type="button"
                  onClick={() => { setStudentMode('register'); setError(null); }}
                  className={`pb-2.5 border-b-2 transition-colors whitespace-nowrap ${
                    studentMode === 'register'
                      ? 'border-royal-600 text-royal-600'
                      : 'border-transparent text-slate-500 hover:text-slate-800'
                  }`}
                >
                  Register
                </button>
              </div>

              {studentMode === 'signin' && (
                <form onSubmit={handleLogin} className="space-y-4">
                  <div>
                    <label htmlFor="st-id" className="block text-xs font-semibold text-slate-700 mb-1.5">
                      Email or Roll Number
                    </label>
                    <input
                      id="st-id"
                      type="text"
                      required
                      value={identifier}
                      onChange={(e) => setIdentifier(e.target.value)}
                      placeholder="CS-2301 or name@hostel.edu"
                      className="w-full rounded-lg border border-slate-300 px-3.5 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-royal-600 focus:border-royal-600"
                    />
                  </div>
                  <div>
                    <label htmlFor="st-pw" className="block text-xs font-semibold text-slate-700 mb-1.5">
                      Password
                    </label>
                    <input
                      id="st-pw"
                      type="password"
                      required
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="Enter your password"
                      className="w-full rounded-lg border border-slate-300 px-3.5 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-royal-600 focus:border-royal-600"
                    />
                  </div>
                  <button
                    type="submit"
                    disabled={loading}
                    className="w-full flex items-center justify-center gap-2 py-2.5 px-4 bg-royal-600 hover:bg-royal-700 text-white text-sm font-semibold rounded-lg transition-colors disabled:opacity-60"
                  >
                    {loading ? 'Signing in...' : 'Sign In to Student Portal'}
                    <ArrowRight className="w-4 h-4" />
                  </button>
                </form>
              )}

              {studentMode === 'activate' && (
                <form onSubmit={handleActivateStudent} className="space-y-4">
                  <div>
                    <label htmlFor="claim-roll" className="block text-xs font-semibold text-slate-700 mb-1.5">
                      Select Roster Profile
                    </label>
                    <select
                      id="claim-roll"
                      value={selectedRoll}
                      onChange={(e) => setSelectedRoll(e.target.value)}
                      required
                      className="w-full rounded-lg border border-slate-300 px-3 py-2.5 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-royal-600"
                    >
                      {status?.unclaimedStudents.length ? (
                        status.unclaimedStudents.map((s) => (
                          <option key={s.roll_number} value={s.roll_number}>
                            {s.roll_number} — {s.name} ({s.is_allocated ? 'Allocated' : 'Needs Room'})
                          </option>
                        ))
                      ) : (
                        <option value="">All roster profiles activated</option>
                      )}
                    </select>
                    <p className="text-xs text-slate-500 mt-1.5">
                      Try <span className="font-mono text-slate-700">CS-2301</span> (allocated + matched swap) or <span className="font-mono text-slate-700">CS-2302</span> (pending room request).
                    </p>
                  </div>
                  <div>
                    <label htmlFor="claim-pw" className="block text-xs font-semibold text-slate-700 mb-1.5">
                      Set New Password (min. 6 characters)
                    </label>
                    <input
                      id="claim-pw"
                      type="password"
                      required
                      minLength={6}
                      value={activatePassword}
                      onChange={(e) => setActivatePassword(e.target.value)}
                      placeholder="Choose a secure password"
                      className="w-full rounded-lg border border-slate-300 px-3.5 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-royal-600"
                    />
                  </div>
                  <button
                    type="submit"
                    disabled={loading || !selectedRoll}
                    className="w-full flex items-center justify-center gap-2 py-2.5 px-4 bg-royal-600 hover:bg-royal-700 text-white text-sm font-semibold rounded-lg transition-colors disabled:opacity-60"
                  >
                    <UserCheck className="w-4 h-4" />
                    {loading ? 'Activating...' : 'Activate & Enter Portal'}
                  </button>
                </form>
              )}

              {studentMode === 'register' && (
                <form onSubmit={handleRegisterStudent} className="space-y-3.5">
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label htmlFor="reg-name" className="block text-xs font-semibold text-slate-700 mb-1">Full Name</label>
                      <input
                        id="reg-name"
                        type="text"
                        required
                        value={regName}
                        onChange={(e) => setRegName(e.target.value)}
                        placeholder="Ayesha Tariq"
                        className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-royal-600"
                      />
                    </div>
                    <div>
                      <label htmlFor="reg-roll" className="block text-xs font-semibold text-slate-700 mb-1">Roll Number</label>
                      <input
                        id="reg-roll"
                        type="text"
                        required
                        value={regRoll}
                        onChange={(e) => setRegRoll(e.target.value)}
                        placeholder="CS-2401"
                        className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm font-mono uppercase focus:outline-none focus:ring-2 focus:ring-royal-600"
                      />
                    </div>
                  </div>
                  <div>
                    <label htmlFor="reg-email" className="block text-xs font-semibold text-slate-700 mb-1">University Email</label>
                    <input
                      id="reg-email"
                      type="email"
                      required
                      value={regEmail}
                      onChange={(e) => setRegEmail(e.target.value)}
                      placeholder="student@hostel.edu"
                      className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-royal-600"
                    />
                  </div>
                  <div className="grid grid-cols-3 gap-3">
                    <div className="col-span-2">
                      <label htmlFor="reg-dept" className="block text-xs font-semibold text-slate-700 mb-1">Department</label>
                      <select
                        id="reg-dept"
                        value={regDept}
                        onChange={(e) => setRegDept(e.target.value)}
                        className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-royal-600"
                      >
                        <option>Computer Science</option>
                        <option>Software Engineering</option>
                        <option>Artificial Intelligence</option>
                        <option>Data Science</option>
                        <option>Electrical Eng.</option>
                        <option>Mechanical Eng.</option>
                        <option>Civil Engineering</option>
                      </select>
                    </div>
                    <div>
                      <label htmlFor="reg-year" className="block text-xs font-semibold text-slate-700 mb-1">Year</label>
                      <select
                        id="reg-year"
                        value={regYear}
                        onChange={(e) => setRegYear(Number(e.target.value))}
                        className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-royal-600"
                      >
                        {[1, 2, 3, 4].map((y) => <option key={y} value={y}>Year {y}</option>)}
                      </select>
                    </div>
                  </div>
                  <div>
                    <label htmlFor="reg-pw" className="block text-xs font-semibold text-slate-700 mb-1">Password (min. 6 characters)</label>
                    <input
                      id="reg-pw"
                      type="password"
                      required
                      minLength={6}
                      value={regPassword}
                      onChange={(e) => setRegPassword(e.target.value)}
                      placeholder="Create a password"
                      className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-royal-600"
                    />
                  </div>
                  <button
                    type="submit"
                    disabled={loading}
                    className="w-full flex items-center justify-center gap-2 py-2.5 px-4 bg-royal-600 hover:bg-royal-700 text-white text-sm font-semibold rounded-lg transition-colors disabled:opacity-60"
                  >
                    <UserPlus className="w-4 h-4" />
                    {loading ? 'Creating account...' : 'Register & Continue'}
                  </button>
                </form>
              )}
            </>
          ) : status && !status.adminConfigured ? (
            <form onSubmit={handleSetupAdmin} className="space-y-4">
              <div className="mb-2">
                <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-royal-600 mb-1.5">
                  <ShieldCheck className="w-4 h-4" />
                  First-Run Setup
                </div>
                <h2 className="text-xl font-bold text-slate-900">Create Administrator Account</h2>
                <p className="text-xs text-slate-500 mt-1">
                  Set the initial administrator password. It is securely hashed on the server and this setup screen locks automatically once saved.
                </p>
              </div>
              <div>
                <label htmlFor="adm-name" className="block text-xs font-semibold text-slate-700 mb-1">Administrator Name</label>
                <input
                  id="adm-name"
                  type="text"
                  required
                  value={adminName}
                  onChange={(e) => setAdminName(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 px-3.5 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-royal-600"
                />
              </div>
              <div>
                <label htmlFor="adm-email" className="block text-xs font-semibold text-slate-700 mb-1">Admin Email</label>
                <input
                  id="adm-email"
                  type="email"
                  required
                  value={adminEmail}
                  onChange={(e) => setAdminEmail(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 px-3.5 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-royal-600"
                />
              </div>
              <div>
                <label htmlFor="adm-pw" className="block text-xs font-semibold text-slate-700 mb-1">Password (min. 6 characters)</label>
                <input
                  id="adm-pw"
                  type="password"
                  required
                  minLength={6}
                  value={adminPassword}
                  onChange={(e) => setAdminPassword(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 px-3.5 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-royal-600"
                />
              </div>
              <div>
                <label htmlFor="adm-pw2" className="block text-xs font-semibold text-slate-700 mb-1">Confirm Password</label>
                <input
                  id="adm-pw2"
                  type="password"
                  required
                  minLength={6}
                  value={adminConfirm}
                  onChange={(e) => setAdminConfirm(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 px-3.5 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-royal-600"
                />
              </div>
              <button
                type="submit"
                disabled={loading}
                className="w-full flex items-center justify-center gap-2 py-2.5 px-4 bg-[#0F1E3A] hover:bg-[#162B52] text-white text-sm font-semibold rounded-lg transition-colors disabled:opacity-60"
              >
                <Lock className="w-4 h-4" />
                {loading ? 'Saving...' : 'Claim Admin Access'}
              </button>
            </form>
          ) : (
            <form onSubmit={handleLogin} className="space-y-4">
              <div className="mb-2">
                <h2 className="text-xl font-bold text-slate-900">Administrator Sign In</h2>
                <p className="text-xs text-slate-500 mt-1">
                  Protected portal for room management, AI allocations, approvals, and history.
                </p>
              </div>
              <div>
                <label htmlFor="adm-login-email" className="block text-xs font-semibold text-slate-700 mb-1.5">Admin Email</label>
                <input
                  id="adm-login-email"
                  type="email"
                  required
                  value={identifier}
                  onChange={(e) => setIdentifier(e.target.value)}
                  placeholder="admin@hostel.edu"
                  className="w-full rounded-lg border border-slate-300 px-3.5 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-royal-600"
                />
              </div>
              <div>
                <label htmlFor="adm-login-pw" className="block text-xs font-semibold text-slate-700 mb-1.5">Password</label>
                <input
                  id="adm-login-pw"
                  type="password"
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Enter administrator password"
                  className="w-full rounded-lg border border-slate-300 px-3.5 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-royal-600"
                />
              </div>
              <button
                type="submit"
                disabled={loading}
                className="w-full flex items-center justify-center gap-2 py-2.5 px-4 bg-[#0F1E3A] hover:bg-[#162B52] text-white text-sm font-semibold rounded-lg transition-colors disabled:opacity-60"
              >
                <Lock className="w-4 h-4" />
                {loading ? 'Signing in...' : 'Sign In as Administrator'}
              </button>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}
