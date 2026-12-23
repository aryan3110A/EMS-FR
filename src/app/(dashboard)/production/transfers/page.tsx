'use client';

import { useState } from 'react';
import { ProductionShell, PRODUCTION_CACHE_TTL } from '@/components/production/production-shell';
import { EmsSelect } from '@/components/ui/ems-select';
import { api } from '@/lib/api';
import { showError, showSuccess } from '@/lib/toast';
import { invalidateQueryCache, useCachedQuery } from '@/lib/use-cached-query';
import { formatDate, formatNumber, localToday } from '@/lib/utils';
import { canModifyLocation, useCurrentUser } from '@/lib/current-user';

const TRANSFERS_TTL_MS = 10_000;

export default function TransfersPage() {
  const [open, setOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  // 22.12.26 RF-06: one in-flight action per transfer, so a double click sends one request.
  const [busyId, setBusyId] = useState<string | null>(null);
  const currentUser = useCurrentUser();
  const [form, setForm] = useState({
    transferDate: localToday(),
    sourceLocationId: '',
    destLocationId: '',
    stockCategory: 'RAW_MATERIAL',
    productId: '',
    quantity: 0,
    unit: 'KG',
    numberOfBags: '',
    remarks: '',
  });

  // RF-05/06: another plant dispatches / accepts — keep the list fresh (short cache, refetched on every visit after 10 s).
  const { data: rows, refresh } = useCachedQuery('production:transfers', () => api.production.transfers(), {
    ttl: TRANSFERS_TTL_MS,
  });
  const { data: locations } = useCachedQuery('production:locations', () => api.production.locations(), {
    ttl: PRODUCTION_CACHE_TTL,
  });
  const { data: products } = useCachedQuery('masters:products', () => api.masters.products(), {
    ttl: PRODUCTION_CACHE_TTL,
  });

  async function afterMutation() {
    invalidateQueryCache('production:');
    await refresh();
  }

  async function create() {
    if (saving) return;
    setSaving(true);
    try {
      const { numberOfBags, ...rest } = form;
      await api.production.createTransfer({
        ...rest,
        quantity: Number(form.quantity),
        ...(numberOfBags !== '' ? { numberOfBags: Number(numberOfBags) } : {}),
      });
      showSuccess('Transfer created');
      setOpen(false);
      await afterMutation();
    } catch (e: unknown) {
      showError(e instanceof Error ? e.message : 'Create failed');
    } finally {
      setSaving(false);
    }
  }

  async function dispatch(id: string) {
    if (busyId) return;
    setBusyId(id);
    try {
      await api.production.dispatchTransfer(id);
      showSuccess('Dispatched — stock in transit');
      await afterMutation();
    } catch (e: unknown) {
      showError(e instanceof Error ? e.message : 'Dispatch failed');
    } finally {
      setBusyId(null);
    }
  }

  // The backend decides who may dispatch / accept (RF-05); the page only follows its flags.
  const incomingTransfers = (rows || []).filter((t) => t.canAccept);
  const sourceOptions = (locations || []).filter((l) => canModifyLocation(currentUser, l.id));

  async function receive(id: string) {
    if (busyId) return;
    if (!window.confirm('Accept this transfer into your plant inventory? An automatic Inward entry will be created.')) {
      return;
    }
    setBusyId(id);
    try {
      await api.production.receiveTransfer(id);
      showSuccess('Transfer accepted — automatic Inward created at destination plant');
      await afterMutation();
    } catch (e: unknown) {
      showError(e instanceof Error ? e.message : 'Accept transfer failed');
    } finally {
      setBusyId(null);
    }
  }

  return (
    <ProductionShell title="Plant Transfer" subtitle="Move stock between plants with dispatch / acceptance">
      {incomingTransfers.length > 0 && (
        <div className="mb-4 flex items-center justify-between rounded-xl border border-blue-200 bg-blue-50 p-4 text-sm text-blue-900">
          <div className="flex items-center gap-2">
            <span className="flex h-2.5 w-2.5 rounded-full bg-blue-600 animate-pulse" />
            <span className="font-semibold">
              {incomingTransfers.length} Incoming {incomingTransfers.length === 1 ? 'Transfer' : 'Transfers'} Awaiting Acceptance
            </span>
          </div>
          <p className="text-xs text-blue-700">Please verify physical arrival and click &ldquo;Accept Transfer&rdquo; to intake stock.</p>
        </div>
      )}

      <div className="mb-4 flex justify-end">
        <button type="button" className="ems-btn-primary text-sm" onClick={() => setOpen(true)}>
          + New Transfer
        </button>
      </div>

      <div className="space-y-3">
        {(rows || []).map((t: any) => (
          <div key={t.id} className="ems-card p-4">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div>
                <p className="font-semibold">{t.transferNumber || t.id.slice(0, 8)}</p>
                <p className="text-sm text-slate-600">
                  {t.sourceLocation?.name} → {t.destLocation?.name} · {t.product?.name}
                </p>
                <p className="text-sm text-slate-500">
                  {formatDate(t.transferDate)} · {formatNumber(Number(t.quantityKg), 0)} KG
                  {t.numberOfBags ? ` · ${t.numberOfBags} bags` : ''} · {t.stockCategory?.replace(/_/g, ' ')}
                </p>
                <p className="text-xs text-slate-400">
                  Created by {t.createdBy?.name || '—'}
                  {t.dispatchDate && ` · Dispatched ${new Date(t.dispatchDate).toLocaleString()}${t.dispatchedBy?.name ? ` by ${t.dispatchedBy.name}` : ''}`}
                  {t.receivedDate && ` · Accepted ${new Date(t.receivedDate).toLocaleString()}${t.receivedBy?.name ? ` by ${t.receivedBy.name}` : ''}`}
                </p>
              </div>
              <div className="text-right">
                <p className="text-sm font-medium">{t.status?.replace(/_/g, ' ')}</p>
                <div className="mt-2 flex flex-col items-end gap-1">
                  {t.canDispatch && (
                    <button type="button" className="ems-btn-secondary text-xs" disabled={busyId === t.id} onClick={() => dispatch(t.id)}>
                      {busyId === t.id ? 'Dispatching…' : 'Dispatch'}
                    </button>
                  )}
                  {t.canAccept && (
                    <button type="button" className="ems-btn-primary text-xs" disabled={busyId === t.id} onClick={() => receive(t.id)}>
                      {busyId === t.id ? 'Accepting…' : 'Accept Transfer'}
                    </button>
                  )}
                  {!t.canAccept && (t.status === 'IN_TRANSIT' || t.status === 'DISPATCHED') && (
                    <p className="text-xs text-amber-700">In transit – awaiting {t.destLocation?.name || 'destination'}</p>
                  )}
                </div>
              </div>
            </div>
          </div>
        ))}
        {!rows?.length && <p className="text-sm text-slate-400">No plant transfers yet</p>}
      </div>

      {open && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
          <div className="w-full max-w-lg rounded-xl bg-white p-5 shadow-xl">
            <h3 className="mb-3 text-lg font-semibold">New plant transfer</h3>
            <div className="space-y-3">
              <input
                className="ems-input w-full"
                type="date"
                value={form.transferDate}
                onChange={(e) => setForm((f) => ({ ...f, transferDate: e.target.value }))}
              />
              <EmsSelect
                value={form.sourceLocationId}
                onChange={(v) => setForm((f) => ({ ...f, sourceLocationId: v }))}
                placeholder="Source plant *"
                options={sourceOptions.map((l) => ({ value: l.id, label: l.name }))}
              />
              <EmsSelect
                value={form.destLocationId}
                onChange={(v) => setForm((f) => ({ ...f, destLocationId: v }))}
                placeholder="Destination plant *"
                options={(locations || [])
                  .filter((l) => l.id !== form.sourceLocationId)
                  .map((l: any) => ({ value: l.id, label: l.name }))}
              />
              <EmsSelect
                value={form.stockCategory}
                onChange={(v) => setForm((f) => ({ ...f, stockCategory: v }))}
                placeholder="Stock category"
                options={[
                  { value: 'RAW_MATERIAL', label: 'Raw Material' },
                  { value: 'PROCESSED_AVAILABLE', label: 'Processed' },
                  { value: 'SAMPLE_REJECTED', label: 'Sample Rejected' },
                ]}
              />
              <EmsSelect
                value={form.productId}
                onChange={(v) => setForm((f) => ({ ...f, productId: v }))}
                placeholder="Product *"
                options={(products || []).map((p: any) => ({ value: p.id, label: `${p.code} — ${p.name}` }))}
                searchable
              />
              <div className="flex gap-2">
                <input
                  className="ems-input w-full"
                  type="number"
                  step="0.001"
                  placeholder="Quantity"
                  value={form.quantity || ''}
                  onChange={(e) => setForm((f) => ({ ...f, quantity: Number(e.target.value) }))}
                />
                <EmsSelect
                  value={form.unit}
                  onChange={(v) => setForm((f) => ({ ...f, unit: v }))}
                  placeholder="Unit"
                  options={[
                    { value: 'KG', label: 'KG' },
                    { value: 'MT', label: 'MT' },
                  ]}
                />
              </div>
              <input
                className="ems-input w-full"
                type="number"
                min={0}
                step={1}
                placeholder="Number of bags (optional)"
                value={form.numberOfBags}
                onChange={(e) => setForm((f) => ({ ...f, numberOfBags: e.target.value }))}
              />
              <textarea
                className="ems-input w-full min-h-[60px]"
                placeholder="Remarks"
                value={form.remarks}
                onChange={(e) => setForm((f) => ({ ...f, remarks: e.target.value }))}
              />
            </div>
            <div className="mt-4 flex justify-end gap-2">
              <button type="button" className="ems-btn-secondary text-sm" onClick={() => setOpen(false)}>
                Cancel
              </button>
              <button type="button" className="ems-btn-primary text-sm" disabled={saving} onClick={create}>
                {saving ? 'Creating…' : 'Create'}
              </button>
            </div>
          </div>
        </div>
      )}
    </ProductionShell>
  );
}
