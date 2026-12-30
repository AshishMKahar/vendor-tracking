/**
 * C1 "+ Add POs" dialog (decided 23 Dec): one place to add purchase orders, two tabs.
 *  - Enter manually (C7): one PO → on success the dialog closes and C2 opens with "PO created".
 *  - Import from Excel (C4, web only, redesigned 29 Dec): choose the file → one review page with ONE table of all
 *    rows (filter chips New PO / Update / Skipped; skipped rows show the cell that caused it + a comment) and the
 *    new vendors → the same table as result, new vendors with "Go to vendor →". "Recent imports" collapsed below.
 */
import { useEffect, useMemo, useState } from 'react';
import { Text, View } from 'react-native';
import { formatDateTime, Job, latestAllowedDispatchDate, messageFor } from '@/data';
import { useAllJobs, useExcelImport, useImports, useNewPurchaseOrder, useVendors } from '@/hooks';
import { Button, ErrorText, InfoBox, LinkText } from '@/ui/components';
import { DateField } from '@/ui/DateField';
import {
  ColumnsLine, FileInfo, ImportRowsTable, ImportSection, ImportTableLine, NewVendorList, RecentImports,
} from '@/ui/Excel';
import { Chip, FilterChips } from '@/ui/FilterChips';
import { LargeDialog } from '@/ui/portal';
import { SegmentedSwitch } from '@/ui/SegmentedSwitch';
import { colors, radius, space, text, tones } from '@/ui/theme';
import { NewPoForm } from './NewPoForm';

export type AddPosTab = 'manual' | 'excel';
type RowFilter = 'all' | ImportTableLine['status'];

/** Chips over the rows table: All · New PO · Update · Skipped (empty groups are left out). */
function rowChips(lines: ImportTableLine[], done: boolean): Chip<RowFilter>[] {
  const n = (s: ImportTableLine['status']) => lines.filter((l) => l.status === s).length;
  const chips: Chip<RowFilter>[] = [
    { value: 'all', label: 'All rows', count: lines.length },
    { value: 'new', label: done ? 'Created' : 'New PO', count: n('new'), tone: 'green' },
    { value: 'update', label: done ? 'Updated' : 'Update', count: n('update'), tone: 'grey' },
    { value: 'skipped', label: 'Skipped', count: n('skipped'), tone: 'red' },
  ];
  return chips.filter((c) => c.value === 'all' || c.count);
}

/** Imports listed under "Recent imports". */
const RECENT_IMPORTS = 100;

export function AddPosDialog({ visible, initialTab = 'manual', onClose, onCreated, onOpenVendor }: {
  visible: boolean; initialTab?: AddPosTab; onClose: () => void; onCreated: (job: Job) => void;
  /** "Go to vendor →" after an import that created vendors (they have no login yet). */
  onOpenVendor?: (vendorId: string) => void;
}) {
  const { data: jobs } = useAllJobs();
  const { data: vendorList } = useVendors();
  const { data: imports, error: importsError } = useImports(RECENT_IMPORTS);
  const all = useMemo(() => jobs ?? [], [jobs]);
  const vendors = useMemo(() => (vendorList ?? []).map((s) => s.vendor).sort((a, b) => a.name.localeCompare(b.name)), [vendorList]);
  const form = useNewPurchaseOrder(all, vendors);
  const imp = useExcelImport(all, vendors);
  const [tab, setTab] = useState<AddPosTab>(initialTab);
  useEffect(() => { if (visible) setTab(initialTab); }, [visible, initialTab]);
  const [allDate, setAllDate] = useState('');
  const [showRecent, setShowRecent] = useState(false);
  const [rowFilter, setRowFilter] = useState<RowFilter>('all');

  const resetImport = () => { imp.reset(); setAllDate(''); setRowFilter('all'); };
  const close = () => { form.reset(); resetImport(); setShowRecent(false); setTab(initialTab); onClose(); };
  const check = imp.check;
  const result = imp.result;
  const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

  const footer = tab === 'manual' ? (
    <>
      <Button label="Cancel" variant="secondary" onPress={close} />
      <Button label="Create PO" loading={form.creating}
        onPress={() => form.submit((job) => { close(); onCreated(job); })} />
    </>
  ) : imp.step === 'review' && check ? (
    <>
      {check.missingDates > 0 ? (
        <Text style={[text.meta, { flex: 1 }]} testID="missing-dates">
          {check.missingDates} new PO{check.missingDates === 1 ? ' needs' : 's need'} a dispatch date
        </Text>
      ) : null}
      <Button label="Cancel" variant="secondary" onPress={close} />
      <Button label={`Import ${plural(check.importable.length, 'PO')}`} disabled={check.importable.length === 0}
        loading={imp.importing} onPress={() => { void imp.runImport(); }} />
    </>
  ) : imp.step === 'done' ? (
    <>
      <Button label="Import another file" variant="secondary" onPress={resetImport} />
      <Button label="Close" onPress={close} />
    </>
  ) : (
    <Button label="Cancel" variant="secondary" onPress={close} />
  );

  return (
    <LargeDialog visible={visible} title="Add purchase orders" testID="add-pos-dialog" onClose={close} footer={footer}
      maxWidth={tab === 'excel' && imp.step !== 'upload' ? 1440 : undefined}
      subtitle="Enter one PO, or import many from the company Excel"
      head={
        <SegmentedSwitch size="sm" stretch={false} value={tab} onChange={setTab}
          segments={[{ value: 'manual', label: 'Enter manually' }, { value: 'excel', label: 'Import from Excel' }]} />
      }>
      {tab === 'manual' ? (
        <>
          <ErrorText message={form.error} />
          <NewPoForm form={form} />
        </>
      ) : (
        <>
          {imp.step === 'upload' ? (
            <View style={{ gap: space.md }}>
              <Text style={text.bodySmall}>
                Upload the company tracking sheet (.xlsx). New POs get a dispatch date in the next step, existing POs are
                updated, unknown suppliers become vendors.
              </Text>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.lg, flexWrap: 'wrap' }}>
                <Button label="Choose Excel file" onPress={() => { void imp.pick(); }} />
                <LinkText label="Download empty template" onPress={() => { void imp.downloadTemplate(); }} />
              </View>
            </View>
          ) : null}

          {imp.workbook && imp.step !== 'upload' ? (
            <FileInfo fileName={imp.workbook.fileName}
              details={`${imp.parsed?.rows.length ?? 0} filled row${imp.parsed?.rows.length === 1 ? '' : 's'} · uploaded ${imp.pickedAt ? formatDateTime(imp.pickedAt.toISOString()) : ''}`}
              action={imp.step !== 'done' ? <LinkText label="Replace file" onPress={() => { setRowFilter('all'); void imp.pick(); }} /> : undefined} />
          ) : null}
          <ErrorText message={imp.message} />

          {imp.step === 'review' && imp.parsed && check ? (
            <View style={{ gap: space.lg }} testID="import-review">
              <ColumnsLine ok={check.columns.ok} label={check.columns.text} />

              <View style={{ gap: space.md }} testID="rows-section">
                <Text style={[text.cardTitle, { fontSize: 16 }]}>
                  {`${plural(check.rows.length, 'row')} in the file: ${check.newCount} new · ${plural(check.updateCount, 'update')} · ${check.skipped} skipped`}
                </Text>
                <Text style={text.meta}>
                  New POs start as “Not accepted” (stage dates in the file are not imported). Updates keep their stages and
                  dispatch date – they only change Part, Qty and PO date (marked blue). Skipped rows: fix the marked cell in Excel and import the file again.
                </Text>
                {check.newCount > 0 ? (
                  <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: space.md, flexWrap: 'wrap', padding: space.md,
                    backgroundColor: colors.bgLight, borderRadius: radius.md }} testID="set-all-dates">
                    <View style={{ minWidth: 200 }}>
                      <DateField label={`Dispatch date for all ${plural(check.newCount, 'new PO')}`} value={allDate} onChange={setAllDate} max={latestAllowedDispatchDate()} />
                    </View>
                    <Button label="Set for all new POs" variant="secondary" disabled={!allDate}
                      onPress={() => imp.setAllNewDispatchDates(allDate)} />
                    <Text style={[text.meta, { flex: 1, minWidth: 180 }]}>You can still change single rows below.</Text>
                  </View>
                ) : null}
                {check.importable.length === 0 ? (
                  <Text style={[text.bodySmall, { color: colors.red }]}>No row can be imported – fix the marked cells in Excel and choose the file again.</Text>
                ) : null}
                <FilterChips chips={rowChips(check.rows, false)} value={rowFilter} onChange={setRowFilter} />
                <ImportRowsTable lines={check.rows.filter((l) => rowFilter === 'all' || l.status === rowFilter)}
                  showErrors={imp.showDateErrors} onDispatchChange={imp.setDispatchDate} />
              </View>

              {check.summary.newVendors.length > 0 ? (
                <ImportSection tone="blue" testID="new-vendors-section"
                  title={`New ${check.summary.newVendors.length === 1 ? 'vendor' : 'vendors'} · ${check.summary.newVendors.length}`}
                  note="Suppliers that are not vendors yet. They are created without login – create one on their vendor page.">
                  <NewVendorList vendors={check.summary.newVendors.map((name) => ({ name }))} />
                </ImportSection>
              ) : null}
            </View>
          ) : null}

          {imp.step === 'done' && result ? (
            <View style={{ gap: space.lg }} testID="import-result">
              <InfoBox tone="green">
                {`Import finished: ${plural(result.created + result.updated, 'PO')} imported (${result.created} new · ${result.updated} updated)${result.skipped ? ` · ${plural(result.skipped, 'row')} skipped` : ''}`}
              </InfoBox>
              <FilterChips chips={rowChips(imp.resultLines, true)} value={rowFilter} onChange={setRowFilter} />
              <ImportRowsTable done lines={imp.resultLines.filter((l) => rowFilter === 'all' || l.status === rowFilter)} />
              {result.newVendors.length > 0 ? (
                <ImportSection tone="amber" testID="created-vendors-section"
                  title={`${result.newVendors.length === 1 ? 'New vendor' : 'New vendors'} created · ${result.newVendors.length}`}
                  note={`${result.newVendors.length === 1 ? 'This vendor has' : 'These vendors have'} no login yet, so ${result.newVendors.length === 1 ? 'it' : 'they'} can’t use the vendor app. Create the login on the vendor page.`}>
                  <NewVendorList created vendors={result.newVendors}
                    onOpen={onOpenVendor ? (id) => { close(); onOpenVendor(id); } : undefined} />
                </ImportSection>
              ) : null}
            </View>
          ) : null}

          <View style={{ gap: space.sm, borderTopWidth: 1, borderTopColor: colors.lineLight, paddingTop: space.md, marginTop: space.sm }}>
            <LinkText label={`${showRecent ? '▾' : '▸'} Recent imports${imports?.length ? ` (${imports.length})` : ''}`}
              onPress={() => setShowRecent((o) => !o)} />
            {showRecent && imports ? <RecentImports records={imports} /> : null}
            {showRecent && !imports ? (
              importsError ? <ErrorText message={messageFor(importsError)} /> : <Text style={text.bodySmall}>Loading …</Text>
            ) : null}
          </View>
        </>
      )}
    </LargeDialog>
  );
}
