/**
 * C4 Excel import / export – web version with SheetJS (installed from cdn.sheetjs.com, see plan.md Phase 8).
 * Only this file imports SheetJS, so the phone bundle doesn't contain it. The company layout itself lives in
 * src/data/interface/excel.ts (pure, tested); here we only convert workbook ↔ rows of cell values.
 */
import * as XLSX from 'xlsx';
import { ExcelSheet, isoToExcelSerial } from '@/data';
import type { PickExcelResult } from './excel';

export type { PickedWorkbook, PickExcelResult } from './excel';

/** Date format of exported date cells (like the company sheet: dates as real Excel dates). */
const DATE_FORMAT = 'dd-mmm-yyyy';

/** First sheet → rows of raw cell values (dates stay Excel serial numbers – parsed in excel.ts). Also used by the tests. */
export function firstSheetRows(wb: XLSX.WorkBook): { sheetName: string; rows: unknown[][]; firstRowNumber: number } | null {
  const sheetName = wb.SheetNames[0];
  const ws = sheetName ? wb.Sheets[sheetName] : undefined;
  if (!ws || !ws['!ref']) return null;
  const range = XLSX.utils.decode_range(ws['!ref']);
  const rows = XLSX.utils.sheet_to_json<unknown[]>(ws, { header: 1, raw: true, defval: '', blankrows: true });
  return { sheetName, rows, firstRowNumber: range.s.r + 1 };
}

/** CSV text: UTF-8 (with or without BOM), UTF-16 with BOM, else the Windows code page Excel uses for plain "CSV". */
function decodeCsv(bytes: Uint8Array): string {
  if (bytes[0] === 0xff && bytes[1] === 0xfe) return new TextDecoder('utf-16le').decode(bytes);
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  } catch {
    return new TextDecoder('windows-1252').decode(bytes);
  }
}

/**
 * CSV cells are kept as written (`raw`): SheetJS would otherwise read "05/12/2026" month first, drop leading zeros
 * and turn "1.000" into 1. excel.ts then reads dates day first and checks the numbers.
 */
export function readFileBytes(fileName: string, buffer: ArrayBuffer): XLSX.WorkBook {
  if (!fileName.toLowerCase().endsWith('.csv')) return XLSX.read(buffer, { type: 'array' });
  return XLSX.read(decodeCsv(new Uint8Array(buffer)), { type: 'string', raw: true });
}

function readWorkbook(file: File): Promise<PickExcelResult> {
  return file.arrayBuffer().then((buffer) => {
    const sheet = firstSheetRows(readFileBytes(file.name, buffer));
    if (!sheet) return { status: 'error', message: 'The file has no sheet with data.' } as const;
    return { status: 'ok', workbook: { fileName: file.name, ...sheet } } as const;
  }).catch(() => ({ status: 'error', message: 'The file could not be read. Is it an Excel file (.xlsx)?' } as const));
}

/** File endings the import reads. */
const EXCEL_ENDINGS = ['.xlsx', '.xls', '.csv'];

/**
 * Opens the browser's file chooser and reads the first sheet. Call it directly from a click.
 * No `accept` filter (29 Dec): on macOS, Chrome turns it into Mac file types and sometimes greyed out real .xlsx files
 * (e.g. while the file was open in Excel). Every file can be picked; the ending is checked here instead.
 */
export function pickExcelFile(): Promise<PickExcelResult> {
  return new Promise((resolve) => {
    const input = document.createElement('input');
    input.type = 'file';
    input.onchange = () => {
      const file = input.files?.[0];
      if (!file) return resolve({ status: 'cancelled' });
      if (!EXCEL_ENDINGS.some((e) => file.name.toLowerCase().endsWith(e))) {
        return resolve({ status: 'error', message: `“${file.name}” is not an Excel file. Choose a .xlsx, .xls or .csv file.` });
      }
      void readWorkbook(file).then(resolve);
    };
    input.addEventListener('cancel', () => resolve({ status: 'cancelled' }));
    input.click();
  });
}

/** Builds the workbook (real dates, merged header cells, column widths) and starts the browser download. */
export async function downloadExcel(sheet: ExcelSheet, fileName: string): Promise<boolean> {
  const dateCells: string[] = [];
  const aoa = sheet.rows.map((row, r) => row.map((cell, c) => {
    if (cell && typeof cell === 'object') {
      dateCells.push(XLSX.utils.encode_cell({ r, c }));
      return isoToExcelSerial(cell.date);
    }
    return cell ?? '';
  }));
  const ws = XLSX.utils.aoa_to_sheet(aoa);
  for (const addr of dateCells) if (ws[addr]) ws[addr].z = DATE_FORMAT;
  ws['!merges'] = sheet.merges;
  ws['!cols'] = sheet.widths.map((wch) => ({ wch }));
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, sheet.name);
  XLSX.writeFile(wb, fileName);
  return true;
}
