import React, { useEffect, useMemo, useRef, useState } from 'react';
import { uploadAsset } from '../api/client';

const ACCEPTED_ASSETS =
  '.jpg,.jpeg,.png,.webp,.gif,.pdf,.ppt,.pptx,image/*,application/pdf,application/vnd.ms-powerpoint,application/vnd.openxmlformats-officedocument.presentationml.presentation';

function formatBytes(bytes) {
  if (!bytes && bytes !== 0) return '';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function isImageAsset(url, uploaded) {
  if (uploaded?.asset_type === 'image') return true;
  if (!url) return false;
  return /\.(jpe?g|png|webp|gif)(\?.*)?$/i.test(url);
}

export default function AutoPost({ token, subscription: initialSubscription, onQuotaUpdated }) {
  const [clients, setClients] = useState([]);
  const [selectedClientId, setSelectedClientId] = useState('');
  const [subscription, setSubscription] = useState(initialSubscription || null);
  const [sites, setSites] = useState([]);
  const [selectedIds, setSelectedIds] = useState([]);
  const [categoryFilter, setCategoryFilter] = useState('ALL');
  const [sourceUrl, setSourceUrl] = useState('');
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [keywords, setKeywords] = useState('');
  const [assetUrl, setAssetUrl] = useState('');
  const [uploadedAsset, setUploadedAsset] = useState(null);
  const [fetchingMeta, setFetchingMeta] = useState(false);
  const [uploadingAsset, setUploadingAsset] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [activePostId, setActivePostId] = useState(null);
  const [logs, setLogs] = useState([]);
  const [message, setMessage] = useState(null);
  const fileInputRef = useRef(null);

  async function apiFetch(path, options = {}) {
    const res = await fetch(path, {
      ...options,
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}`, ...(options.headers || {}) }
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || `Request failed (${res.status})`);
    return data;
  }

  async function loadQuota() {
    try {
      const data = await apiFetch('/api/packages/current');
      setSubscription(data.subscription || null);
    } catch {}
  }

  useEffect(() => {
    if (!token) return;
    Promise.all([apiFetch('/api/clients'), apiFetch('/api/sites?active=true'), apiFetch('/api/packages/current')])
      .then(([clientsData, sitesData, pkgData]) => {
        const activeClients = (clientsData.clients || []).filter((c) => c.status === 'active');
        setClients(activeClients);
        if (activeClients.length === 1) setSelectedClientId(String(activeClients[0].id));
        const activeSites = sitesData.sites || [];
        setSites(activeSites);
        setSelectedIds(activeSites.map((s) => s.id));
        setSubscription(pkgData.subscription || null);
      })
      .catch((err) => setMessage({ type: 'error', text: err.message }));
  }, [token]);

  useEffect(() => {
    if (!activePostId || !token) return;
    let cancelled = false;
    async function poll() {
      try {
        const data = await apiFetch('/api/submissions?limit=200');
        if (cancelled) return;
        const postLogs = (data.submissions || []).filter((row) => row.post_id === activePostId);
        setLogs(postLogs);
        if (postLogs.some((r) => r.status === 'pending' || r.status === 'processing')) setTimeout(poll, 3000);
      } catch {
        if (!cancelled) setTimeout(poll, 5000);
      }
    }
    poll();
    return () => { cancelled = true; };
  }, [activePostId, token]);

  const categories = useMemo(() => ['ALL', ...Array.from(new Set(sites.map((s) => s.category)))], [sites]);
  const visibleSites = useMemo(() => (categoryFilter === 'ALL' ? sites : sites.filter((s) => s.category === categoryFilter)), [sites, categoryFilter]);
  const quotaTotal = subscription?.monthly_submission_quota ?? 0;
  const quotaUsed = subscription?.submissions_used ?? 0;
  const quotaRemaining = Math.max(0, quotaTotal - quotaUsed);
  const quotaPct = quotaTotal > 0 ? Math.min(100, Math.round((quotaUsed / quotaTotal) * 100)) : 0;
  const exceedsQuota = subscription ? selectedIds.length > quotaRemaining : false;

  function toggleSite(id) {
    setSelectedIds((prev) => (prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]));
  }

  function toggleVisibleAll() {
    const visibleIds = visibleSites.map((s) => s.id);
    const allSelected = visibleIds.every((id) => selectedIds.includes(id));
    setSelectedIds((prev) => (allSelected ? prev.filter((id) => !visibleIds.includes(id)) : Array.from(new Set([...prev, ...visibleIds]))));
  }

  async function handleFetchMeta() {
    if (!sourceUrl.trim()) return;
    setFetchingMeta(true); setMessage(null);
    try {
      const meta = await apiFetch('/api/posts/fetch-meta', { method: 'POST', body: JSON.stringify({ url: sourceUrl.trim() }) });
      if (meta.title) setTitle(meta.title);
      if (meta.description) setDescription(meta.description);
      if (meta.keywords) setKeywords(meta.keywords);
      if (meta.image && !uploadedAsset) setAssetUrl(meta.image);
      setMessage({ type: 'success', text: 'Blog metadata fetched successfully.' });
    } catch (err) { setMessage({ type: 'error', text: err.message }); }
    finally { setFetchingMeta(false); }
  }

  async function handleAssetChange(e) {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadingAsset(true); setMessage(null);
    try {
      const res = await uploadAsset(file);
      setAssetUrl(res.url || res.path || '');
      setUploadedAsset(res);
      setMessage({ type: 'success', text: `${res.original_name} uploaded.` });
    } catch (err) {
      setMessage({ type: 'error', text: err.message });
      if (fileInputRef.current) fileInputRef.current.value = '';
    } finally { setUploadingAsset(false); }
  }

  async function handleAutoPost(e) {
    e.preventDefault();
    if (!selectedClientId) return setMessage({ type: 'error', text: 'Please select an active client.' });
    if (!title.trim() || selectedIds.length === 0) return setMessage({ type: 'error', text: 'Enter title and select at least 1 site.' });
    if (exceedsQuota) return setMessage({ type: 'error', text: `Exceeds remaining quota (${quotaRemaining}).` });

    setSubmitting(true); setMessage(null);
    try {
      const res = await apiFetch('/api/posts/auto-post', {
        method: 'POST',
        body: JSON.stringify({
          client_id: Number(selectedClientId), source_url: sourceUrl.trim() || null,
          title: title.trim(), description: description.trim(), keywords: keywords.trim(),
          asset_url: assetUrl.trim() || null, site_ids: selectedIds
        })
      });
      setActivePostId(res.post_id);
      setMessage({ type: 'success', text: `Queued ${res.queued_count} auto-post jobs (Post #${res.post_id}).` });
      await loadQuota();
      if (onQuotaUpdated) await onQuotaUpdated();
    } catch (err) { setMessage({ type: 'error', text: err.message }); }
    finally { setSubmitting(false); }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Auto-Post by Blog URL</h1>
          <p className="text-sm text-slate-600">Select an active client, provide a blog URL or content, and queue submissions.</p>
        </div>
        {subscription && (
          <div className="min-w-[260px] rounded-xl border border-indigo-200 bg-indigo-50/70 p-3.5">
            <div className="flex justify-between text-xs font-semibold text-indigo-950">
              <span>{subscription.package_name} Quota</span>
              <span>{quotaRemaining.toLocaleString()} remaining</span>
            </div>
            <div className="mt-2 h-2 w-full overflow-hidden rounded-full bg-indigo-100">
              <div className={`h-full ${quotaPct >= 90 ? 'bg-rose-600' : 'bg-indigo-600'}`} style={{ width: `${quotaPct}%` }} />
            </div>
          </div>
        )}
      </div>
      {message && (
        <div className={`rounded-lg border px-4 py-3 text-sm font-medium ${message.type === 'success' ? 'border-emerald-200 bg-emerald-50 text-emerald-800' : 'border-rose-200 bg-rose-50 text-rose-800'}`}>
          {message.text}
        </div>
      )}
      <form onSubmit={handleAutoPost} className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        <div className="space-y-4 rounded-xl border border-slate-200 bg-white p-5 shadow-sm lg:col-span-2">
          <select required value={selectedClientId} onChange={(e) => setSelectedClientId(e.target.value)} className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm">
            <option value="">-- Select an active client --</option>
            {clients.map((c) => <option key={c.id} value={c.id}>{c.company_name} ({c.website_url})</option>)}
          </select>
          <div className="flex gap-2">
            <input type="url" placeholder="Paste Blog URL" value={sourceUrl} onChange={(e) => setSourceUrl(e.target.value)} className="flex-1 rounded-lg border border-slate-300 px-3 py-2 text-sm" />
            <button type="button" disabled={fetchingMeta} onClick={handleFetchMeta} className="rounded-lg border border-slate-300 bg-slate-50 px-4 py-2 text-sm font-medium">{fetchingMeta ? 'Fetching...' : 'Fetch Meta'}</button>
          </div>
          <input required placeholder="Post Title" value={title} onChange={(e) => setTitle(e.target.value)} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
          <textarea rows={4} placeholder="Meta Description / Summary" value={description} onChange={(e) => setDescription(e.target.value)} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            <input placeholder="Keywords (comma separated)" value={keywords} onChange={(e) => setKeywords(e.target.value)} className="rounded-lg border border-slate-300 px-3 py-2 text-sm" />
            <input placeholder="Asset URL" value={assetUrl} onChange={(e) => setAssetUrl(e.target.value)} className="rounded-lg border border-slate-300 px-3 py-2 text-sm" />
          </div>
          <div className="rounded-lg border border-dashed border-slate-300 bg-slate-50 p-4 space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-sm font-medium">Upload Image, PDF, or PPT/PPTX (Max 45 MB)</span>
              <input ref={fileInputRef} type="file" accept={ACCEPTED_ASSETS} onChange={handleAssetChange} className="hidden" id="rankflow-asset" />
              <label htmlFor="rankflow-asset" className="cursor-pointer rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium">{uploadingAsset ? 'Uploading...' : 'Choose File'}</label>
            </div>
            {(uploadedAsset || assetUrl) && (
              <div className="flex items-center gap-3 rounded border bg-white p-2 text-xs">
                {isImageAsset(assetUrl, uploadedAsset) ? <img src={assetUrl} alt="preview" className="h-12 w-12 rounded object-cover" /> : <span className="rounded bg-indigo-50 px-2 py-1 font-semibold">{uploadedAsset?.asset_type || 'FILE'}</span>}
                <div className="min-w-0 flex-1 truncate">{uploadedAsset?.original_name || assetUrl} {uploadedAsset ? `(${formatBytes(uploadedAsset.size_bytes)})` : ''}</div>
              </div>
            )}
          </div>
          <button type="submit" disabled={submitting || uploadingAsset || exceedsQuota || clients.length === 0} className="rounded-lg bg-indigo-600 px-5 py-2.5 text-sm font-medium text-white disabled:opacity-50">
            {submitting ? 'Queueing...' : `Start Auto-Post (${selectedIds.length} sites)`}
          </button>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
          <div className="mb-3 flex justify-between items-center">
            <h2 className="font-semibold">Selected Websites</h2>
            <button type="button" onClick={toggleVisibleAll} className="text-xs text-indigo-600">Toggle All</button>
          </div>
          <div className="mb-3 flex flex-wrap gap-1.5">
            {categories.map((cat) => (
              <button type="button" key={cat} onClick={() => setCategoryFilter(cat)} className={`rounded-full px-2.5 py-1 text-xs ${categoryFilter === cat ? 'bg-slate-900 text-white' : 'bg-slate-100'}`}>{cat}</button>
            ))}
          </div>
          <div className="max-h-96 space-y-2 overflow-y-auto">
            {visibleSites.map((s) => (
              <label key={s.id} className="flex items-center justify-between rounded border px-3 py-2 text-sm cursor-pointer">
                <span className="flex items-center gap-2"><input type="checkbox" checked={selectedIds.includes(s.id)} onChange={() => toggleSite(s.id)} />{s.name}</span>
                <span className="text-xs text-slate-500">{s.category} · DA {s.da_score}</span>
              </label>
            ))}
          </div>
        </div>
      </form>
      {logs.length > 0 && (
        <div className="rounded-xl border bg-white p-5 shadow-sm">
          <h2 className="font-semibold mb-3">Live Results (Post #{activePostId})</h2>
          <table className="w-full text-left text-sm">
            <thead><tr className="border-b"><th>Site</th><th>Status</th><th>Live URL / Error</th></tr></thead>
            <tbody>{logs.map((r) => (<tr key={r.id} className="border-b"><td className="py-2">{r.site_name}</td><td>{r.status}</td><td>{r.live_url ? <a href={r.live_url} target="_blank" rel="noreferrer" className="text-indigo-600 underline">{r.live_url}</a> : (r.error_message || 'Pending...')}</td></tr>))}</tbody>
          </table>
        </div>
      )}
    </div>
  );
}
