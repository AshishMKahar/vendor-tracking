/**
 * Excel files for the demo (docs/spike-plan.md), in the company format with dates that fit to today. They work in every
 * scenario: the vendors Vestal and Precision Tools always exist, the PO and SO numbers are used nowhere else.
 */
import { buildExportSheet, ExcelCell, ExcelSheet } from '../interface/excel';
import { addDays } from '../../utils/dates';

export interface DemoFile {
  file: string;
  title: string;
  shows: string; // what the import does with it
  build: (day: string) => ExcelSheet;
}

interface Row { so: string; supplier: string; contact?: string; po: string; part: string; qty: ExcelCell; poDate?: ExcelCell; due?: number }

function sheet(day: string, rows: Row[], withDispatch: boolean): ExcelSheet {
  const head = buildExportSheet([], { dispatchDates: withDispatch, dateHistory: false });
  const width = head.rows[0].length;
  const body = rows.map((r, i) => {
    const cells: ExcelCell[] = Array(width).fill(null);
    const poDate = r.poDate === undefined ? { date: addDays(day, -1) } : r.poDate;
    cells.splice(0, 8, i + 1, r.so, r.supplier, r.contact ?? null, r.po, poDate, r.part || null, r.qty);
    if (withDispatch && r.due !== undefined) cells[width - 2] = cells[width - 1] = { date: addDays(day, r.due) };
    return cells;
  });
  return { ...head, rows: [...head.rows, ...body] };
}

const NEW_ORDERS: Row[] = [
  { so: 'SO2627/04001', supplier: 'Vestal', po: 'PO2627/20001', part: '740061 COIL FORMER', qty: 4, due: 24 },
  { so: 'SO2627/04001', supplier: 'Vestal', po: 'PO2627/20002', part: '740062 CLAMPING RING', qty: 8, due: 26 },
  { so: 'SO2627/04001', supplier: 'Vestal', po: 'PO2627/20003', part: '512361 DRIVE SHAFT', qty: 2, due: 31 },
  { so: 'SO2627/04002', supplier: 'Precision Tools', po: 'PO2627/20004', part: '330251 SPINDLE NUT', qty: 12, due: 20 },
  { so: 'SO2627/04002', supplier: 'Precision Tools', po: 'PO2627/20005', part: '330252 SPINDLE FLANGE', qty: 6, due: 22 },
];

const BIG_SUPPLIERS = ['Vestal', 'Precision Tools', 'Demo Toolroom', 'Demo Castings'];
const BIG_PARTS = ['COIL HOLDER', 'GUIDE RAIL', 'END PLATE', 'BEARING HOUSING', 'TENSION ARM', 'SUPPORT ANGLE', 'COVER PLATE', 'SHAFT'];

export const DEMO_FILES: readonly DemoFile[] = [
  {
    file: 'Demo_1_new_orders.xlsx', title: '1 · New orders', shows: '5 new POs with dispatch dates – ready to import',
    build: (day) => sheet(day, NEW_ORDERS, true),
  },
  {
    file: 'Demo_2_company_format.xlsx', title: '2 · Company format, new vendor',
    shows: 'The company sheet as it is today: no dispatch dates (set one for all), one unknown supplier becomes a vendor',
    build: (day) => sheet(day, [
      { so: 'SO2627/04003', supplier: 'Demo Toolroom', contact: 'Contact person · +91 00000 00011', po: 'PO2627/20011', part: '880151 BASE FRAME', qty: 1 },
      { so: 'SO2627/04003', supplier: 'Demo Toolroom', po: 'PO2627/20012', part: '880152 SIDE PANEL', qty: 4 },
      { so: 'SO2627/04004', supplier: 'Vestal', po: 'PO2627/20013', part: '740063 WIRE GUIDE', qty: 10 },
    ], false),
  },
  {
    file: 'Demo_3_with_mistakes.xlsx', title: '3 · With mistakes',
    shows: '2 rows are fine, 4 are skipped – the wrong cell is marked with the reason',
    build: (day) => sheet(day, [
      { so: 'SO2627/04005', supplier: 'Vestal', po: 'PO2627/20021', part: '740064 COIL SPACER', qty: 30, due: 18 },
      { so: 'SO2627/04005', supplier: 'Vestal', po: 'PO2627/20022', part: '', qty: 5, due: 18 },
      { so: 'SO2627/04005', supplier: 'Vestal', po: 'PO2627/20023', part: '740065 COIL SPACER LONG', qty: 'two', due: 18 },
      { so: 'SO2627/04005', supplier: 'Precision Tools', po: 'PO2627/20024', part: '330253 LOCK NUT', qty: 6, due: 21 },
      { so: 'SO2627/04006', supplier: 'Precision Tools', po: 'PO2627/20025', part: '330254 ADAPTER', qty: 3, poDate: 'next week', due: 21 },
      { so: 'SO2627/04006', supplier: 'Precision Tools', po: 'PO2627/20026', part: '330255 SLEEVE', qty: 6, due: 23 },
    ], true),
  },
  {
    file: 'Demo_4_big_order_book.xlsx', title: '4 · Big order book', shows: '40 POs for 4 vendors in one import, two vendors are new',
    build: (day) => sheet(day, Array.from({ length: 40 }, (_, i): Row => {
      const soIndex = Math.floor(i / 4); // 4 POs per sales order, one vendor per sales order
      return {
        so: `SO2627/041${String(soIndex).padStart(2, '0')}`, supplier: BIG_SUPPLIERS[soIndex % BIG_SUPPLIERS.length],
        po: `PO2627/21${String(i + 1).padStart(3, '0')}`, part: `${900100 + i} ${BIG_PARTS[i % BIG_PARTS.length]}`,
        qty: 1 + ((i * 7) % 12), due: 14 + ((i * 5) % 45),
      };
    }), true),
  },
];
