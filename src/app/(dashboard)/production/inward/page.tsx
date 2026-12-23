'use client';

import { useEffect, useMemo, useState } from 'react';
import { ProductionShell, PRODUCTION_CACHE_TTL } from '@/components/production/production-shell';
import { EmsSelect } from '@/components/ui/ems-select';
import { api } from '@/lib/api';
import { canModifyLocation, useCurrentUser } from '@/lib/current-user';
import { showError, showSuccess } from '@/lib/toast';
import { invalidateQueryCache, useCachedQuery } from '@/lib/use-cached-query';
import { formatDate, formatNumber, localToday } from '@/lib/utils';

export default function InwardPage() {
  const [open, setOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [newProduct, setNewProduct] = useState<{ name: string; code: string } | null>(null);
  const me = typeof window !== 'undefined' ? (JSON.parse(localStorage.getItem('ems_user') || '{}') as { role?: string }) : {};
  const [editingId, setEditingId] = useState<string | null>(null);
  const canEdit = ['SUPER_ADMIN', 'OFFICE_ADMIN', 'INVENTORY_TEAM', 'PRODUCTION_TEAM'].includes(me.role || '');
  const canAddProduct = ['SUPER_ADMIN', 'OFFICE_ADMIN', 'INVENTORY_TEAM'].includes(me.role || '');

  async function addProduct() {
    if (!newProduct?.name.trim()) {
      showError('Product name is required');
      return;
    }
    try {
      const p = await api.production.createProduct({ name: newProduct.name, code: newProduct.code || undefined });
      invalidateQueryCache('masters:products');
      await refreshProducts();
      setForm((f) => ({ ...f, productId: p.id }));
      setNewProduct(null);
      showSuccess(`Product added: ${p.name}`);
    } catch (e: unknown) {
      showError(e instanceof Error ? e.message : 'Could not add product');
    }
  }
  const [applied, setApplied] = useState({
    supplierId: '',
    productId: '',
    locationId: '',
    inwardTypeId: '',
    truckNumber: '',
    inwardNumber: '',
  });
  const [filters, setFilters] = useState(applied);
  const [form, setForm] = useState({
    supplierId: '',
    inwardDate: localToday(),
    truckNumber: '',
    productId: '',
    numberOfBags: 0,
    weight: 0,
    unit: 'KG',
    price: '',
    inwardTypeId: '',
    otherTypeDesc: '',
    locationId: '',
    remarks: '',
  });

  const filterKey = useMemo(
    () =>
      Object.entries(applied)
        .filter(([, v]) => v)
        .map(([k, v]) => `${k}=${v}`)
        .join('&') || 'all',
    [applied],
  );

  const { data: rows, refresh: refreshInwards } = useCachedQuery(
    `production:inwards:${filterKey}`,
    () => {
      const params: Record<string, string> = {};
      Object.entries(applied).forEach(([k, v]) => {
        if (v) params[k] = v;
      });
      return api.production.inwards(params);
    },
    { ttl: PRODUCTION_CACHE_TTL },
  );
  const { data: products, refresh: refreshProducts } = useCachedQuery('masters:products', () => api.masters.products(), {
    ttl: PRODUCTION_CACHE_TTL,
  });
  const { data: locations } = useCachedQuery('production:locations', () => api.production.locations(), {
    ttl: PRODUCTION_CACHE_TTL,
  });
  const { data: suppliers } = useCachedQuery('production:suppliers', () => api.production.suppliers(), {
    ttl: PRODUCTION_CACHE_TTL,
  });
  const { data: types } = useCachedQuery('production:inward-types', () => api.production.inwardTypes(), {
    ttl: PRODUCTION_CACHE_TTL,
  });

  const selectedType = (types || []).find((t: any) => t.id === form.inwardTypeId);

  // 22.12.26 RF-02: a user tied to a plant works only there (enforced by the API too).
  const currentUser = useCurrentUser();
  const lockedLocationId = currentUser.role !== 'SUPER_ADMIN' && currentUser.homeLocationId ? currentUser.homeLocationId : null;
  const isPlantLocked = !!lockedLocationId;
  const lockedLocationName = currentUser.homeLocationName || 'your plant';

  useEffect(() => {
    if (!locations?.length) return;
    if (lockedLocationId) {
      if (form.locationId !== lockedLocationId) setForm((f) => ({ ...f, locationId: lockedLocationId }));
      return;
    }
    if (form.locationId) return;
    const bhr = locations.find((l: any) => l.code === 'BHRAMANWADA' || l.name?.toLowerCase().includes('bhramanwada'));
    if (bhr) setForm((f) => ({ ...f, locationId: bhr.id }));
    else if (locations[0]) setForm((f) => ({ ...f, locationId: locations[0].id }));
  }, [locations, lockedLocationId, form.locationId]);

  function openEdit(r: any) {
    setEditingId(r.id);
    setForm({
      supplierId: r.supplierId,
      inwardDate: String(r.inwardDate).slice(0, 10),
      truckNumber: r.truckNumber,
      productId: r.productId,
      numberOfBags: r.numberOfBags || 0,
      weight: r.weightKg,
      unit: 'KG',
      price: r.price != null ? String(r.price) : '',
      inwardTypeId: r.inwardTypeId,
      otherTypeDesc: r.otherTypeDesc || '',
      locationId: r.locationId,
      remarks: r.remarks || '',
    });
    setOpen(true);
  }

  async function save() {
    setSaving(true);
    try {
      const body = {
        ...form,
        numberOfBags: Number(form.numberOfBags) || 0,
        weight: Number(form.weight),
        price: form.price ? Number(form.price) : undefined,
        otherTypeDesc: form.otherTypeDesc || undefined,
      };
      if (editingId) await api.production.updateInward(editingId, body);
      else await api.production.createInward(body);
      showSuccess(editingId ? 'Inward updated — stock and audit log corrected' : 'Inward created — raw material inventory updated');
      setEditingId(null);
      setOpen(false);
      invalidateQueryCache('production:');
      await refreshInwards();
    } catch (e: unknown) {
      showError(e instanceof Error ? e.message : 'Failed to save inward');
    } finally {
      setSaving(false);
    }
  }

  return (
    <ProductionShell title="Raw Material Inward" subtitle="Receive stock into location inventory">
      <div className="mb-4 grid gap-2 sm:grid-cols-3 lg:grid-cols-6">
        <input className="ems-input" placeholder="Inward No" value={filters.inwardNumber} onChange={(e) => setFilters((f) => ({ ...f, inwardNumber: e.target.value }))} />
        <input className="ems-input" placeholder="Truck" value={filters.truckNumber} onChange={(e) => setFilters((f) => ({ ...f, truckNumber: e.target.value }))} />
        <EmsSelect
          value={filters.supplierId}
          onChange={(v) => setFilters((f) => ({ ...f, supplierId: v }))}
          placeholder="Party"
          options={[{ value: '', label: 'All parties' }, ...(suppliers || []).map((s: any) => ({ value: s.id, label: s.name }))]}
        />
        <EmsSelect
          value={filters.productId}
          onChange={(v) => setFilters((f) => ({ ...f, productId: v }))}
          placeholder="Product"
          searchable
          options={[{ value: '', label: 'All products' }, ...(products || []).map((p: any) => ({ value: p.id, label: p.code }))]}
        />
        <EmsSelect
          value={filters.locationId}
          onChange={(v) => setFilters((f) => ({ ...f, locationId: v }))}
          placeholder="Location"
          options={[{ value: '', label: 'All locations' }, ...(locations || []).map((l: any) => ({ value: l.id, label: l.name }))]}
        />
        <button type="button" className="ems-btn-secondary text-sm" onClick={() => setApplied({ ...filters })}>
          Apply filters
        </button>
      </div>
      <div className="mb-4 flex justify-end">
        <button type="button" className="ems-btn-primary text-sm" onClick={() => { setEditingId(null); setForm((f) => ({ ...f, inwardDate: localToday(), supplierId: '', truckNumber: '', productId: '', numberOfBags: 0, weight: 0, price: '', remarks: '' })); setOpen(true); }}>
          + New Inward
        </button>
      </div>
      <div className="ems-card overflow-x-auto p-4">
        <table className="ems-table w-full text-sm">
          <thead>
            <tr>
              <th>Inward No</th>
              <th>Date</th>
              <th>Party</th>
              <th>Product</th>
              <th>Truck</th>
              <th>Weight</th>
              <th>Location</th>
              <th>Type</th>
              {canEdit && <th></th>}
            </tr>
          </thead>
          <tbody>
            {(rows || []).map((r: any) => (
              <tr key={r.id}>
                <td className="font-medium">{r.inwardNumber}</td>
                <td>{formatDate(r.inwardDate)}</td>
                <td>{r.supplier?.name}</td>
                <td>{r.product?.name}</td>
                <td>{r.truckNumber}</td>
                <td>
                  {formatNumber(r.weightKg, 0)} KG
                  {r.numberOfBags ? ` · ${r.numberOfBags} bags` : ''}
                </td>
                <td>{r.location?.name}</td>
                <td>{r.inwardType?.name}</td>
                {canEdit && (
                  <td>
                    {r.systemGenerated ? (
                      <span className="text-[11px] text-slate-400" title="Created automatically when the transfer was accepted; not editable">
                        Auto · {r.linkedTransferNumber}
                      </span>
                    ) : (
                      canModifyLocation(currentUser, r.locationId) && (
                        <button type="button" className="text-xs font-semibold text-blue-600 hover:underline" onClick={() => openEdit(r)}>Edit</button>
                      )
                    )}
                  </td>
                )}
              </tr>
            ))}
            {!rows?.length && (
              <tr>
                <td colSpan={9} className="text-center text-slate-400">
                  No inwards yet
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      {open && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
          <div className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-xl bg-white p-5 shadow-xl">
            <h3 className="mb-3 text-lg font-semibold">{editingId ? 'Edit Inward' : 'Create Inward'}</h3>
            {editingId && <p className="mb-2 rounded-lg bg-amber-50 p-2 text-xs text-amber-800">Changing product, quantity or location corrects the stock automatically. If this lot is already used in production, only date, truck, party, price and remarks can change. Every edit is recorded in the audit log.</p>}
            <div className="space-y-3">
              <EmsSelect
                value={form.supplierId}
                onChange={(v) => setForm((f) => ({ ...f, supplierId: v }))}
                placeholder="Party *"
                options={(suppliers || []).map((s: any) => ({ value: s.id, label: s.name }))}
              />
              <input className="ems-input w-full" type="date" value={form.inwardDate} onChange={(e) => setForm((f) => ({ ...f, inwardDate: e.target.value }))} />
              <input className="ems-input w-full" placeholder="Truck number *" value={form.truckNumber} onChange={(e) => setForm((f) => ({ ...f, truckNumber: e.target.value }))} />
              <EmsSelect
                value={form.productId}
                onChange={(v) => setForm((f) => ({ ...f, productId: v }))}
                placeholder="Product *"
                options={(products || []).map((p: any) => ({ value: p.id, label: `${p.code} — ${p.name}` }))}
                searchable
              />
              {['RNSS', 'RHSS'].includes((products || []).find((p: any) => p.id === form.productId)?.code ?? '') && (
                <p className="rounded border border-emerald-200 bg-emerald-50 px-2 py-1 text-xs text-emerald-800">
                  Roasted finished product — added directly to Processed (finished) stock at the receiving location. No production run is needed.
                </p>
              )}
              {canAddProduct && (
                <div className="sm:col-span-2">
                  {newProduct ? (
                    <div className="flex flex-wrap items-center gap-2 rounded-lg border border-slate-200 p-2">
                      <input className="ems-input" placeholder="New product name *" value={newProduct.name} onChange={(e) => setNewProduct({ ...newProduct, name: e.target.value })} />
                      <input className="ems-input w-28" placeholder="Code (optional)" value={newProduct.code} onChange={(e) => setNewProduct({ ...newProduct, code: e.target.value })} />
                      <button type="button" className="ems-btn-primary text-xs" onClick={addProduct}>Add product</button>
                      <button type="button" className="ems-btn-secondary text-xs" onClick={() => setNewProduct(null)}>Cancel</button>
                    </div>
                  ) : (
                    <button type="button" className="text-xs font-semibold text-blue-600 hover:underline" onClick={() => setNewProduct({ name: '', code: '' })}>+ Add New Product</button>
                  )}
                </div>
              )}
              <div className="flex gap-2">
                <input className="ems-input w-full" type="number" placeholder="Bags" value={form.numberOfBags} onChange={(e) => setForm((f) => ({ ...f, numberOfBags: Number(e.target.value) }))} />
                <input className="ems-input w-full" type="number" step="0.001" placeholder="Weight *" value={form.weight || ''} onChange={(e) => setForm((f) => ({ ...f, weight: Number(e.target.value) }))} />
                <EmsSelect value={form.unit} onChange={(v) => setForm((f) => ({ ...f, unit: v }))} placeholder="Unit" options={[{ value: 'KG', label: 'KG' }, { value: 'MT', label: 'MT' }]} />
              </div>
              <EmsSelect
                value={form.inwardTypeId}
                onChange={(v) => setForm((f) => ({ ...f, inwardTypeId: v }))}
                placeholder="Inward type *"
                options={(types || []).map((t: any) => ({ value: t.id, label: t.name }))}
              />
              {selectedType?.requiresDesc && (
                <input className="ems-input w-full" placeholder="Specify other type *" value={form.otherTypeDesc} onChange={(e) => setForm((f) => ({ ...f, otherTypeDesc: e.target.value }))} />
              )}
              <div>
                <label className="ems-label flex items-center justify-between">
                  <span>Receiving location *</span>
                  {isPlantLocked && (
                    <span className="text-[11px] font-semibold text-amber-700 bg-amber-50 px-2 py-0.5 rounded border border-amber-200">
                      🔒 Locked to {lockedLocationName}
                    </span>
                  )}
                </label>
                <EmsSelect
                  value={form.locationId}
                  onChange={(v) => !isPlantLocked && setForm((f) => ({ ...f, locationId: v }))}
                  placeholder="Receiving location *"
                  disabled={isPlantLocked}
                  options={(locations || []).map((l: any) => ({ value: l.id, label: l.name }))}
                />
              </div>
              <input className="ems-input w-full" type="number" placeholder="Price (optional)" value={form.price} onChange={(e) => setForm((f) => ({ ...f, price: e.target.value }))} />
              <textarea className="ems-input w-full min-h-[60px]" placeholder="Remarks" value={form.remarks} onChange={(e) => setForm((f) => ({ ...f, remarks: e.target.value }))} />
            </div>
            <div className="mt-4 flex justify-end gap-2">
              <button type="button" className="ems-btn-secondary text-sm" onClick={() => setOpen(false)}>Cancel</button>
              <button type="button" className="ems-btn-primary text-sm" disabled={saving} onClick={save}>{saving ? 'Saving…' : 'Submit Inward'}</button>
            </div>
          </div>
        </div>
      )}
    </ProductionShell>
  );
}
