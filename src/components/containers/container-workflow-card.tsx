'use client';

import { useState } from 'react';
import type { ContainerWorkflowView } from '@/lib/api';
import { formatDate, formatNumber } from '@/lib/utils';
import { StageBadge } from './stage-badge';
import { ACTION_LABEL, ContainerActionModal, PRIMARY_ACTIONS } from './container-action-modal';

const FULFIL_LABEL: Record<string, string> = { NOT_FULFILLED: 'Pending Fulfilment', PARTIALLY_FULFILLED: 'Partially Fulfilled', FULFILLED: 'Fully Fulfilled' };
const SAMPLING_LABEL: Record<string, string> = {
  NOT_REQUIRED: 'Not Required', NOT_STARTED: 'Pending', PENDING: 'Pending', SENT: 'Sent for Sampling', PASSED: 'Passed', FAILED: 'Failed',
};

function Field({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div>
      <p className="text-[11px] font-medium uppercase tracking-wide text-slate-400">{label}</p>
      <p className="text-sm font-medium text-slate-800">{value ?? '—'}</p>
    </div>
  );
}
function Section({ title, children, aside }: { title: string; children: React.ReactNode; aside?: React.ReactNode }) {
  return (
    <div className="rounded-lg border border-slate-100 p-3">
      <div className="mb-2 flex items-center justify-between gap-2">
        <p className="text-xs font-bold uppercase tracking-wide text-slate-500">{title}</p>
        {aside}
      </div>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">{children}</div>
    </div>
  );
}

/** Per-container status card (Contracts → Container Status). Same actions as Ready to Ship. */
export function ContainerWorkflowCard({ view, onChanged }: { view: ContainerWorkflowView; onChanged: (v: ContainerWorkflowView) => void }) {
  const [action, setAction] = useState<string | null>(null);
  const [showHistory, setShowHistory] = useState(false);
  const f = view.fulfilment;
  const s = view.sampling;
  const d = view.details;
  const pct = f.requiredKg > 0 ? Math.min(100, (f.fulfilledKg / f.requiredKg) * 100) : 0;

  return (
    <div className="ems-card p-4" id={`container-${view.containerId}`}>
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="text-base font-semibold text-slate-800">
            Container {view.containerIndex}
            {d.containerNo ? <span className="ml-2 font-mono text-sm text-slate-500">{d.containerNo}</span> : null}
          </h3>
          <p className="text-xs text-slate-500">
            {view.contract.product} · {view.contract.destinationCountry || view.contract.destinationPort || 'Destination not set'}
          </p>
        </div>
        <StageBadge stage={view.stage} label={view.stageLabel} />
      </div>

      <div className="space-y-3">
        <Section title="Contract & Packing">
          <Field label="Contract Number" value={view.contract.contractNumber} />
          <Field label="Party" value={view.contract.buyer} />
          <Field label="Product" value={view.contract.product} />
          <Field label="Destination" value={view.contract.destinationCountry} />
          <Field label="EU / Non-EU" value={view.contract.euClassification?.replace('_', '-')} />
          <Field label="Packaging" value={view.contract.packaging} />
          <Field label="Packing instructions" value={view.contract.packingInstructions} />
        </Section>

        <Section title="Fulfilment (allocation = packed & reserved)" aside={<span className="text-xs font-semibold text-slate-600">{FULFIL_LABEL[f.status]}</span>}>
          <div className="sm:col-span-2 lg:col-span-3">
            <div className="h-2 w-full overflow-hidden rounded-full bg-slate-100">
              <div className={`h-full ${f.status === 'FULFILLED' ? 'bg-emerald-500' : 'bg-amber-400'}`} style={{ width: `${pct}%` }} />
            </div>
          </div>
          <Field label="Required" value={`${formatNumber(f.requiredKg, 0)} KG`} />
          <Field label="Allocated & packed" value={`${formatNumber(f.fulfilledKg, 0)} KG`} />
          <Field label="Remaining" value={`${formatNumber(f.remainingKg, 0)} KG`} />
          <Field label="Production unit" value={view.productionUnit} />
          <Field label="Fulfilment date" value={f.fullFulfilmentDate ? formatDate(f.fullFulfilmentDate) : '—'} />
          <Field
            label="Production lots"
            value={f.lots.length ? f.lots.map((l) => `${l.productionNumber || ''} ${l.lotNumber || ''} (${formatNumber(l.quantityKg, 0)} KG${l.status !== 'ACTIVE' ? `, ${l.status.toLowerCase()}` : ''})`.trim()).join(', ') : '—'}
          />
        </Section>

        {s.required ? (
          <Section title="Sampling (EU / Russia)" aside={<span className="text-xs font-semibold text-violet-700">{SAMPLING_LABEL[s.status] || s.status}</span>}>
            <Field label="Sent for sampling" value={s.sentAt ? new Date(s.sentAt).toLocaleString() : '—'} />
            <Field label="Result" value={s.resultStatus} />
            <Field label="Result date" value={s.resultDate ? formatDate(s.resultDate) : '—'} />
          </Section>
        ) : (
          <div className="rounded-lg border border-slate-100 px-3 py-2 text-xs font-medium text-slate-500">
            Sampling: <span className="text-slate-700">Not Required</span> {s.reason === 'UNKNOWN_DESTINATION' ? '(destination not set on the contract)' : '(destination is not EU or Russia)'}
          </div>
        )}

        <Section title="Container, Loading & Dispatch" aside={<span className={`text-xs font-semibold ${d.status === 'COMPLETED' ? 'text-emerald-700' : 'text-amber-700'}`}>Details {d.status === 'COMPLETED' ? 'Complete' : 'Pending'}</span>}>
          <Field label="Container Number" value={d.containerNo} />
          <Field label="Factory Seal" value={d.factorySealNo} />
          <Field label="Shipping Line" value={d.shippingLineName} />
          <Field label="Shipping Line Seal" value={d.shippingLineSealNo} />
          <Field label="Loading date" value={d.loadingDate ? formatDate(d.loadingDate) : '—'} />
          <Field label="Dispatched" value={view.dispatch.dispatchedAt ? `${formatDate(view.dispatch.dispatchedAt)}${view.dispatch.dispatchedBy ? ` · ${view.dispatch.dispatchedBy}` : ''}` : '—'} />
          <Field label="Days since fulfilment" value={view.aging.daysSinceFullFulfilment ?? '—'} />
        </Section>

        <div className="rounded-lg border border-slate-100 p-3">
          <p className="mb-2 text-xs font-bold uppercase tracking-wide text-slate-500">Actions</p>
          {view.availableActions.length === 0 ? (
            <p className="text-sm text-slate-500">
              {f.status !== 'FULFILLED' ? 'Waiting for fulfilment from Production → Fulfilment. Fully fulfilled containers appear in Ready to Ship automatically.' : 'No action available for your role at this stage.'}
            </p>
          ) : (
            <div className="flex flex-wrap gap-2">
              {view.availableActions.map((a) => (
                <button key={a} type="button" className={PRIMARY_ACTIONS.has(a) ? 'ems-btn-primary text-xs' : 'ems-btn-secondary text-xs'} onClick={() => setAction(a)}>
                  {ACTION_LABEL[a] || a}
                </button>
              ))}
            </div>
          )}
        </div>

        {!!view.history?.length && (
          <div>
            <button type="button" className="text-xs font-medium text-blue-600 hover:underline" onClick={() => setShowHistory((x) => !x)}>
              {showHistory ? 'Hide' : 'Show'} status history ({view.history.length})
            </button>
            {showHistory && (
              <ul className="mt-2 space-y-1.5 text-sm text-slate-700">
                {view.history.map((h, i) => (
                  <li key={i} className="rounded-lg bg-slate-50 px-2 py-1.5">
                    <span className="font-medium">{h.fromLabel || '—'} → {h.toLabel}</span>
                    <span className="text-slate-500"> · {new Date(h.createdAt).toLocaleString()} · {h.changedBy}</span>
                    {h.remarks ? <span className="block text-xs text-slate-500">{h.remarks}</span> : null}
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}
      </div>

      {action && (
        <ContainerActionModal
          view={view}
          action={action}
          onClose={() => setAction(null)}
          onDone={(v) => {
            setAction(null);
            onChanged(v);
          }}
        />
      )}
    </div>
  );
}
