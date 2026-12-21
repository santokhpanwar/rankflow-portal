import React, { useEffect, useState } from 'react';
import { api, downloadSubmissionsCsv } from '../api/client';

export default function Submissions() {
  const [rows, setRows] = useState([]);
  const [summary, setSummary] = useState({ total: 0, approved: 0, pending: 0, processing: 0, rejected: 0 });
  const [search, setSearch] = useState('');

  async function load() {
    const qs = search.trim() ? `?search=${encodeURIComponent(search.trim())}` : '';
    const data = await api.getSubmissions(qs);
    setRows(data.submissions || []);
    if (data.summary) setSummary(data.summary);
  }

  useEffect(() => { load(); }, [search]);

  return (
    <div className="space-y-6">
      <div className="flex justify-between items-center">
        <h1 className="text-2xl font-bold">Submission Tracker</h1>
        <div className="flex gap-2">
          <button onClick={() => api.retryFailedSubmissions().then(load)} className="rounded-lg border px-3 py-2 text-sm">Retry Failed ({summary.rejected})</button>
          <button onClick={() => downloadSubmissionsCsv(search.trim() ? `?search=${encodeURIComponent(search.trim())}` : '')} className="rounded-lg bg-slate-900 px-3 py-2 text-sm text-white">Export CSV</button>
        </div>
      </div>
      <input type="search" placeholder="Search title, site, or live URL..." value={search} onChange={(e) => setSearch(e.target.value)} className="w-full rounded-lg border bg-white px-3 py-2 text-sm" />
      <div className="overflow-x-auto rounded-xl border bg-white">
        <table className="w-full text-left text-sm">
          <thead className="bg-slate-50 border-b"><tr><th className="p-3">Client</th><th className="p-3">Site</th><th className="p-3">Title</th><th className="p-3">Status</th><th className="p-3">Live URL / Error</th></tr></thead>
          <tbody>{rows.map((r) => (
            <tr key={r.id} className="border-b"><td className="p-3">{r.client_name}</td><td className="p-3">{r.site_name}</td><td className="p-3">{r.title}</td><td className="p-3">{r.status}</td><td className="p-3">{r.live_url ? <a href={r.live_url} target="_blank" rel="noreferrer" className="text-indigo-600 underline">{r.live_url}</a> : r.error_message || '—'}</td></tr>
          ))}</tbody>
        </table>
      </div>
    </div>
  );
}
