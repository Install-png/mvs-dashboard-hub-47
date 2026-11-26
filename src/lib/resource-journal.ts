import type { Resource, Unit } from "@/hooks/useResources";

export const ALL_JOURNAL = "all";

export function matchingResourceIds(resources: Resource[], units: Unit[], region: string, service: string, type: string) {
  const unitIds = new Set(units.filter(u => (region === ALL_JOURNAL || u.region_id === region) && (service === ALL_JOURNAL || u.service === service)).map(u => u.id));
  return resources.filter(r => unitIds.has(r.unit_id) && (type === ALL_JOURNAL || r.type === type)).map(r => r.id);
}

export function journalRange(page: number, size: number) {
  const from = (Math.max(1, page) - 1) * size;
  return { from, to: from + size - 1 };
}

export function journalSince(period: string, now = Date.now()) {
  const days = { day: 1, week: 7, month: 30 }[period];
  return days ? new Date(now - days * 86400000).toISOString() : null;
}

export function journalDate(value: string) {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "—" : date.toLocaleString("uk-UA");
}

export const JOURNAL_STATUSES: Record<string, string> = {
  available: "Готова", deployed: "У дії", maintenance: "ПТО", reserve: "Резерв",
};