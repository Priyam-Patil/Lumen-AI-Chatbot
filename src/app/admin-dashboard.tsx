"use client";

import { useEffect, useState } from "react";
import { ShieldCheck, X } from "lucide-react";

type AdminUser = { id: string; email: string; role: string; suspended: boolean; requestsLast24Hours: number; dailyLimit: number };
type Overview = { users: AdminUser[]; usageLast24Hours: number; globalLimit: number };

export default function AdminDashboard() {
  const [overview, setOverview] = useState<Overview | null>(null);
  const [open, setOpen] = useState(false);
  const [globalLimit, setGlobalLimit] = useState("");
  const [userLimits, setUserLimits] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");

  const refresh = async (signal?: AbortSignal) => {
    const response = await fetch("/api/admin", { cache: "no-store", signal });
    if (response.status === 401 || response.status === 403) { setOverview(null); return; }
    const data = await response.json();
    if (!response.ok) throw new Error(data.error || "Admin data is unavailable.");
    const next = data as Overview;
    setOverview(next);
    setGlobalLimit(String(next.globalLimit));
    setUserLimits(Object.fromEntries(next.users.map((user) => [user.id, String(user.dailyLimit)])));
  };

  useEffect(() => {
    const controller = new AbortController();
    refresh(controller.signal).catch(() => undefined);
    return () => controller.abort();
  }, []);

  const update = async (body: Record<string, string | number | boolean>) => {
    setBusy(true);
    setNotice("");
    try {
      const response = await fetch("/api/admin", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "The admin update failed.");
      await refresh();
      setNotice("Changes saved.");
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "The admin update failed.");
    } finally { setBusy(false); }
  };

  if (!overview) return null;
  return <>
    <button className="admin-launcher" aria-label="Open admin dashboard" onClick={() => setOpen(true)}><ShieldCheck size={16}/> Admin</button>
    {open && <div className="modal-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) setOpen(false); }}>
      <section className="settings-panel admin-panel" role="dialog" aria-modal="true" aria-labelledby="admin-title">
        <div className="settings-head"><div><span className="settings-icon"><ShieldCheck size={17}/></span><h2 id="admin-title">Admin dashboard</h2></div><button className="icon-button" aria-label="Close admin dashboard" onClick={() => setOpen(false)}><X size={18}/></button></div>
        <p className="settings-description">Account access and aggregate usage. Private conversations are never shown.</p>
        <div className="admin-summary"><div><small>Requests · last 24 hours</small><b>{overview.usageLast24Hours}</b></div><div><small>Shared daily limit</small><b>{overview.globalLimit.toLocaleString()}</b></div></div>
        <div className="admin-global-quota"><label htmlFor="global-limit">Application daily request limit</label><input id="global-limit" type="number" min="1" max="100000" value={globalLimit} onChange={(event) => setGlobalLimit(event.target.value)}/><button disabled={busy} onClick={() => update({ action: "quota", scope: "application", dailyLimit: Number(globalLimit) })}>Save limit</button></div>
        <div className="admin-users">{overview.users.map((user) => <article className="admin-user" key={user.id}><div className="admin-user-meta"><b>{user.email}</b><small>{user.role} · {user.suspended ? "Suspended" : "Active"} · {user.requestsLast24Hours} requests in 24h</small></div><label>Daily limit<input aria-label={`Daily quota for ${user.email}`} type="number" min="1" max="100000" value={userLimits[user.id] ?? String(user.dailyLimit)} onChange={(event) => setUserLimits((current) => ({ ...current, [user.id]: event.target.value }))}/></label><button disabled={busy || user.role !== "user"} onClick={() => update({ action: "quota", scope: "user", userId: user.id, dailyLimit: Number(userLimits[user.id] ?? user.dailyLimit) })}>Save quota</button>{user.role === "user" && <button className="admin-suspend" disabled={busy} onClick={() => update({ action: "suspend", userId: user.id, suspended: !user.suspended })}>{user.suspended ? "Restore access" : "Suspend account"}</button>}</article>)}</div>
        {notice && <p className="admin-notice" role="status">{notice}</p>}
      </section>
    </div>}
  </>;
}
