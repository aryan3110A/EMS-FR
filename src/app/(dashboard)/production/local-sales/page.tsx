'use client';

import { useMemo, useState } from 'react';
import { ProductionShell, PRODUCTION_CACHE_TTL } from '@/components/production/production-shell';
import { EmsSelect } from '@/components/ui/ems-select';
import { api } from '@/lib/api';
import type { LocalSale, LocalSaleAvailable, LocalSaleHistory, LocalSaleProcessedRow, LocalSaleRawRow, Product } from '@/lib/api';
import { showError, showSuccess } from '@/lib/toast';
import { invalidateQueryCache, useCachedQuery } from '@/lib/use-cached-query';
import { cn, formatDate, formatNumber } from '@/lib/utils';
import { canSellLocally, useCurrentUser } from '@/lib/current-user';

type Tab = 'new' | 'available' | 'history';

type RawRow = LocalSaleRawRow;
type ProcessedRow = LocalSaleProcessedRow;

const newKey = () =>
  typeof crypto !== 'undefined' && 'randomUUID' in crypto
    ? crypto.randomUUID()
    : `${Date.now()}-${Math.random().toString(36).slice(2)}`;

const emptyForm = {
  locationId: '',
  stockCategory: 'RAW_MATERIAL',
  productId: '',
  lotId: '',
  quantity: '',
  unit: 'KG',
  numberOfBags: '',
  partyName: '',
  remarks: '',
};

export default function LocalSalesPage() {
  const user = useCurrentUser();
  const allowed = canSellLocally(user);
  const [tab, setTab] = useState<Tab>('new');
  const [form, setForm] = useState(emptyForm);
  const [saving, setSaving] = useState(false);
  // One key per sale attempt: a retried / double-clicked submit returns the same sale.
  const [idemKey, setIdemKey] = useState(newKey);
  const [lastSale, setLastSale] = useState<LocalSale | null>(null);
  const [filters, setFilters] = useState({ from: '', to: '', productId: '', locationId: '', party: '', search: '' });

  const { data: available, refresh: refreshAvailable } = useCachedQuery<LocalSaleAvailable>(
    'production:local-sales:available',
    () => api.production.localSales.available(),
    { ttl: PRODUCTION_CACHE_TTL, enabled: allowed },
  );

  const historyParams = useMemo(
    () => ({
      from: filters.from ? new Date(`${filters.from}T00:00:00`).toISOString() : '',
      to: filters.to ? new Date(`${filters.to}T23:59:59.999`).toISOString() : '',
      productId: filters.productId,
      locationId: filters.locationId,
      party: filters.party.trim(),
      search: filters.search.trim(),
    }),
    [filters],
  );
  const historyKey = `production:local-sales:history:${JSON.stringify(historyParams)}`;
  const { data: history, refresh: refreshHistory } = useCachedQuery<LocalSaleHistory>(
    historyKey,
    () => api.production.localSales.list(historyParams),
    { ttl: PRODUCTION_CACHE_TTL, enabled: allowed && tab === 'history' },
  );

  const { data: products } = useCachedQuery<Product[]>('masters:products', () => api.masters.products(), {
    ttl: PRODUCTION_CACHE_TTL,
    enabled: allowed,
  });

  const locations = useMemo(() => available?.locations || [], [available]);
  // A single sellable location (Bhramanwada operator) is fixed.
  const locationId = locations.length === 1 ? locations[0].id : form.locationId;

  const raw = form.stockCategory === 'RAW_MATERIAL';
  const rawRows = (available?.raw || []).filter((r) => r.locationId === locationId);
  const procRows = (available?.processed || []).filter((r) => r.locationId === locationId);

  const productOptions = useMemo(() => {
    const seen = new Map<string, string>();
    for (const r of raw ? rawRows : procRows) {
      if (!seen.has(r.productId)) seen.set(r.productId, `${r.productCode} — ${r.productName}`);
    }
    return [...seen].map(([value, label]) => ({ value, label }));
  }, [raw, rawRows, procRows]);

  const lotOptions = raw
    ? (rawRows.find((r) => r.productId === form.productId)?.lots || []).map((l) => ({
        value: l.inwardId,
        label: `${l.lotReference} · ${formatDate(l.inwardDate)} · ${formatNumber(l.remainingKg, 3)} kg left`,
        availableKg: l.remainingKg,
        ref: l.lotReference,
      }))
    : procRows
        .filter((r) => r.productId === form.productId)
        .map((l) => ({
          value: l.processedLotId,
          label: `${l.lotReference} · ${formatNumber(l.availableKg, 3)} kg available`,
          availableKg: l.availableKg,
          ref: l.lotReference,
        }));
  const selectedLot = lotOptions.find((l) => l.value === form.lotId);
  const qtyKg = Number(form.quantity || 0) * (form.unit === 'MT' ? 1000 : 1);
  const locationName = locations.find((l) => l.id === locationId)?.name;
  const productLabel = productOptions.find((p) => p.value === form.productId)?.label;

  function update(patch: Partial<typeof emptyForm>) {
    setForm((f) => {
      const next = { ...f, ...patch };
      if ('locationId' in patch || 'stockCategory' in patch) {
        next.productId = '';
        next.lotId = '';
      }
      if ('productId' in patch) next.lotId = '';
      return next;
    });
  }

  function startSale(row: RawRow | ProcessedRow, lotId?: string) {
    setForm({
      ...emptyForm,
      locationId: row.locationId,
      stockCategory: row.stockCategory,
      productId: row.productId,
      lotId: row.stockCategory === 'PROCESSED_AVAILABLE' ? row.processedLotId : lotId || '',
    });
    setIdemKey(newKey());
    setLastSale(null);
    setTab('new');
  }

  const missing = [
    !locationId && 'location',
    !form.productId && 'product',
    !form.lotId && 'lot',
    !(qtyKg > 0) && 'quantity',
    !(Number(form.numberOfBags) > 0 && Number.isInteger(Number(form.numberOfBags))) && 'bags',
    !form.partyName.trim() && 'party',
  ].filter(Boolean) as string[];
  const overLot = !!selectedLot && qtyKg > selectedLot.availableKg + 0.001;

  async function confirmSale() {
    if (saving) return;
    if (missing.length) {
      showError(`Please fill: ${missing.join(', ')}`);
      return;
    }
    if (overLot) {
      showError(`Only ${formatNumber(selectedLot!.availableKg, 3)} kg is available in this lot`);
      return;
    }
    const summary = `Confirm local sale?\n\n${productLabel}\nLot ${selectedLot?.ref} at ${locationName}\n${formatNumber(qtyKg, 3)} kg · ${form.numberOfBags} bags\nParty: ${form.partyName.trim()}\n\nStock will be deducted immediately.`;
    if (!window.confirm(summary)) return;
    setSaving(true);
    try {
      const sale = await api.production.localSales.create({
        productId: form.productId,
        locationId,
        stockCategory: form.stockCategory,
        ...(raw ? { inwardId: form.lotId } : { processedLotId: form.lotId }),
        quantity: Number(form.quantity),
        unit: form.unit,
        numberOfBags: Number(form.numberOfBags),
        partyName: form.partyName.trim(),
        ...(form.remarks.trim() ? { remarks: form.remarks.trim() } : {}),
        idempotencyKey: idemKey,
      });
      showSuccess(`Local sale ${sale.saleNumber} confirmed`);
      setLastSale(sale);
      setForm(emptyForm);
      setIdemKey(newKey());
      invalidateQueryCache('production:');
      await refreshAvailable();
    } catch (e: unknown) {
      // Keep the same key: retrying this exact sale cannot create a duplicate.
      showError(e instanceof Error ? e.message : 'Local sale failed');
    } finally {
      setSaving(false);
    }
  }

  if (user.role && !allowed) {
    return (
      <ProductionShell title="Local Sales" subtitle="Sell stock locally without a contract">
        <div className="ems-card p-6 text-sm text-slate-600">
          Local Sales is available only to the Owner and the Bhramanwada operator.
        </div>
      </ProductionShell>
    );
  }

  return (
    <ProductionShell title="Local Sales" subtitle="Sell stock locally without a contract">
      <div className="mb-4 flex flex-wrap gap-1">
        {(
          [
            ['new', 'New Local Sale'],
            ['available', 'Available Inventory'],
            ['history', 'Local Sales History'],
          ] as [Tab, string][]
        ).map(([key, label]) => (
          <button
            key={key}
            type="button"
            onClick={() => setTab(key)}
            className={cn(
              'rounded-lg px-3 py-1.5 text-sm font-medium transition',
              tab === key ? 'bg-slate-800 text-white' : 'bg-slate-100 text-slate-600 hover:bg-slate-200',
            )}
          >
            {label}
          </button>
        ))}
      </div>

      {tab === 'new' && (
        <div className="grid gap-4 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
          <div className="ems-card space-y-3 p-5">
            <h3 className="text-base font-semibold">New Local Sale</h3>
            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-500">Location *</label>
                {locations.length === 1 ? (
                  <div className="ems-input w-full bg-slate-50">{locations[0].name}</div>
                ) : (
                  <EmsSelect
                    value={form.locationId}
                    onChange={(v) => update({ locationId: v })}
                    placeholder="Select location"
                    options={locations.map((l) => ({ value: l.id, label: l.name }))}
                  />
                )}
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-500">Stock type *</label>
                <EmsSelect
                  value={form.stockCategory}
                  onChange={(v) => update({ stockCategory: v })}
                  placeholder="Stock type"
                  options={[
                    { value: 'RAW_MATERIAL', label: 'Raw Material' },
                    { value: 'PROCESSED_AVAILABLE', label: 'Processed / Finished' },
                  ]}
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-500">Product *</label>
                <EmsSelect
                  value={form.productId}
                  onChange={(v) => update({ productId: v })}
                  placeholder={locationId ? (productOptions.length ? 'Select product' : 'No stock available') : 'Select location first'}
                  options={productOptions}
                  searchable
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-500">Lot *</label>
                <EmsSelect
                  value={form.lotId}
                  onChange={(v) => update({ lotId: v })}
                  placeholder={form.productId ? 'Select lot' : 'Select product first'}
                  options={lotOptions.map(({ value, label }) => ({ value, label }))}
                  searchable
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-500">Quantity *</label>
                <div className="flex gap-2">
                  <input
                    className={cn('ems-input w-full', overLot && 'border-red-400')}
                    type="number"
                    min={0}
                    step="0.001"
                    placeholder="Quantity"
                    value={form.quantity}
                    onChange={(e) => update({ quantity: e.target.value })}
                  />
                  <EmsSelect
                    value={form.unit}
                    onChange={(v) => update({ unit: v })}
                    placeholder="Unit"
                    options={[
                      { value: 'KG', label: 'KG' },
                      { value: 'MT', label: 'MT' },
                    ]}
                  />
                </div>
                {selectedLot && (
                  <p className={cn('mt-1 text-xs', overLot ? 'text-red-600' : 'text-slate-500')}>
                    Available in lot: {formatNumber(selectedLot.availableKg, 3)} kg
                  </p>
                )}
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-500">Number of bags *</label>
                <input
                  className="ems-input w-full"
                  type="number"
                  min={1}
                  step={1}
                  placeholder="Bags"
                  value={form.numberOfBags}
                  onChange={(e) => update({ numberOfBags: e.target.value })}
                />
              </div>
              <div className="sm:col-span-2">
                <label className="mb-1 block text-xs font-medium text-slate-500">Party name *</label>
                <input
                  className="ems-input w-full"
                  maxLength={200}
                  placeholder="Buyer / party"
                  value={form.partyName}
                  onChange={(e) => update({ partyName: e.target.value })}
                />
              </div>
              <div className="sm:col-span-2">
                <label className="mb-1 block text-xs font-medium text-slate-500">Remarks (optional)</label>
                <textarea
                  className="ems-input min-h-[60px] w-full"
                  maxLength={1000}
                  value={form.remarks}
                  onChange={(e) => update({ remarks: e.target.value })}
                />
              </div>
            </div>
            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-3 text-xs text-slate-500">
              <span>
                Sold by <b>{user.name || user.email || '—'}</b> · Date &amp; time and Transaction ID (LS-…) are generated on confirm
              </span>
              <div className="flex items-center gap-3">
                {missing.length > 0 && <span className="text-xs text-slate-400">Required: {missing.join(', ')}</span>}
                {/* Disabled until complete: a stray second click after a sale does nothing. */}
                <button
                  type="button"
                  className="ems-btn-primary text-sm"
                  disabled={saving || missing.length > 0 || overLot}
                  onClick={confirmSale}
                >
                  {saving ? 'Confirming…' : 'Confirm Local Sale'}
                </button>
              </div>
            </div>
          </div>

          <div className="space-y-3">
            {lastSale && (
              <div className="ems-card border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-900">
                <p className="font-semibold">Sale {lastSale.saleNumber} confirmed</p>
                <p>
                  {formatNumber(lastSale.quantityKg, 3)} kg {lastSale.product?.name} · {lastSale.numberOfBags} bags
                </p>
                <p>
                  {lastSale.partyName} · lot {lastSale.lotReference}
                </p>
                <p className="text-xs text-emerald-700">
                  {new Date(lastSale.soldAt).toLocaleString()} by {lastSale.soldBy?.name}
                </p>
              </div>
            )}
            <div className="ems-card p-4 text-xs text-slate-500">
              Local sales deduct stock from the selected lot immediately and are recorded in the inventory log as
              &ldquo;Local Sale&rdquo;. No contract is created. The Owner is notified of every sale.
            </div>
          </div>
        </div>
      )}

      {tab === 'available' && (
        <div className="space-y-4">
          <div className="ems-card overflow-x-auto p-0">
            <h3 className="px-4 pt-4 text-sm font-semibold">Raw Material</h3>
            <table className="ems-table mt-2 w-full text-sm">
              <thead>
                <tr>
                  <th className="text-left">Product</th>
                  <th className="text-left">Location</th>
                  <th className="text-right">Available (kg)</th>
                  <th className="text-left">Lots (inward)</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {(available?.raw || []).map((r) => (
                  <tr key={`${r.productId}-${r.locationId}`}>
                    <td>{r.productCode} — {r.productName}</td>
                    <td>{r.locationName}</td>
                    <td className="text-right">{formatNumber(r.availableKg, 3)}</td>
                    <td className="text-xs text-slate-500">
                      {r.lots.slice(0, 4).map((l) => `${l.lotReference} (${formatNumber(l.remainingKg, 0)})`).join(', ')}
                      {r.lots.length > 4 ? ` +${r.lots.length - 4} more` : ''}
                      {!r.lots.length && 'No lot with remaining quantity'}
                    </td>
                    <td className="text-right">
                      <button type="button" className="ems-btn-secondary text-xs" disabled={!r.lots.length} onClick={() => startSale(r, r.lots[0]?.inwardId)}>
                        Sell
                      </button>
                    </td>
                  </tr>
                ))}
                {!available?.raw?.length && (
                  <tr>
                    <td colSpan={5} className="text-center text-slate-400">No raw stock available</td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
          <div className="ems-card overflow-x-auto p-0">
            <h3 className="px-4 pt-4 text-sm font-semibold">Processed / Finished (incl. roasted)</h3>
            <table className="ems-table mt-2 w-full text-sm">
              <thead>
                <tr>
                  <th className="text-left">Lot</th>
                  <th className="text-left">Product</th>
                  <th className="text-left">Location</th>
                  <th className="text-left">Completed</th>
                  <th className="text-right">Available (kg)</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {(available?.processed || []).map((r) => (
                  <tr key={r.processedLotId}>
                    <td>{r.lotReference}</td>
                    <td>{r.productCode} — {r.productName}</td>
                    <td>{r.locationName}</td>
                    <td>{formatDate(r.completionDate)}</td>
                    <td className="text-right">{formatNumber(r.availableKg, 3)}</td>
                    <td className="text-right">
                      <button type="button" className="ems-btn-secondary text-xs" onClick={() => startSale(r)}>
                        Sell
                      </button>
                    </td>
                  </tr>
                ))}
                {!available?.processed?.length && (
                  <tr>
                    <td colSpan={6} className="text-center text-slate-400">No processed stock available</td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {tab === 'history' && (
        <div className="space-y-3">
          <div className="ems-card grid gap-2 p-4 sm:grid-cols-3 lg:grid-cols-6">
            <input
              className="ems-input"
              type="date"
              title="From"
              value={filters.from}
              onChange={(e) => setFilters((f) => ({ ...f, from: e.target.value }))}
            />
            <input
              className="ems-input"
              type="date"
              title="To"
              value={filters.to}
              onChange={(e) => setFilters((f) => ({ ...f, to: e.target.value }))}
            />
            <EmsSelect
              value={filters.productId}
              onChange={(v) => setFilters((f) => ({ ...f, productId: v }))}
              placeholder="All products"
              options={[
                { value: '', label: 'All products' },
                ...(products || []).map((p) => ({ value: p.id, label: `${p.code} — ${p.name}` })),
              ]}
              searchable
            />
            {locations.length > 1 && (
              <EmsSelect
                value={filters.locationId}
                onChange={(v) => setFilters((f) => ({ ...f, locationId: v }))}
                placeholder="All locations"
                options={[{ value: '', label: 'All locations' }, ...locations.map((l) => ({ value: l.id, label: l.name }))]}
              />
            )}
            <input
              className="ems-input"
              placeholder="Party"
              value={filters.party}
              onChange={(e) => setFilters((f) => ({ ...f, party: e.target.value }))}
            />
            <input
              className="ems-input"
              placeholder="Search LS no. / lot"
              value={filters.search}
              onChange={(e) => setFilters((f) => ({ ...f, search: e.target.value }))}
            />
          </div>
          <div className="flex items-center justify-between text-sm text-slate-600">
            <span>
              {history?.rows?.length ?? 0} sales · {formatNumber(history?.totalKg ?? 0, 3)} kg · {history?.totalBags ?? 0} bags
            </span>
            <button type="button" className="ems-btn-secondary text-xs" onClick={() => refreshHistory()}>
              Refresh
            </button>
          </div>
          <div className="ems-card overflow-x-auto p-0">
            <table className="ems-table w-full text-sm">
              <thead>
                <tr>
                  <th className="text-left">Transaction ID</th>
                  <th className="text-left">Date &amp; time</th>
                  <th className="text-left">Product</th>
                  <th className="text-left">Lot</th>
                  <th className="text-left">Location</th>
                  <th className="text-right">Qty (kg)</th>
                  <th className="text-right">Bags</th>
                  <th className="text-left">Party</th>
                  <th className="text-left">Sold by</th>
                  <th className="text-left">Remarks</th>
                </tr>
              </thead>
              <tbody>
                {(history?.rows || []).map((r) => (
                  <tr key={r.id}>
                    <td className="font-medium">{r.saleNumber}</td>
                    <td>{new Date(r.soldAt).toLocaleString()}</td>
                    <td>{r.product?.code} — {r.product?.name}</td>
                    <td>{r.lotReference}</td>
                    <td>{r.location?.name}</td>
                    <td className="text-right">{formatNumber(r.quantityKg, 3)}</td>
                    <td className="text-right">{r.numberOfBags}</td>
                    <td>{r.partyName}</td>
                    <td>{r.soldBy?.name}</td>
                    <td className="text-xs text-slate-500">{r.remarks || '—'}</td>
                  </tr>
                ))}
                {!history?.rows?.length && (
                  <tr>
                    <td colSpan={10} className="text-center text-slate-400">No local sales found</td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </ProductionShell>
  );
}
