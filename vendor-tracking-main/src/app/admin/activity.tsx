import { useEffect, useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { dataService,
  activityCategory, ActivityCategory, formatDateTime, messageFor, openActivityIds, REMINDER_DAYS_BEFORE_DISPATCH,
  RISK_DAYS_BEFORE_DISPATCH, sameKey, STALE_AFTER_DAYS, todayISO,
} from '@/data';
import { ConfirmButton } from '@/ui/ConfirmButton';
import { useActivity, useAllJobs, useRestorePurchaseOrder } from '@/hooks';
import { ActivityBadge } from '@/ui/activity';
import { EmptyState, ErrorText, Loading } from '@/ui/components';
import { Chip, ChipSelect, FilterChips } from '@/ui/FilterChips';
import { Column, PortalCard, Table, TableLink, TableRow, TwoColumns } from '@/ui/portal';
import { PageHeader } from '@/ui/Sidebar';
import { colors, font, space, text, tones } from '@/ui/theme';
import { useKeptState } from '@/utils/keptState';
import { adminPoHref } from '@/utils/navigation';
import { decodeParam } from '@/utils/routeParams';

type CategoryFilter = 'all' | Exclude<ActivityCategory, 'other'>;

/** Rows shown before "Show all". UI choice, not a business rule. */
const PAGE_SIZE = 25;

const COLUMNS: Column[] = [
  { key: 'when', label: 'When', flex: 1 },
  { key: 'type', label: 'Type', flex: 1.2 },
  { key: 'po', label: 'PO', flex: 1.1 },
  { key: 'vendor', label: 'Vendor', flex: 0.9 },
  { key: 'what', label: 'What happened', flex: 2.2 },
  { key: 'state', label: 'State', flex: 1 },
];

/** C6 Activity log: everything that happened, newest first; open items link to the Overview. `?so=` preselects the SO filter (C8). */
export default function Activity() {
  const params = useLocalSearchParams<{ so?: string }>();
  const { data: events, isLoading, error } = useActivity();
  const { data: jobs } = useAllJobs();
  const [category, setCategory] = useKeptState<CategoryFilter>('activity.category', 'all');
  const [so, setSo] = useState(decodeParam(params.so) ?? '');
  const [showAll, setShowAll] = useKeptState('activity.showAll', false);
  useEffect(() => { if (params.so !== undefined) setSo(decodeParam(params.so) ?? ''); }, [params.so]);
  const restore = useRestorePurchaseOrder();
  const today = todayISO();

  const all = events ?? [];
  const soNumbers = [...new Set(all.map((e) => e.soNumber))].sort();
  const inSo = so ? all.filter((e) => sameKey(e.soNumber, so)) : all;
  const count = (c: CategoryFilter) => (c === 'all' ? inSo.length : inSo.filter((e) => activityCategory(e.type) === c).length);
  const rows = category === 'all' ? inSo : inSo.filter((e) => activityCategory(e.type) === category);
  const open = openActivityIds(all, jobs ?? [], today);
  const shown = showAll ? rows.length : Math.min(PAGE_SIZE, rows.length);

  const chips: Chip<CategoryFilter>[] = [
    { value: 'all', label: 'All', count: count('all') },
    { value: 'late', label: 'Late', count: count('late') },
    { value: 'at_risk', label: 'At risk', count: count('at_risk') },
    { value: 'date_request', label: 'Date requests', count: count('date_request') },
    { value: 'reminder', label: 'Reminders sent', count: count('reminder') },
    { value: 'upload', label: 'Uploads', count: count('upload') },
    { value: 'new_po', label: 'New POs', count: count('new_po') },
    { value: 'accepted', label: 'Accepted', count: count('accepted') },
    { value: 'stage_started', label: 'Stages started', count: count('stage_started') },
    { value: 'escalated', label: 'Escalated', count: count('escalated') },
    { value: 'po_change', label: 'PO changes', count: count('po_change') },
  ];

  return (
    <>
      <PageHeader title="Activity log"
        subtitle="Everything that happened: reminders sent, uploads, decisions · open actions are on the Overview" />
      {isLoading ? <Loading /> : null}
      <ErrorText message={error ? messageFor(error) : null} />
      <ErrorText message={restore.error ? messageFor(restore.error) : null} />

      {events ? (
        <>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, alignItems: 'center' }}>
            <FilterChips chips={chips} value={category} onChange={(c) => { setCategory(c); setShowAll(false); }} />
            <ChipSelect label="SO" allLabel="all" value={so} options={soNumbers} onChange={(v) => { setSo(v); setShowAll(false); }} />
          </View>
          {dataService.loadOlderActivity ? (
            <Text accessibilityRole="link" style={[text.link, { fontSize: 13 }]} onPress={() => dataService.loadOlderActivity?.()}>
              Showing the last 6 months or more · load older activity
            </Text>
          ) : null}
          <TwoColumns
            main={
              <PortalCard padded={false}>
                {rows.length === 0 ? <EmptyState title="No activity matches" text="Try another filter." /> : (
                  <Table columns={COLUMNS} minWidth={760}
                    footer={rows.length > shown ? (
                      <Text style={[text.link, { fontSize: 13 }]}>
                        Showing {shown} of {rows.length} · <Text onPress={() => setShowAll(true)} accessibilityRole="link">Show all</Text>
                      </Text>
                    ) : undefined}>
                    {rows.slice(0, shown).map((e) => (
                      <TableRow key={e.id} columns={COLUMNS} testID={`activity-${e.id}`} onPress={() => router.push(adminPoHref(e.jobId))} cells={[
                        <Text key="w" style={[text.body, { fontFamily: font.semibold }]}>{formatDateTime(e.createdAt)}</Text>,
                        <ActivityBadge key="t" type={e.type} />,
                        <TableLink key="po" label={e.poNumber} size={14} onPress={() => router.push(adminPoHref(e.jobId))} />,
                        e.vendorName,
                        e.text,
                        e.type === 'po_cancelled' ? (
                          <ConfirmButton key="s" label="Restore" question={`Restore ${e.poNumber}?`} confirmLabel="Yes, restore"
                            onConfirm={() => restore.mutate(e.jobId)} />
                        ) : open.has(e.id) ? (
                          <Pressable key="s" accessibilityRole="link" onPress={() => router.push(adminPoHref(e.jobId))}>
                            <Text style={[text.link, { fontSize: 13 }]}>open → decide</Text>
                          </Pressable>
                        ) : <Text key="s" style={[text.meta, { color: colors.muted }]}>done</Text>,
                      ]} />
                    ))}
                  </Table>
                )}
              </PortalCard>
            }
            side={<RulesCard />} />
        </>
      ) : null}
    </>
  );
}

/** "Rules (from meeting 14 Dec)" – numbers come from rules.ts, so the card can't drift from the logic. */
function RulesCard() {
  const rule = (title: string, color: string, body: string) => (
    <View style={{ gap: 2 }}>
      <Text style={[text.body, { fontFamily: font.semibold, color }]}>{title}</Text>
      <Text style={text.bodySmall}>{body}</Text>
    </View>
  );
  const [first, second] = REMINDER_DAYS_BEFORE_DISPATCH;
  return (
    <PortalCard>
      <Text style={text.section}>RULES (FROM MEETING 14 DEC)</Text>
      <View style={{ gap: space.md }}>
        {rule('Reminders', colors.mutedDark, `Shown in the vendor app ${first} days and ${second} days before the dispatch date (with a push message on phones).`)}
        {rule('At risk (amber)', tones.amber.text,
          `Surface Finish not reached ${RISK_DAYS_BEFORE_DISPATCH} days before dispatch (normally ${RISK_DAYS_BEFORE_DISPATCH} days between Surface Finish and Dispatch).`)}
        {rule('Late (red)', tones.red.text,
          'Dispatch date passed and Dispatch not completed → the purchase team contacts the vendor or escalates to the Purchase/Materials Manager.')}
        {rule('Dispatch date requests', tones.purple.text,
          'Only the vendor requests, the purchase team approves or rejects. One open request per job.')}
        {rule('Uploads', tones.green.text, 'Purchase team sees every new photo / video (live camera only).')}
        {rule('Awaiting update', colors.mutedDark, `No update for ${STALE_AFTER_DAYS} days (assumption – to confirm).`)}
      </View>
    </PortalCard>
  );
}
