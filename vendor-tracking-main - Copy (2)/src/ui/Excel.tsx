/**
 * Building blocks of C4 Excel import / export (design.md §3 C4) – plain props, no data access.
 */
import { ReactNode, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import {
  formatDate, formatDateTime, formatShort, ImportChange, importChangesText, ImportRecord, ImportRow,
  latestAllowedDispatchDate,
} from '@/data';
import { Badge, CheckIcon, Dot, LinkText, LockIcon } from './components';
import { DateField } from './DateField';
import { Column, Table, TableRow } from './portal';
import { colors, font, radius, space, text, Tone, tones } from './theme';

// ---------- file info ----------
export function FileInfo({ fileName, details, action }: { fileName: string; details: string; action?: ReactNode }) {
  return (
    <View style={styles.fileBox} testID="file-info">
      <View style={styles.fileIcon}><Text style={{ color: tones.green.text, fontFamily: font.bold, fontSize: 12 }}>XLS</Text></View>
      <View style={{ flex: 1 }}>
        <Text style={[text.body, { fontFamily: font.semibold }]} numberOfLines={1}>{fileName}</Text>
        <Text style={text.meta}>{details}</Text>
      </View>
      {action}
    </View>
  );
}

// ---------- review / result page (redesigned 29 Dec: one view – ready, skipped, new vendors) ----------
/**
 * "✓ All required columns found" – one line (29 Dec, test feedback: the Excel column → app field table was confusing
 * and is gone; the rows table shows what worked and what not). A missing column: orange line + what to do.
 */
export function ColumnsLine({ ok, label }: { ok: boolean; label: string }) {
  return (
    <View style={{ gap: 4 }} testID="columns-line">
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm, flexWrap: 'wrap' }}>
        {ok ? <CheckIcon size={18} /> : <Dot tone="amber" size={10} />}
        <Text style={[text.body, { fontFamily: font.semibold, color: ok ? tones.green.text : tones.amber.text, flex: 1 }]}>{label}</Text>
      </View>
      {ok ? null : (
        <Text style={text.meta}>
          The first row of the sheet needs the company column names (e.g. “PO Date”, “Qty”) – rename the headers in Excel or
          use “Download empty template”, then choose the file again.
        </Text>
      )}
    </View>
  );
}

/** A block of the review / result page: colored heading "READY TO IMPORT · 6 POs" + content. */
export function ImportSection({ tone, title, note, children, testID }: {
  tone: Tone; title: string; note?: string; children?: ReactNode; testID?: string;
}) {
  const t = tones[tone];
  return (
    <View style={[styles.section, { borderLeftColor: t.strong }]} testID={testID}>
      <Text style={[styles.sectionTitle, { color: t.text }]}>{title}</Text>
      {note ? <Text style={text.bodySmall}>{note}</Text> : null}
      {children}
    </View>
  );
}

/** New vendors: "Sample Fab Works – will be created, no login yet" / after the import with "Go to vendor →". */
export function NewVendorList({ vendors, created, onOpen }: {
  vendors: { id?: string; name: string }[]; created?: boolean; onOpen?: (vendorId: string) => void;
}) {
  return (
    <View style={{ gap: 6 }}>
      {vendors.map((v) => (
        <View key={v.id ?? v.name} style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm, flexWrap: 'wrap' }}
          testID={`new-vendor-${v.name}`}>
          <Text style={[text.body, { fontFamily: font.semibold }]}>{v.name}</Text>
          <Text style={text.bodySmall}>{created ? 'created' : 'will be created'} ·</Text>
          <Badge label="No login yet" tone="amber" />
          {created && v.id && onOpen ? <LinkText label="Go to vendor →" onPress={() => onOpen(v.id!)} /> : null}
        </View>
      ))}
    </View>
  );
}

// ---------- preview ----------
// 29 Dec (test feedback: had to scroll sideways on a laptop): narrower minimum, the comment wraps instead
const ROW_COLUMNS: Column[] = [
  { key: 'row', label: 'Row', flex: 0.4 },
  { key: 'po', label: 'PO', flex: 1.3 },
  { key: 'so', label: 'SO', flex: 1.3 },
  { key: 'supplier', label: 'Vendor', flex: 1.0 },
  { key: 'part', label: 'Part', flex: 1.3 },
  { key: 'qty', label: 'Qty', flex: 0.5 },
  { key: 'poDate', label: 'PO date', flex: 1.0 },
  { key: 'dispatch', label: 'Dispatch date', flex: 1.8 },
  { key: 'result', label: 'Result', flex: 1.0 },
  { key: 'comment', label: 'Comment', flex: 2.2 },
];
/** Below this the table scrolls sideways (fits a ~1040 px wide browser window). */
const ROWS_TABLE_MIN_WIDTH = 940;

/** Rows shown in the table before "+ n more" (UI choice). */
export const PREVIEW_LIMIT = 50;

type ImportField = 'poNumber' | 'poDate' | 'soNumber' | 'supplier' | 'part' | 'quantity' | 'dispatchDate';

/** One row of the file (same shape as useExcelImport's ImportFileLine). */
export interface ImportTableLine {
  row: ImportRow;
  status: 'new' | 'update' | 'skipped';
  newVendor: boolean;
  dispatchDate: string;
  quantityText?: string;
  problems?: { field?: ImportField; comment: string }[];
  changes?: ImportChange[];
}

const RESULT_BADGE: Record<ImportTableLine['status'], { review: string; done: string; tone: Tone }> = {
  new: { review: 'New PO', done: 'Created', tone: 'green' },
  update: { review: 'Update', done: 'Updated', tone: 'grey' },
  skipped: { review: 'Skipped', done: 'Skipped', tone: 'red' },
};

/** A date as the file had it: ISO → "26 Dec 2026" (with the year, so "13 Oct 2173" shows the typo), else as written. */
const fileDate = (v?: string) => (v ? (/^\d{4}-\d{2}-\d{2}$/.test(v) ? formatDate(v) : v) : '');

/**
 * C4 rows table (29 Dec, test feedback): ALL rows of the file in file order – new PO (dispatch date entered here),
 * update (keeps its dispatch date) or skipped. A skipped row is tinted red, EVERY bad cell is marked (empty cells say
 * "empty") and the comment at the end names each one ("PO date: no such column in the file"). An update marks the cells it changes in blue
 * (Part / Qty / PO date) and the comment says "Changes: Qty 2 → 3" or "No changes – same as in the app".
 * `done` = after the import (Created / Updated).
 */
export function ImportRowsTable({ lines, done, showErrors, onDispatchChange }: {
  lines: ImportTableLine[]; done?: boolean; showErrors?: boolean; onDispatchChange?: (rowNumber: number, iso: string) => void;
}) {
  const [limit, setLimit] = useState(PREVIEW_LIMIT);
  return (
    <Table columns={ROW_COLUMNS} minWidth={ROWS_TABLE_MIN_WIDTH}
      footer={lines.length > limit ? <LinkText label={`+ ${lines.length - limit} more rows – show`} onPress={() => setLimit(limit + 200)} /> : undefined}>
      {lines.slice(0, limit).map((l) => {
        const r = l.row;
        const bad = new Set(l.status === 'skipped' ? (l.problems ?? []).map((p) => p.field) : []);
        const changed = new Map((l.status === 'update' ? l.changes ?? [] : []).map((c) => [c.field as ImportField, c]));
        const cell = (field: ImportField, value: string) => {
          if (bad.has(field)) {
            return <Text key={field} style={styles.badCell} accessibilityLabel={`Problem: ${value || 'empty'}`}>{value || 'empty'}</Text>;
          }
          const c = changed.get(field);
          return c ? <Text key={field} style={styles.changedCell} accessibilityLabel={`Changes from ${c.from} to ${value}`}>{value}</Text> : value;
        };
        const badge = RESULT_BADGE[l.status];
        return (
          <View key={r.rowNumber} style={l.status === 'skipped' ? styles.skippedRow : undefined}>
            <TableRow columns={ROW_COLUMNS} testID={`file-row-${r.rowNumber}`} cells={[
              String(r.rowNumber),
              cell('poNumber', r.poNumber ?? ''),
              cell('soNumber', r.soNumber ?? ''),
              cell('supplier', r.supplier ?? ''),
              cell('part', r.part ?? ''),
              cell('quantity', r.quantity != null ? String(r.quantity) : (l.quantityText ?? '')),
              cell('poDate', fileDate(r.poDate)),
              l.status === 'update' ? (
                <View key="d" style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}
                  accessibilityLabel={`Dispatch date ${formatShort(l.dispatchDate)} stays`}>
                  <Text style={text.bodySmall}>{formatShort(l.dispatchDate)}</Text>
                  <LockIcon />
                  <Text style={text.meta}>stays</Text>
                </View>
              ) : l.status === 'new' && !done ? (
                <View key="d" style={{ paddingRight: 8 }}>
                  <DateField compact label={`Dispatch date ${r.poNumber ?? ''}`} value={l.dispatchDate} min={r.poDate}
                    max={latestAllowedDispatchDate()} error={showErrors && !l.dispatchDate ? 'Required' : null}
                    onChange={(iso) => onDispatchChange?.(r.rowNumber, iso)} />
                </View>
              ) : cell('dispatchDate', fileDate(l.dispatchDate)),
              <View key="res" style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 4 }}>
                <Badge label={done ? badge.done : badge.review} tone={badge.tone} />
                {l.newVendor ? <Badge label="New vendor" tone="blue" /> : null}
              </View>,
              l.problems?.length ? (
                <View key="c" style={{ gap: 2 }}>
                  {l.problems.map((p) => <Text key={p.field ?? p.comment} style={[text.bodySmall, { color: tones.red.text }]}>{p.comment}</Text>)}
                </View>
              )
                : l.status === 'update' && l.changes ? (
                  <Text key="c" style={[text.bodySmall, l.changes.length > 0 ? { color: tones.blue.text } : { color: colors.muted }]}>
                    {importChangesText(l.changes, done)}
                  </Text>
                ) : l.newVendor ? <Text key="c" style={text.meta}>{done ? 'Vendor created – no login yet' : 'Vendor will be created'}</Text> : '',
            ]} />
          </View>
        );
      })}
    </Table>
  );
}

// ---------- form controls ----------
export function CheckOption({ label, note, checked, onChange }: {
  label: string; note?: string; checked: boolean; onChange: (v: boolean) => void;
}) {
  return (
    // aria-checked too: on web, accessibilityState alone did not reach the page (bug report #7)
    <Pressable accessibilityRole="checkbox" accessibilityState={{ checked }} aria-checked={checked} accessibilityLabel={label}
      onPress={() => onChange(!checked)}
      style={[styles.option, { alignItems: note ? 'flex-start' : 'center' }]}>
      <View style={[styles.box, checked && { backgroundColor: colors.blue, borderColor: colors.blue }]}>
        {checked ? <Text style={{ color: colors.white, fontSize: 12, fontFamily: font.bold }}>✓</Text> : null}
      </View>
      <View style={{ flex: 1 }}>
        <Text style={text.body}>{label}</Text>
        {note ? <Text style={text.meta}>{note}</Text> : null}
      </View>
    </Pressable>
  );
}

/** The always-included part of an export (shown locked): "Company format (always included)" + its columns. */
export function LockedColumns({ title, columns }: { title: string; columns: string }) {
  return (
    <View style={styles.locked} testID="locked-columns" accessibilityLabel={`${title}: ${columns}`}>
      <View style={[styles.box, { backgroundColor: colors.bgLight }]}><LockIcon /></View>
      <View style={{ flex: 1 }}>
        <Text style={[text.body, { fontFamily: font.semibold }]}>{title}</Text>
        <Text style={text.meta}>{columns}</Text>
      </View>
    </View>
  );
}

// ---------- recent imports ----------
/** "01 Dec, 09:30 · 35 rows · 30 new, 3 updated, 2 skipped · Purchase Admin" */
export function importRecordText(r: ImportRecord): string {
  const parts = [`${r.created} new`, `${r.updated} updated`, r.skipped ? `${r.skipped} skipped` : '', r.vendorsCreated ? `${r.vendorsCreated} new vendor${r.vendorsCreated === 1 ? '' : 's'}` : '']
    .filter(Boolean).join(', ');
  return `${formatDateTime(r.importedAt)} · ${r.rowCount} row${r.rowCount === 1 ? '' : 's'} · ${parts} · ${r.importedBy}`;
}

export function RecentImports({ records }: { records: ImportRecord[] }) {
  if (records.length === 0) return <Text style={text.bodySmall}>No imports yet.</Text>;
  return (
    <View style={{ gap: space.md }}>
      {records.map((r) => (
        <View key={r.id} testID={`import-${r.id}`}>
          <Text style={[text.body, { fontFamily: font.semibold }]} numberOfLines={1}>{r.fileName}</Text>
          <Text style={text.meta}>{importRecordText(r)}</Text>
          {r.skippedDetails ? <Text style={text.meta}>{r.skippedDetails}</Text> : null}
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  skippedRow: { backgroundColor: tones.red.bgLight },
  changedCell: {
    alignSelf: 'flex-start', backgroundColor: tones.blue.bg, color: tones.blue.text, fontFamily: font.semibold, fontSize: 13,
    paddingHorizontal: 6, paddingVertical: 2, borderRadius: radius.tag, overflow: 'hidden',
  },
  badCell: {
    alignSelf: 'flex-start', backgroundColor: tones.red.bg, color: tones.red.text, fontFamily: font.semibold, fontSize: 13,
    paddingHorizontal: 6, paddingVertical: 2, borderRadius: radius.tag, borderWidth: 1, borderColor: tones.red.strong, overflow: 'hidden',
  },
  fileBox: {
    flexDirection: 'row', alignItems: 'center', gap: space.md, padding: space.md,
    backgroundColor: colors.bgLight, borderRadius: radius.md,
  },
  fileIcon: {
    width: 34, height: 40, borderRadius: 4, borderWidth: 1.5, borderColor: tones.green.strong,
    alignItems: 'center', justifyContent: 'center', backgroundColor: colors.white,
  },
  section: { gap: space.sm, borderLeftWidth: 4, paddingLeft: space.md },
  sectionTitle: { fontSize: 13, fontFamily: font.bold, letterSpacing: 0.4, textTransform: 'uppercase' },
  option: { flexDirection: 'row', alignItems: 'center', gap: space.sm, paddingVertical: 5 },
  locked: {
    flexDirection: 'row', alignItems: 'flex-start', gap: space.sm, padding: space.md, borderRadius: radius.md,
    backgroundColor: colors.yellowBg, borderWidth: 1, borderColor: colors.yellowLine,
  },
  box: { width: 20, height: 20, borderRadius: 4, borderWidth: 2, borderColor: colors.line, alignItems: 'center', justifyContent: 'center' },
});
