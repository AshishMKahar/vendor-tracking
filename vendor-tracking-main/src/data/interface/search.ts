/** Quick search of the portal (Ctrl/Cmd + K): POs, sales orders and vendors in one list. */
import { Job, Tone, Vendor } from './types';
import { computeHealth, isJobCompleted, matchesSearch } from './rules';
import { adminStageText } from './texts';
import { formatShort, todayISO } from '../../utils/dates';

export type SearchHit =
  | { kind: 'po'; id: string; title: string; detail: string; tone: Tone }
  | { kind: 'so'; id: string; title: string; detail: string }
  | { kind: 'vendor'; id: string; title: string; detail: string };

export const SEARCH_LIMIT = 8;

/** Vendors and sales orders first when their own name matches, then POs (open before finished, next dispatch first). */
export function quickSearch(jobs: Job[], vendors: Vendor[], query: string, today = todayISO()): SearchHit[] {
  const q = query.trim().toUpperCase();
  if (!q) return [];
  const count = (n: number) => `${n} open PO${n === 1 ? '' : 's'}`;
  const vendorHits = vendors.filter((v) => v.name.toUpperCase().includes(q)).map((v): SearchHit => ({
    kind: 'vendor', id: v.id, title: v.name, detail: `Vendor · ${count(jobs.filter((j) => j.vendorId === v.id && !isJobCompleted(j)).length)}`,
  }));
  const soNumbers = [...new Set(jobs.map((j) => j.salesOrder.soNumber))].filter((so) => so.toUpperCase().includes(q));
  const soHits = soNumbers.map((so): SearchHit => {
    const own = jobs.filter((j) => j.salesOrder.soNumber === so);
    return { kind: 'so', id: so, title: so, detail: `Sales order · ${own[0].vendorName} · ${count(own.filter((j) => !isJobCompleted(j)).length)}` };
  });
  const tone = (j: Job): Tone => ({ late: 'red', at_risk: 'amber', new: 'blue', on_track: 'grey', done: 'green' } as const)[computeHealth(j, today)];
  const poHits = jobs.filter((j) => matchesSearch(j, query))
    .sort((a, b) => Number(isJobCompleted(a)) - Number(isJobCompleted(b)) || a.dispatchDate.localeCompare(b.dispatchDate))
    .map((j): SearchHit => ({
      kind: 'po', id: j.id, title: j.poNumber, tone: tone(j),
      detail: `${j.vendorName} · ${j.part} · ${isJobCompleted(j) ? 'dispatched' : `${adminStageText(j)} · dispatch ${formatShort(j.dispatchDate)}`}`,
    }));
  return [...vendorHits.slice(0, 2), ...soHits.slice(0, 2), ...poHits].slice(0, SEARCH_LIMIT);
}
