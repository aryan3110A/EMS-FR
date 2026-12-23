const API_URL = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3001/api/v1';

export class ApiError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
    this.name = 'ApiError';
  }
}

function parseErrorMessage(body: unknown, statusText: string): string {
  if (!body || typeof body !== 'object') return statusText || 'Request failed';
  const record = body as { message?: unknown; error?: unknown };
  const raw = record.message ?? record.error;
  if (typeof raw === 'string' && raw.trim()) return raw;
  if (Array.isArray(raw)) return raw.filter((m) => typeof m === 'string').join(', ') || statusText;
  return statusText || 'Request failed';
}

async function request<T>(path: string, options: RequestInit = {}): Promise<T> {
  const token = typeof window !== 'undefined' ? localStorage.getItem('ems_token') : null;
  const headers: HeadersInit = {
    'Content-Type': 'application/json',
    ...(options.headers || {}),
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
  };

  // Never hang forever: abort after 30 s so the UI can show an error with a Retry button (change request 29.11.26 §15)
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 30_000);
  let res: Response;
  try {
    res = await fetch(`${API_URL}${path}`, { ...options, headers, signal: controller.signal });
  } catch (e) {
    throw new ApiError(
      0,
      e instanceof DOMException && e.name === 'AbortError'
        ? 'The server took too long to respond. Please retry.'
        : 'Cannot reach the server. Check your connection and retry.',
    );
  } finally {
    clearTimeout(timer);
  }
  if (!res.ok) {
    if (res.status === 401 && typeof window !== 'undefined' && !path.startsWith('/auth/login')) {
      localStorage.removeItem('ems_token');
      localStorage.removeItem('ems_user');
      window.location.href = '/login';
    }
    const err = await res.json().catch(() => ({ message: res.statusText }));
    throw new ApiError(res.status, parseErrorMessage(err, res.statusText));
  }
  return res.json();
}

export const api = {
  login: (email: string, password: string) =>
    request<{ accessToken: string; user: User }>('/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email, password }),
    }),
  me: () => request<User>('/auth/me'),
  offices: () => request<Office[]>('/offices'),
  createOffice: (data: { name: string; city?: string }) =>
    request<Office>('/offices', { method: 'POST', body: JSON.stringify(data) }),
  dashboard: (params?: Record<string, any>) => {
    const cleanParams: Record<string, string> = {};
    if (params) {
      Object.entries(params).forEach(([key, val]) => {
        if (val !== undefined && val !== null && val !== '') {
          cleanParams[key] = String(val);
        }
      });
    }
    const q = Object.keys(cleanParams).length ? '?' + new URLSearchParams(cleanParams).toString() : '';
    return request<DashboardStats>(`/contracts/dashboard${q}`);
  },
  contracts: (params?: Record<string, string>) => {
    const q = params ? '?' + new URLSearchParams(params).toString() : '';
    return request<Contract[]>(`/contracts${q}`);
  },
  contract: (id: string) => request<Contract>(`/contracts/${id}`),
  createContract: (data: Partial<ContractForm>) =>
    request<Contract>('/contracts', { method: 'POST', body: JSON.stringify(toContractApiPayload(data)) }),
  submitContract: (data: SubmitContractPayload) =>
    request<Contract>('/contracts/submit', {
      method: 'POST',
      body: JSON.stringify({
        contract: toContractApiPayload(data.contract),
        pendingMasters: data.pendingMasters,
        buyerUpdate: data.buyerUpdate,
      }),
    }),
  updateContract: (id: string, data: Partial<ContractForm>) =>
    request<Contract>(`/contracts/${id}`, { method: 'PATCH', body: JSON.stringify(toContractApiPayload(data)) }),
  exchangeRate: (currency: string) =>
    request<{ rate: number; source: string; fetchedAt: string }>(
      `/contracts/exchange-rate?currency=${encodeURIComponent(currency)}`,
    ),
  amendContainerCommercial: (
    contractId: string,
    containerId: string,
    data: { reason: string; newPrice: number; currency: string },
  ) =>
    request<Contract>(`/contracts/${contractId}/containers/${containerId}/amend-commercial`, {
      method: 'PATCH',
      body: JSON.stringify(data),
    }),
  updateContainerStatus: (
    contractId: string,
    containerId: string,
    data: { status: string; remarks?: string },
  ) =>
    request<Contract>(`/contracts/${contractId}/containers/${containerId}/status`, {
      method: 'PATCH',
      body: JSON.stringify(data),
    }),
  contractAudit: (id: string) => request<unknown[]>(`/contracts/${id}/audit`),
  reviseQuantity: (id: string, data: { totalMt: number; reason?: string }) =>
    request<Contract>(`/contracts/${id}/revise-quantity`, {
      method: 'PATCH',
      body: JSON.stringify(data),
    }),
  cancelContract: (id: string, data?: { reason?: string }) =>
    request<Contract>(`/contracts/${id}/cancel`, {
      method: 'POST',
      body: JSON.stringify(data || {}),
    }),
  deleteContract: (id: string) =>
    request<{ success: boolean; message: string }>(`/contracts/${id}`, {
      method: 'DELETE',
    }),
  allAudits: () => request<any[]>('/contracts/audit/all'),
  /** Container Status workflow (ERP Changes 22.11.26) */
  containerWorkflow: (contractId: string) =>
    request<ContainerWorkflowView[]>(`/contracts/${contractId}/containers/workflow`),
  containerAction: (contractId: string, containerId: string, body: ContainerActionPayload) =>
    request<ContainerWorkflowView>(`/contracts/${contractId}/containers/${containerId}/workflow`, {
      method: 'POST',
      body: JSON.stringify(body),
    }),
  containerDashboard: () => request<ContainerDashboard>('/contracts/containers/dashboard'),
  readyToShip: (params?: Record<string, string>) => {
    const q = params ? '?' + new URLSearchParams(Object.fromEntries(Object.entries(params).filter(([, v]) => v))).toString() : '';
    return request<ReadyToShipRow[]>(`/ready-to-ship${q}`);
  },
  accounts: {
    meta: () => request<{ roles: string[]; units: { id: string; name: string }[]; offices: { id: string; name: string }[] }>('/accounts/meta'),
    list: () => request<AccountRow[]>('/accounts'),
    audit: () => request<{ id: string; createdAt: string; action: string; actor: string; target: string; previousValue: string | null; newValue: string | null }[]>('/accounts/audit'),
    create: (d: Record<string, unknown>) => request<AccountRow>('/accounts', { method: 'POST', body: JSON.stringify(d) }),
    update: (id: string, d: Record<string, unknown>) => request<AccountRow>(`/accounts/${id}`, { method: 'PATCH', body: JSON.stringify(d) }),
    resetPassword: (id: string, password: string) =>
      request<{ ok: boolean }>(`/accounts/${id}/reset-password`, { method: 'POST', body: JSON.stringify({ password }) }),
    setActive: (id: string, isActive: boolean) =>
      request<AccountRow>(`/accounts/${id}/active`, { method: 'PATCH', body: JSON.stringify({ isActive }) }),
  },
  notifications: () =>
    request<{ id: string; message: string; contractId?: string; createdAt: string; readAt?: string | null }[]>(
      '/notifications',
    ),
  markNotificationRead: (id: string) =>
    request<{ id: string }>(`/notifications/${id}/read`, { method: 'PATCH' }),
  masters: {
    salespersons: () => request<Salesperson[]>('/masters/salespersons'),
    buyers: (officeId?: string, search?: string, includeInactive?: boolean) => {
      const params = new URLSearchParams();
      if (officeId) params.set('officeId', officeId);
      if (search) params.set('search', search);
      if (includeInactive) params.set('includeInactive', 'true');
      const q = params.toString() ? `?${params.toString()}` : '';
      return request<Buyer[]>(`/masters/buyers${q}`);
    },
    updateBuyer: (
      id: string,
      data: Partial<
        Pick<Buyer, 'address' | 'contactPerson' | 'email' | 'phone' | 'euClassification' | 'code'> & {
          countryId?: string;
          defaultPortId?: string;
        }
      >,
    ) => request<Buyer>(`/masters/buyers/${id}`, { method: 'PATCH', body: JSON.stringify(data) }),
    products: () => request<Product[]>('/masters/products'),
    updateProduct: (
      id: string,
      data: { allowsFullProcess?: boolean; allowsSortex?: boolean; samplingNormallyApplicable?: boolean },
    ) => request<Product>(`/masters/products/${id}`, { method: 'PATCH', body: JSON.stringify(data) }),
    packaging: () => request<PackagingType[]>('/masters/packaging'),
    ports: (includeInactive?: boolean) => {
      const q = includeInactive ? '?includeInactive=true' : '';
      return request<Port[]>(`/masters/ports${q}`);
    },
    countries: () => request<Country[]>('/masters/countries'),
    createCountry: (data: { name: string; euClassification?: string; code?: string }) =>
      request<Country>('/masters/countries', { method: 'POST', body: JSON.stringify(data) }),
    createSalesperson: (data: { name: string; phone?: string }) =>
      request<Salesperson>('/masters/salespersons', { method: 'POST', body: JSON.stringify(data) }),
    createBuyer: (data: { name: string; countryId: string; officeId?: string; code?: string }) =>
      request<Buyer>('/masters/buyers', { method: 'POST', body: JSON.stringify(data) }),
    createPort: (data: { name: string; countryId: string; code?: string }) =>
      request<Port>('/masters/ports', { method: 'POST', body: JSON.stringify(data) }),
    updatePort: (id: string, data: { name?: string; code?: string; countryId?: string; isActive?: boolean }) =>
      request<Port>(`/masters/ports/${id}`, { method: 'PATCH', body: JSON.stringify(data) }),
    deactivateBuyer: (id: string) =>
      request<Buyer>(`/masters/buyers/${id}/deactivate`, { method: 'PATCH' }),
    createProduct: (data: { name: string; code?: string }) =>
      request<Product>('/masters/products', { method: 'POST', body: JSON.stringify(data) }),
    createProductVariant: (data: { productId: string; name: string; processingType?: string }) =>
      request<Product>('/masters/product-variants', { method: 'POST', body: JSON.stringify(data) }),
    createPackagingType: (data: { name: string; material?: string; code?: string; description?: string }) =>
      request<PackagingType>('/masters/packaging', { method: 'POST', body: JSON.stringify(data) }),
    createPackagingSize: (data: {
      packagingTypeId: string;
      weightValue: number;
      weightUnit?: string;
      label?: string;
      description?: string;
    }) =>
      request<{ id: string; label: string; weightKg: number; weightUnit?: string }>('/masters/packaging/sizes', {
        method: 'POST',
        body: JSON.stringify(data),
      }),
    users: (role?: string) => {
      const q = role ? `?role=${encodeURIComponent(role)}` : '';
      return request<{ id: string; name: string; email: string; role: string }[]>(`/masters/users${q}`);
    },
  },
  production: {
    locations: () => request<any[]>('/production/masters/locations'),
    suppliers: () => request<any[]>('/production/masters/suppliers'),
    createProduct: (data: { name: string; code?: string }) =>
      request<{ id: string; code: string; name: string }>('/production/masters/products', { method: 'POST', body: JSON.stringify(data) }),
    createSupplier: (data: { name: string; code?: string; phone?: string }) =>
      request<any>('/production/masters/suppliers', { method: 'POST', body: JSON.stringify(data) }),
    inwardTypes: () => request<any[]>('/production/masters/inward-types'),
    wastageTypes: (stage?: string) =>
      request<any[]>(`/production/masters/wastage-types${stage ? `?stage=${stage}` : ''}`),
    settings: () => request<any>('/production/settings'),
    reopenCleaning: (id: string, data?: { reason?: string }) =>
      request<any>(`/production/runs/${id}/reopen-cleaning`, {
        method: 'POST',
        body: JSON.stringify(data || {}),
      }),
    inwards: (params?: Record<string, string>) => {
      const q = params ? '?' + new URLSearchParams(params).toString() : '';
      return request<any[]>(`/production/inwards${q}`);
    },
    createInward: (data: Record<string, unknown>) =>
      request<any>('/production/inwards', { method: 'POST', body: JSON.stringify(data) }),
    updateInward: (id: string, data: Record<string, unknown>) =>
      request<any>(`/production/inwards/${id}`, { method: 'PATCH', body: JSON.stringify(data) }),
    balances: (params?: Record<string, string>) => {
      const q = params ? '?' + new URLSearchParams(params).toString() : '';
      return request<any[]>(`/production/inventory/balances${q}`);
    },
    inventoryByProduct: (locationId?: string) => {
      const q = locationId ? `?locationId=${encodeURIComponent(locationId)}` : '';
      return request<any[]>(`/production/inventory/by-product${q}`);
    },
    inventoryLocationSummary: () => request<InventoryLocationSummary>('/production/inventory/location-summary'),
    inventoryProductDetail: (id: string, locationId?: string) => {
      const q = locationId ? `?locationId=${encodeURIComponent(locationId)}` : '';
      return request<any>(`/production/inventory/products/${id}/detail${q}`);
    },
    ledger: (params?: Record<string, string>) => {
      const q = params ? '?' + new URLSearchParams(params).toString() : '';
      return request<any[]>(`/production/inventory/ledger${q}`);
    },
    wastageLots: (params?: Record<string, string>) => {
      const q = params ? '?' + new URLSearchParams(params).toString() : '';
      return request<any[]>(`/production/wastage-lots${q}`);
    },
    discardWastageLot: (id: string, data?: { reason?: string }) =>
      request<any>(`/production/wastage-lots/${id}/discard`, {
        method: 'POST',
        body: JSON.stringify(data || {}),
      }),
    mergeWastageLots: (data: { sourceLotIds: string[]; targetLotNumber?: string; remarks?: string }) =>
      request<any>('/production/wastage-lots/merge', { method: 'POST', body: JSON.stringify(data) }),
    recordWastageOutward: (data: {
      wastageLotId: string;
      quantityKg: number;
      truckNumber: string;
      driverName?: string;
      buyerName?: string;
      outwardDate: string;
      remarks?: string;
    }) => request<any>('/production/wastage-lots/outward', { method: 'POST', body: JSON.stringify(data) }),
    wastageTruckReport: (params?: { year?: number; plantId?: string }) => {
      const q = params ? '?' + new URLSearchParams(params as any).toString() : '';
      return request<any[]>(`/production/wastage-lots/truck-report${q}`);
    },
    pendingContracts: () => request<any[]>('/production/pending-contracts'),
    runs: (includeDeleted?: boolean) =>
      request<any[]>(`/production/runs${includeDeleted ? '?includeDeleted=true' : ''}`),
    backToStage1: (id: string, data?: { reason?: string }) =>
      request<any>(`/production/runs/${id}/back-to-stage-1`, { method: 'POST', body: JSON.stringify(data || {}) }),
    deleteRun: (id: string, data: { reason: string }) =>
      request<any>(`/production/runs/${id}/delete`, { method: 'POST', body: JSON.stringify(data) }),
    sampleStep: (id: string, data: Record<string, unknown>) =>
      request<any>(`/production/sampling/${id}/step`, { method: 'PATCH', body: JSON.stringify(data) }),
    run: (id: string) => request<any>(`/production/runs/${id}`),
    startRun: (data: Record<string, unknown>) =>
      request<any>('/production/runs', { method: 'POST', body: JSON.stringify(data) }),
    addInput: (id: string, data: Record<string, unknown>) =>
      request<any>(`/production/runs/${id}/inputs`, { method: 'POST', body: JSON.stringify(data) }),
    cleaning: (id: string, data: { actualCleanedOutputKg?: number; lines: unknown[] }) =>
      request<any>(`/production/runs/${id}/cleaning`, { method: 'POST', body: JSON.stringify(data) }),
    hulling: (id: string, data: { actualProcessedOutputKg?: number; lines: unknown[] }) =>
      request<any>(`/production/runs/${id}/hulling`, { method: 'POST', body: JSON.stringify(data) }),
    /** 22.12.26 RF-09 Stage 3 */
    roasting: (id: string, data: { actualRoastedOutputKg: number; remarks?: string }) =>
      request<{ id: string; status: string }>(`/production/runs/${id}/roasting`, { method: 'POST', body: JSON.stringify(data) }),
    finalise: (
      id: string,
      data: {
        dispositions?: { wastageTypeId: string; action: string }[];
        directAllocations?: { contractId: string; containerId: string; quantityKg: number; remarks?: string }[];
      },
    ) => request<any>(`/production/runs/${id}/finalise`, { method: 'POST', body: JSON.stringify(data) }),
    allocateFromStock: (data: Record<string, unknown>) =>
      request<any>('/production/fulfilment/from-stock', { method: 'POST', body: JSON.stringify(data) }),
    fulfilmentStock: (productId?: string, locationId?: string) => {
      const params = new URLSearchParams();
      if (productId) params.set('productId', productId);
      if (locationId) params.set('locationId', locationId);
      const q = params.toString() ? `?${params}` : '';
      return request<any>(`/production/fulfilment/processed-stock${q}`);
    },
    matchingContainers: (productId: string) =>
      request<any[]>(`/production/fulfilment/matching-containers?productId=${encodeURIComponent(productId)}`),
    fulfilmentAllocate: (data: Record<string, unknown>) =>
      request<any>('/production/fulfilment/allocate', { method: 'POST', body: JSON.stringify(data) }),
    processedLots: () => request<any[]>('/production/processed-lots'),
    samples: () => request<any[]>('/production/sampling'),
    updateSample: (id: string, data: Record<string, unknown>) =>
      request<any>(`/production/sampling/${id}`, { method: 'PATCH', body: JSON.stringify(data) }),
    rejectedLots: () => request<any[]>('/production/rejected-lots'),
    transfers: () => request<any[]>('/production/transfers'),
    createTransfer: (data: Record<string, unknown>) =>
      request<any>('/production/transfers', { method: 'POST', body: JSON.stringify(data) }),
    dispatchTransfer: (id: string) =>
      request<any>(`/production/transfers/${id}/dispatch`, { method: 'POST', body: '{}' }),
    receiveTransfer: (id: string) =>
      request<any>(`/production/transfers/${id}/receive`, { method: 'POST', body: '{}' }),
    /** 22.12.26 RF-07/08: Local Sales (Owner + Bhramanwada operator) */
    localSales: {
      available: () => request<LocalSaleAvailable>('/local-sales/available'),
      list: (params?: Record<string, string>) => {
        const clean = Object.fromEntries(Object.entries(params || {}).filter(([, v]) => v));
        const q = Object.keys(clean).length ? '?' + new URLSearchParams(clean).toString() : '';
        return request<LocalSaleHistory>(`/local-sales${q}`);
      },
      create: (data: Record<string, unknown>) =>
        request<LocalSale>('/local-sales', { method: 'POST', body: JSON.stringify(data) }),
    },
    dashboard: () => request<any>('/production/dashboard'),
    audit: (params?: Record<string, string>) => {
      const q = params ? '?' + new URLSearchParams(params).toString() : '';
      return request<any[]>(`/production/audit${q}`);
    },
    jobWork: {
      workers: () => request<any[]>('/production/job-work/workers'),
      createWorker: (data: Record<string, unknown>) =>
        request<any>('/production/job-work/workers', { method: 'POST', body: JSON.stringify(data) }),
      list: (params?: Record<string, string>) => {
        const q = params ? '?' + new URLSearchParams(params).toString() : '';
        return request<any[]>(`/production/job-work${q}`);
      },
      get: (id: string) => request<any>(`/production/job-work/${id}`),
      create: (data: Record<string, unknown>) =>
        request<any>('/production/job-work', { method: 'POST', body: JSON.stringify(data) }),
      outward: (id: string, data: Record<string, unknown>) =>
        request<any>(`/production/job-work/${id}/outward`, { method: 'POST', body: JSON.stringify(data) }),
      inward: (id: string, data: Record<string, unknown>) =>
        request<any>(`/production/job-work/${id}/inward`, { method: 'POST', body: JSON.stringify(data) }),
      processResult: (id: string, data: Record<string, unknown>) =>
        request<any>(`/production/job-work/${id}/process-result`, {
          method: 'POST',
          body: JSON.stringify(data),
        }),
      close: (id: string, data?: Record<string, unknown>) =>
        request<any>(`/production/job-work/${id}/close`, {
          method: 'POST',
          body: JSON.stringify(data || {}),
        }),
      reopen: (id: string, data: Record<string, unknown>) =>
        request<any>(`/production/job-work/${id}/reopen`, {
          method: 'POST',
          body: JSON.stringify(data),
        }),
      reSortex: (id: string, data: Record<string, unknown>) =>
        request<any>(`/production/job-work/${id}/re-sortex`, {
          method: 'POST',
          body: JSON.stringify(data),
        }),
    },
  },
};

export interface User {
  id: string;
  email: string;
  name: string;
  role: string;
  officeId?: string;
  officeName?: string;
  /** Owner or explicitly authorised user (ERP 22.11.26 §4) */
  canDeleteProduction?: boolean;
  /** 22.12.26 RF-01/02: plant the user works at, and whether they are restricted to it */
  homeLocationId?: string | null;
  homeLocationCode?: string | null;
  homeLocationName?: string | null;
  inventoryScope?: 'ALL' | 'OWN_LOCATION';
}

export type FulfilmentStatusValue = 'NOT_FULFILLED' | 'PARTIALLY_FULFILLED' | 'FULFILLED';

export interface ContainerWorkflowView {
  containerId: string;
  containerIndex: number;
  stage: string;
  stageLabel: string;
  contract: {
    id: string;
    contractNumber: string;
    status: string;
    buyer: string | null;
    product: string | null;
    destinationCountry: string | null;
    destinationPort: string | null;
    euClassification: string | null;
    packaging: string | null;
    packingInstructions?: string | null;
    remarks?: string | null;
    requiredKg: number;
    expectedShipmentDate?: string | null;
  };
  productionUnit: string | null;
  productionUnitIds: string[];
  nextAction: string | null;
  nextActionLabel: string | null;
  fulfilment: {
    status: FulfilmentStatusValue;
    requiredKg: number;
    fulfilledKg: number;
    remainingKg: number;
    firstAllocationDate?: string | null;
    fullFulfilmentDate?: string | null;
    lines: { id: string | null; productId: string; productName?: string; requiredKg: number; fulfilledKg: number }[];
    lots: {
      id: string;
      status: string;
      quantityKg: number;
      allocationDate: string;
      lotNumber: string | null;
      productionNumber: string | null;
      productId: string;
    }[];
  };
  details: {
    status: 'PENDING' | 'COMPLETED';
    missing: string[];
    containerNo?: string | null;
    factorySealNo?: string | null;
    shippingLineName?: string | null;
    shippingLineSealNo?: string | null;
    loadingDate?: string | null;
    remarks?: string | null;
    updatedAt?: string | null;
    updatedBy?: string | null;
  };
  sampling: {
    required: boolean;
    reason: string;
    status: string;
    sentAt?: string | null;
    resultStatus?: string | null;
    resultDate?: string | null;
    records: {
      id: string;
      productId: string;
      status: string;
      result?: string | null;
      samplingType?: string | null;
      sampleReference?: string | null;
      testingAgency?: string | null;
      collectionDate?: string | null;
      resultDate?: string | null;
      reportReference?: string | null;
      rejectedAt?: string | null;
      remarks?: string | null;
      updatedBy?: string | null;
      createdAt: string;
    }[];
  };
  dispatch: {
    status: 'NOT_READY' | 'READY' | 'DISPATCHED';
    dispatchedAt?: string | null;
    dispatchedBy?: string | null;
    dispatchRemarks?: string | null;
    actualShipmentDate?: string | null;
  };
  aging: {
    daysSinceFirstAllocation: number | null;
    daysSinceFullFulfilment: number | null;
    daysWaitingForSampling: number | null;
    daysAwaitingResult: number | null;
    daysAwaitingContainer: number | null;
  };
  availableActions: string[];
  history?: {
    fromStatus: string | null;
    fromLabel: string | null;
    toStatus: string;
    toLabel: string;
    remarks: string | null;
    changedBy: string;
    createdAt: string;
  }[];
}

export type ContainerActionPayload = {
  action: string;
  containerNo?: string;
  factorySealNo?: string;
  shippingLineName?: string;
  shippingLineSealNo?: string;
  samplingDate?: string;
  samplingType?: string;
  sampleReference?: string;
  testingAgency?: string;
  result?: 'PASSED' | 'FAILED';
  resultDate?: string;
  resultReference?: string;
  dispatchDate?: string;
  loadingDate?: string;
  containerReady?: 'AWAITING' | 'FILLING';
  shipmentDate?: string;
  remarks?: string;
  reason?: string;
};

export type ReadyToShipRow = ContainerWorkflowView & { pendingDetails: string[] };

export interface AccountRow {
  id: string;
  name: string;
  email: string;
  role: string;
  department?: string | null;
  productionUnitId?: string | null;
  productionUnit?: string | null;
  inventoryScope?: 'ALL' | 'OWN_LOCATION';
  officeId?: string | null;
  office?: string | null;
  isActive: boolean;
  canDeleteProduction: boolean;
  createdAt: string;
  lastLoginAt?: string | null;
}

/** Returned by fulfilment/finalisation when containers reach full fulfilment (PDF §8.1) */
export type FulfilledContainer = {
  contractId: string;
  contractNumber: string;
  containerId: string;
  containerIndex: number;
  requiredKg: number;
  fulfilledKg: number;
};

export type DashboardContainerItem = {
  contractId: string;
  contractNumber: string;
  containerId: string;
  containerIndex: number;
  containerNo?: string | null;
  buyer: string | null;
  product: string | null;
  destination: string | null;
  productionUnit?: string | null;
  stage: string;
  stageLabel: string;
  fulfilledKg: number;
  requiredKg: number;
  samplingStatus: string;
  daysSinceFirstAllocation: number | null;
  daysSinceFullFulfilment: number | null;
  daysWaitingForSampling: number | null;
  daysAwaitingResult: number | null;
  daysAwaitingContainer: number | null;
};
export type DashboardBucket = { count: number; containers: DashboardContainerItem[] };
export interface ContainerDashboard {
  containers: {
    pendingFulfilment: DashboardBucket;
    partiallyFulfilled: DashboardBucket;
    samplingPending: DashboardBucket;
    sentForSampling: DashboardBucket;
    samplingFailed: DashboardBucket;
    awaitingContainer: DashboardBucket;
    containerLoading: DashboardBucket;
    dispatched: DashboardBucket;
    reachedPort: DashboardBucket;
    shipped: DashboardBucket;
    onHold: DashboardBucket;
    readyToShip: DashboardBucket;
    total: number;
  };
  sampling: {
    applicableContainers: number;
    notRequiredContainers: number;
    pending: DashboardBucket;
    sent: DashboardBucket;
    passed: DashboardBucket;
    failed: DashboardBucket;
  };
  aging: DashboardContainerItem[];
  generatedAt: string;
}

export interface Office {
  id: string;
  code: string;
  name: string;
  city: string;
}

export interface Salesperson {
  id: string;
  code: string;
  name: string;
}

export interface Buyer {
  id: string;
  code: string;
  name: string;
  address?: string;
  contactPerson?: string;
  email?: string;
  phone?: string;
  euClassification?: string;
  isActive?: boolean;
  country?: { id: string; name: string; code: string; euClassification: string };
  defaultPort?: Port;
}

export interface Product {
  id: string;
  code: string;
  name: string;
  defaultSpecification?: string;
  allowsFullProcess?: boolean;
  allowsSortex?: boolean;
  samplingNormallyApplicable?: boolean;
  defaultUnit?: string;
  variants?: { id: string; code: string; name: string; processingType?: string }[];
}

export interface PackagingType {
  id: string;
  code: string;
  name: string;
  material?: string;
  description?: string;
  isActive?: boolean;
  sizes?: {
    id: string;
    label: string;
    weightKg: number;
    weightUnit?: string;
    description?: string;
    isActive?: boolean;
  }[];
}

export interface Port {
  id: string;
  name: string;
  code?: string;
  portType: string;
  isActive?: boolean;
  country?: { id?: string; name: string };
}

export interface Country {
  id: string;
  name: string;
  code: string;
  euClassification: string;
}

export interface ContainerProductLine {
  productIndex?: number;
  productId: string;
  productVariantId?: string;
  processingType?: string;
  specification?: string;
  quantityMt: number;
  packagingTypeId?: string;
  packagingSizeId?: string;
  packingDescription?: string;
  packingSizeValue?: number;
  packingSizeUnit?: string;
  productRemarks?: string;
}

export interface ContainerProduct {
  productId: string;
  productVariantId?: string;
  processingType?: string;
  specification?: string;
  productRemarks?: string;
  /** Multi-product rows inside this container */
  products?: ContainerProductLine[];
  destinationPortId?: string;
  shipmentMonthYear?: string;
  shipmentHalf?: 'FIRST_HALF' | 'SECOND_HALF';
  expectedShipmentDate?: string;
  containerNo?: string;
  factorySealNo?: string;
  shippingLineSealNo?: string;
  shippingLineName?: string;
  quantityMt?: number;
  packagingTypeId?: string;
  packagingSizeId?: string;
  packingDescription?: string;
  packingSizeValue?: number;
  packingSizeUnit?: string;
  incoterm?: 'FOB' | 'CIF' | 'CNF';
  fobPrice?: number;
  fobCurrency?: string;
  exchangeRate?: number;
  exchangeRateAt?: string;
  exchangeRateSource?: string;
  exchangeRateManual?: boolean;
  totalFreight?: number;
  freightPerMt?: number;
  fobInrPerKg?: number;
  insurance?: number;
  cifPrice?: number;
  cnfPrice?: number;
  commercialRemarks?: string;
  invoiceNumber?: string;
  invoiceAmount?: number;
  invoiceDate?: string;
  paymentReceived?: boolean;
  paymentStatus?: string;
  receivedAmount?: number;
  remainingAmount?: number;
  paymentRemarks?: string;
  containerStatus?: string;
}

export interface Contract {
  id: string;
  contractNumber: string;
  createdAt?: string;
  receivedDate?: string;
  contractDate?: string;
  signedContractReceivedDate?: string;
  invoiceNumber?: string;
  totalMt: number;
  numberOfContainers: number;
  fobPrice?: number;
  freight?: number;
  freightUnit?: string;
  insurance?: number;
  cifPrice?: number;
  exchangeRate?: number;
  fobInrPerKg?: number;
  packingDescription?: string;
  paymentType?: string;
  advancePercentage?: number;
  balancePaymentStage?: string;
  otherPaymentMethod?: string;
  shipmentMonth?: string;
  shipmentHalf?: string;
  status: string;
  incoterm?: string;
  euClassification?: string;
  buyerLotNo?: string;
  contractSentDate?: string;
  contractOnBehalfOf?: string;
  processingType?: string;
  quantityUnit?: string;
  qualityRequirement?: string;
  productRemarks?: string;
  buyerRemarks?: string;
  fobPriceUnit?: string;
  fobCurrency?: string;
  originalContractPrice?: number;
  amendmentPrice?: number;
  amendmentCurrency?: string;
  amendmentDate?: string;
  amendmentReason?: string;
  commercialRemarks?: string;
  internalRemarks?: string;
  specification?: string;
  productionInformed?: boolean;
  containerNo?: string;
  remarks?: string;
  office?: Office;
  salesperson?: Salesperson;
  salesAttributions?: { salespersonId: string; salesperson?: Salesperson; contributionPct?: number }[];
  createdBy?: { id: string; name: string; email?: string; role?: string };
  buyer?: Buyer;
  product?: Product;
  productVariant?: { name: string };
  destinationPort?: Port;
  packagingSize?: { label: string };
  lots?: { lotNumber: string; quantityMt: number; shipmentMonth?: string }[];
  containers?: ContractContainer[];
}

export interface ContractContainer {
  id: string;
  containerIndex: number;
  productId: string;
  productVariantId?: string;
  processingType?: string;
  specification?: string;
  productRemarks?: string;
  quantityMt?: number;
  containerNo?: string;
  factorySealNo?: string;
  shippingLineSealNo?: string;
  shippingLineName?: string;
  destinationPortId?: string;
  expectedShipmentDate?: string;
  shipmentMonth?: string;
  shipmentYear?: number;
  shipmentHalf?: string;
  incoterm?: string;
  fobPrice?: number;
  fobCurrency?: string;
  exchangeRate?: number;
  exchangeRateAt?: string;
  exchangeRateSource?: string;
  fobInrPerKg?: number;
  totalFreight?: number;
  freightPerMt?: number;
  insurance?: number;
  cifPrice?: number;
  cnfPrice?: number;
  originalCifCnfPrice?: number;
  currentCifCnfPrice?: number;
  commercialRemarks?: string;
  invoiceNumber?: string;
  invoiceAmount?: number;
  invoiceDate?: string;
  paymentReceived?: boolean;
  paymentStatus?: string;
  receivedAmount?: number;
  remainingAmount?: number;
  paymentRemarks?: string;
  containerStatus?: string;
  packagingTypeId?: string;
  packagingSizeId?: string;
  packingDescription?: string;
  packingSizeValue?: number;
  packingSizeUnit?: string;
  packagingType?: { code: string; name: string };
  packagingSize?: { label: string };
  product?: Product;
  productVariant?: { id?: string; name: string };
  destinationPort?: Port;
  products?: {
    id: string;
    productIndex: number;
    productId: string;
    quantityMt: number;
    processingType?: string;
    specification?: string;
    productRemarks?: string;
    packagingTypeId?: string;
    packagingSizeId?: string;
    packingDescription?: string;
    product?: Product;
    productVariant?: { id?: string; name: string };
    packagingType?: { name: string };
    packagingSize?: { label: string };
  }[];
  amendments?: {
    id: string;
    incoterm: string;
    previousValue: number;
    amendedValue: number;
    currency: string;
    reason: string;
    amendmentDate: string;
    amendedBy?: { name: string };
  }[];
  statusHistory?: {
    fromStatus?: string;
    toStatus: string;
    remarks?: string;
    createdAt: string;
    updatedBy?: { id: string; name: string };
  }[];
}

export interface ContractForm {
  officeId: string;
  // Section A
  contractNumber?: string;
  contractSentDate?: string;
  receivedDate?: string;
  contractDate?: string;
  signedContractReceivedDate?: string;
  salespersonId?: string;
  salespersonIds?: string[];
  contractOnBehalfOf?: string;
  invoiceNumber?: string;
  remarks?: string;
  internalRemarks?: string;
  status?: string;
  // Section B
  buyerId: string;
  buyerCode?: string;
  buyerCountryId?: string;
  euClassification?: string;
  buyerAddress?: string;
  buyerContactPerson?: string;
  buyerEmail?: string;
  buyerPhone?: string;
  buyerRemarks?: string;
  buyerLotNo?: string;
  // Section C
  productId: string;
  productVariantId?: string;
  processingType?: string;
  totalMt: number;
  quantityUnit?: string;
  specification?: string;
  qualityRequirement?: string;
  productRemarks?: string;
  containerProducts?: (ContainerProduct & { containerIndex?: number; quantityMt?: number })[];
  // Section D
  incoterm?: string;
  fobPrice?: number;
  fobCurrency?: string;
  fobPriceUnit?: string;
  freight?: number;
  freightUnit?: string;
  insurance?: number;
  cifPrice?: number;
  cifManualOverride?: boolean;
  exchangeRate?: number;
  originalContractPrice?: number;
  amendmentPrice?: number;
  amendmentCurrency?: string;
  amendmentDate?: string;
  amendmentReason?: string;
  commercialRemarks?: string;
  // Later sections
  numberOfContainers?: number;
  shipmentMonthYear?: string;
  shipmentHalf?: 'FIRST_HALF' | 'SECOND_HALF';
  shipmentMonth?: string;
  shipmentYear?: number;
  packagingTypeId?: string;
  packagingSizeId?: string;
  packingDescription?: string;
  packingSizeValue?: number;
  packingSizeUnit?: string;
  packingSizeUnitCustom?: string;
  useCustomPackingSize?: boolean;
  paymentType?: string;
  advancePercentage?: number;
  balancePaymentMode?: string;
  balancePaymentStage?: string;
  otherPaymentMethod?: string;
  destinationPortId?: string;
  expectedShipmentDate?: string;
  containerNo?: string;
}

/** UI-only fields kept on ContractForm but rejected by CreateContractDto */
const CONTRACT_FORM_ONLY_KEYS = [
  'buyerCode',
  'buyerCountryId',
  'buyerAddress',
  'buyerContactPerson',
  'buyerEmail',
  'buyerPhone',
  'shipmentMonthYear',
  'packingSizeUnitCustom',
  'useCustomPackingSize',
] as const satisfies readonly (keyof ContractForm)[];

export function toContractApiPayload(data: Partial<ContractForm>): Partial<ContractForm> {
  const payload = { ...data };
  for (const key of CONTRACT_FORM_ONLY_KEYS) {
    delete payload[key];
  }
  return payload;
}

export type SubmitContractPayload = {
  contract: Partial<ContractForm>;
  pendingMasters?: import('./pending-masters').PendingMasters;
  buyerUpdate?: {
    address?: string;
    contactPerson?: string;
    email?: string;
    phone?: string;
    euClassification?: string;
    code?: string;
    countryId?: string;
  };
};

export interface DashboardStats {
  total: number;
  draft: number;
  awaitingSigned: number;
  confirmed: number;
  inProduction: number;
  ready: number;
  underPreparation?: number;
  containersShipped?: number;
  containersReachedPort?: number;
  recent: Contract[];
  upcoming?: {
    from: string;
    to: string;
    totalContainers: number;
    totalMt: number;
    contractCount: number;
    productCount: number;
    byProduct: { code: string; name: string; containers: number; mt: number; contracts: string[] }[];
    byPeriod: { FIRST_HALF: number; SECOND_HALF: number };
    shipments: {
      id: string;
      contractId: string;
      contractNumber: string;
      containerIndex: number;
      buyer?: string;
      product?: string;
      quantityMt?: number;
      expectedShipmentDate?: string;
      destinationPort?: string;
      shipmentHalf?: string;
      status?: string;
    }[];
  };
  shipped?: {
    totalContainers: number;
    totalMt: number;
    byProduct: {
      code: string;
      name: string;
      quantity: number;
      containers: number;
      contracts: string[];
      contractMap?: Record<string, string>;
    }[];
  };
  allContainers?: any[];
  scopedToSuperSales?: boolean;
  salespersonBreakdown?: {
    salespersonId: string;
    name: string;
    code?: string;
    contracts: number;
    totalMt: number;
    containers: number;
  }[];
  payment?: {
    totalInvoiceAmount: number;
    totalReceived: number;
    totalRemaining: number;
    byStatus: { status: string; count: number; remaining: number; invoiceAmount: number }[];
    remainingInvoices: {
      invoiceNumber?: string;
      contractId: string;
      contractNumber: string;
      containerIndex: number;
      buyer?: string;
      invoiceAmount?: number;
      receivedAmount?: number;
      remainingAmount?: number;
      paymentStatus?: string;
    }[];
  };
}

/** 22.12.26 RF-07/08: Local Sales */
export type LocalSaleRawLot = {
  inwardId: string;
  lotReference: string;
  inwardDate: string;
  numberOfBags: number;
  remainingKg: number;
};
export type LocalSaleRawRow = {
  stockCategory: 'RAW_MATERIAL';
  productId: string;
  productCode: string;
  productName: string;
  locationId: string;
  locationName: string;
  availableKg: number;
  lots: LocalSaleRawLot[];
};
export type LocalSaleProcessedRow = {
  stockCategory: 'PROCESSED_AVAILABLE';
  processedLotId: string;
  lotReference: string;
  productId: string;
  productCode: string;
  productName: string;
  locationId: string;
  locationName: string;
  availableKg: number;
  completionDate: string;
};
export type LocalSaleAvailable = {
  locations: { id: string; code: string; name: string }[];
  raw: LocalSaleRawRow[];
  processed: LocalSaleProcessedRow[];
};
export type LocalSale = {
  id: string;
  saleNumber: string;
  productId: string;
  locationId: string;
  stockCategory: string;
  lotReference: string;
  quantityKg: number;
  numberOfBags: number;
  partyName: string;
  remarks?: string | null;
  soldAt: string;
  duplicate?: boolean;
  product?: { id: string; code: string; name: string };
  location?: { id: string; code: string; name: string };
  soldBy?: { id: string; name: string; email: string };
};
export type LocalSaleHistory = { rows: LocalSale[]; totalKg: number; totalBags: number };

/** 22.12.26 RF-03: location tabs on the inventory screen */
export type InventoryLocationFigures = {
  locationId: string;
  code: string;
  name: string;
  rawKg: number;
  processedKg: number;
  totalKg: number;
  incomingTransitKg: number;
  outgoingTransitKg: number;
};
export type InventoryLocationSummary = {
  restricted: boolean;
  locations: InventoryLocationFigures[];
  consolidated: { totalKg: number; rawKg: number; processedKg: number; inTransitKg: number } | null;
};
