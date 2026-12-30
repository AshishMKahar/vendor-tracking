/** C4 Excel (Phase 8): dates, reading the company format, export (+ optional columns), round trip, export filter. */
import {
  buildExportSheet, buildTemplateSheet, cellNumber, columnsSummaryText, columnStatusText, issueReason, dateChangesText, excelDateToISO, ExcelCell, excelSerialToISO,
  exportFilterText, inDispatchRange, isoToExcelSerial, matchesExportFilter, parseCompanySheet, ParsedSheet,
} from '../interface/excel';
import { JobDetail } from '../interface/types';
import { validateImportRows } from '../interface/rules';
import { d, makeJob, pendingRequest } from './helpers/makeJob';

/** What SheetJS gives us for a sheet: date cells as serial numbers. */
const asRead = (rows: ExcelCell[][]): unknown[][] =>
  rows.map((r) => r.map((c) => (c && typeof c === 'object' ? isoToExcelSerial(c.date) : c ?? '')));
const parsed = (aoa: unknown[][]) => {
  const p = parseCompanySheet(aoa);
  if ('error' in p) throw new Error(p.error);
  return p as ParsedSheet;
};

describe('Excel dates', () => {
  it('serial ↔ ISO (1900 date system, like the company file)', () => {
    expect(excelSerialToISO(46361)).toBe('2026-12-05');
    expect(excelSerialToISO(46361.75)).toBe('2026-12-05');
    expect(isoToExcelSerial('2026-12-05')).toBe(46361);
    expect(isoToExcelSerial('2024-02-29')).toBe(45351);
  });
  it('reads serials, ISO, day-first and month-name dates; keeps garbage for the check', () => {
    expect(excelDateToISO(46361)).toBe('2026-12-05');
    expect(excelDateToISO('46361')).toBe('2026-12-05');
    expect(excelDateToISO('2026-12-05')).toBe('2026-12-05');
    expect(excelDateToISO('05.12.2026')).toBe('2026-12-05');
    expect(excelDateToISO('5/12/2026')).toBe('2026-12-05');
    expect(excelDateToISO('05-Dec-2026')).toBe('2026-12-05');
    expect(excelDateToISO('5 December 26')).toBe('2026-12-05');
    expect(excelDateToISO('')).toBeUndefined();
    expect(excelDateToISO('soon')).toBe('soon');
    expect(excelDateToISO('31.02.2026')).toBe('31.02.2026'); // not a real day → reported as invalid
  });
  it('a huge number typed as a date does not crash; it is kept so the check reports "not a valid date" (bug #3)', () => {
    expect(excelSerialToISO(1e12)).toBeUndefined();
    expect(excelSerialToISO(-5)).toBeUndefined();
    expect(excelSerialToISO(0)).toBeUndefined();
    expect(excelSerialToISO(Number.NaN)).toBeUndefined();
    expect(excelSerialToISO(1)).toBe('1899-12-31'); // Excel shows 01 Jan 1900 (its 1900 leap-year quirk)
    expect(excelSerialToISO(2_958_465)).toBe('9999-12-31');
    expect(() => excelDateToISO(1e12)).not.toThrow();
    expect(excelDateToISO(1e12)).toBe('1000000000000');
    expect(excelDateToISO('99999999999')).toBe('99999999999');
  });
});

describe('C4 review texts (redesign 29 Dec)', () => {
  it('issueReason drops "Row n:" and "– row will be skipped."', () => {
    expect(issueReason('Row 9: PO date missing – row will be skipped.')).toBe('PO date missing');
    expect(issueReason('Row 13: quantity missing or not a whole number – row will be skipped.')).toBe('Quantity missing or not a whole number');
    expect(issueReason('Row 10: SO1 lists two different suppliers – all POs of one SO must go to the same vendor.'))
      .toBe('SO1 lists two different suppliers – all POs of one SO must go to the same vendor.');
  });
  it('columnsSummaryText: all found / which are missing', () => {
    const ok = { field: 'poNumber' as const, appLabel: 'PO number', status: 'matched' as const, emptyCount: 0 };
    expect(columnsSummaryText([ok])).toEqual({ ok: true, text: 'All required columns found' });
    expect(columnsSummaryText([ok, { field: 'poDate', appLabel: 'PO date', status: 'missing', emptyCount: 2 }]))
      .toEqual({ ok: false, text: '1 required column missing: PO date' });
  });
});

describe('Excel quantities (bug #1)', () => {
  it('reads thousands separators: international and Indian grouping', () => {
    expect(cellNumber(1000)).toBe(1000);
    expect(cellNumber('1000')).toBe(1000);
    expect(cellNumber('1,000')).toBe(1000);
    expect(cellNumber('12,345,678')).toBe(12345678);
    expect(cellNumber('1,00,000')).toBe(100000);
    expect(cellNumber('12,34,567')).toBe(1234567);
    expect(cellNumber(' 2 ')).toBe(2);
    expect(cellNumber('')).toBeUndefined();
    expect(cellNumber(null)).toBeUndefined();
  });
  it('anything ambiguous becomes NaN (reported as an error), never a silently wrong number', () => {
    for (const bad of ['1,5', '10,00', '1,0000', ',100', '1,000,00', '1.000', '12.345.678', 'abc']) {
      expect(cellNumber(bad)).toBeNaN();
    }
  });
  it('a row with quantity "1,000" is imported as 1000, "1,5" is reported', () => {
    const header = ['SO', 'Supplier', 'PO No', 'PO Date', 'Part ID', 'Qty', 'Current dispatch date'];
    const p = parsed([header,
      ['SO1', 'Vestal', 'PO1', 46361, 'P', '1,000', 46400],
      ['SO1', 'Vestal', 'PO2', 46361, 'P', '1,5', 46400]]);
    expect(p.rows.map((r) => r.quantity)).toEqual([1000, NaN]);
    const issues = validateImportRows(p.rows, [], []);
    expect(issues.filter((i) => i.rowNumber === p.rows[0].rowNumber)).toEqual([]);
    expect(issues.find((i) => i.rowNumber === p.rows[1].rowNumber)?.message).toMatch(/quantity/i);
  });
});

describe('parseCompanySheet – the company format (docs/company_excel_format.xlsx)', () => {
  // like the real file: header row, SOP/EOP row, one PO with some stage dates, empty formatted rows, no dispatch date
  const header = ['SL No', 'SO', 'Supplier', 'Supplier Contact', 'PO No', 'PO Date', 'Part ID', 'Qty', 'RM', '', 'Pre Machining', ''];
  const sub = ['', '', '', '', '', '', '', '', 'SOP', 'EOP', 'SOP', 'EOP'];
  const company = [header, sub, ['', 'SO2526/01543', 'Vestal', '', 'PO2627/03437', 46361, '511172001300 GUARD;SOCKET;', 2, 46361, 46361], [], ['', '', ''], []];

  it('finds the columns, skips the SOP/EOP row and empty rows, uses Excel row numbers; stage dates are not read', () => {
    const p = parsed(company);
    expect(p.headerRowNumber).toBe(1);
    expect(p.rows).toEqual([{
      rowNumber: 3, soNumber: 'SO2526/01543', supplier: 'Vestal', supplierContact: undefined, poNumber: 'PO2627/03437',
      poDate: '2026-12-05', part: '511172001300 GUARD;SOCKET;', quantity: 2, dispatchDate: undefined,
    }]);
    expect(p.missingFields).toEqual([]);
    expect(p.hasDispatchDates).toBe(false);
  });

  it('column statuses: matched, "Found · empty in n rows", optional dispatch dates not in file, stage columns not imported', () => {
    const p = parsed(company);
    const text = Object.fromEntries(p.columns.map((c) => [c.field ?? 'stages', columnStatusText(c)]));
    expect(text).toEqual({
      soNumber: 'Matched · 1 sales order', supplier: 'Matched', supplierContact: 'Found · empty in 1 row – OK, the PO is still imported', poNumber: 'Matched',
      poDate: 'Matched', part: 'Matched', quantity: 'Matched',
      plannedDispatchDate: 'Optional · not in file', currentDispatchDate: 'Optional · not in file', stages: 'Not imported (vendor field)',
    });
  });

  it('empty cells in a required column: "Found · empty in 2 rows – those rows are skipped"', () => {
    const p = parsed([['SO', 'Supplier', 'Supplier Contact', 'PO No', 'PO Date', 'Part ID', 'Qty'],
      ['SO-1', 'Vestal', '', 'PO-1', '', 'Bolt', 2], ['SO-1', 'Vestal', '', 'PO-2', '', 'Nut', 3]]);
    expect(columnStatusText(p.columns.find((c) => c.field === 'poDate')!)).toBe('Found · empty in 2 rows – those rows are skipped');
  });

  it('a mandatory column missing → "Missing column"; its rows are skipped by the check', () => {
    const p = parsed([['SO', 'Supplier', 'PO No', 'Part ID', 'Qty'], ['SO-1', 'Vestal', 'PO-1', 'Bolt', 2]]);
    expect(p.missingFields).toEqual(['supplierContact', 'poDate']);
    expect(columnStatusText(p.columns.find((c) => c.field === 'poDate')!)).toBe('Missing column');
    expect(validateImportRows(p.rows, [], []).map((i) => i.message)).toEqual(['Row 2: PO date missing – row will be skipped.']);
  });

  it('new POs need a dispatch date (entered in the preview); the check can defer it', () => {
    expect(validateImportRows(parsed(company).rows, [], []).map((i) => i.message))
      .toEqual(['Row 3: dispatch date missing – row will be skipped.']);
    expect(validateImportRows(parsed(company).rows, [], [], { deferDispatchDate: true })).toEqual([]);
    expect(validateImportRows(parsed(company).rows, [], ['PO2627/03437'])).toEqual([]); // existing PO → update
  });

  it('optional dispatch date columns: "Current" wins over "Planned"', () => {
    const p = parsed([['SO', 'Supplier', 'PO No', 'PO Date', 'Part ID', 'Qty', 'Planned dispatch date', 'Current dispatch date'],
      ['SO-1', 'Vestal', 'PO-1', 46361, 'Bolt', 2, '2026-12-20', '2026-12-24'],
      ['SO-1', 'Vestal', 'PO-2', 46361, 'Bolt', 2, '2026-12-20', '']]);
    expect(p.hasDispatchDates).toBe(true);
    expect(p.rows.map((r) => r.dispatchDate)).toEqual(['2026-12-24', '2026-12-20']);
    expect(columnStatusText(p.columns.find((c) => c.field === 'plannedDispatchDate')!)).toBe('Matched · optional column');
  });

  it('not the company sheet → clear error', () => {
    expect(parseCompanySheet([['Name', 'Price'], ['Bolt', 3]])).toEqual({
      error: 'No header row with "PO No" found in the first sheet – is this the company tracking sheet?',
    });
  });

  it('header names are matched loosely (case, dots, spaces); quantity text that is no number stays invalid', () => {
    const p = parsed([['so no.', 'SUPPLIER', 'Contact', 'po  number', 'PO date', 'part', 'Quantity'],
      ['SO-1', 'Vestal', '', 'PO-1', '05.12.2026', 'Bolt', 'two']]);
    expect(p.missingFields).toEqual([]);
    expect(p.rows[0]).toMatchObject({ soNumber: 'SO-1', poNumber: 'PO-1', poDate: '2026-12-05' });
    expect(Number.isNaN(p.rows[0].quantity)).toBe(true);
  });
});

function detail(overrides = {}): JobDetail {
  const job = makeJob({ id: 'j1', completed: 2, running: true, dispatchDate: d(10), ...overrides });
  return {
    ...job,
    vendor: { id: job.vendorId, name: 'Vestal', contactPerson: 'Contact person', phone: '+91 00000 00001' },
    updates: [],
    dateRequests: [],
  };
}

const COMPANY_HEADER = ['SL No', 'SO', 'Supplier', 'Supplier Contact', 'PO No', 'PO Date', 'Part ID', 'Qty'];

describe('export in the company format', () => {
  it('exactly the company header: 8 columns + 13 stages (SOP/EOP), "RM", only stage names merged', () => {
    const sheet = buildTemplateSheet();
    const [top, sub] = sheet.rows;
    expect(top).toHaveLength(8 + 13 * 2);
    expect(top.slice(0, 8)).toEqual(COMPANY_HEADER);
    expect(top.slice(8, 12)).toEqual(['RM', null, 'Pre Machining', null]);
    expect(sub.slice(0, 12)).toEqual([null, null, null, null, null, null, null, null, 'SOP', 'EOP', 'SOP', 'EOP']);
    expect(top.at(-2)).toBe('Dispatch');
    expect(sheet.merges).toHaveLength(13);
    expect(sheet.merges[0]).toEqual({ s: { r: 0, c: 8 }, e: { r: 0, c: 9 } });
    expect(sheet.rows).toHaveLength(2);
  });

  it('a PO row: company fields and stage dates as real dates, nothing else', () => {
    const job = detail();
    const row = buildExportSheet([job]).rows[2];
    expect(row).toHaveLength(34);
    expect(row.slice(0, 8)).toEqual([1, 'SO2526/01543', 'Vestal', 'Contact person · +91 00000 00001', job.poNumber,
      { date: job.poDate }, job.part, 2]);
    expect(row.slice(8, 12)).toEqual([{ date: job.stages[0].startDate }, { date: job.stages[0].endDate },
      { date: job.stages[1].startDate }, { date: job.stages[1].endDate }]);
    expect(row.slice(-2)).toEqual([null, null]); // Dispatch not started
  });

  it('optional columns at the end: planned + current dispatch date, date change history', () => {
    const base = detail({ originalDispatchDate: d(8) });
    const job = { ...base, dateRequests: [{ ...pendingRequest(base, d(13)), createdAt: `${d(-1)}T09:00:00`, status: 'rejected' as const, decisionComment: 'Customer needs it' }] };
    const sheet = buildExportSheet([job], { dispatchDates: true, dateHistory: true });
    expect(sheet.rows[0].slice(34)).toEqual(['Planned dispatch date', 'Current dispatch date', 'Dispatch date changes']);
    expect(sheet.rows[2].slice(34, 36)).toEqual([{ date: d(8) }, { date: d(10) }]);
    expect(dateChangesText(job)).toBe('07 Dec: 18 Dec → 21 Dec · Supplier / material delay · rejected ("Customer needs it")');
    expect(sheet.merges).toHaveLength(13);
  });

  it('round trip: an export (with dispatch dates) can be imported again – same values, no issues, every PO an update', () => {
    const jobs = [detail(), detail({ id: 'j2', completed: 0, running: false, dispatchDate: d(20) })];
    const p = parsed(asRead(buildExportSheet(jobs, { dispatchDates: true, dateHistory: true }).rows));
    expect(p.missingFields).toEqual([]);
    expect(p.rows.map((r) => [r.rowNumber, r.poNumber, r.poDate, r.dispatchDate, r.quantity]))
      .toEqual(jobs.map((j, i) => [i + 3, j.poNumber, j.poDate, j.dispatchDate, j.quantity]));
    expect(validateImportRows(p.rows, [jobs[0].salesOrder], jobs.map((j) => j.poNumber))).toEqual([]);
  });
});

describe('export filter (which POs)', () => {
  const active = makeJob({ id: 'a', completed: 2, dispatchDate: d(5) });
  const done = makeJob({ id: 'b', completed: 13, lastCompletedEnd: d(-2), dispatchDate: d(-1) });
  const base = makeJob({ id: 'c', completed: 1, dispatchDate: d(20) });
  const other = { ...base, vendorId: 'v-other', salesOrder: { ...base.salesOrder, soNumber: 'SO2627/09999', vendorId: 'v-other' } };

  it('status, vendor, sales order and dispatch date range', () => {
    const ids = (f: Parameters<typeof matchesExportFilter>[1]) => [active, done, other].filter((j) => matchesExportFilter(j, f)).map((j) => j.id);
    expect(ids({ status: 'active' })).toEqual(['a', 'c']);
    expect(ids({ status: 'completed' })).toEqual(['b']);
    expect(ids({ status: 'all', vendorId: 'v-other' })).toEqual(['c']);
    expect(ids({ status: 'all', soNumber: 'so2526/01543' })).toEqual(['a', 'b']); // case ignored
    expect(ids({ status: 'all', from: d(0), to: d(10) })).toEqual(['a']);
  });

  it('dispatch date range (open ends allowed) and the match line', () => {
    expect(inDispatchRange({ dispatchDate: d(5) }, d(0), d(10))).toBe(true);
    expect(inDispatchRange({ dispatchDate: d(15) }, d(0), d(10))).toBe(false);
    expect(inDispatchRange({ dispatchDate: d(-5) }, undefined, d(0))).toBe(true);
    expect(exportFilterText({ status: 'active' })).toBe('Active POs');
    expect(exportFilterText({ status: 'all', vendorId: 'v', soNumber: 'SO-1', from: '2026-12-01', to: '2026-12-31' }, 'Vestal'))
      .toBe('All POs · Vestal · SO-1 · dispatch 01 Dec – 31 Dec');
  });
});

describe('importUpdateChanges (C4 update rows, 29 Dec)', () => {
  const { importUpdateChanges, importChangesText } = jest.requireActual('../interface/excel') as typeof import('../interface/excel');
  const existing = { part: 'GUARD', quantity: 2, poDate: '2026-12-19' };
  const row = { rowNumber: 4, poNumber: 'PO-1', soNumber: 'SO-1', supplier: 'Vestal', part: ' GUARD ', quantity: 2, poDate: '2026-12-19' };
  it('lists what the file changes: Part / Qty / PO date only', () => {
    expect(importUpdateChanges(row, existing)).toEqual([]);
    expect(importChangesText([])).toBe('No changes – same as in the app');
    const changes = importUpdateChanges({ ...row, part: 'BASE', quantity: 3, poDate: '2026-12-20', dispatchDate: '2027-05-01' }, existing);
    expect(changes.map((c) => c.field)).toEqual(['part', 'quantity', 'poDate']); // the dispatch date is never an update
    expect(importChangesText(changes)).toBe('Changes: Part GUARD → BASE · Qty 2 → 3 · PO date 19 Dec 2026 → 20 Dec 2026');
    expect(importChangesText(changes.slice(1, 2), true)).toBe('Changed: Qty 2 → 3');
  });
});

describe('importRowProblems (C4 rows table: all bad cells of a skipped row)', () => {
  const { importRowProblems } = jest.requireActual('../interface/excel') as typeof import('../interface/excel');
  const issue = { rowNumber: 3, code: 'MISSING_FIELD', field: 'part', message: 'Row 3: part missing – row will be skipped.' } as const;
  it('adds the cells the rules did not reach and names each column', () => {
    const row = { rowNumber: 3, poNumber: 'PO-1', poDate: '05.13.2026', soNumber: 'SO-1', supplier: 'Vestal' };
    expect(importRowProblems(row, issue, [], 'two')).toEqual([
      { field: 'part', comment: 'Part: empty – required' },
      { field: 'poDate', comment: 'PO date: not a valid date' },
      { field: 'quantity', comment: 'Qty: must be a whole number, e.g. 4' },
    ]);
  });
});

describe('importProblemComment (C4 rows table, 29 Dec)', () => {
  const { importProblemComment } = jest.requireActual('../interface/excel') as typeof import('../interface/excel');
  const issue = (code: string, field?: string, message = 'Row 3: x – row will be skipped.') =>
    ({ rowNumber: 3, code, field, message }) as Parameters<typeof importProblemComment>[0];
  it('says why the marked cell stops the row', () => {
    expect(importProblemComment(issue('MISSING_FIELD', 'part'))).toBe('Required – the cell is empty');
    expect(importProblemComment(issue('MISSING_FIELD', 'quantity'), '1.000')).toBe('“1.000” – 1 or 1000? Write the number without dots');
    expect(importProblemComment(issue('MISSING_FIELD', 'quantity'), 'two')).toBe('Must be a whole number, e.g. 4');
    expect(importProblemComment(issue('INVALID_DATE', 'poDate'))).toBe('Not a valid date');
    expect(importProblemComment(issue('INVALID_DATE', 'dispatchDate', 'Row 3: dispatch date is more than 2 years away (check the date) – row will be skipped.')))
      .toBe('More than 2 years away – probably a typo');
    expect(importProblemComment(issue('DUPLICATE_PO', 'poNumber'))).toBe('This PO number is already in an earlier row');
    expect(importProblemComment(issue('NOT_ALLOWED', 'soNumber', 'Row 5: PO-1 belongs to SO-1 in the app, not SO-2 (a PO cannot move to another sales order) – row will be skipped.')))
      .toBe('PO-1 belongs to SO-1 in the app, not SO-2 (a PO cannot move to another sales order)');
  });
});
