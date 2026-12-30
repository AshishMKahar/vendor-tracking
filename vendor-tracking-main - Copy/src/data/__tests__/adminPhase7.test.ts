/** Phase 7 helpers: C5 colors + texts, C6 categories and open state. */
import { ActivityEvent, ActivityType, DataError, errorMessages, messageFor } from '../interface/types';
import {
  activityCategory, avgDelayTone, hasUnreviewedUpdate, lastVendorUpdate, matchesOverviewFilter, missingPurchaseOrderFields,
  onTimeTone, openActivityIds, overviewCounts,
} from '../interface/rules';
import { avgDelayText, dateRequestSummaryText, percentText, vendorContactText } from '../interface/texts';
import { D, d, makeJob, pendingRequest } from './helpers/makeJob';

describe('C5 colors (Q23)', () => {
  it('on-time: amber below 80%, red below 60%, none without data', () => {
    expect(onTimeTone(0.9)).toBeNull();
    expect(onTimeTone(0.8)).toBeNull();
    expect(onTimeTone(0.75)).toBe('amber');
    expect(onTimeTone(0.57)).toBe('red');
    expect(onTimeTone(null)).toBeNull();
  });
  it('average delay: amber above 1 day, red above 2 days', () => {
    expect(avgDelayTone(0.8)).toBeNull();
    expect(avgDelayTone(1)).toBeNull();
    expect(avgDelayTone(1.6)).toBe('amber');
    expect(avgDelayTone(3.1)).toBe('red');
    expect(avgDelayTone(null)).toBeNull();
  });
});

describe('C5 texts', () => {
  it('percentText / avgDelayText', () => {
    expect(percentText(0.896)).toBe('90%');
    expect(percentText(null)).toBe('–');
    expect(avgDelayText(0.25)).toBe('0.3 d');
    expect(avgDelayText(0, true)).toBe('0 days');
    expect(avgDelayText(1, true)).toBe('1 day');
    expect(avgDelayText(1.4, true)).toBe('1.4 days');
    expect(avgDelayText(null)).toBe('–');
  });
  it('dateRequestSummaryText', () => {
    expect(dateRequestSummaryText({ total: 2, pending: 1, approved: 0, rejected: 1 })).toBe('2 (1 rejected, 1 pending)');
    expect(dateRequestSummaryText({ total: 0, pending: 0, approved: 0, rejected: 0 })).toBe('0');
  });
  it('vendorContactText', () => {
    expect(vendorContactText({ contactPerson: 'Contact person', phone: '+91 00000 00001' })).toBe('Contact person · +91 00000 00001');
    expect(vendorContactText({})).toBe('—');
  });
});

describe('messageFor shows the detail (feedback 22 Dec: "I don\'t see what is required")', () => {
  it('code message + detail', () => {
    expect(messageFor(new DataError('MISSING_FIELD', 'Missing: PO number, quantity'))).toBe(
      'Please fill in all required fields. Missing: PO number, quantity.',
    );
  });
  it('without a detail: only the code message; unknown errors: generic text', () => {
    expect(messageFor(new DataError('MISSING_FIELD'))).toBe('Please fill in all required fields.');
    expect(messageFor(new Error('boom'))).toBe(errorMessages.UNKNOWN);
  });
});

describe('missingPurchaseOrderFields (C7 red fields)', () => {
  const so = [{ id: 'so-1', soNumber: 'SO2526/01543', vendorId: 'v-vestal', vendorName: 'Vestal' }];
  it('empty form: everything except the vendor (no SO yet)', () => {
    expect(missingPurchaseOrderFields({ quantity: NaN }, so)).toEqual(['poNumber', 'soNumber', 'part', 'quantity', 'poDate', 'dispatchDate']);
  });
  it('a new SO needs a vendor; an existing SO brings its vendor', () => {
    const base = { poNumber: 'P1', part: 'X', quantity: 2, poDate: D, dispatchDate: d(9) };
    expect(missingPurchaseOrderFields({ ...base, soNumber: 'SO-NEW' }, so)).toEqual(['vendorId']);
    expect(missingPurchaseOrderFields({ ...base, soNumber: ' so2526/01543 ' }, so)).toEqual([]);
  });
  it('quantity must be a whole number above 0', () => {
    const base = { poNumber: 'P1', soNumber: 'SO2526/01543', part: 'X', poDate: D, dispatchDate: d(9) };
    expect(missingPurchaseOrderFields({ ...base, quantity: 1.5 }, so)).toEqual(['quantity']);
    expect(missingPurchaseOrderFields({ ...base, quantity: 0 }, so)).toEqual(['quantity']);
  });
});

describe('C6 activityCategory', () => {
  it('maps every type to a chip group', () => {
    const cases: [ActivityType, string][] = [
      ['became_late', 'late'], ['became_at_risk', 'at_risk'], ['reminder_sent', 'reminder'],
      ['stage_completed', 'upload'], ['progress_update', 'upload'],
      ['date_request_created', 'date_request'], ['date_request_rejected', 'date_request'], ['date_request_withdrawn', 'date_request'],
      ['job_created', 'new_po'], ['job_accepted', 'accepted'], ['stage_started', 'stage_started'],
      ['escalated', 'escalated'], ['po_edited', 'po_change'], ['po_cancelled', 'po_change'],
    ];
    for (const [type, cat] of cases) expect(activityCategory(type)).toBe(cat);
  });
});

describe('C6 openActivityIds', () => {
  let n = 0;
  const ev = (type: ActivityType, jobId: string, createdAt: string): ActivityEvent => ({
    id: `e${++n}`, type, jobId, poNumber: '', soNumber: '', vendorId: '', vendorName: '', text: '', createdAt,
  });
  const late = makeJob({ id: 'late', completed: 7, running: true, dispatchDate: d(-1) });
  const atRisk = makeJob({ id: 'risk', completed: 2, running: true, dispatchDate: d(3) });
  const reqBase = makeJob({ id: 'req', completed: 4, running: true, dispatchDate: d(10) });
  const withRequest = { ...reqBase, pendingDateRequest: pendingRequest(reqBase) };
  const onTrack = makeJob({ id: 'ok', completed: 4, running: true, dispatchDate: d(10) });

  it('open while the situation lasts; only the newest event of a kind per PO', () => {
    const lateOld = ev('became_late', 'late', `${d(-3)}T08:00:00`);
    const lateNew = ev('became_late', 'late', `${D}T08:00:00`);
    const risk = ev('became_at_risk', 'risk', `${d(-2)}T08:00:00`);
    const req = ev('date_request_created', 'req', `${D}T07:55:00`);
    const upload = ev('progress_update', 'late', `${d(-1)}T16:10:00`);
    const open = openActivityIds([lateOld, lateNew, risk, req, upload], [late, atRisk, withRequest], D);
    expect([...open].sort()).toEqual([lateNew.id, risk.id, req.id].sort());
  });
  it('done once the PO is no longer late / at risk / waiting for a decision', () => {
    const events = [
      ev('became_late', 'ok', `${d(-3)}T08:00:00`), ev('became_at_risk', 'ok', `${d(-4)}T08:00:00`),
      ev('date_request_created', 'ok', `${d(-2)}T10:00:00`),
    ];
    expect(openActivityIds(events, [onTrack], D).size).toBe(0);
  });
});

// ---------- feedback 23 Dec: C1 "Last update" column + "Not reviewed" filter ----------
describe('C1 last vendor update and "Not reviewed"', () => {
  const ev = (jobId: string, type: ActivityType, createdAt: string, text: string = type): ActivityEvent =>
    ({ id: `${jobId}-${type}-${createdAt}`, jobId, type, createdAt, text } as ActivityEvent);

  it('lastVendorUpdate: newest vendor event wins; admin events and other POs are ignored', () => {
    const job = makeJob({ id: 'j1', acceptedAt: `${d(-5)}T09:00:00` });
    const events = [
      ev('j1', 'progress_update', `${d(-1)}T16:10:00`, 'Progress photo · Bending'),
      ev('j1', 'escalated', `${D}T08:00:00`, 'Escalated'), // admin – not a vendor update
      ev('j2', 'stage_completed', `${D}T09:00:00`), // other PO
      ev('j1', 'stage_started', `${d(-2)}T10:00:00`),
    ];
    expect(lastVendorUpdate(job, events)).toEqual({ at: `${d(-1)}T16:10:00`, text: 'Progress photo · Bending' });
  });

  it('lastVendorUpdate: falls back to accepted / lastUpdateAt, null if the vendor did nothing', () => {
    expect(lastVendorUpdate(makeJob({ status: 'new' }), [])).toBeNull();
    expect(lastVendorUpdate(makeJob({ acceptedAt: `${d(-3)}T09:00:00` }), []))
      .toEqual({ at: `${d(-3)}T09:00:00`, text: 'Job accepted by the vendor' });
    expect(lastVendorUpdate(makeJob({ acceptedAt: `${d(-3)}T09:00:00`, lastUpdateAt: `${d(-1)}T11:00:00` }), []))
      .toEqual({ at: `${d(-1)}T11:00:00`, text: 'Progress update' });
  });

  it('hasUnreviewedUpdate + the "unreviewed" filter and count', () => {
    const fresh = makeJob({ lastVendorActivityAt: `${D}T07:55:00`, reviewedAt: `${d(-1)}T12:00:00` });
    const seen = makeJob({ lastVendorActivityAt: `${d(-2)}T10:00:00`, reviewedAt: `${d(-1)}T12:00:00` });
    const neverOpened = makeJob({ lastVendorActivityAt: `${d(-2)}T10:00:00` });
    const nothing = makeJob({ status: 'new' });
    expect([fresh, seen, neverOpened, nothing].map(hasUnreviewedUpdate)).toEqual([true, false, true, false]);
    expect(matchesOverviewFilter(fresh, 'unreviewed', D)).toBe(true);
    expect(overviewCounts([fresh, seen, neverOpened, nothing], D).unreviewed).toBe(2);
  });
});
