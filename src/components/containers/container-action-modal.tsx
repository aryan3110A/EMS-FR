'use client';


import { localToday } from '@/lib/utils';
import { useState } from 'react';
import { api, type ContainerActionPayload, type ContainerWorkflowView } from '@/lib/api';
import { showError, showSuccess } from '@/lib/toast';
import { ContainerDetailsModal } from './container-details-modal';

export const ACTION_LABEL: Record<string, string> = {
  UPDATE_DETAILS: 'Add / Update Container Details',
  CORRECT_DETAILS_AFTER_DISPATCH: 'Correct Details (after dispatch)',
  MARK_SAMPLE_SENT: 'Mark as Sent for Sampling',
  RECORD_RESULT: 'Update Sampling Result',
  MOVE_TO_REJECTED: 'Move to Rejected Sampling Inventory',
  CONFIRM_DISPATCH: 'Confirm Container Loading & Dispatch',
  MARK_REACHED_PORT: 'Mark Reached Port',
  MARK_SHIPPED: 'Mark Shipped',
  PUT_ON_HOLD: 'Put On Hold',
  RELEASE_HOLD: 'Release Hold',
};
export const PRIMARY_ACTIONS = new Set(['UPDATE_DETAILS', 'MARK_SAMPLE_SENT', 'RECORD_RESULT', 'MOVE_TO_REJECTED', 'CONFIRM_DISPATCH']);
const today = () => localToday();

type Field = { key: keyof ContainerActionPayload; label: string; type?: string; required?: boolean };
const SIMPLE: Record<string, { title: string; note?: string; fields: Field[] }> = {
  MARK_SAMPLE_SENT: {
    title: 'Mark as Sent for Sampling',
    note: 'The date and time are recorded automatically.',
    fields: [{ key: 'sampleReference', label: 'Sample Reference (optional)' }, { key: 'remarks', label: 'Remarks (optional)' }],
  },
  MOVE_TO_REJECTED: {
    title: 'Move to Rejected Sampling Inventory',
    note: 'The rejected quantity leaves this container, moves to Rejected Sampling Material (with its production lot references) and the container becomes pending fulfilment again. The contract is not cancelled.',
    fields: [{ key: 'remarks', label: 'Rejection remarks', required: true }],
  },
  MARK_REACHED_PORT: { title: 'Container Reached Port', fields: [{ key: 'remarks', label: 'Remarks (optional)' }] },
  MARK_SHIPPED: { title: 'Container Shipped', fields: [{ key: 'shipmentDate', label: 'Shipment Date', type: 'date', required: true }, { key: 'remarks', label: 'Remarks (optional)' }] },
  PUT_ON_HOLD: { title: 'Put Container On Hold', fields: [{ key: 'reason', label: 'Reason', required: true }] },
  RELEASE_HOLD: { title: 'Release Hold', fields: [{ key: 'remarks', label: 'Remarks (optional)' }] },
};

/**
 * One modal for every Ready to Ship / Container Status action (PDF 29.11.26 §5.7, §6, §7).
 * `action` is the button the user pressed; the server re-validates everything.
 */
export function ContainerActionModal({
  view,
  action,
  onClose,
  onDone,
}: {
  view: ContainerWorkflowView;
  action: string;
  onClose: () => void;
  onDone: (v: ContainerWorkflowView) => void;
}) {
  const [form, setForm] = useState<Record<string, string>>({ resultDate: today(), shipmentDate: today() });
  const [busy, setBusy] = useState(false);
  // Sampling passed → Option B opens the details form straight away (PDF §6.3)
  const [next, setNext] = useState<ContainerWorkflowView | null>(null);

  async function run(body: ContainerActionPayload, okMsg: string) {
    setBusy(true);
    try {
      const updated = await api.containerAction(view.contract.id, view.containerId, body);
      showSuccess(okMsg || `Now "${updated.stageLabel}"`);
      return updated;
    } catch (e) {
      showError(e instanceof Error ? e.message : 'Action failed');
      return null;
    } finally {
      setBusy(false);
    }
  }

  if (next) return <ContainerDetailsModal view={next} onClose={() => onDone(next)} onSaved={onDone} />;

  if (action === 'UPDATE_DETAILS' || action === 'CORRECT_DETAILS_AFTER_DISPATCH' || action === 'CONFIRM_DISPATCH') {
    return <ContainerDetailsModal view={view} correction={action === 'CORRECT_DETAILS_AFTER_DISPATCH'} startWithDispatch={action === 'CONFIRM_DISPATCH'} onClose={onClose} onSaved={onDone} />;
  }

  if (action === 'RECORD_RESULT') {
    const set = (k: string, v: string) => setForm((f) => ({ ...f, [k]: v }));
    const submit = async (containerReady?: 'AWAITING' | 'FILLING') => {
      if (!form.result) return showError('Select Sampling Passed or Sampling Failed');
      const updated = await run(
        { action, result: form.result as 'PASSED' | 'FAILED', resultDate: form.resultDate, resultReference: form.resultReference, remarks: form.remarks, containerReady },
        form.result === 'FAILED' ? 'Sampling failed — use "Move to Rejected Sampling Inventory" next' : 'Sampling passed',
      );
      if (!updated) return;
      if (containerReady === 'FILLING') setNext(updated);
      else onDone(updated);
    };
    return (
      <Shell title="Update Sampling Result" sub={`${view.contract.contractNumber} · Container ${view.containerIndex}`} onClose={onClose}>
        <div className="space-y-3">
          <div className="grid grid-cols-2 gap-2">
            {(['PASSED', 'FAILED'] as const).map((r) => (
              <button
                key={r}
                type="button"
                onClick={() => set('result', r)}
                className={`rounded-lg border px-3 py-2 text-sm font-semibold ${form.result === r ? (r === 'PASSED' ? 'border-emerald-500 bg-emerald-50 text-emerald-800' : 'border-rose-500 bg-rose-50 text-rose-800') : 'border-slate-200 text-slate-600'}`}
              >
                {r === 'PASSED' ? 'Sampling Passed' : 'Sampling Failed'}
              </button>
            ))}
          </div>
          <Input label="Result Date" type="date" value={form.resultDate} onChange={(v) => set('resultDate', v)} />
          <Input label="Report / Result Reference (optional)" value={form.resultReference} onChange={(v) => set('resultReference', v)} />
          <Input label="Remarks (optional)" value={form.remarks} onChange={(v) => set('remarks', v)} />
        </div>
        <Footer onClose={onClose} busy={busy}>
          {form.result === 'PASSED' ? (
            <>
              <button type="button" className="ems-btn-secondary text-sm" disabled={busy} onClick={() => submit('AWAITING')}>
                Sampling Completed &amp; Awaiting Container
              </button>
              <button type="button" className="ems-btn-primary text-sm" disabled={busy} onClick={() => submit('FILLING')}>
                Sampling Completed &amp; Filling Container
              </button>
            </>
          ) : (
            <button type="button" className="ems-btn-primary text-sm" disabled={busy || !form.result} onClick={() => submit()}>
              Save Result
            </button>
          )}
        </Footer>
      </Shell>
    );
  }

  const spec = SIMPLE[action];
  if (!spec) return null;
  return (
    <Shell title={spec.title} sub={`${view.contract.contractNumber} · Container ${view.containerIndex}`} onClose={onClose}>
      {spec.note && <p className="mb-3 rounded-lg bg-slate-50 p-2 text-xs text-slate-600">{spec.note}</p>}
      <div className="space-y-3">
        {spec.fields.map((f) => (
          <Input key={f.key} label={`${f.label}${f.required ? ' *' : ''}`} type={f.type} value={form[f.key]} onChange={(v) => setForm((x) => ({ ...x, [f.key]: v }))} />
        ))}
      </div>
      <Footer onClose={onClose} busy={busy}>
        <button
          type="button"
          className="ems-btn-primary text-sm"
          disabled={busy}
          onClick={async () => {
            for (const f of spec.fields) if (f.required && !form[f.key]?.trim()) return showError(`${f.label} is required`);
            const body: ContainerActionPayload = { action };
            for (const f of spec.fields) if (form[f.key]?.trim()) (body as Record<string, unknown>)[f.key] = form[f.key].trim();
            const updated = await run(body, '');
            if (updated) onDone(updated);
          }}
        >
          Confirm
        </button>
      </Footer>
    </Shell>
  );
}

function Shell({ title, sub, onClose, children }: { title: string; sub: string; onClose: () => void; children: React.ReactNode }) {
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4" role="dialog" aria-modal="true" onClick={(e) => e.target === e.currentTarget && onClose()}>
      <div className="max-h-[92vh] w-full max-w-md overflow-y-auto rounded-xl bg-white p-5 shadow-xl">
        <h3 className="font-semibold text-slate-800">{title}</h3>
        <p className="mb-3 text-xs text-slate-500">{sub}</p>
        {children}
      </div>
    </div>
  );
}
function Footer({ onClose, busy, children }: { onClose: () => void; busy: boolean; children: React.ReactNode }) {
  return (
    <div className="mt-5 flex flex-wrap justify-end gap-2">
      <button type="button" className="ems-btn-secondary text-sm" onClick={onClose} disabled={busy}>
        Cancel
      </button>
      {children}
    </div>
  );
}
function Input({ label, value, onChange, type }: { label: string; value?: string; onChange: (v: string) => void; type?: string }) {
  return (
    <div>
      <label className="ems-label">{label}</label>
      <input className="ems-input w-full" type={type || 'text'} value={value || ''} onChange={(e) => onChange(e.target.value)} />
    </div>
  );
}
