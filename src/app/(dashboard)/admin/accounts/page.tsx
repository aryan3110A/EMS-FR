'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { KeyRound, Pencil, Power, Search, UserPlus } from 'lucide-react';
import { AppShell } from '@/components/layout/sidebar';
import { EmsSelect } from '@/components/ui/ems-select';
import { api, type AccountRow } from '@/lib/api';
import { useCurrentUser } from '@/lib/current-user';
import { showError, showSuccess } from '@/lib/toast';
import { cn, formatDate } from '@/lib/utils';

type Meta = { roles: string[]; units: { id: string; name: string }[]; offices: { id: string; name: string }[] };
const blank = {
  name: '',
  email: '',
  role: 'PRODUCTION_TEAM',
  department: '',
  productionUnitId: '',
  inventoryScope: 'ALL',
  officeId: '',
  password: '',
  canDeleteProduction: false,
};
type Form = typeof blank;
const label = (r: string) => r.replace(/_/g, ' ');

const ROLE_STYLE: Record<string, string> = {
  SUPER_ADMIN: 'bg-violet-50 text-violet-700 ring-violet-200',
  OFFICE_ADMIN: 'bg-indigo-50 text-indigo-700 ring-indigo-200',
  PRODUCTION_TEAM: 'bg-blue-50 text-blue-700 ring-blue-200',
  INVENTORY_TEAM: 'bg-cyan-50 text-cyan-700 ring-cyan-200',
  CONTRACT_TEAM: 'bg-emerald-50 text-emerald-700 ring-emerald-200',
  SUPER_SALES: 'bg-teal-50 text-teal-700 ring-teal-200',
  ACCOUNTS_TEAM: 'bg-amber-50 text-amber-700 ring-amber-200',
};

function Badge({ className, children }: { className?: string; children: React.ReactNode }) {
  return (
    <span className={cn('inline-flex items-center whitespace-nowrap rounded-full px-2 py-0.5 text-[11px] font-semibold ring-1 ring-inset', className)}>
      {children}
    </span>
  );
}

function Field({ label: text, hint, className, children }: { label: string; hint?: string; className?: string; children: React.ReactNode }) {
  return (
    <div className={className}>
      <label className="ems-label">{text}</label>
      {children}
      {hint && <p className="mt-1 text-xs text-slate-500">{hint}</p>}
    </div>
  );
}

export default function AccountsPage() {
  const [rows, setRows] = useState<AccountRow[] | null>(null);
  const [meta, setMeta] = useState<Meta | null>(null);
  const [error, setError] = useState('');
  const [edit, setEdit] = useState<{ id: string | null; form: Form } | null>(null);
  const [pw, setPw] = useState<{ id: string; name: string; value: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [query, setQuery] = useState('');
  const [audit, setAudit] = useState<Awaited<ReturnType<typeof api.accounts.audit>> | null>(null);
  const me = useCurrentUser();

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

  const visible = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!rows || !q) return rows;
    return rows.filter((a) =>
      [a.name, a.email, label(a.role), a.department, a.productionUnit].some((v) => (v || '').toLowerCase().includes(q)),
    );
  }, [rows, query]);

  async function save() {
    if (!edit) return;
    setBusy(true);
    try {
      const f = edit.form;
      const body: Record<string, unknown> = {
        name: f.name,
        email: f.email,
        role: f.role,
        department: f.department,
        productionUnitId: f.productionUnitId,
        inventoryScope: f.inventoryScope,
        officeId: f.officeId || undefined,
        canDeleteProduction: f.canDeleteProduction,
      };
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

  const setField = <K extends keyof Form>(k: K, v: Form[K]) =>
    setEdit((x) => {
      if (!x) return x;
      const form = { ...x.form, [k]: v };
      // "Own production unit only" needs a production unit.
      if (k === 'productionUnitId' && !v) form.inventoryScope = 'ALL';
      return { ...x, form };
    });

  if (me.role && me.role !== 'SUPER_ADMIN') {
    return (
      <AppShell title="Accounts">
        <p className="py-10 text-center text-sm text-slate-500">Only the Super Admin can manage accounts.</p>
      </AppShell>
    );
  }

  const openEdit = (a: AccountRow) =>
    setEdit({
      id: a.id,
      form: {
        name: a.name,
        email: a.email,
        role: a.role,
        department: a.department || '',
        productionUnitId: a.productionUnitId || '',
        inventoryScope: a.inventoryScope || 'ALL',
        officeId: a.officeId || '',
        password: '',
        canDeleteProduction: a.canDeleteProduction,
      },
    });

  return (
    <AppShell title="Accounts" subtitle="Create users, assign roles and production units, reset passwords, activate or deactivate">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div className="relative w-full max-w-sm">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            className="ems-input w-full"
            style={{ paddingLeft: '2.25rem' }}
            placeholder="Search name, email, role, unit…"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
        </div>
        <button
          type="button"
          className="ems-btn-primary inline-flex items-center gap-2 text-sm"
          onClick={() => setEdit({ id: null, form: { ...blank, officeId: meta?.offices[0]?.id || '' } })}
        >
          <UserPlus className="h-4 w-4" /> New Account
        </button>
      </div>
      <p className="mb-3 text-xs text-slate-500">Passwords are stored hashed and are never shown. Every change is recorded in the audit log.</p>

      {error && (
        <div className="mb-3 rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700">
          {error}{' '}
          <button type="button" className="font-semibold underline" onClick={load}>
            Retry
          </button>
        </div>
      )}
      {!rows && !error && <p className="py-8 text-center text-sm text-slate-500">Loading…</p>}
      {visible && (
        <div className="ems-card overflow-x-auto p-0">
          <table className="w-full min-w-[900px] text-sm">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-left text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                <th className="px-4 py-3">User</th>
                <th className="px-4 py-3">Role</th>
                <th className="px-4 py-3">Production unit</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3">Created</th>
                <th className="px-4 py-3">Last login</th>
                <th className="px-4 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {visible.map((a) => (
                <tr key={a.id} className={cn('align-middle transition-colors hover:bg-slate-50/70', !a.isActive && 'bg-slate-50 text-slate-400')}>
                  <td className="px-4 py-3">
                    <div className="flex items-center gap-3">
                      <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-blue-50 text-sm font-semibold text-blue-700">
                        {a.name.slice(0, 1).toUpperCase()}
                      </span>
                      <div className="min-w-0">
                        <p className="truncate font-medium text-slate-800">{a.name}</p>
                        <p className="truncate text-xs text-slate-500">{a.email}</p>
                        {a.department && <p className="truncate text-xs text-slate-400">{a.department}</p>}
                        {a.canDeleteProduction && a.role !== 'SUPER_ADMIN' && (
                          <Badge className="mt-1 bg-amber-50 text-amber-700 ring-amber-200">can delete production</Badge>
                        )}
                      </div>
                    </div>
                  </td>
                  <td className="px-4 py-3">
                    <Badge className={ROLE_STYLE[a.role] || 'bg-slate-50 text-slate-700 ring-slate-200'}>{label(a.role)}</Badge>
                  </td>
                  <td className="px-4 py-3">
                    {a.productionUnit ? (
                      <div className="flex flex-col items-start gap-1">
                        <span className="text-slate-700">{a.productionUnit}</span>
                        <Badge
                          className={
                            a.inventoryScope === 'OWN_LOCATION'
                              ? 'bg-amber-50 text-amber-700 ring-amber-200'
                              : 'bg-slate-50 text-slate-600 ring-slate-200'
                          }
                        >
                          {a.inventoryScope === 'OWN_LOCATION' ? 'Own unit only' : 'Views all locations'}
                        </Badge>
                      </div>
                    ) : (
                      <span className="text-slate-400">—</span>
                    )}
                  </td>
                  <td className="px-4 py-3">
                    {a.isActive ? (
                      <Badge className="bg-emerald-50 text-emerald-700 ring-emerald-200">Active</Badge>
                    ) : (
                      <Badge className="bg-slate-100 text-slate-500 ring-slate-200">Deactivated</Badge>
                    )}
                  </td>
                  <td className="whitespace-nowrap px-4 py-3 text-slate-600">{formatDate(a.createdAt)}</td>
                  <td className="whitespace-nowrap px-4 py-3 text-slate-600">
                    {a.lastLoginAt ? (
                      <>
                        {formatDate(a.lastLoginAt)}
                        <span className="block text-xs text-slate-400">
                          {new Date(a.lastLoginAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                        </span>
                      </>
                    ) : (
                      <span className="text-slate-400">Never</span>
                    )}
                  </td>
                  <td className="px-4 py-3">
                    <div className="flex items-center justify-end gap-1.5">
                      <button
                        type="button"
                        title="Edit account"
                        aria-label="Edit"
                        className="flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 text-blue-600 hover:border-blue-200 hover:bg-blue-50"
                        onClick={() => openEdit(a)}
                      >
                        <Pencil className="h-4 w-4" />
                      </button>
                      <button
                        type="button"
                        title="Reset password"
                        aria-label="Reset password"
                        className="flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-100"
                        onClick={() => setPw({ id: a.id, name: a.name, value: '' })}
                      >
                        <KeyRound className="h-4 w-4" />
                      </button>
                      {a.id !== me.id ? (
                        <button
                          type="button"
                          title={a.isActive ? 'Deactivate account' : 'Activate account'}
                          aria-label={a.isActive ? 'Deactivate' : 'Activate'}
                          className={cn(
                            'flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200',
                            a.isActive ? 'text-rose-600 hover:border-rose-200 hover:bg-rose-50' : 'text-emerald-700 hover:border-emerald-200 hover:bg-emerald-50',
                          )}
                          onClick={() => toggle(a)}
                        >
                          <Power className="h-4 w-4" />
                        </button>
                      ) : (
                        <span className="h-8 w-8" />
                      )}
                    </div>
                  </td>
                </tr>
              ))}
              {!visible.length && (
                <tr>
                  <td colSpan={7} className="px-4 py-6 text-center text-slate-400">
                    No accounts match “{query}”.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      )}

      <div className="my-4">
        <button
          type="button"
          className="text-sm font-semibold text-blue-600 hover:underline"
          onClick={async () => setAudit(audit ? null : await api.accounts.audit().catch(() => []))}
        >
          {audit ? 'Hide' : 'Show'} account audit log
        </button>
        {audit && (
          <div className="ems-card mt-2 overflow-x-auto p-0">
            <table className="w-full min-w-[700px] text-xs">
              <thead>
                <tr className="border-b bg-slate-50 text-left text-slate-500">
                  <th className="px-4 py-2">When</th>
                  <th className="px-4 py-2">By</th>
                  <th className="px-4 py-2">Action</th>
                  <th className="px-4 py-2">Account</th>
                  <th className="px-4 py-2">Details</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {audit.map((a) => (
                  <tr key={a.id}>
                    <td className="whitespace-nowrap px-4 py-2">{new Date(a.createdAt).toLocaleString()}</td>
                    <td className="px-4 py-2">{a.actor}</td>
                    <td className="px-4 py-2">{a.action}</td>
                    <td className="px-4 py-2">{a.target}</td>
                    <td className="max-w-[300px] truncate px-4 py-2" title={`${a.previousValue || ''} → ${a.newValue || ''}`}>
                      {a.newValue || '—'}
                    </td>
                  </tr>
                ))}
                {!audit.length && (
                  <tr>
                    <td colSpan={5} className="px-4 py-3 text-slate-400">
                      No account changes recorded yet.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {edit && meta && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4" role="dialog" aria-modal="true">
          <div className="max-h-[92vh] w-full max-w-2xl overflow-y-auto rounded-2xl bg-white shadow-xl">
            <div className="border-b border-slate-100 px-6 py-4">
              <h3 className="text-lg font-semibold">{edit.id ? 'Edit Account' : 'New Account'}</h3>
              <p className="text-xs text-slate-500">{edit.id ? edit.form.email : 'The user logs in with this email and the initial password.'}</p>
            </div>
            <div className="space-y-5 px-6 py-5">
              <section>
                <p className="mb-3 text-xs font-bold uppercase tracking-wide text-slate-400">User</p>
                <div className="grid gap-4 sm:grid-cols-2">
                  <Field label="Employee name *">
                    <input className="ems-input w-full" value={edit.form.name} onChange={(e) => setField('name', e.target.value)} />
                  </Field>
                  <Field label="Login ID / Email *">
                    <input className="ems-input w-full" type="email" value={edit.form.email} onChange={(e) => setField('email', e.target.value)} />
                  </Field>
                  {!edit.id && (
                    <Field label="Initial password *" hint="Minimum 10 characters, letters and numbers." className="sm:col-span-2">
                      <input
                        className="ems-input w-full"
                        type="password"
                        autoComplete="new-password"
                        value={edit.form.password}
                        onChange={(e) => setField('password', e.target.value)}
                      />
                    </Field>
                  )}
                </div>
              </section>

              <section>
                <p className="mb-3 text-xs font-bold uppercase tracking-wide text-slate-400">Role &amp; office</p>
                <div className="grid gap-4 sm:grid-cols-2">
                  <Field label="Role *">
                    <EmsSelect
                      value={edit.form.role}
                      onChange={(v) => setField('role', v)}
                      placeholder="Select role"
                      options={meta.roles.map((r) => ({ value: r, label: label(r) }))}
                    />
                  </Field>
                  <Field label="Department">
                    <input className="ems-input w-full" value={edit.form.department} onChange={(e) => setField('department', e.target.value)} />
                  </Field>
                  <Field label="Office">
                    <EmsSelect
                      value={edit.form.officeId}
                      onChange={(v) => setField('officeId', v)}
                      placeholder="— none —"
                      options={[{ value: '', label: '— none —' }, ...meta.offices.map((o) => ({ value: o.id, label: o.name }))]}
                    />
                  </Field>
                </div>
              </section>

              <section>
                <p className="mb-3 text-xs font-bold uppercase tracking-wide text-slate-400">Plant &amp; inventory access</p>
                <div className="grid gap-4 sm:grid-cols-2">
                  <Field label="Production unit / factory">
                    <EmsSelect
                      value={edit.form.productionUnitId}
                      onChange={(v) => setField('productionUnitId', v)}
                      placeholder="— none —"
                      options={[{ value: '', label: '— none —' }, ...meta.units.map((u) => ({ value: u.id, label: u.name }))]}
                    />
                  </Field>
                  <Field
                    label="Inventory access"
                    hint={
                      edit.form.inventoryScope === 'OWN_LOCATION'
                        ? 'Sees and changes only its own production unit; other locations are hidden.'
                        : edit.form.productionUnitId
                          ? 'Views all locations; can change stock only at its own production unit.'
                          : 'Views and changes all locations (no production unit set).'
                    }
                  >
                    <EmsSelect
                      value={edit.form.inventoryScope}
                      onChange={(v) => setField('inventoryScope', v)}
                      placeholder="Select access"
                      options={[
                        { value: 'ALL', label: 'All locations' },
                        ...(edit.form.productionUnitId ? [{ value: 'OWN_LOCATION', label: 'Own production unit only' }] : []),
                      ]}
                    />
                  </Field>
                </div>
              </section>

              <label className="flex items-center gap-2 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2.5 text-sm">
                <input
                  type="checkbox"
                  checked={edit.form.canDeleteProduction}
                  onChange={(e) => setField('canDeleteProduction', e.target.checked)}
                />
                May delete production records (permission)
              </label>
            </div>
            <div className="flex justify-end gap-2 border-t border-slate-100 px-6 py-4">
              <button type="button" className="ems-btn-secondary text-sm" onClick={() => setEdit(null)} disabled={busy}>
                Cancel
              </button>
              <button type="button" className="ems-btn-primary text-sm" onClick={save} disabled={busy}>
                {busy ? 'Saving…' : 'Save'}
              </button>
            </div>
          </div>
        </div>
      )}

      {pw && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4" role="dialog" aria-modal="true">
          <div className="w-full max-w-sm rounded-2xl bg-white p-6 shadow-xl">
            <h3 className="font-semibold">Reset password — {pw.name}</h3>
            <Field label="New password" hint="Minimum 10 characters, letters and numbers." className="mt-3">
              <input
                className="ems-input w-full"
                type="password"
                autoComplete="new-password"
                value={pw.value}
                onChange={(e) => setPw({ ...pw, value: e.target.value })}
              />
            </Field>
            <div className="mt-5 flex justify-end gap-2">
              <button type="button" className="ems-btn-secondary text-sm" onClick={() => setPw(null)}>
                Cancel
              </button>
              <button type="button" className="ems-btn-primary text-sm" onClick={resetPw} disabled={busy}>
                Set password
              </button>
            </div>
          </div>
        </div>
      )}
    </AppShell>
  );
}
