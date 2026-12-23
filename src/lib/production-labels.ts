/**
 * Display names for production process types. Stored values never change
 * (22.12.26 RF-13: HULLING_SORTEX is shown as "Cleaning + Hulling + Sortex").
 */
export const PROCESS_TYPE_LABELS: Record<string, string> = {
  CLEANING: 'Cleaning',
  SORTEX: 'Sortex',
  HULLING_SORTEX: 'Cleaning + Hulling + Sortex',
  FULL_PROCESS: 'Cleaning + Hulling + Sortex (legacy)',
};

export function processTypeLabel(type?: string | null) {
  if (!type) return '';
  return PROCESS_TYPE_LABELS[type] || type.replace(/_/g, ' ');
}
