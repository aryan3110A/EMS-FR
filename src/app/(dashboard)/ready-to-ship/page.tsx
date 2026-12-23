'use client';

import { Suspense, useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { RefreshCw } from 'lucide-react';
import { AppShell } from '@/components/layout/sidebar';
import { EmsSelect } from '@/components/ui/ems-select';
import { StageBadge } from '@/components/containers/stage-badge';
import { ContainerActionModal, ACTION_LABEL } from '@/components/containers/container-action-modal';
import { api, type ReadyToShipRow } from '@/lib/api';
import { formatDate, formatNumber } from '@/lib/utils';

const STAGES = [
  ['READY_FOR_SAMPLING', 'Ready to Ship – Sampling Pending'],
  ['SAMPLE_SENT', 'Sent for Sampling'],
  ['SAMPLING_FAILED', 'Sampling Failed – Action Pending'],
  ['AWAITING_CONTAINER', 'Ready to Ship – Awaiting Container'],
  ['CONTAINER_LOADING', 'Container Loading'],
];
const SAMPLING = [['NOT_REQUIRED', 'Not Required'], ['PENDING', 'Pending'], ['SENT', 'Sent for Sampling'], ['PASSED', 'Passed'], ['FAILED', 'Failed']];

function ReadyToShip() {
  const router = useRouter();
  const sp = useSearchParams();
  const [rows, setRows] = useState<ReadyToShipRow[] | null>(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const [units, setUnits] = useState<{ id: string; name: string }[]>([]);
  const [modal, setModal] = useState<{ view: ReadyToShipRow; action: string } | null>(null);
  const [f, setF] = useState<Record<string, string>>({
    q: sp.get('q') || '', stage: sp.get('stage') || '', samplingStatus: '', eu: '', plantId: '', contractNumber: '', party: '', product: '', destination: '', fulfilledFrom: '', fulfilledTo: '',
  });
  const [showFilters, setShowFilters] = useState(!!sp.get('stage'));

  const load = useCallback(async (params: Record<string, string>) => {
    setLoading(true);
    setError('');
    try {
      setRows(await api.readyToShip(params));
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not load Ready to Ship');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    const t = setTimeout(() => void load(f), 250); // debounce typing
    return () => clearTimeout(t);
  }, [f, load]);
  useEffect(() => {
    api.production.locations().then((l) => setUnits(l || [])).catch(() => setUnits([]));
  }, []);

  const set = (k: string) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => setF((x) => ({ ...x, [k]: e.target.value }));
  const pickF = (k: string) => (v: string) => setF((x) => ({ ...x, [k]: v }));
  const counts = useMemo(() => Object.fromEntries(STAGES.map(([k]) => [k, (rows || []).filter((r) => r.stage === k).length])), [rows]);

  return (
    <AppShell title="Ready to Ship" subtitle="Fully fulfilled containers: packed, reserved and waiting for sampling or the physical container">
      <div className="my-3 flex flex-wrap items-center gap-2">
        <input className="ems-input w-full max-w-sm" placeholder="Search contract, party, container ref or container number" value={f.q} onChange={set('q')} />
        <button type="button" className="ems-btn-secondary text-xs" onClick={() => setShowFilters((x) => !x)}>{showFilters ? 'Hide filters' : 'More filters'}</button>
        <button type="button" className="ems-btn-secondary inline-flex items-center gap-1 text-xs" onClick={() => load(f)} disabled={loading}>
          <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} /> Refresh
        </button>
        <span className="text-xs text-slate-500">{rows ? `${rows.length} container(s)` : ''}</span>
      </div>

      <div className="mb-3 flex flex-wrap gap-2">
        <button type="button" onClick={() => setF((x) => ({ ...x, stage: '' }))} className={`rounded-full border px-3 py-1 text-xs font-medium ${!f.stage ? 'border-blue-500 bg-blue-50 text-blue-800' : 'border-slate-200 text-slate-600'}`}>All</button>
        {STAGES.map(([k, label]) => (
          <button key={k} type="button" onClick={() => setF((x) => ({ ...x, stage: x.stage === k ? '' : k }))} className={`rounded-full border px-3 py-1 text-xs font-medium ${f.stage === k ? 'border-blue-500 bg-blue-50 text-blue-800' : 'border-slate-200 text-slate-600'}`}>
            {label}{!f.stage && rows ? ` (${counts[k]})` : ''}
          </button>
        ))}
      </div>

      {showFilters && (
        <div className="ems-card mb-3 grid gap-2 p-3 sm:grid-cols-2 lg:grid-cols-4">
          <input className="ems-input" placeholder="Contract number" value={f.contractNumber} onChange={set('contractNumber')} />
          <input className="ems-input" placeholder="Party name" value={f.party} onChange={set('party')} />
          <input className="ems-input" placeholder="Product" value={f.product} onChange={set('product')} />
          <input className="ems-input" placeholder="Destination country" value={f.destination} onChange={set('destination')} />
          <EmsSelect className="min-w-[190px]" value={f.plantId} onChange={pickF('plantId')} placeholder="All production units" options={[{ value: '', label: 'All production units' }, ...units.map((u) => ({ value: u.id, label: u.name }))]} />
          <EmsSelect className="min-w-[150px]" value={f.eu} onChange={pickF('eu')} placeholder="EU / Non-EU" options={[{ value: '', label: 'EU / Non-EU' }, { value: 'EU', label: 'EU' }, { value: 'NON_EU', label: 'Non-EU' }]} />
          <EmsSelect className="min-w-[190px]" value={f.samplingStatus} onChange={pickF('samplingStatus')} placeholder="Any sampling status" options={[{ value: '', label: 'Any sampling status' }, ...SAMPLING.map(([k, l]) => ({ value: k, label: l }))]} />
          <EmsSelect className="min-w-[190px]" value={f.stage} onChange={pickF('stage')} placeholder="Any current status" options={[{ value: '', label: 'Any current status' }, ...STAGES.map(([k, l]) => ({ value: k, label: l }))]} />
          <div className="flex items-center gap-1 text-xs text-slate-500"><span>Fulfilled</span><input className="ems-input" type="date" value={f.fulfilledFrom} onChange={set('fulfilledFrom')} /><span>to</span><input className="ems-input" type="date" value={f.fulfilledTo} onChange={set('fulfilledTo')} /></div>
          <button type="button" className="text-xs text-slate-500 hover:underline" onClick={() => setF({ q: '', stage: '', samplingStatus: '', eu: '', plantId: '', contractNumber: '', party: '', product: '', destination: '', fulfilledFrom: '', fulfilledTo: '' })}>Clear filters</button>
        </div>
      )}

      {error && (
        <div className="mb-3 rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700">
          {error}{' '}
          <button type="button" className="font-semibold underline" onClick={() => load(f)}>Retry</button>
        </div>
      )}
      {!rows && !error && <p className="py-8 text-center text-sm text-slate-500">Loading…</p>}
      {rows && rows.length === 0 && !error && (
        <div className="ems-card p-6 text-center text-sm text-slate-500">
          No containers are ready to ship{Object.values(f).some(Boolean) ? ' for these filters' : ' yet'}. A container appears here automatically once its full quantity is allocated in Production → Fulfilment.
        </div>
      )}

      {!!rows?.length && (
        <div className="ems-card overflow-x-auto p-0">
          <table className="w-full min-w-[1100px] text-sm">
            <thead>
              <tr className="border-b bg-slate-50 text-left text-xs text-slate-500">
                <th className="px-3 py-2">Contract / Container</th><th>Party</th><th>Product</th><th>Qty (req / packed)</th><th>Packaging</th>
                <th>Unit</th><th>Destination</th><th>Sampling</th><th>Fulfilled</th><th>Status</th><th>Pending details</th><th>Next action</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.containerId} className="border-b border-slate-100 align-top hover:bg-slate-50">
                  <td className="px-3 py-2">
                    <Link href={`/contracts/${r.contract.id}/containers#container-${r.containerId}`} className="font-semibold text-blue-600 hover:underline">{r.contract.contractNumber}</Link>
                    <p className="text-xs text-slate-600">Container {r.containerIndex}</p>
                    <p className="font-mono text-xs text-slate-400">{r.details.containerNo || 'no container no. yet'}</p>
                  </td>
                  <td>{r.contract.buyer || '—'}</td>
                  <td className="max-w-[160px]">{r.contract.product}</td>
                  <td className="tabular-nums">{formatNumber(r.fulfilment.requiredKg, 0)} / {formatNumber(r.fulfilment.fulfilledKg, 0)} KG</td>
                  <td className="max-w-[160px] text-xs">{r.contract.packaging || '—'}</td>
                  <td>{r.productionUnit || '—'}</td>
                  <td>{r.contract.destinationCountry || '—'}<span className="block text-xs text-slate-500">{r.contract.euClassification?.replace('_', '-') || ''}</span></td>
                  <td className="text-xs">{r.sampling.required ? ({ NOT_STARTED: 'Pending', PENDING: 'Pending', SENT: 'Sent for Sampling', PASSED: 'Passed', FAILED: 'Failed' } as Record<string, string>)[r.sampling.status] : 'Not Required'}</td>
                  <td>{r.fulfilment.fullFulfilmentDate ? formatDate(r.fulfilment.fullFulfilmentDate) : '—'}</td>
                  <td><StageBadge stage={r.stage} label={r.stageLabel} /></td>
                  <td className="max-w-[150px] text-xs text-amber-700">{r.pendingDetails.length && ['AWAITING_CONTAINER', 'CONTAINER_LOADING'].includes(r.stage) ? r.pendingDetails.join(', ') : '—'}</td>
                  <td>
                    {r.nextAction ? (
                      <button type="button" className="ems-btn-primary whitespace-nowrap text-xs" onClick={() => setModal({ view: r, action: r.nextAction! })}>{r.nextActionLabel}</button>
                    ) : (
                      <span className="text-xs text-slate-400">—</span>
                    )}
                    {r.availableActions.includes('CONFIRM_DISPATCH') && r.nextAction !== 'CONFIRM_DISPATCH' && (
                      <button type="button" className="mt-1 block text-xs font-semibold text-emerald-700 hover:underline" onClick={() => setModal({ view: r, action: 'CONFIRM_DISPATCH' })}>
                        {ACTION_LABEL.CONFIRM_DISPATCH}
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {modal && (
        <ContainerActionModal
          view={modal.view}
          action={modal.action}
          onClose={() => setModal(null)}
          onDone={() => {
            setModal(null);
            void load(f);
            router.refresh();
          }}
        />
      )}
    </AppShell>
  );
}

export default function ReadyToShipPage() {
  return (
    <Suspense fallback={null}>
      <ReadyToShip />
    </Suspense>
  );
}
