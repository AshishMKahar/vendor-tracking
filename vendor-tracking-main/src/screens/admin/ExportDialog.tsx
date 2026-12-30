/**
 * C1 "Export Excel" dialog (decided 23 Dec; web only). Which POs: status, vendor, sales order (narrowed by the
 * vendor), dispatch date range – with a live match count. Columns: the company format is always included;
 * optional extras at the end: planned + current dispatch date, dispatch date change history.
 */
import { useMemo } from 'react';
import { Text, View } from 'react-native';
import { ExportStatus, exportFilterText, STAGE_NAMES } from '@/data';
import { useAllJobs, useExcelExport, useVendors } from '@/hooks';
import { Button, ErrorText, LinkText, Select } from '@/ui/components';
import { DateField } from '@/ui/DateField';
import { CheckOption, LockedColumns } from '@/ui/Excel';
import { LargeDialog } from '@/ui/portal';
import { SegmentedSwitch } from '@/ui/SegmentedSwitch';
import { font, space, text, tones } from '@/ui/theme';

/** Value of "All vendors" / "All sales orders" in the selects. */
const ALL = '__all__';

const COMPANY_COLUMNS = `SL No, SO, Supplier, Supplier Contact, PO No, PO Date, Part ID, Qty · SOP / EOP of all ${STAGE_NAMES.length} stages `
  + `(${STAGE_NAMES[0]} … ${STAGE_NAMES[STAGE_NAMES.length - 1]})`;

export function ExportDialog({ visible, onClose }: { visible: boolean; onClose: () => void }) {
  const { data: jobs } = useAllJobs();
  const { data: vendorList } = useVendors();
  const all = useMemo(() => jobs ?? [], [jobs]);
  const vendors = useMemo(() => (vendorList ?? []).map((s) => s.vendor).sort((a, b) => a.name.localeCompare(b.name)), [vendorList]);
  const exp = useExcelExport(all);
  const f = exp.filter;
  const n = exp.matching.length;
  const vendorName = vendors.find((v) => v.id === f.vendorId)?.name;

  const close = () => { exp.reset(); onClose(); };
  const section = (title: string) => <Text style={[text.body, { fontFamily: font.semibold }]}>{title}</Text>;

  return (
    <LargeDialog visible={visible} title="Export to Excel" testID="export-dialog" maxWidth={640} onClose={close}
      subtitle="Downloads the company format (.xlsx)"
      footer={<>
        <Button label="Cancel" variant="secondary" onPress={close} />
        <Button label={`Download Excel (${n} PO${n === 1 ? '' : 's'})`} loading={exp.busy} disabled={n === 0}
          onPress={() => { void exp.download().then((ok) => { if (ok) close(); }); }} />
      </>}>
      {section('Which POs')}
      <SegmentedSwitch<ExportStatus> size="sm" stretch={false} value={f.status} onChange={(status) => exp.update({ status })}
        segments={[{ value: 'active', label: 'Active' }, { value: 'completed', label: 'Completed' }, { value: 'all', label: 'All' }]} />
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.md }}>
        <View style={{ flexBasis: '45%', flexGrow: 1, minWidth: 200 }}>
          <Select label="Vendor" value={f.vendorId ?? ALL}
            options={[{ value: ALL, label: 'All vendors' }, ...vendors.map((v) => ({ value: v.id, label: v.name }))]}
            onChange={(id) => exp.update({ vendorId: id === ALL ? undefined : id })} />
        </View>
        <View style={{ flexBasis: '45%', flexGrow: 1, minWidth: 200 }}>
          <Select label={f.vendorId ? `Sales order (${vendorName ?? 'vendor'})` : 'Sales order'} value={f.soNumber ?? ALL}
            options={[{ value: ALL, label: 'All sales orders' }, ...exp.salesOrders.map((s) => ({ value: s.soNumber, label: `${s.soNumber} · ${s.vendorName}` }))]}
            onChange={(so) => exp.update({ soNumber: so === ALL ? undefined : so })} />
        </View>
      </View>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.md, alignItems: 'flex-end' }}>
        <View style={{ flexBasis: '35%', flexGrow: 1, minWidth: 160 }}>
          <DateField label="Dispatch date from" value={f.from ?? ''} onChange={(from) => exp.update({ from: from || undefined })} />
        </View>
        <View style={{ flexBasis: '35%', flexGrow: 1, minWidth: 160 }}>
          <DateField label="to" value={f.to ?? ''} onChange={(to) => exp.update({ to: to || undefined })} />
        </View>
        {f.from || f.to ? (
          <View style={{ paddingBottom: 14 }}>
            <LinkText label="Clear dates" tone="grey" onPress={() => exp.update({ from: undefined, to: undefined })} />
          </View>
        ) : null}
      </View>
      <Text style={[text.bodySmall, { color: n ? tones.blue.text : tones.red.text, fontFamily: font.semibold }]} testID="export-match">
        {n} PO{n === 1 ? '' : 's'} match: {exportFilterText(f, vendorName)}
      </Text>

      <View style={{ height: space.sm }} />
      {section('Columns')}
      <LockedColumns title="Company format (always included)" columns={COMPANY_COLUMNS} />
      <Text style={text.meta}>Optional – added at the end, after Dispatch EOP:</Text>
      <CheckOption label="Dispatch dates" note="Planned dispatch date (original) and current dispatch date"
        checked={exp.options.dispatchDates} onChange={(dispatchDates) => exp.setOptions((o) => ({ ...o, dispatchDates }))} />
      <CheckOption label="Dispatch date change history" note="One line per date request: date, old → new date, reason, decision"
        checked={exp.options.dateHistory} onChange={(dateHistory) => exp.setOptions((o) => ({ ...o, dateHistory }))} />
      <ErrorText message={exp.message} />
    </LargeDialog>
  );
}
