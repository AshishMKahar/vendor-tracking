/**
 * What the scheduled database job does every morning at 08:00 (Phase 10: Supabase cron): log reminders 10 / 5 days before
 * dispatch, "became at risk" and "became late". Pure, works on the stored stage dates, so it can also rebuild past days
 * for the demo scenarios. Used by the scenarios and by "Next day" in demo mode.
 */
import { ActivityType, DISPATCH_POSITION, SURFACE_FINISH_POSITION } from '../interface/types';
import { REMINDER_DAYS_BEFORE_DISPATCH, RISK_DAYS_BEFORE_DISPATCH } from '../interface/rules';
import { activityText } from '../interface/texts';
import { addDays, dateOfTimestamp, formatShort, pluralDays } from '../../utils/dates';
import { MockJob } from './seed';

export interface DailyEvent { type: ActivityType; text: string }

export function dailyEvents(job: MockJob, day: string): DailyEvent[] {
  if (dateOfTimestamp(job.createdAt) >= day) return []; // did not exist that morning
  const dispatched = job.stages[DISPATCH_POSITION - 1].endDate;
  if (dispatched && dispatched < day) return [];
  const events: DailyEvent[] = [];

  for (const n of REMINDER_DAYS_BEFORE_DISPATCH) {
    if (day === addDays(job.dispatchDate, -n)) events.push({ type: 'reminder_sent', text: activityText.reminderSent(n, job.dispatchDate) });
  }
  // a PO that is not accepted has the status "new", never at risk / late (rules.ts computeHealth)
  if (!job.acceptedAt || dateOfTimestamp(job.acceptedAt) >= day) return events;

  const surfaceFinish = job.stages[SURFACE_FINISH_POSITION - 1].startDate;
  if (day === addDays(job.dispatchDate, -RISK_DAYS_BEFORE_DISPATCH) && (!surfaceFinish || surfaceFinish >= day)) {
    events.push({ type: 'became_at_risk', text: `${pluralDays(RISK_DAYS_BEFORE_DISPATCH)} to dispatch, Surface Finish not reached` });
  }
  if (day === addDays(job.dispatchDate, 1)) {
    const running = job.stages.find((s) => s.startDate && s.startDate < day && (!s.endDate || s.endDate >= day));
    events.push({ type: 'became_late', text: `Dispatch date ${formatShort(job.dispatchDate)} passed${running ? `, ${running.name} still running` : ''}` });
  }
  return events;
}
