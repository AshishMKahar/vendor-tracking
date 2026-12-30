/**
 * Insights and forecasts for the purchase team (own idea of the 29 Dec spike), as pure functions over POs the app already
 * loads – no new interface method. Forecasts are ESTIMATES from the real stage durations of finished stages; they never
 * change the status of a PO (late / at risk stay the fixed rules of rules.ts).
 */
import { Job, JobDetail, STAGE_NAMES, StageName, Tone } from './types';
import { computeHealth, computeVendorPerformance, currentStage, dispatchDelayDays, dispatchedOn, isJobCompleted, PERFORMANCE_PERIOD_DAYS } from './rules';
import { weekStart } from './calendar';
import { addDays, daysBetween, formatShort, pluralDays, todayISO } from '../../utils/dates';

/** Fewer finished stages than this = no average (one or two POs say nothing). Assumption, easy to change. */
export const MIN_STAGE_SAMPLES = 3;
/** A forecast is shown as a warning from this many days after the dispatch date (it is only an estimate). */
export const FORECAST_WARN_DAYS = 2;

// =====================================================================================
// Stage durations
// =====================================================================================
export interface StageDuration { position: number; name: StageName; avgDays: number | null; samples: number; /** open POs in this stage now */ openNow: number }

/** Average days (SOP → EOP) per stage over all finished stages of these POs. */
export function stageDurations(jobs: Job[]): StageDuration[] {
  return STAGE_NAMES.map((name, i) => {
    const days = jobs.flatMap((j) => {
      const s = j.stages[i];
      return s.startDate && s.endDate ? [daysBetween(s.startDate, s.endDate)] : [];
    });
    return {
      position: i + 1, name, samples: days.length,
      avgDays: days.length >= MIN_STAGE_SAMPLES ? days.reduce((a, b) => a + b, 0) / days.length : null,
      openNow: jobs.filter((j) => !isJobCompleted(j) && j.status !== 'new' && currentStage(j.stages)?.position === i + 1).length,
    };
  });
}

export function slowestStage(durations: StageDuration[]): StageDuration | undefined {
  return durations.filter((s) => s.avgDays !== null).sort((a, b) => b.avgDays! - a.avgDays!)[0];
}

// =====================================================================================
// Forecast
// =====================================================================================
export interface Forecast {
  date: string;
  /** days after the current dispatch date (negative = earlier) */
  delayDays: number;
  /** finished POs the estimate is built on, and whose */
  basedOn: { vendorOnly: boolean; finished: number };
}
/** Prepares the averages once, so a whole list of POs can be forecast quickly. */
export function createForecaster(allJobs: Job[], today = todayISO()): (job: Job) => Forecast | null {
  const everyone = stageDurations(allJobs);
  const finishedAll = allJobs.filter(isJobCompleted);
  const byVendor = new Map<string, { durations: StageDuration[]; finished: number }>();
  const ofVendor = (id: string) => {
    if (!byVendor.has(id)) {
      const own = allJobs.filter((j) => j.vendorId === id);
      byVendor.set(id, { durations: stageDurations(own), finished: own.filter(isJobCompleted).length });
    }
    return byVendor.get(id)!;
  };
  return (job) => {
    if (isJobCompleted(job)) return null;
    const own = ofVendor(job.vendorId);
    // the vendor's own pace if there is enough of it for EVERY stage, else the pace of all vendors – never a mix
    const vendorOnly = own.durations.every((s) => s.avgDays !== null);
    const pace = vendorOnly ? own.durations : everyone;
    if (pace.some((s) => s.avgDays === null)) return null;
    let days = 0;
    for (const s of job.stages) {
      if (s.status === 'completed') continue;
      const avg = pace[s.position - 1].avgDays!;
      // a running stage needs the rest of its usual time; one that already takes longer is expected to end today
      days += s.status === 'in_progress' && s.startDate ? Math.max(0, avg - daysBetween(s.startDate, today)) : avg;
    }
    const date = addDays(today, Math.round(days));
    return { date, delayDays: daysBetween(job.dispatchDate, date), basedOn: { vendorOnly, finished: vendorOnly ? own.finished : finishedAll.length } };
  };
}

export const isForecastLate = (f: Forecast | null | undefined): f is Forecast => !!f && f.delayDays >= FORECAST_WARN_DAYS;

/** "about 22 Dec · 3 days after the dispatch date" */
export function forecastText(f: Forecast): string {
  const diff = f.delayDays === 0 ? 'on the dispatch date'
    : `${pluralDays(Math.abs(f.delayDays))} ${f.delayDays > 0 ? 'after' : 'before'} the dispatch date`;
  return `about ${formatShort(f.date)} · ${diff}`;
}
export function forecastBasisText(f: Forecast, vendorName: string): string {
  return `Estimate from the stage times of ${f.basedOn.finished} finished POs ${f.basedOn.vendorOnly ? `of ${vendorName}` : 'of all vendors'} – not a promise`;
}

export interface ForecastWarning { job: Job; forecast: Forecast }
/** Early warning: POs that look fine by the rules (on track, or new) but will probably miss their dispatch date. */
export function earlyWarnings(jobs: Job[], today = todayISO()): ForecastWarning[] {
  const forecast = createForecaster(jobs, today);
  return jobs
    .filter((j) => ['on_track', 'new'].includes(computeHealth(j, today)))
    .map((job) => ({ job, forecast: forecast(job) }))
    .filter((w): w is ForecastWarning => isForecastLate(w.forecast))
    .sort((a, b) => b.forecast.delayDays - a.forecast.delayDays || a.job.dispatchDate.localeCompare(b.job.dispatchDate));
}

// =====================================================================================
// Decision help for a date request
// =====================================================================================
export interface DecisionHint { key: 'forecast' | 'sales_order' | 'vendor' | 'history'; tone: Tone; title: string; text: string }

/** What the purchase team wants to know before it approves or rejects. Facts and an estimate, no recommendation. */
export function decisionHints(job: JobDetail, allJobs: Job[], today = todayISO()): DecisionHint[] {
  const request = job.pendingDateRequest;
  if (!request) return [];
  const hints: DecisionHint[] = [];
  const asked = request.requestedDate;

  const f = createForecaster(allJobs, today)(job);
  if (f) {
    const diff = daysBetween(asked, f.date);
    hints.push({
      key: 'forecast', title: `Forecast: about ${formatShort(f.date)}`, tone: diff >= FORECAST_WARN_DAYS ? 'amber' : 'green',
      text: diff >= FORECAST_WARN_DAYS ? `${formatShort(asked)} may be too early – the remaining stages usually take ${pluralDays(diff)} longer.`
        : diff <= -FORECAST_WARN_DAYS ? `The remaining stages usually take less time – about ${pluralDays(-diff)} before the requested date.`
          : `${formatShort(asked)} fits the usual time for the remaining stages.`,
    });
  }

  const others = allJobs.filter((j) => j.salesOrder.id === job.salesOrder.id && j.id !== job.id && !isJobCompleted(j));
  const lastOther = others.map((j) => j.dispatchDate).sort().at(-1);
  const before = [job.dispatchDate, ...others.map((j) => j.dispatchDate)].sort().at(-1)!;
  if (asked > before) {
    hints.push({
      key: 'sales_order', tone: 'amber', title: `${job.salesOrder.soNumber} would finish later`,
      text: `Last dispatch ${formatShort(before)} → ${formatShort(asked)} (${pluralDays(daysBetween(before, asked))} later).`,
    });
  } else {
    hints.push({
      key: 'sales_order', tone: 'green', title: 'No effect on the sales order',
      text: lastOther && lastOther >= asked ? `Another PO of ${job.salesOrder.soNumber} leaves on ${formatShort(lastOther)} anyway.`
        : `${job.salesOrder.soNumber} does not finish later.`,
    });
  }

  const performance = computeVendorPerformance(allJobs.filter((j) => j.vendorId === job.vendorId), today);
  if (performance.onTimeRate !== null) {
    const onTime = Math.round(performance.onTimeRate * performance.completedJobs);
    hints.push({
      key: 'vendor', // one or two POs are too few to call a vendor good or bad
      tone: performance.completedJobs < MIN_STAGE_SAMPLES ? 'grey' : performance.onTimeRate < 0.6 ? 'red' : performance.onTimeRate < 0.8 ? 'amber' : 'green',
      title: `${job.vendorName}: ${onTime} of ${performance.completedJobs} on time`, text: `Finished POs of the last ${PERFORMANCE_PERIOD_DAYS} days.`,
    });
  }

  const earlier = job.dateRequests.filter((r) => r.id !== request.id && r.status !== 'withdrawn');
  if (earlier.length > 0) {
    const approved = earlier.filter((r) => r.status === 'approved').length;
    hints.push({
      key: 'history', tone: 'amber', title: `Request number ${earlier.length + 1} for this PO`,
      text: `Before: ${approved} approved, ${earlier.length - approved} rejected. Original date ${formatShort(job.originalDispatchDate)}.`,
    });
  }
  return hints;
}

// =====================================================================================
// Insights page
// =====================================================================================
export interface WeekDelivery { start: string; onTime: number; late: number }

/** Dispatched POs per week, on time / late, the last `weeks` weeks incl. this one (oldest first). */
export function deliveriesPerWeek(jobs: Job[], weeks: number, today = todayISO()): WeekDelivery[] {
  const first = addDays(weekStart(today), -(weeks - 1) * 7);
  const list = Array.from({ length: weeks }, (_, i): WeekDelivery => ({ start: addDays(first, i * 7), onTime: 0, late: 0 }));
  for (const job of jobs) {
    const day = isJobCompleted(job) ? dispatchedOn(job) : undefined;
    if (!day || day < first || day > today) continue;
    const week = list[Math.floor(daysBetween(first, day) / 7)];
    if ((dispatchDelayDays(job) ?? 0) > 0) week.late++; else week.onTime++;
  }
  return list;
}

export interface VendorComparison { vendorId: string; vendorName: string; completed: number; onTime: number; rate: number; open: number; /** open POs that are late already or probably will be */ late: number }

/** Vendors with finished POs, lowest on-time rate first. */
export function compareVendors(jobs: Job[], today = todayISO()): VendorComparison[] {
  const forecast = createForecaster(jobs, today);
  const ids = [...new Set(jobs.map((j) => j.vendorId))];
  return ids.flatMap((vendorId) => {
    const own = jobs.filter((j) => j.vendorId === vendorId);
    const p = computeVendorPerformance(own, today);
    if (p.onTimeRate === null) return [];
    const open = own.filter((j) => !isJobCompleted(j));
    return [{
      vendorId, vendorName: own[0].vendorName, completed: p.completedJobs, onTime: Math.round(p.onTimeRate * p.completedJobs), rate: p.onTimeRate,
      open: open.length, late: open.filter((j) => computeHealth(j, today) === 'late' || isForecastLate(forecast(j))).length,
    }];
  }).sort((a, b) => a.rate - b.rate || b.completed - a.completed || a.vendorName.localeCompare(b.vendorName));
}
