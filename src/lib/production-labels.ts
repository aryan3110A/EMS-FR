/**
 * Display names for production process types. Stored values never change
 * (22.12.26 RF-13: HULLING_SORTEX is shown as "Cleaning + Hulling + Sortex").
 */
export const PROCESS_TYPE_LABELS: Record<string, string> = {
  CLEANING: 'Cleaning',
  SORTEX: 'Sortex',
  HULLING_SORTEX: 'Cleaning + Hulling + Sortex',
  FULL_PROCESS: 'Cleaning + Hulling + Sortex (legacy)',
  // 22.12.26 RF-09 roasting processes
  CLEANING_SORTEX_ROASTING: 'Cleaning + Sortex + Roasting',
  CLEANING_HULLING_SORTEX_ROASTING: 'Cleaning + Hulling + Sortex + Roasting',
  SORTEX_ROASTING: 'Sortex + Roasting',
  ROASTING: 'Roasting',
};

export const ROASTING_PROCESS_TYPES = ['CLEANING_SORTEX_ROASTING', 'CLEANING_HULLING_SORTEX_ROASTING', 'SORTEX_ROASTING', 'ROASTING'];
export const isRoastingProcess = (t?: string | null) => !!t && ROASTING_PROCESS_TYPES.includes(t);

/** Natural Sesame family by product code: NSS / NSS2, optionally -CLEANED / -SORTEXED. */
export function nssForm(p?: { code?: string; name?: string } | null): 'RAW' | 'CLEANED' | 'SORTEXED' | null {
  const m = /^(NSS2?)(?:-(CLEANED|SORTEXED))?$/.exec(p?.code || '');
  if (m) return (m[2] as 'CLEANED' | 'SORTEXED' | undefined) ?? 'RAW';
  return null;
}
export const isHulledSesame = (p?: { code?: string; name?: string } | null) =>
  !!p && (p.code === 'HSS' || /^hulled\s+sesame/i.test(p.name || ''));
export const isRoastedProduct = (p?: { code?: string } | null) => !!p && (p.code === 'RNSS' || p.code === 'RHSS');

/**
 * RF-09: roasting options offered for an input (the backend re-validates; stages cannot be skipped).
 * Returns [processType, output product code].
 */
export function roastingOptions(p: { code?: string; name?: string } | null | undefined, stockCategory: string): [string, string][] {
  if (!p) return [];
  const form = nssForm(p);
  const raw = stockCategory === 'NORMAL_RAW_MATERIAL';
  const processed = stockCategory === 'EXISTING_PROCESSED_STOCK';
  if (!raw && !processed) return [];
  if (form === 'RAW' && raw) return [['CLEANING_SORTEX_ROASTING', 'RNSS'], ['CLEANING_HULLING_SORTEX_ROASTING', 'RHSS']];
  if (form === 'CLEANED') return [['SORTEX_ROASTING', 'RNSS']];
  if (form === 'SORTEXED') return [['ROASTING', 'RNSS']];
  if (isHulledSesame(p)) return processed ? [['ROASTING', 'RHSS'], ['SORTEX_ROASTING', 'RHSS']] : [['SORTEX_ROASTING', 'RHSS']];
  return [];
}

export function processTypeLabel(type?: string | null) {
  if (!type) return '';
  return PROCESS_TYPE_LABELS[type] || type.replace(/_/g, ' ');
}
