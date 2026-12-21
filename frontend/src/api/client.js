const BASE_URL = import.meta.env.VITE_API_BASE_URL || '';

function getAuthHeader() {
  const token = localStorage.getItem('rankflow_token');
  return token ? { Authorization: `Bearer ${token}` } : {};
}

async function request(path, options = {}) {
  const res = await fetch(`${BASE_URL}${path}`, {
    ...options,
    headers: {
      'Content-Type': 'application/json',
      ...getAuthHeader(),
      ...(options.headers || {})
    }
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || `Request failed (${res.status})`);
  return data;
}

export async function uploadAsset(file) {
  const formData = new FormData();
  formData.append('file', file);
  const res = await fetch(`${BASE_URL}/api/uploads`, {
    method: 'POST',
    headers: { ...getAuthHeader() },
    body: formData
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || `Upload failed (${res.status})`);
  return data;
}

export async function downloadSubmissionsCsv(params = '') {
  const res = await fetch(`${BASE_URL}/api/submissions/export.csv${params}`, {
    headers: { ...getAuthHeader() }
  });
  if (!res.ok) throw new Error(`Export failed (${res.status})`);
  const blob = await res.blob();
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = 'rankflow-submissions.csv';
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

export const api = {
  getSites: (params = '') => request(`/api/sites${params}`),
  createSite: (payload) => request('/api/sites', { method: 'POST', body: JSON.stringify(payload) }),
  connectSite: (id) => request(`/api/sites/${id}/connect`, { method: 'POST' }),
  fetchMeta: (url) => request('/api/posts/fetch-meta', { method: 'POST', body: JSON.stringify({ url }) }),
  autoPost: (payload) => request('/api/posts/auto-post', { method: 'POST', body: JSON.stringify(payload) }),
  getSubmissions: (params = '') => request(`/api/submissions${params}`),
  updateSubmissionStatus: (id, payload) => request(`/api/submissions/${id}/status`, { method: 'PATCH', body: JSON.stringify(payload) }),
  retrySubmission: (id) => request(`/api/submissions/${id}/retry`, { method: 'POST' }),
  retryFailedSubmissions: (payload = {}) => request('/api/submissions/retry-failed', { method: 'POST', body: JSON.stringify(payload) })
};
