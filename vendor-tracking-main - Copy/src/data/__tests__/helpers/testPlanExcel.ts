/**
 * Excel files of the test plan (docs/Test_Plan.pdf, folder docs/samples/test-plan/) – run: npm run sample:excel
 * Built on the demo data (vendors Vestal + Precision Tools; SO2526/01543 + 01555 + 01571 = Vestal; PO2627/03437 and
 * 03512 in SO2526/01543, 03498 in SO2526/01555). Dates are fixed when the files are generated (PO date = day − 3,
 * dispatch dates day + 30 … + 50), so test within a few weeks or generate them again.
 *
 *   T1 clean, company format (no dispatch column) – 3 new POs for the demo vendors; dates are entered in the review
 *   T2 clean, with the optional dispatch date columns – 3 new POs, 1 NEW vendor, quantity "1,000"
 *   T3 some errors – 2 new + 1 update ready, 3 rows skipped
 *   T4 all errors – every check of the import once, nothing can be imported
 *   T5 wrong columns – "PO Date" and "Qty" renamed, so 2 required columns are missing
 * The expected results are checked in src/data/__tests__/testPlanFiles.test.ts.
 */
import { buildExportSheet, ExcelCell, ExcelSheet } from '../../interface/excel';
import { addDays } from '../../../utils/dates';

export const TEST_PLAN_DIR = 'docs/samples/test-plan';

type Value = string | number | null;
/** One row: SO, supplier, contact, PO, PO date (ISO / raw value), part, qty, dispatch date (ISO / raw value, T2/T4 only). */
interface Row { so?: Value; supplier?: Value; contact?: Value; po?: Value; poDate?: Value; part?: Value; qty?: Value; dispatch?: Value }

const isIso = (v: Value): v is string => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v);
const cell = (v: Value | undefined): ExcelCell => (v === undefined || v === '' ? null : isIso(v) ? { date: v } : v);

function sheet(rows: Row[], withDispatch: boolean): ExcelSheet {
  const head = buildExportSheet([], { dispatchDates: withDispatch, dateHistory: false });
  const width = head.rows[0].length;
  const body = rows.map((r, i) => {
    const cells: ExcelCell[] = Array(width).fill(null);
    cells.splice(0, 8, i + 1, cell(r.so), cell(r.supplier), cell(r.contact), cell(r.po), cell(r.poDate), cell(r.part), cell(r.qty));
    if (withDispatch) { cells[width - 2] = cell(r.dispatch); cells[width - 1] = cell(r.dispatch); } // planned = current
    return cells;
  });
  return { ...head, rows: [...head.rows, ...body] };
}

export interface TestPlanFile { file: string; title: string; build: (day: string) => ExcelSheet }

export const TEST_PLAN_FILES: TestPlanFile[] = [
  {
    file: 'T1_clean_company_format.xlsx', title: 'Clean – company format, dates entered in the app',
    build: (day) => sheet([
      { so: 'SO2627/03001', supplier: 'Vestal', po: 'PO2627/10001', poDate: addDays(day, -3), part: '511172003100 GUARD;COVER;', qty: 2 },
      { so: 'SO2627/03001', supplier: 'Vestal', po: 'PO2627/10002', poDate: addDays(day, -3), part: '511172003200 BRACKET;MOUNTING;', qty: 4 },
      { so: 'SO2627/03002', supplier: 'Precision Tools', po: 'PO2627/10003', poDate: addDays(day, -3), part: '330211 SPINDLE;SHAFT;', qty: 6 },
    ], false),
  },
  {
    file: 'T2_clean_new_vendor_with_dates.xlsx', title: 'Clean – new vendor, dispatch dates in the file',
    build: (day) => sheet([
      { so: 'SO2627/03003', supplier: 'Demo Coil Works', contact: 'Mr. Demo · +91 00000 00009', po: 'PO2627/10004',
        poDate: addDays(day, -3), part: '740021 COIL HOLDER;', qty: '1,000', dispatch: addDays(day, 45) },
      { so: 'SO2627/03003', supplier: 'Demo Coil Works', po: 'PO2627/10005', poDate: addDays(day, -3), part: '740022 COIL CLAMP;',
        qty: 50, dispatch: addDays(day, 50) },
      { so: 'SO2526/01555', supplier: 'Vestal', po: 'PO2627/10006', poDate: addDays(day, -3), part: '512333 SHAFT KEY;',
        qty: 8, dispatch: addDays(day, 35) },
    ], true),
  },
  {
    file: 'T3_some_errors.xlsx', title: 'Some errors – 3 rows importable, 3 skipped',
    build: (day) => sheet([
      { so: 'SO2627/03004', supplier: 'Vestal', po: 'PO2627/10007', poDate: addDays(day, -3), part: '880116 BRACKET;', qty: 3 },
      { so: 'SO2526/01543', supplier: 'Vestal', po: 'PO2627/03437', poDate: addDays(day, -10), part: '511172001300 GUARD;SOCKET', qty: 3 },
      { so: 'SO2526/01555', supplier: 'Vestal', po: 'PO2627/03512', poDate: addDays(day, -12), part: '740020 COIL HOLDER', qty: 10 },
      { so: 'SO2627/03004', supplier: 'Vestal', po: 'PO2627/10008', poDate: addDays(day, -3), part: '', qty: 5 },
      { so: 'SO2627/03005', supplier: 'Precision Tools', po: 'PO2627/10009', poDate: addDays(day, -3), part: '220021 COVER;', qty: '1.000' },
      { so: 'SO2627/03005', supplier: 'Precision Tools', po: 'PO2627/10010', poDate: addDays(day, -3), part: '220022 GASKET;', qty: 12 },
    ], false),
  },
  {
    file: 'T4_all_errors.xlsx', title: 'All errors – every import check once, nothing importable',
    build: (day) => {
      const ok = { so: 'SO2627/03006', supplier: 'Vestal', poDate: addDays(day, -3), part: '990001 TEST PART;', qty: 1, dispatch: addDays(day, 40) };
      return sheet([
        { ...ok, po: '' }, // 3 PO number missing
        { ...ok, po: 'PO2627/10011', poDate: '' }, // 4 PO date missing
        { ...ok, po: 'PO2627/10012', poDate: 'next week' }, // 5 PO date not a date
        { ...ok, po: 'PO2627/10013', so: '' }, // 6 SO missing
        { ...ok, po: 'PO2627/10014', supplier: '' }, // 7 supplier missing
        { ...ok, po: 'PO2627/10015', part: '' }, // 8 part missing
        { ...ok, po: 'PO2627/10016', qty: 'two' }, // 9 quantity not a number
        { ...ok, po: 'PO2627/10017', qty: '1.000' }, // 10 quantity ambiguous (1 or 1000?)
        { ...ok, po: 'PO2627/10016' }, // 11 same PO twice in the file
        { ...ok, po: 'PO2627/10018', so: 'SO2526/01543', supplier: 'Precision Tools' }, // 12 SO belongs to Vestal
        { ...ok, po: 'PO2627/03498', so: 'SO2526/01571' }, // 13 existing PO under another SO
        { ...ok, po: 'PO2627/10019', dispatch: 99999 }, // 14 dispatch 13 Oct 2173 (> 2 years)
        { ...ok, po: 'PO2627/10020', poDate: 99999999 }, // 15 PO date: number too big for a date
      ], true);
    },
  },
  {
    file: 'T5_wrong_columns.xlsx', title: 'Wrong columns – "PO Date" and "Qty" renamed',
    build: (day) => {
      const s = sheet([
        { so: 'SO2627/03007', supplier: 'Vestal', po: 'PO2627/10021', poDate: addDays(day, -3), part: '880117 PLATE;', qty: 2 },
      ], false);
      const top = [...s.rows[0]];
      top[top.indexOf('PO Date')] = 'Order date';
      top[top.indexOf('Qty')] = 'Pieces';
      return { ...s, rows: [top, ...s.rows.slice(1)] };
    },
  },
];
