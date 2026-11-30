'use client';

import { useState } from 'react';
import Link from 'next/link';
import { api, type ContainerDashboard, type DashboardBucket, type DashboardContainerItem } from '@/lib/api';
import { useCachedQuery } from '@/lib/use-cached-query';
import { formatNumber } from '@/lib/utils';
import { StageBadge } from './stage-badge';

type Tile = { key: string; label: string; bucket: DashboardBucket; tone: string; stage?: string };

function Detail({ c }: { c: DashboardContainerItem }) {
  return (
    <li className="border-b border-slate-100 py-1.5 text-left last:border-0">
      <p className="text-xs font-semibold text-slate-800">
        {c.contractNumber} · C{c.containerIndex}
        {c.containerNo ? <span className="ml-1 font-mono font-normal text-slate-500">{c.containerNo}</span> : null}
      </p>
      <p className="text-[11px] text-slate-600">
        {c.buyer || '—'} · {c.product || '—'}
      </p>
      <p className="text-[11px] text-slate-500">
        {formatNumber(c.fulfilledKg, 0)} / {formatNumber(c.requiredKg, 0)} KG · {c.productionUnit || 'unit n/a'} · {c.stageLabel}
        {c.samplingStatus && c.samplingStatus !== 'NOT_REQUIRED' ? ` · sampling ${c.samplingStatus.toLowerCase()}` : ''}
      </p>
    </li>
  );
}

/**
 * Container Status Overview (change request 29.11.26 §9). Every container is counted once.
 * Hover (desktop) or tap (touch) shows the containers; clicking the label opens the filtered list.
 */
export function ContainerKpiPanel({ showAging = true }: { showAging?: boolean }) {
  const { data, error, refresh } = useCachedQuery<ContainerDashboard>('containers:dashboard', () => api.containerDashboard(), { ttl: 30_000 });
  const [hover, setHover] = useState<string | null>(null);
  const [pinned, setPinned] = useState<string | null>(null);
  if (!data) {
    return (
      <div className="ems-card p-4 text-sm text-slate-500">
        {error ? (
          <>
            Could not load container status.{' '}
            <button type="button" className="font-semibold text-blue-600 hover:underline" onClick={() => refresh()}>Retry</button>
          </>
        ) : (
          'Loading container status…'
        )}
      </div>
    );
  }
  const c = data.containers;
  const tiles: Tile[] = [
    { key: 'pf', label: 'Pending Fulfilment', bucket: c.pendingFulfilment, tone: 'border-slate-200 bg-slate-50 text-slate-800' },
    { key: 'pa', label: 'Partially Fulfilled', bucket: c.partiallyFulfilled, tone: 'border-amber-200 bg-amber-50 text-amber-900' },
    { key: 'sp', label: 'Sampling Pending', bucket: c.samplingPending, tone: 'border-violet-200 bg-violet-50 text-violet-900', stage: 'READY_FOR_SAMPLING' },
    { key: 'ss', label: 'Sent for Sampling', bucket: c.sentForSampling, tone: 'border-violet-200 bg-violet-50 text-violet-900', stage: 'SAMPLE_SENT' },
    { key: 'sf', label: 'Sampling Failed – Action Pending', bucket: c.samplingFailed, tone: 'border-rose-200 bg-rose-50 text-rose-900', stage: 'SAMPLING_FAILED' },
    { key: 'ac', label: 'Ready to Ship – Awaiting Container', bucket: c.awaitingContainer, tone: 'border-emerald-200 bg-emerald-50 text-emerald-900', stage: 'AWAITING_CONTAINER' },
    { key: 'cl', label: 'Container Loading', bucket: c.containerLoading, tone: 'border-sky-200 bg-sky-50 text-sky-900', stage: 'CONTAINER_LOADING' },
    { key: 'di', label: 'Dispatched', bucket: c.dispatched, tone: 'border-slate-700 bg-slate-800 text-white' },
    { key: 'rp', label: 'Reached Port', bucket: c.reachedPort, tone: 'border-slate-600 bg-slate-700 text-white' },
    { key: 'sh', label: 'Shipped', bucket: c.shipped, tone: 'border-slate-500 bg-slate-600 text-white' },
  ];
  const active = tiles.find((t) => t.key === pinned);

  return (
    <div className="space-y-4">
      <div className="ems-card p-4">
        <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2">
          <h3 className="font-semibold text-slate-800">Container Status Overview</h3>
          <Link href="/ready-to-ship" className="text-xs font-semibold text-blue-600 hover:underline">
            Ready to Ship: {c.readyToShip.count} active →
          </Link>
        </div>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
          {tiles.map((t) => (
            <div key={t.key} className="relative" onMouseEnter={() => setHover(t.key)} onMouseLeave={() => setHover(null)}>
              <button
                type="button"
                onClick={() => setPinned((p) => (p === t.key ? null : t.key))}
                className={`w-full rounded-xl border p-3 text-left transition hover:shadow-sm ${pinned === t.key ? 'ring-2 ring-blue-400' : ''} ${t.tone}`}
              >
                <p className="text-[11px] font-semibold uppercase tracking-wide opacity-80">{t.label}</p>
                <p className="mt-1 text-2xl font-bold tabular-nums">{t.bucket.count}</p>
              </button>
              {hover === t.key && t.bucket.count > 0 && pinned !== t.key && (
                <div className="absolute left-0 top-full z-30 mt-1 hidden max-h-72 w-72 overflow-y-auto rounded-lg border border-slate-200 bg-white p-2 shadow-xl md:block">
                  <ul>{t.bucket.containers.slice(0, 8).map((x) => <Detail key={x.containerId} c={x} />)}</ul>
                  {t.bucket.count > 8 && <p className="pt-1 text-[11px] text-slate-400">+{t.bucket.count - 8} more — click to open the list</p>}
                </div>
              )}
            </div>
          ))}
        </div>
        {c.onHold.count > 0 && <p className="mt-2 text-xs font-medium text-rose-700">{c.onHold.count} container(s) on hold</p>}

        {active && (
          <div className="mt-3 rounded-xl border border-slate-200 bg-white p-3">
            <div className="mb-2 flex items-center justify-between">
              <p className="text-sm font-semibold text-slate-700">{active.label} ({active.bucket.count})</p>
              <div className="flex gap-3 text-xs">
                {active.stage && (
                  <Link href={`/ready-to-ship?stage=${active.stage}`} className="font-semibold text-blue-600 hover:underline">
                    Open in Ready to Ship
                  </Link>
                )}
                <button type="button" className="text-slate-500 hover:underline" onClick={() => setPinned(null)}>Close</button>
              </div>
            </div>
            {active.bucket.containers.length === 0 ? (
              <p className="text-sm text-slate-500">No containers.</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b text-left text-xs text-slate-500">
                      <th className="py-1.5">Contract / Container</th><th>Party</th><th>Product</th><th>Fulfilled</th><th>Unit</th><th>Status</th>
                    </tr>
                  </thead>
                  <tbody>
                    {active.bucket.containers.map((x) => (
                      <tr key={x.containerId} className="border-b border-slate-50">
                        <td className="py-1.5">
                          <Link href={`/contracts/${x.contractId}/containers#container-${x.containerId}`} className="font-medium text-blue-600 hover:underline">
                            {x.contractNumber} · C{x.containerIndex}
                          </Link>
                          {x.containerNo ? <span className="block font-mono text-xs text-slate-400">{x.containerNo}</span> : null}
                        </td>
                        <td>{x.buyer || '—'}</td>
                        <td>{x.product || '—'}</td>
                        <td className="tabular-nums">{formatNumber(x.fulfilledKg, 0)} / {formatNumber(x.requiredKg, 0)} KG</td>
                        <td>{x.productionUnit || '—'}</td>
                        <td><StageBadge stage={x.stage} label={x.stageLabel} /></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}
      </div>

      <div className="ems-card p-4">
        <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2">
          <h3 className="font-semibold text-slate-800">Sampling — EU / Russia only</h3>
          <p className="text-xs text-slate-400">{data.sampling.applicableContainers} fulfilled container(s) require sampling · {data.sampling.notRequiredContainers} do not</p>
        </div>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          {([['Pending', data.sampling.pending, 'bg-violet-50 text-violet-900'], ['Sent', data.sampling.sent, 'bg-violet-50 text-violet-900'], ['Passed', data.sampling.passed, 'bg-emerald-50 text-emerald-900'], ['Failed', data.sampling.failed, 'bg-rose-50 text-rose-900']] as [string, DashboardBucket, string][]).map(([label, b, tone]) => (
            <div key={label} className={`rounded-xl p-3 ${tone}`}>
              <p className="text-[11px] font-semibold uppercase tracking-wide opacity-80">{label}</p>
              <p className="mt-1 text-2xl font-bold tabular-nums">{b.count}</p>
            </div>
          ))}
        </div>
      </div>

      {showAging && (
        <div className="ems-card p-4">
          <h3 className="mb-1 font-semibold text-slate-800">Container Aging (not yet dispatched)</h3>
          <p className="mb-3 text-xs text-slate-400">Calculated from stored allocation, fulfilment and status-change timestamps.</p>
          {data.aging.length === 0 ? (
            <p className="text-sm text-slate-500">No containers with material assigned are waiting for dispatch.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b text-left text-xs text-slate-500">
                    <th className="py-1.5">Contract / Container</th><th>Stage</th><th>Since First Allocation</th><th>Since Full Fulfilment</th><th>Waiting for Sampling</th><th>Awaiting Result</th><th>Awaiting Container</th>
                  </tr>
                </thead>
                <tbody>
                  {data.aging.map((a) => (
                    <tr key={a.containerId} className="border-b border-slate-50">
                      <td className="py-1.5">
                        <Link href={`/contracts/${a.contractId}/containers#container-${a.containerId}`} className="font-medium text-blue-600 hover:underline">{a.contractNumber} · C{a.containerIndex}</Link>
                      </td>
                      <td><StageBadge stage={a.stage} label={a.stageLabel} /></td>
                      {[a.daysSinceFirstAllocation, a.daysSinceFullFulfilment, a.daysWaitingForSampling, a.daysAwaitingResult, a.daysAwaitingContainer].map((d, i) => (
                        <td key={i} className="tabular-nums">{d == null ? '—' : `${d} day${d === 1 ? '' : 's'}`}</td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
