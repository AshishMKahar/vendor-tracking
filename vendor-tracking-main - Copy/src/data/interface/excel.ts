/**
 * C4 Excel import / export – the company format (docs/company_excel_format.xlsx, the source of truth since 23 Dec) as
 * pure functions. No SheetJS here: the web-only platform file (src/platform/excel.web.ts) turns a workbook into rows of
 * cell values and back. That keeps the phone bundle small and makes everything below testable.
 *
 * Company format: header row 1 = SL No, SO, Supplier, Supplier Contact, PO No, PO Date, Part ID, Qty, then one group per
 * stage (all 13, merged over its two columns); header row 2 = SOP / EOP per stage. Dates are real Excel dates.
 * The export can add optional columns at the end (decided 23 Dec): "Planned dispatch date", "Current dispatch date",
 * "Dispatch date changes". The import reads them when present (e.g. an earlier export); the company format has none,
 * so new POs get their dispatch date in the import preview.
 */
import { DateRequest, ImportIssue, ImportIssueField, ImportRow, Job, JobDetail, STAGE_NAMES, StageName } from './types';
import { dateRequestReasonLabel, isJobCompleted, MAX_DISPATCH_YEARS_AHEAD, sameKey } from './rules';
import { dateOfTimestamp, formatDate, formatShort, isISODate, todayISO } from '../../utils/dates';

// =====================================================================================
// Sheet model (what the platform file reads / writes)
// =====================================================================================
/** A cell: text, number, a date (written as a real Excel date) or empty. */
export type ExcelCell = string | number | { date: string } | null;

export interface ExcelMerge { s: { r: number; c: number }; e: { r: number; c: number } }

export interface ExcelSheet {
  name: string;
  rows: ExcelCell[][];
  merges: ExcelMerge[];
  widths: number[]; // column widths in characters
}

// =====================================================================================
// Dates
// =====================================================================================
const EXCEL_EPOCH_UTC = Date.UTC(1899, 11, 30); // serial 0 in the 1900 date system (incl. Excel's 1900 leap-year quirk)
const DAY_MS = 86_400_000;
const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];

/** Excel's own date range: 1 = 01 Jan 1900 … 2958465 = 31 Dec 9999. */
const EXCEL_SERIAL_MIN = 1;
const EXCEL_SERIAL_MAX = 2_958_465;

/**
 * 46361 → "2026-12-05". Fractions (time of day) are dropped.
 * Outside Excel's date range (or not a number) → undefined instead of a RangeError (colleague's bug report #3).
 */
export function excelSerialToISO(serial: number): string | undefined {
  if (!Number.isFinite(serial) || serial < EXCEL_SERIAL_MIN || serial >= EXCEL_SERIAL_MAX + 1) return undefined;
  return new Date(EXCEL_EPOCH_UTC + Math.floor(serial) * DAY_MS).toISOString().slice(0, 10);
}

/** "2026-12-05" → 46361. */
export function isoToExcelSerial(iso: string): number {
  const [y, m, d] = iso.split('-').map(Number);
  return Math.round((Date.UTC(y, m - 1, d) - EXCEL_EPOCH_UTC) / DAY_MS);
}

const pad = (n: number) => String(n).padStart(2, '0');
const validISO = (y: number, m: number, d: number) => {
  const iso = `${y}-${pad(m)}-${pad(d)}`;
  return isISODate(iso) ? iso : undefined;
};

/** "2026" in a date cell is a year somebody typed, not the Excel day number 2026 (= 18 Jul 1905). */
const isPlainYear = (n: number) => Number.isInteger(n) && n >= 1900 && n <= 2100;

/**
 * The contact name without the phone number: the export writes "Name · phone" into "Supplier Contact".
 * A part with 6 or more digits and no letters counts as a phone number.
 */
export function contactName(v: unknown): string | undefined {
  const parts = String(v ?? '').split('·').map((p) => p.trim())
    .filter((p) => p && !(p.replace(/\D/g, '').length >= 6 && !/\p{L}/u.test(p)));
  return parts.join(' · ') || undefined;
}

/**
 * A date cell → "YYYY-MM-DD". Accepts Excel serials, JS dates, "2026-12-05", day-first "05.12.2026" / "05/12/2026" /
 * "05-12-2026" (India and Germany write the day first) and "05-Dec-2026" / "05 Dec 2026".
 * Empty → undefined. Anything else is returned as written, so the check reports "not a valid date".
 */
export function excelDateToISO(value: unknown): string | undefined {
  if (value === null || value === undefined || value === '') return undefined;
  // A number outside Excel's date range is kept as written, so the check reports "not a valid date".
  if (typeof value === 'number' && Number.isFinite(value)) {
    return isPlainYear(value) ? String(value) : (excelSerialToISO(value) ?? String(value));
  }
  if (value instanceof Date && !Number.isNaN(value.getTime())) {
    return validISO(value.getFullYear(), value.getMonth() + 1, value.getDate());
  }
  const s = String(value).trim();
  if (!s) return undefined;
  if (/^\d+(\.\d+)?$/.test(s)) return isPlainYear(Number(s)) ? s : (excelSerialToISO(Number(s)) ?? s); // serial written as text
  let m = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(s);
  if (m) return validISO(+m[1], +m[2], +m[3]) ?? s;
  m = /^(\d{1,2})[./-](\d{1,2})[./-](\d{4})$/.exec(s);
  if (m) return validISO(+m[3], +m[2], +m[1]) ?? s;
  m = /^(\d{1,2})[\s-]([A-Za-z]{3})[A-Za-z]*[\s-](\d{2,4})$/.exec(s);
  if (m) {
    const month = MONTHS.indexOf(m[2].toLowerCase()) + 1;
    const year = m[3].length === 2 ? 2000 + Number(m[3]) : Number(m[3]);
    if (month > 0) return validISO(year, month, +m[1]) ?? s;
  }
  return s;
}

// =====================================================================================
// Import: find the columns, read the rows
// =====================================================================================
/** Company columns the import reads, plus the optional dispatch date columns of an app export. */
export type ImportField = Exclude<keyof ImportRow, 'rowNumber' | 'dispatchDate'> | 'plannedDispatchDate' | 'currentDispatchDate';

interface FieldDef { field: ImportField; header: string; appLabel: string; aliases: string[]; optional?: boolean }

/** In sheet order; headers are compared without case, dots and extra spaces. */
export const IMPORT_FIELDS: FieldDef[] = [
  { field: 'soNumber', header: 'SO', appLabel: 'Sales order', aliases: ['so', 'so no', 'so number', 'sales order'] },
  { field: 'supplier', header: 'Supplier', appLabel: 'Vendor', aliases: ['supplier', 'vendor', 'supplier name'] },
  { field: 'supplierContact', header: 'Supplier Contact', appLabel: 'Vendor contact', aliases: ['supplier contact', 'vendor contact', 'contact'] },
  { field: 'poNumber', header: 'PO No', appLabel: 'PO number', aliases: ['po no', 'po number', 'po'] },
  { field: 'poDate', header: 'PO Date', appLabel: 'PO date', aliases: ['po date'] },
  { field: 'part', header: 'Part ID', appLabel: 'Part ID / description', aliases: ['part id', 'part', 'part no', 'part description'] },
  { field: 'quantity', header: 'Qty', appLabel: 'Quantity', aliases: ['qty', 'quantity'] },
  { field: 'plannedDispatchDate', header: 'Planned dispatch date', appLabel: 'Dispatch date (planned)', optional: true,
    aliases: ['planned dispatch date', 'original dispatch date'] },
  { field: 'currentDispatchDate', header: 'Current dispatch date', appLabel: 'Dispatch date (current)', optional: true,
    aliases: ['current dispatch date', 'dispatch date'] },
];

const norm = (v: unknown) => String(v ?? '').toLowerCase().replace(/[.\s_]+/g, ' ').trim();
const STAGE_KEYS = new Set(STAGE_NAMES.map((n) => norm(n)).concat(['rm']));

export type ColumnStatus = 'matched' | 'check' | 'missing' | 'optional_absent' | 'vendor_field';

/** One line of the C4 "Check columns" table. */
export interface ColumnMatch {
  field?: ImportField;
  excelHeader?: string; // as written in the sheet; undefined = not in the file
  appLabel: string;
  status: ColumnStatus;
  optional?: boolean;
  emptyCount: number; // filled rows with this cell empty
  /** SO column: number of different sales orders */
  distinct?: number;
}

export interface ParsedSheet {
  headerRowNumber: number; // Excel row number of header row 1
  columns: ColumnMatch[];
  rows: ImportRow[];
  /** company columns that are not in the file (optional columns are not listed) */
  missingFields: ImportField[];
  /** the file brings dispatch dates (optional columns) */
  hasDispatchDates: boolean;
  /** what the Qty cell said, per row number – shown when it is not a whole number ("two", "1.000") */
  quantityText: Record<number, string>;
}

const cellText = (v: unknown): string | undefined => {
  if (v === null || v === undefined) return undefined;
  const s = String(v).trim();
  return s || undefined;
};

/**
 * A quantity cell → number. Numbers typed as text may use thousands separators:
 * international "1,000" / "12,345,678" and Indian "1,00,000" / "12,34,567". Any other comma or a dot used as a
 * thousands separator ("1,5", "10,00", "1.000") is ambiguous → NaN, which the check reports as
 * "quantity missing or not a whole number" instead of silently saving a wrong value (colleague's bug report #1).
 */
export function cellNumber(v: unknown): number | undefined {
  if (v === null || v === undefined || v === '') return undefined;
  if (typeof v === 'number') return v;
  const s = String(v).trim();
  if (s === '') return undefined;
  if (s.includes(',')) {
    const grouped = /^\d{1,3}(,\d{3})+$/.test(s) || /^\d{1,2}(,\d{2})*,\d{3}$/.test(s);
    return grouped ? Number(s.replace(/,/g, '')) : NaN;
  }
  if (/^\d{1,3}(\.\d{3})+$/.test(s)) return NaN; // "1.000": German thousands or 1.0? Ask the user to fix it
  return Number(s);
}

/** How many rows from the top are searched for the header row. */
const HEADER_SEARCH_ROWS = 15;

/**
 * Reads the company sheet: finds header row 1 (the row with "PO No"), maps the columns by name, skips the SOP/EOP row
 * below it and every empty row. Row numbers are Excel row numbers (`firstRowNumber` = number of aoa[0]).
 * Stage SOP/EOP columns are not imported – vendors enter them in the app. A dispatch date is taken from the optional
 * "Current dispatch date" column, else "Planned dispatch date"; without them it stays empty (entered in the preview).
 */
export function parseCompanySheet(aoa: unknown[][], firstRowNumber = 1): ParsedSheet | { error: string } {
  const poAliases = IMPORT_FIELDS.find((f) => f.field === 'poNumber')!.aliases;
  const headerIndex = aoa.slice(0, HEADER_SEARCH_ROWS).findIndex((row) => row.some((c) => poAliases.includes(norm(c))));
  if (headerIndex < 0) {
    return { error: 'No header row with "PO No" found in the first sheet – is this the company tracking sheet?' };
  }
  const header = aoa[headerIndex];
  const colOf = new Map<ImportField, number>();
  for (const def of IMPORT_FIELDS) {
    const c = header.findIndex((h) => def.aliases.includes(norm(h)));
    if (c >= 0) colOf.set(def.field, c);
  }
  const hasStageColumns = header.some((h) => STAGE_KEYS.has(norm(h)));

  // the second header row ("SOP", "EOP") is not data
  let start = headerIndex + 1;
  if (aoa[start]?.some((c) => ['sop', 'eop'].includes(norm(c)))) start++;

  const rows: ImportRow[] = [];
  const quantityText: Record<number, string> = {};
  for (let i = start; i < aoa.length; i++) {
    const raw = aoa[i] ?? [];
    const get = (f: ImportField) => (colOf.has(f) ? raw[colOf.get(f)!] : undefined);
    if (IMPORT_FIELDS.every((def) => cellText(get(def.field)) === undefined)) continue; // empty (formatted) row
    const qty = cellText(get('quantity'));
    if (qty !== undefined) quantityText[firstRowNumber + i] = qty;
    rows.push({
      rowNumber: firstRowNumber + i,
      soNumber: cellText(get('soNumber')),
      supplier: cellText(get('supplier')),
      supplierContact: contactName(get('supplierContact')),
      poNumber: cellText(get('poNumber')),
      poDate: excelDateToISO(get('poDate')),
      part: cellText(get('part')),
      quantity: cellNumber(get('quantity')),
      dispatchDate: excelDateToISO(get('currentDispatchDate')) ?? excelDateToISO(get('plannedDispatchDate')),
    });
  }

  const columns: ColumnMatch[] = IMPORT_FIELDS.map((def) => {
    const c = colOf.get(def.field);
    if (c === undefined) {
      return { field: def.field, appLabel: def.appLabel, optional: def.optional, emptyCount: rows.length,
        status: def.optional ? 'optional_absent' : 'missing' };
    }
    const emptyCount = rows.filter((r) => cellText(aoa[r.rowNumber - firstRowNumber]?.[c]) === undefined).length;
    const match: ColumnMatch = {
      field: def.field, excelHeader: String(header[c]).trim(), appLabel: def.appLabel, optional: def.optional,
      status: emptyCount > 0 ? 'check' : 'matched', emptyCount,
    };
    if (def.field === 'soNumber') match.distinct = new Set(rows.map((r) => r.soNumber?.toUpperCase()).filter(Boolean)).size;
    return match;
  });
  if (hasStageColumns) {
    columns.push({ excelHeader: 'RM … Dispatch (SOP / EOP)', appLabel: 'Stage dates', status: 'vendor_field', emptyCount: 0 });
  }
  return {
    headerRowNumber: firstRowNumber + headerIndex,
    columns,
    rows,
    quantityText,
    missingFields: IMPORT_FIELDS.filter((d) => !d.optional && !colOf.has(d.field)).map((d) => d.field),
    hasDispatchDates: colOf.has('plannedDispatchDate') || colOf.has('currentDispatchDate'),
  };
}

/**
 * C4 column status text: "Matched · 14 sales orders", "Found · empty in 1 row – that row is skipped", "Missing column", "Optional · not in file",
 * "Not imported (vendor field)".
 */
export function columnStatusText(c: ColumnMatch): string {
  const rows = (n: number) => `${n} row${n === 1 ? '' : 's'}`;
  switch (c.status) {
    case 'matched':
      if (c.distinct !== undefined) return `Matched · ${c.distinct} sales order${c.distinct === 1 ? '' : 's'}`;
      return c.optional ? 'Matched · optional column' : 'Matched';
    // 29 Dec (test feedback: "Check: 1 empty" was unclear) – say what an empty cell means for the import
    case 'check':
      if (emptyCellIsOk(c)) {
        return c.field === 'supplierContact'
          ? `Found · empty in ${rows(c.emptyCount)} – OK, the PO is still imported`
          : `Found · empty in ${rows(c.emptyCount)} – new POs get the date on this page`;
      }
      return `Found · empty in ${rows(c.emptyCount)} – ${c.emptyCount === 1 ? 'that row is' : 'those rows are'} skipped`;
    case 'missing': return 'Missing column';
    case 'optional_absent': return 'Optional · not in file';
    case 'vendor_field': return 'Not imported (vendor field)';
  }
}

/** An empty cell in this column does not skip the row (vendor contact; optional dispatch date columns). */
export function emptyCellIsOk(c: Pick<ColumnMatch, 'field' | 'optional'>): boolean {
  return c.field === 'supplierContact' || !!c.optional;
}

/**
 * The reason of an import issue without "Row 9: " and "– row will be skipped." (the C4 table shows the row number and
 * that the row is skipped already): "Row 9: PO date missing – row will be skipped." → "PO date missing".
 */
export function issueReason(message: string): string {
  const s = message.replace(/^Row \d+:\s*/, '').replace(/\s*–\s*row will be skipped\.?$/, '').trim();
  return s.charAt(0).toUpperCase() + s.slice(1);
}

/**
 * Comment at the end of a skipped row in the C4 rows table (29 Dec): why this cell stops the row, in plain words.
 * The cell itself is highlighted (`issue.field`); `quantityText` = what the Qty cell said.
 */
export function importProblemComment(issue: ImportIssue, quantityText?: string): string {
  const empty = 'Required – the cell is empty';
  switch (issue.code) {
    case 'MISSING_FIELD':
      if (issue.field === 'quantity' && quantityText) {
        return /^\d{1,3}(\.\d{3})+$/.test(quantityText)
          ? `“${quantityText}” – 1 or ${quantityText.replace(/\./g, '')}? Write the number without dots`
          : 'Must be a whole number, e.g. 4';
      }
      return issue.field ? empty : issueReason(issue.message);
    case 'INVALID_DATE':
      if (issue.field === 'dispatchDate' && /more than/.test(issue.message)) return `More than ${MAX_DISPATCH_YEARS_AHEAD} years away – probably a typo`;
      return 'Not a valid date';
    case 'DUPLICATE_PO': return 'This PO number is already in an earlier row';
    default: return issueReason(issue.message); // SO with two vendors, PO under another SO: the message explains it
  }
}

/** A marked cell of a skipped row + its comment ("PO date: no such column in the file"). */
export interface ImportCellProblem { field?: ImportIssueField; comment: string }

/** Column names as in the C4 rows table. */
const ROW_FIELD_LABEL: Record<ImportIssueField, string> = {
  poNumber: 'PO', poDate: 'PO date', soNumber: 'SO', supplier: 'Vendor', part: 'Part', quantity: 'Qty', dispatchDate: 'Dispatch date',
};

/**
 * ALL problems of a skipped row for the C4 rows table (29 Dec, test feedback: T5 lacks PO date AND Qty, but only the
 * PO date was marked). The rules (validateImportRows, mirrored in SQL) stop at the first problem of a row; this adds
 * the other empty / invalid required cells. Each comment names its column, and a column that is not in the file at
 * all says so instead of "the cell is empty".
 */
export function importRowProblems(row: ImportRow, issue: ImportIssue, columns: ColumnMatch[], quantityText?: string): ImportCellProblem[] {
  const missingColumn = new Set(columns.filter((c) => c.status === 'missing' && c.field).map((c) => c.field as string));
  const problems: ImportCellProblem[] = [];
  const add = (i: ImportIssue) => {
    if (i.field && problems.some((p) => p.field === i.field)) return;
    let comment: string;
    if (i.field && missingColumn.has(i.field)) comment = 'no such column in the file';
    else if (i.code === 'MISSING_FIELD' && !(i.field === 'quantity' && quantityText)) comment = i.field ? 'empty – required' : importProblemComment(i);
    else {
      comment = importProblemComment(i, quantityText);
      if (/^[A-Z][a-z]/.test(comment)) comment = comment[0].toLowerCase() + comment.slice(1); // "Not a valid date" → "not …"
    }
    problems.push({ field: i.field, comment: i.field ? `${ROW_FIELD_LABEL[i.field]}: ${comment}` : comment });
  };
  add(issue);
  const cell = (field: ImportIssueField, code: ImportIssue['code'], bad: boolean) => {
    if (bad) add({ rowNumber: row.rowNumber, code, field, message: '' });
  };
  cell('poNumber', 'MISSING_FIELD', !row.poNumber?.trim());
  cell('poDate', 'MISSING_FIELD', !row.poDate);
  cell('poDate', 'INVALID_DATE', !!row.poDate && !isISODate(row.poDate));
  cell('soNumber', 'MISSING_FIELD', !row.soNumber?.trim());
  cell('supplier', 'MISSING_FIELD', !row.supplier?.trim());
  cell('part', 'MISSING_FIELD', !row.part?.trim());
  cell('quantity', 'MISSING_FIELD', !(typeof row.quantity === 'number' && Number.isInteger(row.quantity) && row.quantity > 0));
  return problems;
}

/** The fields an import update overwrites (the dispatch date, stages, status and SO stay – Q27). */
export type ImportChangeField = 'part' | 'quantity' | 'poDate';
export interface ImportChange { field: ImportChangeField; from: string; to: string }

const CHANGE_LABEL: Record<ImportChangeField, string> = { part: 'Part', quantity: 'Qty', poDate: 'PO date' };

/**
 * C4 update row (29 Dec, test feedback "what is updated?"): which of Part / Qty / PO date the file changes on the
 * existing PO. Dates as "19 Dec 2026". Empty = the row is the same as in the app.
 */
export function importUpdateChanges(row: ImportRow, existing: Pick<Job, 'part' | 'quantity' | 'poDate'>): ImportChange[] {
  const changes: ImportChange[] = [];
  const part = row.part?.trim() ?? '';
  if (part && part !== existing.part) changes.push({ field: 'part', from: existing.part, to: part });
  if (row.quantity != null && row.quantity !== existing.quantity) {
    changes.push({ field: 'quantity', from: String(existing.quantity), to: String(row.quantity) });
  }
  if (row.poDate && row.poDate !== existing.poDate) {
    changes.push({ field: 'poDate', from: formatDate(existing.poDate), to: formatDate(row.poDate) });
  }
  return changes;
}

/** "Changes: Qty 2 → 3 · PO date 19 Dec 2026 → 20 Dec 2026" / "No changes – same as in the app". */
export function importChangesText(changes: ImportChange[], done = false): string {
  if (changes.length === 0) return 'No changes – same as in the app';
  return `${done ? 'Changed' : 'Changes'}: ${changes.map((c) => `${CHANGE_LABEL[c.field]} ${c.from} → ${c.to}`).join(' · ')}`;
}

/** C4 columns line: "All required columns found" / "1 required column missing: PO date". */
export function columnsSummaryText(columns: ColumnMatch[]): { ok: boolean; text: string } {
  const missing = columns.filter((c) => c.status === 'missing');
  if (missing.length === 0) return { ok: true, text: 'All required columns found' };
  return {
    ok: false,
    text: `${missing.length} required column${missing.length === 1 ? '' : 's'} missing: ${missing.map((c) => c.appLabel).join(', ')}`,
  };
}

// =====================================================================================
// Export (and the empty template) in the company format
// =====================================================================================
/** Optional columns after the company format (decided 23 Dec). The company format itself is always complete. */
export interface ExportOptions {
  dispatchDates: boolean; // "Planned dispatch date" (original) + "Current dispatch date"
  dateHistory: boolean; // "Dispatch date changes": one line per date request with reason and result
}

export const DEFAULT_EXPORT_OPTIONS: ExportOptions = { dispatchDates: false, dateHistory: false };

/** Which POs to export (C4 export dialog). */
export type ExportStatus = 'active' | 'completed' | 'all';
export interface ExportFilter {
  status: ExportStatus;
  vendorId?: string;
  soNumber?: string;
  /** dispatch date range, both ends optional (Q25: the dispatch date) */
  from?: string;
  to?: string;
}

export const DEFAULT_EXPORT_FILTER: ExportFilter = { status: 'active' };

export function matchesExportFilter(job: Job, f: ExportFilter): boolean {
  if (f.status === 'active' && isJobCompleted(job)) return false;
  if (f.status === 'completed' && !isJobCompleted(job)) return false;
  if (f.vendorId && job.vendorId !== f.vendorId) return false;
  if (f.soNumber && !sameKey(job.salesOrder.soNumber, f.soNumber)) return false;
  return inDispatchRange(job, f.from, f.to);
}

const STATUS_TEXT: Record<ExportStatus, string> = { active: 'Active POs', completed: 'Completed POs', all: 'All POs' };

/** "Active POs · Vestal · SO2526/01543 · dispatch 01 Dec – 31 Dec" (the export dialog's match line). */
export function exportFilterText(f: ExportFilter, vendorName?: string): string {
  const range = f.from && f.to ? `dispatch ${formatShort(f.from)} – ${formatShort(f.to)}`
    : f.from ? `dispatch from ${formatShort(f.from)}` : f.to ? `dispatch until ${formatShort(f.to)}` : '';
  return [STATUS_TEXT[f.status], f.vendorId ? (vendorName ?? 'one vendor') : '', f.soNumber ?? '', range].filter(Boolean).join(' · ');
}

/** POs whose dispatch date lies in [from, to]. Open ends are allowed. */
export function inDispatchRange(job: { dispatchDate: string }, from?: string, to?: string): boolean {
  return (!from || job.dispatchDate >= from) && (!to || job.dispatchDate <= to);
}

interface ColumnDef {
  group: string; // header row 1
  sub: string; // header row 2
  width: number;
  value: (job: JobDetail, index: number) => ExcelCell;
}

const dateCell = (iso?: string): ExcelCell => (iso ? { date: iso } : null);

const DECISION_TEXT: Record<DateRequest['status'], string> = {
  pending: 'pending', approved: 'approved', rejected: 'rejected', withdrawn: 'withdrawn',
};

/** One line per date request, oldest first: "05 Dec: 16 Dec → 18 Dec · Supplier / material delay · approved". */
export function dateChangesText(job: JobDetail): string {
  return [...job.dateRequests]
    .sort((a, b) => a.createdAt.localeCompare(b.createdAt))
    .map((r) => {
      const comment = r.decisionComment?.trim() ? ` ("${r.decisionComment.trim()}")` : '';
      return `${formatShort(dateOfTimestamp(r.createdAt))}: ${formatShort(r.currentDate)} → ${formatShort(r.requestedDate)} · `
        + `${dateRequestReasonLabel(r.reason)} · ${DECISION_TEXT[r.status]}${comment}`;
    })
    .join('\n');
}

const stageOf = (job: JobDetail, name: StageName) => job.stages.find((s) => s.name === name);

/** Stage headers as written in the company file (the app says "RM (raw material)", the Excel just "RM"). */
export const EXCEL_STAGE_HEADER: Partial<Record<StageName, string>> = { 'RM (raw material)': 'RM' };
const stageHeader = (name: StageName) => EXCEL_STAGE_HEADER[name] ?? name;

/** The company format: 8 company columns + SOP / EOP of all 13 stages. */
const COMPANY_COLUMNS: ColumnDef[] = [
  { group: 'SL No', sub: '', width: 6, value: (_, i) => i + 1 },
  { group: 'SO', sub: '', width: 15, value: (j) => j.salesOrder.soNumber },
  { group: 'Supplier', sub: '', width: 18, value: (j) => j.vendor.name },
  { group: 'Supplier Contact', sub: '', width: 22, value: (j) => [j.vendor.contactPerson, j.vendor.phone].filter(Boolean).join(' · ') || null },
  { group: 'PO No', sub: '', width: 15, value: (j) => j.poNumber },
  { group: 'PO Date', sub: '', width: 12, value: (j) => dateCell(j.poDate) },
  { group: 'Part ID', sub: '', width: 30, value: (j) => j.part },
  { group: 'Qty', sub: '', width: 6, value: (j) => j.quantity },
  ...STAGE_NAMES.flatMap((name): ColumnDef[] => [
    { group: stageHeader(name), sub: 'SOP', width: 11, value: (j) => dateCell(stageOf(j, name)?.startDate) },
    { group: stageHeader(name), sub: 'EOP', width: 11, value: (j) => dateCell(stageOf(j, name)?.endDate) },
  ]),
];

function columnsFor(options: ExportOptions): ColumnDef[] {
  const cols = [...COMPANY_COLUMNS];
  if (options.dispatchDates) {
    cols.push(
      { group: 'Planned dispatch date', sub: '', width: 13, value: (j) => dateCell(j.originalDispatchDate) },
      { group: 'Current dispatch date', sub: '', width: 13, value: (j) => dateCell(j.dispatchDate) },
    );
  }
  if (options.dateHistory) {
    cols.push({ group: 'Dispatch date changes', sub: '', width: 60, value: (j) => dateChangesText(j) || null });
  }
  return cols;
}

/** Two header rows + merges like the company file: each stage name merged over its SOP/EOP columns (nothing else). */
function headerRows(cols: ColumnDef[]): { rows: ExcelCell[][]; merges: ExcelMerge[] } {
  const top: ExcelCell[] = [];
  const sub: ExcelCell[] = [];
  const merges: ExcelMerge[] = [];
  cols.forEach((c, i) => {
    const continues = i > 0 && cols[i - 1].group === c.group && c.sub !== '';
    top.push(continues ? null : c.group);
    sub.push(c.sub || null);
    if (!continues) {
      let end = i;
      while (end + 1 < cols.length && cols[end + 1].group === c.group && cols[end + 1].sub !== '') end++;
      if (end > i) merges.push({ s: { r: 0, c: i }, e: { r: 0, c: end } });
    }
  });
  return { rows: [top, sub], merges };
}

/** The export: the company format (always complete) + the chosen optional columns at the end. */
export function buildExportSheet(jobs: JobDetail[], options: ExportOptions = DEFAULT_EXPORT_OPTIONS): ExcelSheet {
  const cols = columnsFor(options);
  const head = headerRows(cols);
  return {
    name: 'Sheet1',
    rows: [...head.rows, ...jobs.map((j, i) => cols.map((c) => c.value(j, i)))],
    merges: head.merges,
    widths: cols.map((c) => c.width),
  };
}

/** "Download empty template": the two header rows of the company format. */
export function buildTemplateSheet(): ExcelSheet {
  return buildExportSheet([], DEFAULT_EXPORT_OPTIONS);
}

/** "Vendor_tracking_2026-12-23.xlsx" / "Vendor_tracking_template.xlsx". */
export function excelFileName(kind: 'export' | 'template', today = todayISO()): string {
  return kind === 'template' ? 'Vendor_tracking_template.xlsx' : `Vendor_tracking_${today}.xlsx`;
}
