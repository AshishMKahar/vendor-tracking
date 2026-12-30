import {
  addMonths, dispatchCalendar, groupByDate, monthTitle, monthWeeks, vendorCalendar, weekDays, weeklyLoad, weekNumber, weekStart,
} from '@/data';
import { D, d, makeJob, pendingRequest } from './helpers/makeJob';

describe('weeks and months', () => {
  it('weeks start on Monday and cover the month', () => {
    expect(weekStart(D)).toBe('2026-12-07');
    expect(weekStart('2026-12-13')).toBe('2026-12-07'); // Sunday
    expect(weekDays(D)).toHaveLength(7);
    const weeks = monthWeeks('2026-12-15');
    expect([weeks[0][0], weeks.at(-1)![6]]).toEqual(['2026-11-30', '2027-01-03']);
    expect(monthWeeks('2027-02-01')).toHaveLength(4); // starts on a Monday, 28 days
  });
  it('month steps, title and week number across the year', () => {
    expect(addMonths('2026-12-01', 1)).toBe('2027-01-01');
    expect(addMonths('2027-01-01', -1)).toBe('2026-12-01');
    expect(monthTitle(D)).toBe('December 2026');
    expect([weekNumber(D), weekNumber('2027-01-01'), weekNumber('2027-01-04')]).toEqual([50, 53, 1]);
  });
});

describe('vendor calendar (V10)', () => {
  it('running today, dispatch, reminders and completed stages', () => {
    const job = makeJob({ completed: 4, running: true, dispatchDate: d(10), poDate: d(-10) });
    const day = groupByDate(vendorCalendar([job], D));
    expect(day.get(D)!.map((e) => e.kind)).toEqual(['running', 'reminder']); // 10 days before dispatch = today
    expect(day.get(d(10))!.map((e) => e.kind)).toEqual(['dispatch']);
    expect(day.get(d(5))![0].title).toContain('Reach Surface Finish');
    expect(vendorCalendar([job], D).filter((e) => e.kind === 'stage_completed')).toHaveLength(4);
  });
  it('late: red on the dispatch date, no reminders; Surface Finish reached: no 5-day reminder', () => {
    const late = vendorCalendar([makeJob({ completed: 4, running: true, dispatchDate: d(-1) })], D);
    expect(late.find((e) => e.date === d(-1) && e.kind === 'late')).toBeTruthy();
    expect(late.some((e) => e.kind === 'reminder')).toBe(false);
    const almost = vendorCalendar([makeJob({ completed: 10, running: true, dispatchDate: d(8), poDate: d(-30) })], D);
    expect(almost.filter((e) => e.kind === 'reminder').map((e) => e.date)).toEqual([d(-2)]);
  });
  it('completed job: only what happened', () => {
    const kinds = new Set(vendorCalendar([makeJob({ completed: 13, dispatchDate: d(-2) })], D).map((e) => e.kind));
    expect(kinds).toEqual(new Set(['stage_completed', 'dispatched']));
  });
});

describe('portal calendar (C3)', () => {
  it('dispatched POs on the real day, open requests as an extra entry', () => {
    const sent = makeJob({ completed: 13, dispatchDate: d(-5), lastCompletedEnd: d(-2) });
    const open = makeJob({ completed: 3, running: true, dispatchDate: d(4) });
    open.pendingDateRequest = pendingRequest(open, d(9));
    const list = dispatchCalendar([sent, open], D);
    expect(list.map((e) => [e.date, e.requested])).toEqual([[d(-2), false], [d(4), false], [d(9), true]]);
  });
  it('workload: late POs count in this week, dispatched ones never', () => {
    const jobs = [
      makeJob({ completed: 3, running: true, dispatchDate: d(-20) }), makeJob({ completed: 13, dispatchDate: D }),
      makeJob({ completed: 3, running: true, dispatchDate: '2026-12-13' }), makeJob({ completed: 3, running: true, dispatchDate: '2026-12-14' }),
    ];
    expect(weeklyLoad(jobs, 3, D).map((w) => [w.week, w.open, w.late])).toEqual([[50, 2, 1], [51, 1, 0], [52, 0, 0]]);
  });
});
