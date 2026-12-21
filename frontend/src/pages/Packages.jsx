import React, { useEffect, useState } from 'react';

export default function Packages({ token, subscription, onUpdated }) {
  const [packages, setPackages] = useState([]);
  const [billingCycle, setBillingCycle] = useState('monthly');
  const [banner, setBanner] = useState(null);

  useEffect(() => {
    fetch('/api/packages').then((r) => r.json()).then((d) => setPackages(d.packages || []));
  }, []);

  async function subscribe(pkg) {
    try {
      const res = await fetch('/api/packages/subscribe', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ package_code: pkg.code, billing_cycle: billingCycle, provider_ref: `manual-${pkg.code}-${Date.now()}` })
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Subscription failed');
      setBanner({ type: 'success', text: `Activated ${pkg.name} (${billingCycle}).` });
      if (onUpdated) await onUpdated();
    } catch (err) { setBanner({ type: 'error', text: err.message }); }
  }

  return (
    <div className="space-y-6">
      <div className="flex justify-between items-center">
        <h1 className="text-2xl font-bold">Packages & Subscription</h1>
        <div className="inline-flex rounded-lg border bg-white p-1">
          {['monthly', 'annual'].map((c) => (
            <button key={c} onClick={() => setBillingCycle(c)} className={`rounded px-3 py-1 text-xs font-semibold capitalize ${billingCycle === c ? 'bg-slate-900 text-white' : ''}`}>{c}</button>
          ))}
        </div>
      </div>
      {banner && <div className={`rounded-lg border px-4 py-2 text-sm ${banner.type === 'success' ? 'bg-emerald-50 text-emerald-800' : 'bg-rose-50 text-rose-800'}`}>{banner.text}</div>}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
        {packages.map((pkg) => {
          const isCurrent = subscription?.package_code === pkg.code;
          const price = billingCycle === 'annual' ? Math.round(pkg.monthly_price_inr * 10) : pkg.monthly_price_inr;
          return (
            <div key={pkg.id} className={`rounded-2xl border bg-white p-6 ${isCurrent ? 'border-indigo-600 ring-2 ring-indigo-100' : ''}`}>
              <h2 className="text-lg font-bold">{pkg.name}</h2>
              <div className="my-3 text-3xl font-extrabold">INR {price.toLocaleString('en-IN')}<span className="text-xs font-normal text-slate-500"> / {billingCycle === 'annual' ? 'year' : 'month'}</span></div>
              <ul className="space-y-1 text-sm text-slate-700 mb-5">
                <li>Max {pkg.max_clients} clients</li>
                <li>Max {pkg.max_sites} websites</li>
                <li>{pkg.monthly_submission_quota.toLocaleString()} monthly submissions</li>
              </ul>
              <button onClick={() => subscribe(pkg)} className="w-full rounded-lg bg-indigo-600 py-2 text-sm font-semibold text-white">{isCurrent ? 'Renew Plan' : 'Select Package'}</button>
            </div>
          );
        })}
      </div>
    </div>
  );
}
