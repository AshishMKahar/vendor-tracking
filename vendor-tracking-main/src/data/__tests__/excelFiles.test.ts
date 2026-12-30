/**
 * C4 with the real files: docs/company_excel_format.xlsx (the company format, source of truth since 23 Dec) and
 * docs/samples/vendor-tracking-sample.xlsx (npm run sample:excel) – read with SheetJS exactly like the portal.
 * @jest-environment node
 */
import * as XLSX from 'xlsx';
import { firstSheetRows } from '../../platform/excel.web';
import { buildTemplateSheet, columnStatusText, parseCompanySheet, ParsedSheet } from '../interface/excel';
import { summarizeImport, validateImportRows } from '../interface/rules';
import { MockDataService } from '../mock/MockDataService';
import { addDays, todayISO } from '../../utils/dates';
import { SAMPLE_FILE, SAMPLE_NEW_ROWS } from './helpers/sampleExcel';

const COMPANY_FILE = 'docs/company_excel_format.xlsx';

function readRows(file: string) {
  const sheet = firstSheetRows(XLSX.readFile(`${process.cwd()}/${file}`)); // jest runs from the project folder
  if (!sheet) throw new Error(`${file}: no sheet`);
  return sheet;
}

function read(file: string): ParsedSheet {
  const sheet = readRows(file);
  const parsed = parseCompanySheet(sheet.rows, sheet.firstRowNumber);
  if ('error' in parsed) throw new Error(parsed.error);
  return parsed;
}

async function demoData() {
  const s = new MockDataService(undefined, { delayMs: [0, 0] });
  await s.signIn('admin@demo.local', 'demo1234');
  const jobs = await s.listAllJobs();
  const vendors = (await s.listVendors()).map((v) => v.vendor.name);
  const salesOrders = [...new Map(jobs.map((j) => [j.salesOrder.soNumber, j.salesOrder])).values()];
  return { s, jobs, salesOrders, poNumbers: jobs.map((j) => j.poNumber), vendors };
}

describe(`${COMPANY_FILE} (the company format)`, () => {
  it('our export / template has exactly its two header rows', () => {
    const company = readRows(COMPANY_FILE).rows.slice(0, 2).map((r) => r.map((c) => (c === '' || c === undefined ? null : c)));
    const ours = buildTemplateSheet().rows;
    expect(ours[0]).toEqual(company[0].slice(0, ours[0].length));
    expect(ours[1]).toEqual(company[1].slice(0, ours[1].length));
    expect(company[0].slice(ours[0].length).every((c) => c === null)).toBe(true); // nothing more
  });

  it('one PO row = an existing demo PO → update, no issues; optional dispatch date columns "not in file"', async () => {
    const p = read(COMPANY_FILE);
    expect(p.rows).toHaveLength(1);
    expect(p.rows[0]).toMatchObject({ rowNumber: 3, poNumber: 'PO2627/03437', soNumber: 'SO2526/01543', poDate: '2026-12-05', quantity: 2 });
    expect(p.missingFields).toEqual([]);
    expect(p.hasDispatchDates).toBe(false);
    expect(columnStatusText(p.columns.find((c) => c.field === 'currentDispatchDate')!)).toBe('Optional · not in file');
    const { salesOrders, poNumbers, vendors } = await demoData();
    expect(validateImportRows(p.rows, salesOrders, poNumbers)).toEqual([]); // updates need no dispatch date
    expect(summarizeImport(p.rows, [], poNumbers, vendors)).toMatchObject({ newPos: 0, updated: 1 });
  });
});

describe(`${SAMPLE_FILE} (generated from the demo data)`, () => {
  it('shows the expected issues and counts in the preview (docs/samples/README.md)', async () => {
    const p = read(SAMPLE_FILE);
    expect(p.missingFields).toEqual([]);
    const { salesOrders, poNumbers, vendors } = await demoData();
    const issues = validateImportRows(p.rows, salesOrders, poNumbers, { deferDispatchDate: true });
    expect(issues.map((i) => i.message)).toEqual([
      'Row 9: PO date missing – row will be skipped.',
      'Row 10: SO2526/01543 lists two different suppliers – all POs of one SO must go to the same vendor.',
      'Row 11: PO2627/09001 appears more than once in the file – row will be skipped.',
      'Row 13: quantity missing or not a whole number – row will be skipped.',
    ]);
    expect(summarizeImport(p.rows, issues, poNumbers, vendors))
      .toEqual({ newPos: 5, updated: 1, withErrors: 4, newVendors: ['Sample Fab Works'] });
  });

  it('import with dispatch dates for the new POs: 5 new, 1 updated (dispatch date kept), 1 new vendor, 4 skipped', async () => {
    const { s, jobs } = await demoData();
    const before = jobs.find((j) => j.poNumber === 'PO2627/03437')!;
    const date = addDays(todayISO(), 30);
    const rows = read(SAMPLE_FILE).rows.map((r) => (SAMPLE_NEW_ROWS.includes(r.rowNumber) ? { ...r, dispatchDate: date } : r));
    const result = await s.importPurchaseOrders(rows, { fileName: 'vendor-tracking-sample.xlsx' });
    expect(result).toMatchObject({ created: 5, updated: 1, skipped: 4, vendorsCreated: 1 });
    const after = (await s.listAllJobs()).find((j) => j.poNumber === 'PO2627/03437')!;
    expect(after.dispatchDate).toBe(before.dispatchDate);
    expect((await s.listImports())[0]).toMatchObject({ fileName: 'vendor-tracking-sample.xlsx', rowCount: 10, created: 5, updated: 1, skipped: 4 });
  });

  it('without the dispatch dates the data layer skips the new POs', async () => {
    const { s } = await demoData();
    const result = await s.importPurchaseOrders(read(SAMPLE_FILE).rows);
    expect(result).toMatchObject({ created: 0, updated: 1, skipped: 9 });
  });
});
