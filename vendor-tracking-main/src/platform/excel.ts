/**
 * C4 Excel import / export – native version. The admin portal is web only, so the phone never loads SheetJS.
 * The web version (excel.web.ts) reads and writes .xlsx files with SheetJS.
 */
import type { ExcelSheet } from '@/data';

/** The first sheet of a picked file as rows of raw cell values (Excel row number of rows[0] = firstRowNumber). */
export interface PickedWorkbook { fileName: string; sheetName: string; rows: unknown[][]; firstRowNumber: number }

export type PickExcelResult =
  | { status: 'ok'; workbook: PickedWorkbook }
  | { status: 'cancelled' }
  | { status: 'unsupported' }
  | { status: 'error'; message: string };

export async function pickExcelFile(): Promise<PickExcelResult> {
  return { status: 'unsupported' };
}

/** Writes the sheet as .xlsx and starts the download. false = not possible here. */
export async function downloadExcel(sheet: ExcelSheet, fileName: string): Promise<boolean> {
  void sheet; void fileName;
  return false;
}
