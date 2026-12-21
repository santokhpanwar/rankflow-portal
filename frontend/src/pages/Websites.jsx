import React, { useEffect, useState } from 'react';
import { api } from '../api/client';

const CATEGORIES = ['SBM', 'Image', 'Web', 'PDF', 'PPT', 'Classified'];
const DEFAULT_SELECTORS = JSON.stringify({ username: 'input[name="email"]', password: 'input[name="password"]', login_btn: 'button[type="submit"]', title: 'input[name="title"]', url: 'input[name="url"]', description: 'textarea[name="description"]', submit_btn: 'button[type="submit"]' }, null, 2);

export default function Websites() {
  const [sites, setSites] = useState([]);
  const [form, setForm] = useState({ name: '', category: 'SBM', da_score: 40, mode: 'playwright', login_url: '', submit_url: '', username: '', password: '', selectorsText: DEFAULT_SELECTORS });
  const [banner, setBanner] = useState(null);

  async function loadSites() {
    try { const data = await api.getSites(); setSites(data.sites || []); }
    catch (err) { setBanner({ type: 'error', text: err.message }); }
  }

  useEffect(() => { loadSites(); }, []);

  async function handleAdd(e) {
    e.preventDefault(); setBanner(null);
    let selectors = {};
    try { selectors = JSON.parse(form.selectorsText || '{}'); } catch { return setBanner({ type: 'error', text: 'Invalid JSON selectors.' }); }
    try {
      await api.createSite({ ...form, da_score: Number(form.da_score) || 0, selectors });
      setBanner({ type: 'success', text: 'Website saved.' }); loadSites();
    } catch (err) { setBanner({ type: 'error', text: err.message }); }
  }

  async function handleConnect(id) {
    try { const res = await api.connectSite(id); setBanner({ type: res.status === 'connected' ? 'success' : 'error', text: `Status: ${res.status}` }); loadSites(); }
    catch (err) { setBanner({ type: 'error', text: err.message }); }
  }

  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-bold">Websites & Login Vault</h1>
      {banner && <div className={`rounded-lg border px-4 py-2 text-sm ${banner.type === 'success' ? 'bg-emerald-50 text-emerald-800' : 'bg-rose-50 text-rose-800'}`}>{banner.text}</div>}
      <form onSubmit={handleAdd} className="space-y-3 rounded-xl border bg-white p-5">
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
          <input required placeholder="Site Name" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} className="rounded border px-3 py-2 text-sm" />
          <select value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value })} className="rounded border px-3 py-2 text-sm">{CATEGORIES.map((c) => <option key={c}>{c}</option>)}</select>
          <input required type="url" placeholder="Submit URL" value={form.submit_url} onChange={(e) => setForm({ ...form, submit_url: e.target.value })} className="rounded border px-3 py-2 text-sm" />
        </div>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
          <input type="url" placeholder="Login URL" value={form.login_url} onChange={(e) => setForm({ ...form, login_url: e.target.value })} className="rounded border px-3 py-2 text-sm" />
          <input placeholder="Username / Email" value={form.username} onChange={(e) => setForm({ ...form, username: e.target.value })} className="rounded border px-3 py-2 text-sm" />
          <input type="password" placeholder="Password" value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} className="rounded border px-3 py-2 text-sm" />
        </div>
        <textarea rows={3} value={form.selectorsText} onChange={(e) => setForm({ ...form, selectorsText: e.target.value })} className="w-full rounded border p-2 font-mono text-xs" />
        <button className="rounded-lg bg-slate-900 px-4 py-2 text-sm font-medium text-white">Save Website</button>
      </form>
      <div className="overflow-x-auto rounded-xl border bg-white">
        <table className="w-full text-left text-sm">
          <thead className="bg-slate-50 border-b"><tr><th className="p-3">Site</th><th className="p-3">Category</th><th className="p-3">Status</th><th className="p-3 text-right">Action</th></tr></thead>
          <tbody>{sites.map((s) => (
            <tr key={s.id} className="border-b"><td className="p-3 font-medium">{s.name}</td><td className="p-3">{s.category}</td><td className="p-3">{s.session_status}</td><td className="p-3 text-right"><button onClick={() => handleConnect(s.id)} className="rounded border px-3 py-1 text-xs">Save & Connect</button></td></tr>
          ))}</tbody>
        </table>
      </div>
    </div>
  );
}
