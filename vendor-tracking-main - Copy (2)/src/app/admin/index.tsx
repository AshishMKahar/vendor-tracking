import { useEffect, useMemo, useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import {
  adminActionItems, createForecaster, formatShort, isForecastLate, formatWeekday, hasUnreviewedUpdate, isJobCompleted, Job, lastEscalationAt, lastVendorUpdate, latestVendorUpdates, matchesOverviewFilter,
  matchesSearch, messageFor, OverviewFilter, overviewCounts, poProgressLine, SalesOrderGroup, groupBySalesOrder,
  sortForAdminList, STALE_AFTER_DAYS, todayISO, Vendor,
} from '@/data';
import { useActivity, useAdminActions, useAllJobs, useHiddenActions, useMarkJobsReviewed, useVendors } from '@/hooks';
import { AddPosDialog } from '@/screens/admin/AddPosDialog';
import { ExportDialog } from '@/screens/admin/ExportDialog';
import { AdminActionButtons, CallVendorDialog, EscalateDialog, VendorContact } from '@/ui/AdminDialogs';
import { Badge, Button, EmptyState, ErrorText, InfoBox, LinkText, Loading } from '@/ui/components';
import { Chip, ChipSelect, FilterChips } from '@/ui/FilterChips';
import {
  Column, DispatchCell, LastUpdateCell, NeedsActionBox, PortalCard, ProgressBar, SearchField, StageCell, StatusBadges, Table, TableLink, TableRow,
} from '@/ui/portal';
import { SegmentedSwitch } from '@/ui/SegmentedSwitch';
import { PageHeader } from '@/ui/Sidebar';
import { colors, healthStyle, space, text, tones } from '@/ui/theme';
import { keepOverviewParams, useKeptState } from '@/utils/keptState';
import { adminPoHref, adminSoHref, adminVendorHref } from '@/utils/navigation';

type ViewMode = 'list' | 'so';

/** Rows shown before "Show all" (C1 "Showing 6 of 12 · Show all"). UI choice, not a business rule. */
const PAGE_SIZE = 10;

const LIST_COLUMNS: Column[] = [
  { key: 'po', label: 'PO', flex: 1.3 },
  { key: 'so', label: 'SO', flex: 1.2 },
  { key: 'vendor', label: 'Vendor', flex: 1 },
  { key: 'part', label: 'Part', flex: 1.6 },
  { key: 'stage', label: 'Stage', flex: 1.8 },
  { key: 'update', label: 'Last update', flex: 1.6 },
  { key: 'dispatch', label: 'Dispatch', flex: 1.1 },
  { key: 'status', label: 'Status', flex: 1.6 },
];

/** The list table gets wider with the "Last update" column; scrolls sideways below this. */
const LIST_MIN_WIDTH = 1040;

const SO_COLUMNS: Column[] = [
  { key: 'so', label: 'Sales order', flex: 2 },
  { key: 'vendor', label: 'Vendor', flex: 1.3 },
  { key: 'pos', label: 'POs', flex: 1.4 },
  { key: 'progress', label: 'Progress', flex: 2 },
  { key: 'dispatch', label: 'Latest dispatch', flex: 1.4 },
  { key: 'status', label: 'Status (worst PO)', flex: 1.6 },
];

/** Child rows of an expanded SO – same total width as SO_COLUMNS. */
const SO_CHILD_COLUMNS: Column[] = [
  { key: 'po', label: '', flex: 2 },
  { key: 'line', label: '', flex: 2.7 },
  { key: 'dispatch', label: '', flex: 2 },
  { key: 'gap', label: '', flex: 1.4 },
  { key: 'status', label: '', flex: 1.6 },
];

function contactOf(vendors: Map<string, Vendor>, job: Job): VendorContact {
  const v = vendors.get(job.vendorId);
  return { name: v?.name ?? job.vendorName, contactPerson: v?.contactPerson, phone: v?.phone };
}

/** C1 Overview (list) / C1b grouped by sales order (?view=so). "+ Add POs" (C7 + C4 import) and "Export Excel" open dialogs. */
export default function Overview() {
  const params = useLocalSearchParams<{ view?: string; vendor?: string }>();
  const view: ViewMode = params.view === 'so' ? 'so' : 'list';
  const vendorFilter = params.vendor || undefined; // C5 "Orders →"
  const { data: jobs, isLoading, error, refetch } = useAllJobs();
  const { data: vendorList } = useVendors();
  const { data: events } = useActivity(); // "Last update" column (vendor activity per PO)
  const actions = useAdminActions();
  // kept while a PO is open, so "← Overview" shows the same list again
  const [filter, setFilter] = useKeptState<OverviewFilter>('overview.filter', 'all');
  const [query, setQuery] = useKeptState('overview.query', '');
  const [showAll, setShowAll] = useKeptState('overview.showAll', false);
  const [expanded, setExpanded] = useKeptState<Record<string, boolean>>('overview.expanded', {});
  useEffect(() => keepOverviewParams({ view: params.view, vendor: params.vendor }), [params.view, params.vendor]);
  const [dialog, setDialog] = useState<'add' | 'import' | 'export' | null>(null);
  const today = todayISO();
  const forecast = useMemo(() => createForecaster(jobs ?? [], today), [jobs, today]);
  const lateForecast = (j: Job) => { const f = forecast(j); return isForecastLate(f) ? f.date : undefined; };

  const vendors = useMemo(() => new Map((vendorList ?? []).map((s) => [s.vendor.id, s.vendor])), [vendorList]);
  const vendorOptions = useMemo(() => [...vendors.values()].sort((a, b) => a.name.localeCompare(b.name)), [vendors]);
  const all = jobs ?? [];
  const activeCount = overviewCounts(all, today).active;
  const items = useMemo(() => adminActionItems(jobs ?? [], today), [jobs, today]); // every PO that needs action …
  const hiding = useHiddenActions(items); // … minus what I hid for a while (29 Dec, only for me)
  // "New from vendors" part of the box (29 Dec): unreviewed vendor news, without the POs that are already in "Needs your action"
  const updates = useMemo(() => latestVendorUpdates(jobs ?? [], events ?? [], new Set(items.map((i) => i.job.id))), [jobs, events, items]);
  const markSeen = useMarkJobsReviewed();
  // the Purchase orders card can be limited to one vendor (C5 "Orders →")
  const cardJobs = vendorFilter ? all.filter((j) => j.vendorId === vendorFilter) : all;
  const vendorName = vendorFilter ? (vendors.get(vendorFilter)?.name ?? cardJobs[0]?.vendorName ?? 'vendor') : undefined;
  const counts = overviewCounts(cardJobs, today);
  const visible = cardJobs.filter((j) => matchesOverviewFilter(j, filter, today) && matchesSearch(j, query));

  const openPo = (id: string) => router.push(adminPoHref(id));
  const openSo = (so: string) => router.push(adminSoHref(so));
  const openVendor = (id: string) => router.push(adminVendorHref(id));

  const chips: Chip<OverviewFilter>[] = [
    { value: 'all', label: 'All', count: counts.all },
    { value: 'unreviewed', label: 'Not reviewed', count: counts.unreviewed, tone: 'blue' },
    { value: 'late', label: 'Late', count: counts.late, tone: 'red' },
    { value: 'at_risk', label: 'At risk', count: counts.atRisk, tone: 'amber' },
    { value: 'date_request', label: 'Date request', count: counts.dateRequest, tone: 'purple' },
    { value: 'new', label: 'Not accepted', count: counts.new, tone: 'blue' },
    { value: 'on_track', label: 'On track', count: counts.onTrack, tone: 'grey' },
    { value: 'awaiting_update', label: `No update for ${STALE_AFTER_DAYS} days`, count: counts.awaitingUpdate, tone: 'grey' },
    { value: 'done', label: 'Completed', count: counts.done, tone: 'green' },
  ];

  // ----- List -----
  const listRows = sortForAdminList(visible, today);
  const inActionBox = new Set(items.map((item) => item.job.id));
  // ----- Group by SO: whole SOs that contain at least one PO matching filter + search -----
  const visibleIds = new Set(visible.map((j) => j.id));
  const groups = groupBySalesOrder(cardJobs, today).filter((g) => [...g.jobs, ...g.completedJobs].some((j) => visibleIds.has(j.id)));

  const total = view === 'list' ? listRows.length : groups.length;
  const shown = showAll ? total : Math.min(PAGE_SIZE, total);
  const noun = view === 'list' ? 'purchase orders' : 'sales orders';

  return (
    <>
      <PageHeader title="Overview"
        subtitle={`${formatWeekday(today)} · ${activeCount} active purchase orders · status is based on the dispatch date`}
        actions={<>
          <Button label="Export Excel" variant="secondary" onPress={() => setDialog('export')} />
          <Button label="+ Add POs" onPress={() => setDialog('add')} />
        </>} />

      {actions.notice ? (
        <Pressable onPress={actions.clearNotice} accessibilityHint="Tap to hide">
          <InfoBox tone="green">{actions.notice}</InfoBox>
        </Pressable>
      ) : null}
      {isLoading ? <Loading /> : null}
      <ErrorText message={error ? messageFor(error) : null} />
      {error && !jobs ? <Button label="Try again" variant="secondary" onPress={() => { void refetch(); }} /> : null}

      {items.length > 0 || updates.length > 0 ? (
        <NeedsActionBox items={hiding.visible} hiddenItems={hiding.hidden} onOpenPo={openPo}
          onHide={hiding.hide} onUnhide={hiding.unhide} hiddenUntil={hiding.hiddenUntil}
          renderActions={(item) => (
            <AdminActionButtons item={item}
              onCall={() => actions.openCall(contactOf(vendors, item.job))}
              onEscalate={() => actions.openEscalate(item.job)}
              onReview={() => openPo(item.job.id)} escalatedAt={lastEscalationAt(item.job.id, events ?? [])} />
          )}
          updates={{
            items: updates, today, marking: markSeen.isPending,
            onShowMore: () => { setFilter('unreviewed'); setShowAll(true); },
            onMarkAllSeen: () => markSeen.mutate(updates.map((u) => u.job.id)),
          }} />
      ) : jobs && activeCount > 0 ? <InfoBox tone="green">Nothing needs your action right now. All open POs are on track.</InfoBox> : null}
      {jobs && activeCount === 0 ? (
        <PortalCard>
          <EmptyState title="No open purchase orders" text="Import the company Excel or enter a PO by hand. The vendor sees it in the app at once."
            action={<Button label="Import from Excel" style={{ marginTop: space.sm }} onPress={() => setDialog('import')} />} />
        </PortalCard>
      ) : null}
      <ErrorText message={markSeen.error ? messageFor(markSeen.error) : null} />

      {jobs ? (
        <PortalCard padded={false} title="Purchase orders"
          titleRight={<>
            <SegmentedSwitch size="sm" stretch={false} value={view}
              segments={[{ value: 'list', label: 'List' }, { value: 'so', label: 'Group by SO' }]}
              onChange={(v) => { setShowAll(false); router.setParams({ view: v === 'so' ? 'so' : undefined }); }} />
            <View style={{ flex: 1 }} />
            <SearchField value={query} onChange={(q) => { setQuery(q); setShowAll(false); }} placeholder="Search PO, SO, part or vendor" />
          </>}>
          <View style={{ paddingHorizontal: space.lg, paddingTop: space.md, paddingBottom: space.md, gap: space.sm }}>
            {/* vendor filter – pick directly here, or arrive from C5 "Orders →" (both use ?vendor=) */}
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm }} testID="vendor-filter">
              <ChipSelect label="Vendor" allLabel="all vendors" value={vendorName ?? ''}
                options={vendorOptions.map((v) => v.name)}
                onChange={(name) => { setShowAll(false); router.setParams({ vendor: vendorOptions.find((v) => v.name === name)?.id }); }} />
              {vendorName ? (
                <Pressable accessibilityRole="button" accessibilityLabel={`Remove vendor filter ${vendorName}`} hitSlop={8}
                  onPress={() => router.setParams({ vendor: undefined })}>
                  <Text style={[text.bodySmall, { color: tones.blue.text }]}>✕ clear</Text>
                </Pressable>
              ) : null}
            </View>
            <FilterChips chips={chips} value={filter} onChange={(f) => { setFilter(f); setShowAll(false); }} />
          </View>
          {total === 0 ? (
            <EmptyState title={`No ${noun} match`} text="Try another filter or search text." />
          ) : (
            <Table columns={view === 'list' ? LIST_COLUMNS : SO_COLUMNS} minWidth={view === 'list' ? LIST_MIN_WIDTH : undefined}
              footer={
                <View style={{ flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', gap: space.md }}>
                  <Text style={[text.link, { fontSize: 13 }]}>
                    {shown < total ? `Showing ${shown} of ${total} ${noun} · ` : `Showing all ${total} ${noun}`}
                    {shown < total ? <Text onPress={() => setShowAll(true)} accessibilityRole="link">Show all</Text> : null}
                  </Text>
                  {view === 'list' && counts.unreviewed > 0 ? (
                    <Text style={text.meta}>NEW = vendor update nobody on the team has opened yet</Text>
                  ) : null}
                  {items.length > 0 ? (
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }} testID="action-legend">
                      <View style={{ width: 4, height: 14, borderRadius: 2, backgroundColor: tones.red.strong }} />
                      <Text style={text.meta}>= in “Needs your action”</Text>
                    </View>
                  ) : null}
                </View>
              }>
              {view === 'list'
                ? listRows.slice(0, shown).map((j) => (
                  <TableRow key={j.id} columns={LIST_COLUMNS} testID={`po-row-${j.poNumber}`} needsAction={inActionBox.has(j.id)}
                    onPress={() => openPo(j.id)} cells={[
                    <TableLink key="po" label={j.poNumber} onPress={() => openPo(j.id)} />,
                    <TableLink key="so" variant="secondary" label={j.salesOrder.soNumber} size={14} onPress={() => openSo(j.salesOrder.soNumber)} />,
                    <TableLink key="vendor" variant="secondary" label={j.vendorName} size={14} onPress={() => openVendor(j.vendorId)} />,
                    j.part,
                    <StageCell key="stage" job={j} />,
                    <LastUpdateCell key="update" update={lastVendorUpdate(j, events ?? [])} unreviewed={hasUnreviewedUpdate(j)} today={today} />,
                    <DispatchCell key="dispatch" job={j} today={today} forecast={lateForecast(j)} />,
                    <StatusBadges key="status" job={j} today={today} />,
                  ]} />
                ))
                : groups.slice(0, shown).map((g, i) => (
                  <SoGroupRows key={g.salesOrder.soNumber} group={g} today={today} inActionBox={inActionBox}
                    open={expanded[g.salesOrder.soNumber] ?? i === 0}
                    onToggle={(open) => setExpanded((e) => ({ ...e, [g.salesOrder.soNumber]: open }))}
                    onOpenPo={openPo} onOpenSo={openSo} onOpenVendor={openVendor} />
                ))}
            </Table>
          )}
        </PortalCard>
      ) : null}

      <LinkText label="Reminders sent, uploads and past decisions → Activity log" onPress={() => router.push('/admin/activity')} />

      <AddPosDialog visible={dialog === 'add' || dialog === 'import'} initialTab={dialog === 'import' ? 'excel' : 'manual'} onClose={() => setDialog(null)}
        onCreated={(job) => router.push({ pathname: '/admin/orders/[id]', params: { id: job.id, created: '1' } })}
        onOpenVendor={(id) => router.push(adminVendorHref(id))} />
      <ExportDialog visible={dialog === 'export'} onClose={() => setDialog(null)} />
      <CallVendorDialog {...actions.dialogs.call} />
      <EscalateDialog {...actions.dialogs.escalate} />
    </>
  );
}

/** C1b: one SO row (▸/▾, SO link, vendor, "3 POs · 2 done", progress, latest dispatch, worst status) + its PO rows when open. */
function SoGroupRows({ group: g, today, inActionBox, open, onToggle, onOpenPo, onOpenSo, onOpenVendor }: {
  group: SalesOrderGroup; today: string; inActionBox: Set<string>; open: boolean; onToggle: (open: boolean) => void;
  onOpenPo: (id: string) => void; onOpenSo: (so: string) => void; onOpenVendor: (vendorId: string) => void;
}) {
  const pos = [...g.jobs, ...g.completedJobs];
  const latest = pos.find((j) => j.dispatchDate === g.latestDispatchDate && !isJobCompleted(j))
    ?? pos.find((j) => j.dispatchDate === g.latestDispatchDate)!;
  const worst = healthStyle[g.worstHealth];
  const count = `${g.progress.total} PO${g.progress.total === 1 ? '' : 's'}${g.progress.done ? ` · ${g.progress.done} done` : ''}`;
  return (
    <>
      <TableRow columns={SO_COLUMNS} testID={`so-row-${g.salesOrder.soNumber}`} onPress={() => onToggle(!open)} cells={[
        <View key="so" style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
          <Pressable accessibilityRole="button" accessibilityLabel={`${open ? 'Collapse' : 'Expand'} ${g.salesOrder.soNumber}`}
            accessibilityState={{ expanded: open }} hitSlop={8} onPress={() => onToggle(!open)}>
            <Text style={{ color: colors.muted, fontSize: 12, width: 12 }}>{open ? '▾' : '▸'}</Text>
          </Pressable>
          <TableLink variant="secondary" label={g.salesOrder.soNumber} onPress={() => onOpenSo(g.salesOrder.soNumber)} />
        </View>,
        <TableLink key="vendor" variant="secondary" label={g.salesOrder.vendorName} size={14} onPress={() => onOpenVendor(g.salesOrder.vendorId)} />,
        count,
        <ProgressBar key="progress" done={g.progress.done} total={g.progress.total} />,
        <DispatchCell key="dispatch" job={latest} today={today} />,
        <View key="status" style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
          <Badge label={worst.label} tone={worst.tone} />
          {g.pendingRequestCount > 0 ? <Badge label="Date request" tone="purple" /> : null}
        </View>,
      ]} />
      {open ? pos.map((j) => (
        <TableRow key={j.id} tint columns={SO_CHILD_COLUMNS} testID={`so-child-${j.poNumber}`} onPress={() => onOpenPo(j.id)} needsAction={inActionBox.has(j.id)} cells={[
          <View key="po" style={{ paddingLeft: 30 }}><TableLink label={j.poNumber} size={14} onPress={() => onOpenPo(j.id)} /></View>,
          <StageCell key="stage" job={j} caption={poProgressLine(j)} />,
          <Text key="d" style={text.meta}>dispatch date {formatShort(j.dispatchDate)}</Text>,
          '',
          <StatusBadges key="status" job={j} today={today} />,
        ]} />
      )) : null}
    </>
  );
}
