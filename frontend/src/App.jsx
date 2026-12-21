import React, { useEffect, useState } from 'react';
import AutoPost from './pages/AutoPost';
import Clients from './pages/Clients';
import Packages from './pages/Packages';
import Submissions from './pages/Submissions';
import Websites from './pages/Websites';

const TABS = [
  { id: 'autopost', label: 'Auto-Post' },
  { id: 'submissions', label: 'Submissions' },
  { id: 'clients', label: 'Clients' },
  { id: 'websites', label: 'Websites & Vault' },
  { id: 'packages', label: 'Packages & Billing' }
];

export default function App() {
  const [token, setToken] = useState(() => localStorage.getItem('rankflow_token') || '');
  const [user, setUser] = useState(null);
  const [subscription, setSubscription] = useState(null);
  const [activeTab, setActiveTab] = useState('autopost');
  const [authMode, setAuthMode] = useState('login');
  const [form, setForm] = useState({ full_name: '', email: '', password: '', package_code: 'starter' });
  const [error, setError] = useState('');

  async function loadSession(jwt) {
    const res = await fetch('/api/auth/me', { headers: { Authorization: `Bearer ${jwt}` } });
    if (!res.ok) throw new Error('Session expired');
    const data = await res.json();
    setUser(data.user);
    setSubscription(data.subscription);
  }

  useEffect(() => {
    if (!token) return;
    loadSession(token).catch(() => {
      localStorage.removeItem('rankflow_token');
      setToken('');
    });
  }, [token]);

  async function handleAuth(e) {
    e.preventDefault();
    setError('');
    const endpoint = authMode === 'register' ? '/api/auth/register' : '/api/auth/login';
    const res = await fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(form)
    });
    const data = await res.json();
    if (!res.ok) return setError(data.error || 'Authentication failed.');
    localStorage.setItem('rankflow_token', data.token);
    setToken(data.token);
    setUser(data.user);
    setSubscription(data.subscription);
  }

  function logout() {
    localStorage.removeItem('rankflow_token');
    setToken('');
    setUser(null);
    setSubscription(null);
  }

  if (!token) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-950 p-6">
        <form onSubmit={handleAuth} className="w-full max-w-md rounded-2xl bg-white p-6 space-y-4 shadow-xl">
          <h1 className="text-2xl font-bold text-slate-900">RankFlow Portal</h1>
          <p className="text-sm text-slate-600">
            {authMode === 'login' ? 'Sign in to manage clients and submissions.' : 'Create an account with a starter package.'}
          </p>
          {error && <div className="rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-700">{error}</div>}
          {authMode === 'register' && (
            <input required placeholder="Full Name" value={form.full_name}
              onChange={(e) => setForm({ ...form, full_name: e.target.value })}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
          )}
          <input required type="email" placeholder="Work Email" value={form.email}
            onChange={(e) => setForm({ ...form, email: e.target.value })}
            className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
          <input required type="password" placeholder="Password (8+ chars)" value={form.password}
            onChange={(e) => setForm({ ...form, password: e.target.value })}
            className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
          <button className="w-full rounded-lg bg-indigo-600 py-2.5 text-sm font-semibold text-white hover:bg-indigo-700">
            {authMode === 'login' ? 'Sign In' : 'Create Account'}
          </button>
          <button type="button" onClick={() => setAuthMode(authMode === 'login' ? 'register' : 'login')}
            className="w-full text-xs font-medium text-indigo-600 hover:underline">
            {authMode === 'login' ? 'Need an account? Register' : 'Already have an account? Sign in'}
          </button>
        </form>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900">
      <header className="sticky top-0 z-20 border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3 px-6 py-3">
          <div className="flex items-center gap-3">
            <span className="font-bold text-lg text-indigo-600">RankFlow</span>
            {subscription && (
              <span className="rounded-full bg-indigo-50 px-3 py-1 text-xs font-semibold text-indigo-700">
                {subscription.package_name} · {subscription.submissions_used}/{subscription.monthly_submission_quota} quota
              </span>
            )}
          </div>
          <nav className="flex flex-wrap gap-1.5">
            {TABS.map((t) => (
              <button key={t.id} onClick={() => setActiveTab(t.id)}
                className={`rounded-lg px-3 py-1.5 text-sm font-medium ${activeTab === t.id ? 'bg-slate-900 text-white' : 'text-slate-600 hover:bg-slate-100'}`}>
                {t.label}
              </button>
            ))}
            <button onClick={logout} className="rounded-lg border border-slate-300 px-3 py-1.5 text-sm text-slate-700">
              Sign Out
            </button>
          </nav>
        </div>
      </header>

      <main className="mx-auto max-w-7xl p-6">
        {activeTab === 'autopost' && (
          <AutoPost token={token} subscription={subscription} onQuotaUpdated={() => loadSession(token)} />
        )}
        {activeTab === 'submissions' && <Submissions token={token} />}
        {activeTab === 'clients' && <Clients token={token} />}
        {activeTab === 'websites' && <Websites token={token} />}
        {activeTab === 'packages' && (
          <Packages token={token} subscription={subscription} onUpdated={() => loadSession(token)} />
        )}
      </main>
    </div>
  );
}
