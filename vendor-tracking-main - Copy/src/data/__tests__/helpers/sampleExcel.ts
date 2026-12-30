/**
 * The C4 test file docs/samples/vendor-tracking-sample.xlsx: exactly the company format (docs/company_excel_format.xlsx –
 * no dispatch date column), built on the demo data (SO2526/01543 and PO2627/03437 belong to Vestal; Vestal and
 * Precision Tools are vendors). Rows are chosen so the import shows every kind of result – see docs/samples/README.md.
 * Dates are absolute (fixed when the file is generated); the import check doesn't depend on "today".
 */
import { buildTemplateSheet, ExcelCell, ExcelSheet } from '../../interface/excel';
import { addDays } from '../../../utils/dates';

export const SAMPLE_FILE = 'docs/samples/vendor-tracking-sample.xlsx';

type Row = [so: string, supplier: string, contact: string, po: string, poDate: string | null, part: string, qty: number | string];

/** Rows that are new POs (they need a dispatch date in the preview). */
export const SAMPLE_NEW_ROWS = [3, 4, 5, 6, 7];

export function buildSampleSheet(day: string): ExcelSheet {
  const poDate = addDays(day, -2);
  const rows: (Row | null)[] = [
    ['SO2526/01543', 'Vestal', '', 'PO2627/09001', poDate, '511172001400 GUARD;COVER;', 2], // 3 new PO, existing SO
    ['SO2627/02001', 'Vestal', '', 'PO2627/09002', poDate, '511172001500 BRACKET;MOUNTING;', 4], // 4 new PO, new SO
    ['SO2627/02002', 'Precision Tools', '', 'PO2627/09003', poDate, '511172001600 SHAFT;DRIVE;', 1], // 5 new PO
    ['SO2627/02003', 'Sample Fab Works', 'Contact person · +91 00000 00003', 'PO2627/09004', poDate, '511172001700 FLANGE;', 6], // 6 new vendor
    ['SO2627/02003', 'Sample Fab Works', '', 'PO2627/09005', poDate, '511172001800 SPACER;', 8], // 7 same new vendor
    null, // 8 empty row (ignored)
    ['SO2627/02004', 'Vestal', '', 'PO2627/09006', null, '511172001900 PLATE;', 2], // 9 PO date missing
    ['SO2526/01543', 'Precision Tools', '', 'PO2627/09007', poDate, '511172002000 BUSH;', 2], // 10 SO with another supplier
    ['SO2627/02001', 'Vestal', '', 'PO2627/09001', poDate, '511172001400 GUARD;COVER;', 2], // 11 PO twice in the file
    ['SO2526/01543', 'Vestal', '', 'PO2627/03437', addDays(day, -10), '511172001300 GUARD;SOCKET', 2], // 12 existing demo PO → update
    ['SO2627/02005', 'Vestal', '', 'PO2627/09009', poDate, '511172002200 RING;', 'two'], // 13 quantity not a number
  ];
  const template = buildTemplateSheet();
  const width = template.rows[0].length;
  const date = (iso: string | null): ExcelCell => (iso ? { date: iso } : null);
  let sl = 0;
  const body: ExcelCell[][] = rows.map((r, i) => {
    const cells: ExcelCell[] = Array(width).fill(null);
    if (!r) return cells;
    const [so, supplier, contact, po, pd, part, qty] = r;
    cells.splice(0, 8, ++sl, so, supplier, contact || null, po, date(pd), part, qty);
    // like the company file: some stage dates already filled in – the import leaves them to the vendors
    if (i === 0) cells.splice(8, 2, date(poDate), date(addDays(day, -1)));
    return cells;
  });
  return { ...template, rows: [...template.rows, ...body] };
}
