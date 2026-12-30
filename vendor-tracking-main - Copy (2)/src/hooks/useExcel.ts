/**
 * C4 Excel import / export (dialogs on C1). Wraps src/platform/excel (SheetJS, web only) and the pure company-format
 * functions, so the dialogs only see steps, results and texts.
 */
import { useMemo, useState } from 'react';
import {
  buildExportSheet, buildTemplateSheet, columnsSummaryText, dataService, ExcelSheet, isoToExcelSerial, todayISO, DEFAULT_EXPORT_FILTER, DEFAULT_EXPORT_OPTIONS,
  excelFileName, ExportFilter, ExportOptions, ImportCellProblem, ImportChange, ImportIssue, ImportResult, ImportRow, importRowProblems, isISODate, Job,
  importUpdateChanges, isJobCompleted, matchesExportFilter, messageFor, parseCompanySheet,
  ParsedSheet, SalesOrderRef, sameKey, summarizeImport, validateImportRows, Vendor,
} from '@/data';
import { downloadExcel, pickExcelFile, PickedWorkbook } from '@/platform/excel';
import { useImportPurchaseOrders } from './mutations';

/** 1 choose the file → 2 one review page (ready / skipped / new vendors) → the result on the same page (29 Dec). */
export type ImportStep = 'upload' | 'review' | 'done';

const WEB_ONLY = 'Excel import / export works in the web portal only.';

/** One preview row: new PO (dispatch date entered in the preview) or update (keeps its dispatch date). */
export interface ImportPreviewLine {
  row: ImportRow;
  isUpdate: boolean;
  newVendor: boolean;
  /** new PO: entered / from the file ('' = not set yet); update: the PO's current dispatch date */
  dispatchDate: string;
  /** update: what it changes on the existing PO (Part / Qty / PO date; empty = same as in the app) */
  changes?: ImportChange[];
}

export type ImportLineStatus = 'new' | 'update' | 'skipped';

/**
 * One row of the file in the C4 rows table (29 Dec: ONE table for all rows, in file order): what happens to it,
 * and for a skipped row the cell that caused it + a comment.
 */
export interface ImportFileLine {
  row: ImportRow;
  status: ImportLineStatus;
  newVendor: boolean;
  /** new PO: entered / from the file ('' = not set yet); update: the PO's current dispatch date; skipped: from the file */
  dispatchDate: string;
  /** what the Qty cell said (shown when it is not a whole number) */
  quantityText?: string;
  /** skipped: every marked cell + its comment (the first one is the reason the rules give) */
  problems?: ImportCellProblem[];
  /** update: what it changes (computed before the import, so the result still shows "Qty 2 → 3") */
  changes?: ImportChange[];
}

function fileLines(parsed: ParsedSheet, issues: ImportIssue[], lines: ImportPreviewLine[]): ImportFileLine[] {
  const issueOf = new Map<number, ImportIssue>();
  for (const i of issues) if (!issueOf.has(i.rowNumber)) issueOf.set(i.rowNumber, i);
  const lineOf = new Map(lines.map((l) => [l.row.rowNumber, l]));
  return parsed.rows.map((row) => {
    const quantityText = parsed.quantityText[row.rowNumber];
    const issue = issueOf.get(row.rowNumber);
    const line = lineOf.get(row.rowNumber);
    if (issue || !line) {
      return {
        row, status: 'skipped', newVendor: false, quantityText, dispatchDate: row.dispatchDate ?? '',
        problems: issue ? importRowProblems(row, issue, parsed.columns, quantityText) : undefined,
      };
    }
    return {
      row, status: line.isUpdate ? 'update' : 'new', newVendor: line.newVendor, dispatchDate: line.dispatchDate, quantityText,
      changes: line.changes,
    };
  });
}

/**
 * Import flow (redesigned 29 Dec): choose the file → ONE review page: one table with ALL rows of the file (new PO with
 * its dispatch date / update / skipped with the cell that caused it + a comment) and the new vendors → the same as result.
 * The company format has no dispatch date: each NEW PO gets one in the preview (prefilled from an optional
 * "Current / Planned dispatch date" column). Existing POs are updated and keep their dispatch date (decided 23 Dec).
 */
export function useExcelImport(jobs: Job[], vendors: Vendor[]) {
  const [step, setStep] = useState<ImportStep>('upload');
  const [workbook, setWorkbook] = useState<PickedWorkbook | null>(null);
  const [pickedAt, setPickedAt] = useState<Date | null>(null);
  const [parsed, setParsed] = useState<ParsedSheet | null>(null);
  const [dates, setDates] = useState<Record<number, string>>({});
  const [showDateErrors, setShowDateErrors] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [result, setResult] = useState<ImportResult | null>(null);
  /** the rows table after the import, frozen (the new POs exist then – recomputing would call them "update") */
  const [resultLines, setResultLines] = useState<ImportFileLine[]>([]);
  const importer = useImportPurchaseOrders();

  // what the app already knows (existing POs are updated; SOs keep their vendor; unknown suppliers become vendors)
  const known = useMemo(() => {
    const salesOrders = new Map<string, SalesOrderRef>();
    for (const j of jobs) salesOrders.set(j.salesOrder.soNumber.toUpperCase(), j.salesOrder);
    return {
      salesOrders: [...salesOrders.values()], poNumbers: jobs.map((j) => j.poNumber), vendorNames: vendors.map((v) => v.name),
      poSalesOrders: Object.fromEntries(jobs.map((j) => [j.poNumber.trim().toUpperCase(), j.salesOrder.soNumber])),
      completedPoNumbers: jobs.filter(isJobCompleted).map((j) => j.poNumber),
      poDispatchDates: Object.fromEntries(jobs.map((j) => [j.poNumber.trim().toUpperCase(), j.dispatchDate])),
    };
  }, [jobs, vendors]);

  const check = useMemo(() => {
    if (!parsed) return null;
    // the dispatch dates of new POs are entered in the preview – checked there, not as row errors
    const issues = validateImportRows(parsed.rows, known.salesOrders, known.poNumbers, { deferDispatchDate: true, existingPoSalesOrders: known.poSalesOrders, existingPoDispatchDates: known.poDispatchDates, completedPoNumbers: known.completedPoNumbers });
    const bad = new Set(issues.map((i) => i.rowNumber));
    const summary = summarizeImport(parsed.rows, issues, known.poNumbers, known.vendorNames);
    const importable = parsed.rows.filter((r) => !bad.has(r.rowNumber));
    const lines: ImportPreviewLine[] = importable.map((row) => {
      const existing = jobs.find((j) => sameKey(j.poNumber, row.poNumber));
      const fromFile = row.dispatchDate && isISODate(row.dispatchDate) ? row.dispatchDate : '';
      return {
        row,
        isUpdate: !!existing,
        newVendor: summary.newVendors.some((v) => sameKey(v, row.supplier)),
        dispatchDate: existing ? existing.dispatchDate : (dates[row.rowNumber] ?? fromFile),
        changes: existing ? importUpdateChanges(row, existing) : undefined,
      };
    });
    return {
      issues, summary, importable, lines, rows: fileLines(parsed, issues, lines),
      missingDates: lines.filter((l) => !l.isUpdate && !l.dispatchDate).length,
      newCount: lines.filter((l) => !l.isUpdate).length,
      updateCount: lines.filter((l) => l.isUpdate).length,
      skipped: new Set(issues.map((i) => i.rowNumber)).size,
      columns: columnsSummaryText(parsed.columns),
    };
  }, [parsed, known, jobs, dates]);

  /** Call directly from the click (browsers block file choosers opened after an await). */
  async function pick() {
    setMessage(null);
    const picked = await pickExcelFile();
    if (picked.status === 'cancelled') return; // keep the file that is shown
    if (picked.status === 'ok') return load(picked.workbook);
    fail(picked.status === 'unsupported' ? WEB_ONLY : picked.message);
  }

  function fail(text: string) {
    // a file that cannot be used replaces the previous one too – otherwise its review stays below the error and looks
    // like the result of the new file (29 Dec, test feedback)
    reset();
    setMessage(text);
  }

  /** Reads the rows of a file and opens the review page. */
  function load(file: PickedWorkbook) {
    setMessage(null);
    const sheet = parseCompanySheet(file.rows, file.firstRowNumber);
    if ('error' in sheet) return fail(`“${file.fileName}”: ${sheet.error}`);
    if (sheet.rows.length === 0) return fail(`“${file.fileName}” has no filled rows below the header.`);
    setWorkbook(file);
    setPickedAt(new Date());
    setParsed(sheet);
    setDates({});
    setShowDateErrors(false);
    setResult(null);
    setResultLines([]);
    setStep('review');
  }

  function setDispatchDate(rowNumber: number, iso: string) {
    setDates((d) => ({ ...d, [rowNumber]: iso }));
  }

  /** "Set dispatch date for all new POs". */
  function setAllNewDispatchDates(iso: string) {
    if (!check) return;
    setDates((d) => {
      const next = { ...d };
      for (const l of check.lines) if (!l.isUpdate) next[l.row.rowNumber] = iso;
      return next;
    });
  }

  async function runImport() {
    if (!parsed || !workbook || !check) return;
    setMessage(null);
    if (check.missingDates > 0) {
      setShowDateErrors(true);
      return setMessage(`Enter the dispatch date for ${check.missingDates} new PO${check.missingDates === 1 ? '' : 's'}.`);
    }
    const dateOf = new Map(check.lines.filter((l) => !l.isUpdate).map((l) => [l.row.rowNumber, l.dispatchDate]));
    const rows = parsed.rows.map((r) => (dateOf.has(r.rowNumber) ? { ...r, dispatchDate: dateOf.get(r.rowNumber) } : r));
    try {
      const res = await importer.mutateAsync({ rows, fileName: workbook.fileName });
      // the data layer has the last word on what was skipped
      setResultLines(fileLines({ ...parsed, rows }, res.issues, check.lines));
      setResult(res);
      setStep('done');
    } catch (e) {
      setMessage(messageFor(e));
    }
  }

  async function downloadTemplate() {
    setMessage(null);
    const ok = await downloadExcel(buildTemplateSheet(), excelFileName('template'));
    if (!ok) setMessage(WEB_ONLY);
  }

  function reset() {
    setStep('upload'); setWorkbook(null); setParsed(null); setResult(null); setResultLines([]); setMessage(null); setPickedAt(null);
    setDates({}); setShowDateErrors(false);
  }

  return {
    step, workbook, pickedAt, parsed, check, message, result, resultLines, importing: importer.isPending, showDateErrors,
    pick, setDispatchDate, setAllNewDispatchDates, runImport, downloadTemplate, reset,
  };
}

/**
 * Export dialog: which POs (status, vendor, sales order, dispatch date range) + optional columns. Loads the details
 * of the matching POs (stages, date requests) and downloads the company format.
 */
export function useExcelExport(jobs: Job[]) {
  const [filter, setFilter] = useState<ExportFilter>(DEFAULT_EXPORT_FILTER);
  const [options, setOptions] = useState<ExportOptions>(DEFAULT_EXPORT_OPTIONS);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  const matching = useMemo(() => jobs.filter((j) => matchesExportFilter(j, filter)), [jobs, filter]);
  /** Sales orders for the SO choice: narrowed by the chosen vendor and status. */
  const salesOrders = useMemo(() => {
    const so = new Map<string, SalesOrderRef>();
    for (const j of jobs) {
      if (matchesExportFilter(j, { status: filter.status, vendorId: filter.vendorId })) so.set(j.salesOrder.soNumber, j.salesOrder);
    }
    return [...so.values()].sort((a, b) => a.soNumber.localeCompare(b.soNumber));
  }, [jobs, filter.status, filter.vendorId]);

  /** Changing the vendor drops an SO of another vendor. */
  function update(patch: Partial<ExportFilter>) {
    setMessage(null);
    setFilter((f) => {
      const next = { ...f, ...patch };
      if (next.soNumber && !jobs.some((j) => sameKey(j.salesOrder.soNumber, next.soNumber)
        && matchesExportFilter(j, { status: next.status, vendorId: next.vendorId }))) next.soNumber = undefined;
      return next;
    });
  }

  /** true = the file was downloaded */
  async function download(): Promise<boolean> {
    setMessage(null);
    if (matching.length === 0) { setMessage('No purchase orders match your choice.'); return false; }
    setBusy(true);
    try {
      const details = await Promise.all(matching.map((j) => dataService.getJob(j.id)));
      const ok = await downloadExcel(buildExportSheet(details, options), excelFileName('export'));
      if (!ok) setMessage(WEB_ONLY);
      return ok;
    } catch (e) {
      setMessage(messageFor(e));
      return false;
    } finally {
      setBusy(false);
    }
  }

  function reset() {
    setFilter(DEFAULT_EXPORT_FILTER); setOptions(DEFAULT_EXPORT_OPTIONS); setMessage(null);
  }

  return { filter, update, options, setOptions, matching, salesOrders, download, busy, message, reset };
}
