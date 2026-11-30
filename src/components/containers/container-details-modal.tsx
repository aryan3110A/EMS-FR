'use client';

import { useState } from 'react';
import { api, type ContainerWorkflowView } from '@/lib/api';
import { showError, showSuccess } from '@/lib/toast';
import { formatNumber } from '@/lib/utils';

type Props = {
  view: ContainerWorkflowView;
  /** Post-dispatch correction (SUPER_ADMIN only) requires a reason */
  correction?: boolean;
  startWithDispatch?: boolean; // kept for callers; the dispatch button shows whenever dispatch is allowed
  onClose: () => void;
  onSaved: (view: ContainerWorkflowView) => void;
};

const today = () => new Date().toISOString().slice(0, 10);
const d10 = (v?: string | null) => (v ? String(v).slice(0, 10) : '');

/**
 * Container Details (PDF 29.11.26 §7.2–7.3). Incomplete details can be SAVED at any time without
 * dispatching; "Confirm Container Loading & Dispatch" requires all mandatory fields.
 */
export function ContainerDetailsModal({ view, correction, onClose, onSaved }: Props) {
  const [form, setForm] = useState({
    containerNo: view.details.containerNo || '',
    factorySealNo: view.details.factorySealNo || '',
    shippingLineName: view.details.shippingLineName || '',
    shippingLineSealNo: view.details.shippingLineSealNo || '',
    loadingDate: d10(view.details.loadingDate),
    dispatchDate: today(),
    remarks: view.details.remarks || '',
    reason: '',
  });
  const [saving, setSaving] = useState(false);
  const set = (k: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => setForm((f) => ({ ...f, [k]: e.target.value }));
  const canDispatch = !correction && view.availableActions.includes('CONFIRM_DISPATCH');
  const missing = [
    !form.containerNo.trim() && 'Container Number',
    !form.factorySealNo.trim() && 'Factory Seal Number',
    !form.shippingLineName.trim() && 'Shipping Line Name',
    !form.shippingLineSealNo.trim() && 'Shipping Line Seal Number',
  ].filter(Boolean) as string[];

  async function submit(action: 'UPDATE_DETAILS' | 'CONFIRM_DISPATCH' | 'CORRECT_DETAILS_AFTER_DISPATCH') {
    if (action === 'CORRECT_DETAILS_AFTER_DISPATCH' && !form.reason.trim()) return showError('A reason is required for a post-dispatch correction');
    if (action === 'CONFIRM_DISPATCH' && missing.length) return showError(`Missing: ${missing.join(', ')}`);
    setSaving(true);
    try {
      const updated = await api.containerAction(view.contract.id, view.containerId, {
        action,
        containerNo: form.containerNo,
        factorySealNo: form.factorySealNo,
        shippingLineName: form.shippingLineName,
        shippingLineSealNo: form.shippingLineSealNo,
        loadingDate: form.loadingDate || undefined,
        dispatchDate: action === 'CONFIRM_DISPATCH' ? form.dispatchDate : undefined,
        remarks: form.remarks,
        reason: action === 'CORRECT_DETAILS_AFTER_DISPATCH' ? form.reason : undefined,
      });
      showSuccess(action === 'CONFIRM_DISPATCH' ? 'Container dispatched' : missing.length ? 'Details saved (still incomplete — not dispatched)' : 'Container details saved');
      onSaved(updated);
    } catch (e) {
      showError(e instanceof Error ? e.message : 'Could not save container details');
    } finally {
      setSaving(false);
    }
  }

  const ro = (label: string, value: React.ReactNode) => (
    <div className="rounded-lg bg-slate-50 px-3 py-2">
      <p className="text-[11px] font-medium uppercase tracking-wide text-slate-400">{label}</p>
      <p className="text-sm font-medium text-slate-800">{value || '—'}</p>
    </div>
  );

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4" role="dialog" aria-modal="true">
      <div className="max-h-[92vh] w-full max-w-2xl overflow-y-auto rounded-xl bg-white p-5 shadow-xl">
        <h3 className="text-lg font-semibold text-slate-800">{correction ? 'Correct Container Details (after dispatch)' : 'Container Details'}</h3>
        <p className="mb-4 text-sm text-slate-500">Saved against this container; the same values appear in Contracts and Ready to Ship.</p>
        <div className="mb-4 grid gap-2 sm:grid-cols-3">
          {ro('Contract Number', view.contract.contractNumber)}
          {ro('Container Reference', `Container ${view.containerIndex}`)}
          {ro('Product', view.contract.product)}
          {ro('Required Quantity', `${formatNumber(view.fulfilment.requiredKg, 0)} KG`)}
          {ro('Packed / Fulfilled', `${formatNumber(view.fulfilment.fulfilledKg, 0)} KG`)}
          {ro('Production Unit', view.productionUnit)}
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          <div><label className="ems-label">Container Number {canDispatch ? '*' : ''}</label><input className="ems-input w-full" value={form.containerNo} onChange={set('containerNo')} maxLength={40} /></div>
          <div><label className="ems-label">Factory Seal Number {canDispatch ? '*' : ''}</label><input className="ems-input w-full" value={form.factorySealNo} onChange={set('factorySealNo')} maxLength={60} /></div>
          <div><label className="ems-label">Shipping Line Name {canDispatch ? '*' : ''}</label><input className="ems-input w-full" value={form.shippingLineName} onChange={set('shippingLineName')} maxLength={120} /></div>
          <div><label className="ems-label">Shipping Line Seal Number {canDispatch ? '*' : ''}</label><input className="ems-input w-full" value={form.shippingLineSealNo} onChange={set('shippingLineSealNo')} maxLength={60} /></div>
          <div><label className="ems-label">Container Loading Date</label><input className="ems-input w-full" type="date" value={form.loadingDate} onChange={set('loadingDate')} /></div>
          {canDispatch && <div><label className="ems-label">Dispatch Date</label><input className="ems-input w-full" type="date" value={form.dispatchDate} onChange={set('dispatchDate')} /></div>}
          <div className="sm:col-span-2"><label className="ems-label">Remarks</label><textarea className="ems-input w-full" rows={2} value={form.remarks} onChange={set('remarks')} maxLength={1000} /></div>
          {correction && <div className="sm:col-span-2"><label className="ems-label">Reason for correction *</label><input className="ems-input w-full" value={form.reason} onChange={set('reason')} maxLength={500} /></div>}
        </div>
        {canDispatch && missing.length > 0 && (
          <p className="mt-3 rounded-lg border border-amber-200 bg-amber-50 p-2 text-xs text-amber-800">
            You can save now and finish later. To dispatch, still needed: {missing.join(', ')}.
          </p>
        )}
        <div className="mt-5 flex flex-wrap justify-end gap-2">
          <button type="button" className="ems-btn-secondary text-sm" onClick={onClose} disabled={saving}>Cancel</button>
          {correction ? (
            <button type="button" className="ems-btn-primary text-sm" onClick={() => submit('CORRECT_DETAILS_AFTER_DISPATCH')} disabled={saving}>Save Correction</button>
          ) : (
            <>
              {view.availableActions.includes('UPDATE_DETAILS') && (
                <button type="button" className="ems-btn-secondary text-sm" onClick={() => submit('UPDATE_DETAILS')} disabled={saving}>
                  {saving ? 'Saving…' : 'Save Details'}
                </button>
              )}
              {canDispatch && (
                <button type="button" className="ems-btn-primary text-sm" onClick={() => submit('CONFIRM_DISPATCH')} disabled={saving || missing.length > 0}>
                  Confirm Container Loading &amp; Dispatch
                </button>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
}
