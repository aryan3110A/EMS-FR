'use client';

import Link from 'next/link';
import { ProductionShell, PRODUCTION_CACHE_TTL } from '@/components/production/production-shell';
import { api } from '@/lib/api';
import { useCachedQuery } from '@/lib/use-cached-query';
import { formatDate, formatNumber } from '@/lib/utils';

/** Sampling is 3 stages (29.11.26 §6). Actions are performed in Ready to Ship. */
const STATUS: Record<string, string> = {
  NOT_READY: 'Sampling Pending',
  READY_FOR_SAMPLING: 'Sampling Pending',
  SAMPLE_COLLECTED: 'Sent for Sampling',
  TESTING_IN_PROGRESS: 'Sent for Sampling',
  RESULT_RECEIVED: 'Passed',
  PASSED: 'Passed',
  RESULT_FAILED: 'Failed — action pending',
  FAILED: 'Failed — moved to Rejected Sampling Inventory',
  REPROCESSING_REQUIRED: 'On Hold — reprocessing required',
  RESAMPLING_REQUIRED: 'On Hold — resampling required',
};

export default function SamplingPage() {
  const { data: samples, error: samplesError, refresh: refreshSamples } = useCachedQuery('production:samples', () => api.production.samples(), {
    ttl: PRODUCTION_CACHE_TTL,
  });
  const { data: rejected } = useCachedQuery('production:rejected-lots', () => api.production.rejectedLots(), {
    ttl: PRODUCTION_CACHE_TTL,
  });

  return (
    <ProductionShell title="Sampling / QC" subtitle="Sampling applies only to containers shipped to the EU or Russia">
      <div className="ems-card mb-4 p-4">
        <h3 className="mb-1 font-semibold">Sample records</h3>
        <p className="mb-3 text-xs text-slate-500">
          A sample record is created automatically when an EU / Russia container is fully fulfilled. Stages: Sampling Pending → Sent for Sampling → Passed / Failed.
          Use <Link href="/ready-to-ship?stage=READY_FOR_SAMPLING" className="text-blue-600 hover:underline">Ready to Ship</Link> to mark samples sent, record results or move failed material to Rejected Sampling Inventory.
        </p>
        {samplesError && (
          <p className="mb-2 text-sm text-red-600">
            Could not load sample records.{' '}
            <button type="button" className="underline" onClick={() => void refreshSamples()}>Retry</button>
          </p>
        )}
        <div className="overflow-x-auto">
          <table className="ems-table w-full text-sm">
            <thead>
              <tr><th>Contract</th><th>Container</th><th>Product</th><th>Status</th><th>Sent</th><th>Result</th></tr>
            </thead>
            <tbody>
              {(samples || []).map((s: any) => (
                <tr key={s.id}>
                  <td>{s.contract?.contractNumber || s.contractId}</td>
                  <td>
                    <Link href={`/contracts/${s.contractId}/containers#container-${s.containerId}`} className="text-blue-600 hover:underline">
                      Container {s.container?.containerIndex ?? '—'}
                    </Link>
                  </td>
                  <td>{s.product?.name || s.productId}</td>
                  <td>{STATUS[s.status] || s.status}</td>
                  <td>{s.collectionDate ? new Date(s.collectionDate).toLocaleString() : '—'}</td>
                  <td>{s.result ? `${s.result}${s.resultDate ? ` · ${formatDate(s.resultDate)}` : ''}` : '—'}</td>
                </tr>
              ))}
              {!samples?.length && (
                <tr><td colSpan={6} className="text-slate-400">No sample records yet.</td></tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      <div className="ems-card p-4">
        <h3 className="mb-1 font-semibold">Rejected Sampling Material</h3>
        <p className="mb-3 text-xs text-slate-500">Failed-sample material is removed from allocation. Lot and run references are kept for reprocessing or disposal.</p>
        <div className="overflow-x-auto">
          <table className="ems-table w-full text-sm">
            <thead>
              <tr><th>Lot</th><th>Product</th><th>Qty KG</th><th>Source lots / runs</th><th>Location</th><th>Status</th></tr>
            </thead>
            <tbody>
              {(rejected || []).map((r: any) => (
                <tr key={r.id}>
                  <td>{r.lotNumber || r.id.slice(0, 8)}</td>
                  <td>{r.product?.name}</td>
                  <td>{formatNumber(r.availableKg ?? r.quantityKg ?? 0, 0)}</td>
                  <td className="text-xs">
                    {typeof r.sourceLots === 'string' && r.sourceLots ? r.sourceLots : '—'}
                  </td>
                  <td>{r.plant?.name || r.location?.name}</td>
                  <td>{(r.status || 'AVAILABLE').replace(/_/g, ' ')}</td>
                </tr>
              ))}
              {!rejected?.length && (
                <tr><td colSpan={6} className="text-slate-400">No rejected sampling material</td></tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </ProductionShell>
  );
}
