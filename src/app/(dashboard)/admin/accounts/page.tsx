'use client';

import { useCallback, useEffect, useState } from 'react';
import { AppShell } from '@/components/layout/sidebar';
import { api, type AccountRow } from '@/lib/api';
import { showError, showSuccess } from '@/lib/toast';
import { formatDate } from '@/lib/utils';

type Meta = { roles: string[]; units: { id: string; name: string }[]; offices: { id: string; name: string }[] };
const blank = { name: '', email: '', role: 'PRODUCTION_TEAM', department: '', productionUnitId: '', inventoryScope: 'ALL', officeId: '', password: '', canDeleteProduction: false };
const label = (r: string) => r.replace(/_/g, ' ');

export default function AccountsPage() {
  const [rows, setRows] = useState<AccountRow[] | null>(null);
  const [meta, setMeta] = useState<Meta | null>(null);
  const [error, setError] = useState('');
  const [edit, setEdit] = useState<{ id: string | null; form: typeof blank } | null>(null);
  const [pw, setPw] = useState<{ id: string; name: string; value: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [audit, setAudit] = useState<Awaited<ReturnType<typeof api.accounts.audit>> | null>(null);
  const me = typeof window !== 'undefined' ? (JSON.parse(localStorage.getItem('ems_user') || '{}') as { id?: string; role?: string }) : {};

  const load = useCallback(async () => {
    setError('');
    try {
      const [r, m] = await Promise.all([api.accounts.list(), api.accounts.meta()]);
      setRows(r);
      setMeta(m);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not load accounts');
    }
  }, []);
  useEffect(() => {
    void load();
  }, [load]);

  async function save() {
    if (!edit) return;
    setBusy(true);
    try {
      const f = edit.form;
      const body: Record<string, unknown> = { name: f.name, email: f.email, role: f.role, department: f.department, productionUnitId: f.productionUnitId, inventoryScope: f.inventoryScope, officeId: f.officeId || undefined, canDeleteProduction: f.canDeleteProduction };
      if (edit.id) await api.accounts.update(edit.id, body);
      else await api.accounts.create({ ...body, password: f.password });
      showSuccess(edit.id ? 'Account updated' : 'Account created');
      setEdit(null);
      await load();
    } catch (e) {
      showError(e instanceof Error ? e.message : 'Save failed');
    } finally {
      setBusy(false);
    }
  }
  async function toggle(a: AccountRow) {
    if (!window.confirm(`${a.isActive ? 'Deactivate' : 'Activate'} ${a.name}? ${a.isActive ? 'They will no longer be able to log in. Their records are kept.' : ''}`)) return;
    try {
      await api.accounts.setActive(a.id, !a.isActive);
      showSuccess(a.isActive ? 'Account deactivated' : 'Account activated');
      await load();
    } catch (e) {
      showError(e instanceof Error ? e.message : 'Failed');
    }
  }
  async function resetPw() {
    if (!pw) return;
    setBusy(true);
    try {
      await api.accounts.resetPassword(pw.id, pw.value);
      showSuccess('Password updated');
      setPw(null);
    } catch (e) {
      showError(e instanceof Error ? e.message : 'Failed');
    } finally {
      setBusy(false);
    }
  }

  const set = (k: keyof typeof blank) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) =>
    setEdit((x) => (x ? { ...x, form: { ...x.form, [k]: e.target.type === 'checkbox' ? (e.target as HTMLInputElement).checked : e.target.value } } : x));

  if (me.role && me.role !== 'SUPER_ADMIN') {
    return <AppShell title="Accounts"><p className="py-10 text-center text-sm text-slate-500">Only the Super Admin can manage accounts.</p></AppShell>;
  }

  return (
    <AppShell title="Accounts" subtitle="Create users, assign roles and production units, reset passwords, activate or deactivate">
      <div className="my-3 flex justify-between">
        <p className="text-xs text-slate-500">Passwords are stored hashed and are never shown. Every change is recorded in the audit log.</p>
        <button type="button" className="ems-btn-primary text-sm" onClick={() => setEdit({ id: null, form: { ...blank, officeId: meta?.offices[0]?.id || '' } })}>+ New Account</button>
      </div>
      {error && <div className="mb-3 rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700">{error} <button type="button" className="font-semibold underline" onClick={load}>Retry</button></div>}
      {!rows && !error && <p className="py-8 text-center text-sm text-slate-500">Loading…</p>}
      {rows && (
        <div className="ems-card overflow-x-auto p-0">
          <table className="w-full min-w-[900px] text-sm">
            <thead><tr className="border-b bg-slate-50 text-left text-xs text-slate-500">
              <th className="px-3 py-2">Name</th><th>Login / Email</th><th>Role</th><th>Department</th><th>Production unit</th><th>Status</th><th>Created</th><th>Last login</th><th></th>
            </tr></thead>
            <tbody>
              {rows.map((a) => (
                <tr key={a.id} className={`border-b border-slate-100 ${a.isActive ? '' : 'bg-slate-50 text-slate-400'}`}>
                  <td className="px-3 py-2 font-medium">{a.name}{a.canDeleteProduction && a.role !== 'SUPER_ADMIN' ? <span className="ml-1 rounded bg-amber-100 px-1 text-[10px] text-amber-800">can delete production</span> : null}</td>
                  <td>{a.email}</td><td>{label(a.role)}</td><td>{a.department || '—'}</td><td>{a.productionUnit || '—'}{a.inventoryScope === 'OWN_LOCATION' && <span className="ml-1 rounded bg-amber-50 px-1 text-[10px] font-semibold text-amber-700">own location only</span>}</td>
                  <td>{a.isActive ? <span className="text-emerald-700">Active</span> : 'Deactivated'}</td>
                  <td>{formatDate(a.createdAt)}</td><td>{a.lastLoginAt ? new Date(a.lastLoginAt).toLocaleString() : '—'}</td>
                  <td className="whitespace-nowrap px-2">
                    <button type="button" className="mr-2 text-xs font-semibold text-blue-600 hover:underline" onClick={() => setEdit({ id: a.id, form: { name: a.name, email: a.email, role: a.role, department: a.department || '', productionUnitId: a.productionUnitId || '', inventoryScope: a.inventoryScope || 'ALL', officeId: a.officeId || '', password: '', canDeleteProduction: a.canDeleteProduction } })}>Edit</button>
                    <button type="button" className="mr-2 text-xs font-semibold text-slate-600 hover:underline" onClick={() => setPw({ id: a.id, name: a.name, value: '' })}>Reset password</button>
                    {a.id !== me.id && <button type="button" className={`text-xs font-semibold hover:underline ${a.isActive ? 'text-rose-600' : 'text-emerald-700'}`} onClick={() => toggle(a)}>{a.isActive ? 'Deactivate' : 'Activate'}</button>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <div className="my-4">
        <button type="button" className="text-sm font-semibold text-blue-600 hover:underline" onClick={async () => setAudit(audit ? null : await api.accounts.audit().catch(() => []))}>
          {audit ? 'Hide' : 'Show'} account audit log
        </button>
        {audit && (
          <div className="ems-card mt-2 overflow-x-auto p-0">
            <table className="w-full min-w-[700px] text-xs">
              <thead><tr className="border-b bg-slate-50 text-left text-slate-500"><th className="px-3 py-2">When</th><th>By</th><th>Action</th><th>Account</th><th>Details</th></tr></thead>
              <tbody>
                {audit.map((a) => (
                  <tr key={a.id} className="border-b border-slate-100">
                    <td className="px-3 py-1.5">{new Date(a.createdAt).toLocaleString()}</td><td>{a.actor}</td><td>{a.action}</td><td>{a.target}</td>
                    <td className="max-w-[300px] truncate" title={`${a.previousValue || ''} → ${a.newValue || ''}`}>{a.newValue || '—'}</td>
                  </tr>
                ))}
                {!audit.length && <tr><td colSpan={5} className="px-3 py-3 text-slate-400">No account changes recorded yet.</td></tr>}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {edit && meta && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4" role="dialog" aria-modal="true">
          <div className="max-h-[92vh] w-full max-w-lg overflow-y-auto rounded-xl bg-white p-5 shadow-xl">
            <h3 className="mb-3 text-lg font-semibold">{edit.id ? 'Edit Account' : 'New Account'}</h3>
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="sm:col-span-2"><label className="ems-label">Employee name *</label><input className="ems-input w-full" value={edit.form.name} onChange={set('name')} /></div>
              <div className="sm:col-span-2"><label className="ems-label">Login ID / Email *</label><input className="ems-input w-full" type="email" value={edit.form.email} onChange={set('email')} /></div>
              <div><label className="ems-label">Role *</label><select className="ems-input w-full" value={edit.form.role} onChange={set('role')}>{meta.roles.map((r) => <option key={r} value={r}>{label(r)}</option>)}</select></div>
              <div><label className="ems-label">Department</label><input className="ems-input w-full" value={edit.form.department} onChange={set('department')} /></div>
              <div><label className="ems-label">Production unit / factory</label><select className="ems-input w-full" value={edit.form.productionUnitId} onChange={set('productionUnitId')}><option value="">— none —</option>{meta.units.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}</select></div>
              <div className="sm:col-span-2"><label className="ems-label">Inventory access</label><select className="ems-input w-full" value={edit.form.inventoryScope} onChange={set('inventoryScope')}><option value="ALL">All locations (view all; change stock only at own production unit, if one is set)</option><option value="OWN_LOCATION" disabled={!edit.form.productionUnitId}>Own production unit only (sees nothing of other locations)</option></select></div>
              <div><label className="ems-label">Office</label><select className="ems-input w-full" value={edit.form.officeId} onChange={set('officeId')}><option value="">—</option>{meta.offices.map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}</select></div>
              {!edit.id && <div className="sm:col-span-2"><label className="ems-label">Initial password * (min 10 characters, letters and numbers)</label><input className="ems-input w-full" type="password" autoComplete="new-password" value={edit.form.password} onChange={set('password')} /></div>}
              <label className="flex items-center gap-2 text-sm sm:col-span-2"><input type="checkbox" checked={edit.form.canDeleteProduction} onChange={set('canDeleteProduction')} /> May delete production records (permission)</label>
            </div>
            <div className="mt-5 flex justify-end gap-2">
              <button type="button" className="ems-btn-secondary text-sm" onClick={() => setEdit(null)} disabled={busy}>Cancel</button>
              <button type="button" className="ems-btn-primary text-sm" onClick={save} disabled={busy}>{busy ? 'Saving…' : 'Save'}</button>
            </div>
          </div>
        </div>
      )}

      {pw && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4" role="dialog" aria-modal="true">
          <div className="w-full max-w-sm rounded-xl bg-white p-5 shadow-xl">
            <h3 className="font-semibold">Reset password — {pw.name}</h3>
            <label className="ems-label mt-3">New password (min 10 characters, letters and numbers)</label>
            <input className="ems-input w-full" type="password" autoComplete="new-password" value={pw.value} onChange={(e) => setPw({ ...pw, value: e.target.value })} />
            <div className="mt-4 flex justify-end gap-2">
              <button type="button" className="ems-btn-secondary text-sm" onClick={() => setPw(null)}>Cancel</button>
              <button type="button" className="ems-btn-primary text-sm" onClick={resetPw} disabled={busy}>Set password</button>
            </div>
          </div>
        </div>
      )}
    </AppShell>
  );
}
