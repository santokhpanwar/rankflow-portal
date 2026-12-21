import React, { useEffect, useState } from 'react';

const EMPTY = { company_name: '', contact_name: '', contact_email: '', website_url: '', monthly_target: 100 };

export default function Clients({ token }) {
  const [clients, setClients] = useState([]);
  const [form, setForm] = useState(EMPTY);
  const [banner, setBanner] = useState(null);

  async function apiFetch(path, options = {}) {
    const res = await fetch(path, { ...options, headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}`, ...(options.headers || {}) } });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || `Request failed (${res.status})`);
    return data;
  }

  async function loadClients() {
    try { const data = await apiFetch('/api/clients'); setClients(data.clients || []); }
    catch (err) { setBanner({ type: 'error', text: err.message }); }
  }

  useEffect(() => { if (token) loadClients(); }, [token]);

  async function handleAdd(e) {
    e.preventDefault(); setBanner(null);
    try {
      await apiFetch('/api/clients', { method: 'POST', body: JSON.stringify({ ...form, monthly_target: Number(form.monthly_target) || 100 }) });
      setForm(EMPTY); setBanner({ type: 'success', text: 'Client added.' }); loadClients();
    } catch (err) { setBanner({ type: 'error', text: err.message }); }
  }

  async function toggleStatus(c) {
    try {
      await apiFetch(`/api/clients/${c.id}`, { method: 'PATCH', body: JSON.stringify({ status: c.status === 'active' ? 'paused' : 'active' }) });
      loadClients();
    } catch (err) { setBanner({ type: 'error', text: err.message }); }
  }

  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-bold">Clients</h1>
      {banner && <div className={`rounded-lg border px-4 py-2 text-sm ${banner.type === 'success' ? 'bg-emerald-50 text-emerald-800' : 'bg-rose-50 text-rose-800'}`}>{banner.text}</div>}
      <form onSubmit={handleAdd} className="grid grid-cols-1 md:grid-cols-5 gap-3 rounded-xl border bg-white p-4">
        <input required placeholder="Company Name" value={form.company_name} onChange={(e) => setForm({ ...form, company_name: e.target.value })} className="rounded border px-3 py-2 text-sm" />
        <input required type="url" placeholder="https://client.com" value={form.website_url} onChange={(e) => setForm({ ...form, website_url: e.target.value })} className="rounded border px-3 py-2 text-sm" />
        <input placeholder="Contact Name" value={form.contact_name} onChange={(e) => setForm({ ...form, contact_name: e.target.value })} className="rounded border px-3 py-2 text-sm" />
        <input type="email" placeholder="Email" value={form.contact_email} onChange={(e) => setForm({ ...form, contact_email: e.target.value })} className="rounded border px-3 py-2 text-sm" />
        <button className="rounded-lg bg-slate-900 px-4 py-2 text-sm font-medium text-white">Add Client</button>
      </form>
      <div className="overflow-x-auto rounded-xl border bg-white">
        <table className="w-full text-left text-sm">
          <thead className="bg-slate-50 border-b"><tr><th className="p-3">Client</th><th className="p-3">Submissions</th><th className="p-3">Status</th><th className="p-3 text-right">Action</th></tr></thead>
          <tbody>{clients.map((c) => (
            <tr key={c.id} className="border-b"><td className="p-3 font-medium">{c.company_name}<div className="text-xs text-slate-500">{c.website_url}</div></td><td className="p-3">{c.total_submissions || 0} / {c.monthly_target} ({c.live_submissions || 0} live)</td><td className="p-3">{c.status}</td><td className="p-3 text-right"><button onClick={() => toggleStatus(c)} className="rounded border px-3 py-1 text-xs">{c.status === 'active' ? 'Pause' : 'Activate'}</button></td></tr>
          ))}</tbody>
        </table>
      </div>
    </div>
  );
}
