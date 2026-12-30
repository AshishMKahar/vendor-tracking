/**
 * The Excel files of the test plan (docs/Test_Plan.pdf, docs/samples/test-plan/T1 … T5 – npm run sample:excel),
 * read with SheetJS exactly like the portal and checked against the demo data. If this fails, the PDF is wrong.
 * @jest-environment node
 */
import * as XLSX from 'xlsx';
import { firstSheetRows } from '../../platform/excel.web';
import { columnsSummaryText, importChangesText, importProblemComment, importRowProblems, importUpdateChanges, parseCompanySheet, ParsedSheet } from '../interface/excel';
import { summarizeImport, validateImportRows } from '../interface/rules';
import { MockDataService } from '../mock/MockDataService';
import { addDays, setTodayOverride, todayISO } from '../../utils/dates';
import { TEST_PLAN_DIR, TEST_PLAN_FILES } from './helpers/testPlanExcel';

/** T3 row 4: only the quantity differs from the demo (the PO date is the same – both are relative to the day of generation). */
const CHANGES_03437 = 'Changes: Qty 2 → 3';

function read(name: string): ParsedSheet {
  const f = TEST_PLAN_FILES.find((x) => x.file.startsWith(name))!;
  const sheet = firstSheetRows(XLSX.readFile(`${process.cwd()}/${TEST_PLAN_DIR}/${f.file}`))!;
  const parsed = parseCompanySheet(sheet.rows, sheet.firstRowNumber);
  if ('error' in parsed) throw new Error(parsed.error);
  return parsed;
}

async function demo() {
  const s = new MockDataService(undefined, { delayMs: [0, 0] });
  await s.signIn('admin@demo.local', 'demo1234');
  const jobs = await s.listAllJobs();
  return {
    s,
    salesOrders: [...new Map(jobs.map((j) => [j.salesOrder.soNumber, j.salesOrder])).values()],
    poNumbers: jobs.map((j) => j.poNumber),
    poSo: Object.fromEntries(jobs.map((j) => [j.poNumber.toUpperCase(), j.salesOrder.soNumber])),
    vendors: (await s.listVendors()).map((v) => v.vendor.name),
  };
}

/** What the C4 review page shows: issues + counts (same call as useExcel). */
async function review(name: string) {
  const p = read(name);
  const d = await demo();
  const issues = validateImportRows(p.rows, d.salesOrders, d.poNumbers, { deferDispatchDate: true, existingPoSalesOrders: d.poSo });
  return { p, d, issues, messages: issues.map((i) => i.message), summary: summarizeImport(p.rows, issues, d.poNumbers, d.vendors) };
}

// The files keep the dates of the day they were written, the demo data follows today: from the next day on T3 would also
// show a changed PO date. So "today" is the day of the files (PO 03437 is ordered 10 days before it, see testPlanExcel.ts).
beforeAll(() => setTodayOverride(addDays(read('T3').rows.find((r) => r.poNumber === 'PO2627/03437')!.poDate!, 10)));
afterAll(() => setTodayOverride(null));

describe('test plan Excel files (docs/Test_Plan.pdf)', () => {
  it('T1 clean company format: 3 new POs, nothing skipped; after entering a date all 3 are created', async () => {
    const { p, d, messages, summary } = await review('T1');
    expect(columnsSummaryText(p.columns).text).toBe('All required columns found');
    expect(p.hasDispatchDates).toBe(false);
    expect(messages).toEqual([]);
    expect(summary).toEqual({ newPos: 3, updated: 0, withErrors: 0, newVendors: [] });
    const result = await d.s.importPurchaseOrders(p.rows.map((r) => ({ ...r, dispatchDate: addDays(todayISO(), 30) })));
    expect(result).toMatchObject({ created: 3, updated: 0, skipped: 0, vendorsCreated: 0 });
  });

  it('T2 clean with dispatch dates: 3 new POs, 1 new vendor "Demo Coil Works", quantity "1,000" = 1000', async () => {
    const { p, d, messages, summary } = await review('T2');
    expect(p.hasDispatchDates).toBe(true);
    expect(messages).toEqual([]);
    expect(summary).toEqual({ newPos: 3, updated: 0, withErrors: 0, newVendors: ['Demo Coil Works'] });
    expect(p.rows[0].quantity).toBe(1000);
    const result = await d.s.importPurchaseOrders(p.rows);
    expect(result).toMatchObject({ created: 3, skipped: 0, vendorsCreated: 1 });
  });

  it('T3 some errors: 2 new + 1 update, 3 skipped (other SO, part missing, quantity "1.000")', async () => {
    const { d, p, messages, summary } = await review('T3');
    expect(messages).toEqual([
      'Row 5: PO2627/03512 belongs to SO2526/01543 in the app, not SO2526/01555 (a PO cannot move to another sales order) – row will be skipped.',
      'Row 6: part missing – row will be skipped.',
      'Row 7: quantity missing or not a whole number – row will be skipped.',
    ]);
    expect(summary).toEqual({ newPos: 2, updated: 1, withErrors: 3, newVendors: [] });
    // the update row says what it changes (test plan B4)
    const job = (await d.s.listAllJobs()).find((j) => j.poNumber === 'PO2627/03437')!;
    const update = p.rows.find((r) => r.poNumber === 'PO2627/03437')!;
    expect(importChangesText(importUpdateChanges(update, job))).toBe(CHANGES_03437);
    const rows = p.rows.map((r) => (r.rowNumber === 3 || r.rowNumber === 8 ? { ...r, dispatchDate: addDays(todayISO(), 30) } : r));
    expect(await d.s.importPurchaseOrders(rows)).toMatchObject({ created: 2, updated: 1, skipped: 3 });
  });

  it('T4 all errors: 13 rows, every one skipped – one per import check', async () => {
    const { messages, summary } = await review('T4');
    expect(messages).toEqual([
      'Row 3: PO number missing – row will be skipped.',
      'Row 4: PO date missing – row will be skipped.',
      'Row 5: PO date is not a valid date – row will be skipped.',
      'Row 6: SO missing – row will be skipped.',
      'Row 7: supplier missing – row will be skipped.',
      'Row 8: part missing – row will be skipped.',
      'Row 9: quantity missing or not a whole number – row will be skipped.',
      'Row 10: quantity missing or not a whole number – row will be skipped.',
      'Row 11: PO2627/10016 appears more than once in the file – row will be skipped.',
      'Row 12: SO2526/01543 lists two different suppliers – all POs of one SO must go to the same vendor.',
      'Row 13: PO2627/03498 belongs to SO2526/01555 in the app, not SO2526/01571 (a PO cannot move to another sales order) – row will be skipped.',
      'Row 14: dispatch date is more than 2 years away (check the date) – row will be skipped.',
      'Row 15: PO date is not a valid date – row will be skipped.',
    ]);
    expect(summary).toEqual({ newPos: 0, updated: 0, withErrors: 13, newVendors: [] });
  });

  it('T4 rows table: the marked cell and the comment per row (the table in the PDF)', async () => {
    const { p, issues } = await review('T4');
    expect(issues.map((i) => [i.rowNumber, i.field, importProblemComment(i, p.quantityText[i.rowNumber])])).toEqual([
      [3, 'poNumber', 'Required – the cell is empty'],
      [4, 'poDate', 'Required – the cell is empty'],
      [5, 'poDate', 'Not a valid date'],
      [6, 'soNumber', 'Required – the cell is empty'],
      [7, 'supplier', 'Required – the cell is empty'],
      [8, 'part', 'Required – the cell is empty'],
      [9, 'quantity', 'Must be a whole number, e.g. 4'],
      [10, 'quantity', '“1.000” – 1 or 1000? Write the number without dots'],
      [11, 'poNumber', 'This PO number is already in an earlier row'],
      [12, 'supplier', 'SO2526/01543 lists two different suppliers – all POs of one SO must go to the same vendor.'],
      [13, 'soNumber', 'PO2627/03498 belongs to SO2526/01555 in the app, not SO2526/01571 (a PO cannot move to another sales order)'],
      [14, 'dispatchDate', 'More than 2 years away – probably a typo'],
      [15, 'poDate', 'Not a valid date'],
    ]);
  });

  it('T5 wrong columns: "2 required columns missing: PO date, Quantity", the row is skipped', async () => {
    const { p, messages } = await review('T5');
    expect(columnsSummaryText(p.columns)).toEqual({ ok: false, text: '2 required columns missing: PO date, Quantity' });
    expect(messages).toEqual(['Row 3: PO date missing – row will be skipped.']);
  });

  it('T5 rows table: BOTH missing columns are marked and named (the rules stop at the first one)', async () => {
    const { p, issues } = await review('T5');
    expect(importRowProblems(p.rows[0], issues[0], p.columns, p.quantityText[p.rows[0].rowNumber])).toEqual([
      { field: 'poDate', comment: 'PO date: no such column in the file' },
      { field: 'quantity', comment: 'Qty: no such column in the file' },
    ]);
  });

  it('T4 rows table: every row has exactly its one planned problem', async () => {
    const { p, issues } = await review('T4');
    const rows = new Map(p.rows.map((r) => [r.rowNumber, r]));
    expect(issues.map((i) => importRowProblems(rows.get(i.rowNumber)!, i, p.columns, p.quantityText[i.rowNumber]).map((x) => x.comment))).toEqual([
      ['PO: empty – required'], ['PO date: empty – required'], ['PO date: not a valid date'], ['SO: empty – required'],
      ['Vendor: empty – required'], ['Part: empty – required'], ['Qty: must be a whole number, e.g. 4'],
      ['Qty: “1.000” – 1 or 1000? Write the number without dots'], ['PO: this PO number is already in an earlier row'],
      ['Vendor: SO2526/01543 lists two different suppliers – all POs of one SO must go to the same vendor.'],
      ['SO: PO2627/03498 belongs to SO2526/01555 in the app, not SO2526/01571 (a PO cannot move to another sales order)'],
      ['Dispatch date: more than 2 years away – probably a typo'], ['PO date: not a valid date'],
    ]);
  });
});
