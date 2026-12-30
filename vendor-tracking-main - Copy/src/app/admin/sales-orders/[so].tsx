import { Href, router, useLocalSearchParams } from 'expo-router';
import { Pressable, Text, View } from 'react-native';
import {
  adminActionItems, computeHealth, formatDateTime, formatShort, groupBySalesOrder, holdingUpText, lastEscalationAt, messageFor, partDescription,
  todayISO,
} from '@/data';
import { useActivity, useAdminActions, useSalesOrder } from '@/hooks';
import { AdminActionButtons, CallVendorDialog, EscalateDialog, VendorContact } from '@/ui/AdminDialogs';
import { Badge, Button, ErrorText, InfoBox, LinkText, Loading } from '@/ui/components';
import {
  Column, DispatchCell, NeedsActionSide, PortalCard, StageCell, StatusBadges, Table, TableLink, TableRow, TwoColumns,
} from '@/ui/portal';
import { PageHeader } from '@/ui/Sidebar';
import { colors, font, healthStyle, space, text, tones } from '@/ui/theme';
import { decodeParam } from '@/utils/routeParams';
import { backToOverview, adminPoHref, adminVendorHref } from '@/utils/navigation';

const PO_COLUMNS: Column[] = [
  { key: 'po', label: 'PO', flex: 1.3 },
  { key: 'part', label: 'Part', flex: 1.9 },
  { key: 'stage', label: 'Stage', flex: 1.8 },
  { key: 'dispatch', label: 'Dispatch', flex: 1.1 },
  { key: 'status', label: 'Status', flex: 1.6 },
];

/** Entries in "Recent activity in this SO". */
const RECENT_ACTIVITY_LIMIT = 8;

function Stat({ label, value, tone }: { label: string; value: string; tone?: 'amber' | 'red' }) {
  const color = tone ? tones[tone].text : colors.ink;
  return (
    <View style={{ gap: 2, marginRight: space.xl }}>
      <Text style={[text.meta, tone && { color }]}>{label}</Text>
      <Text style={{ fontFamily: font.semibold, fontSize: 20, color }}>{value}</Text>
    </View>
  );
}

/** C8 Sales order detail: summary strip, POs of the SO, needs your action in this SO, recent activity. */
export default function SalesOrderScreen() {
  const params = useLocalSearchParams<{ so: string }>();
  const soNumber = decodeParam(params.so);
  const { data, isLoading, error } = useSalesOrder(soNumber);
  const { data: activity } = useActivity({ soNumber, limit: RECENT_ACTIVITY_LIMIT }, { enabled: !!soNumber });
  const { data: escalations } = useActivity({ soNumber, types: ['escalated'] }, { enabled: !!soNumber });
  const actions = useAdminActions();
  const today = todayISO();

  const back = <LinkText label="← Overview" onPress={backToOverview} />;
  if (isLoading) return <>{back}<Loading /></>;
  if (!data) return <>{back}<ErrorText message={error ? messageFor(error) : 'Sales order not found.'} /></>;

  const group = groupBySalesOrder(data.jobs, today)[0];
  if (!group) {
    return <>{back}<PageHeader title={data.salesOrder.soNumber} /><ErrorText message="This sales order has no active purchase orders (all were cancelled or moved)." /></>;
  }
  const pos = [...group.jobs, ...group.completedJobs];
  const items = adminActionItems(data.jobs, today);
  const worst = healthStyle[group.worstHealth];
  const count = (h: 'late' | 'at_risk') => data.jobs.filter((j) => computeHealth(j, today) === h).length;
  const late = count('late');
  const atRisk = count('at_risk');
  const holding = holdingUpText(group.blockingJob, today);
  const holdingHealth = group.blockingJob ? computeHealth(group.blockingJob, today) : 'done';
  const holdingColor = holdingHealth === 'late' ? tones.red.text : holdingHealth === 'at_risk' ? tones.amber.text : colors.ink;
  const contact: VendorContact = { name: data.vendor.name, contactPerson: data.vendor.contactPerson, phone: data.vendor.phone };
  const openPo = (id: string) => router.push(adminPoHref(id));

  return (
    <>
      {back}
      <PageHeader title={data.salesOrder.soNumber}
        badges={<>
          <Badge label={worst.label} tone={worst.tone} />
          {group.pendingRequestCount > 0 ? <Badge label="Date request" tone="purple" /> : null}
        </>}
        subtitle={<>
          <Text style={[text.body, { color: colors.muted }]}>Sales order · vendor</Text>
          <TableLink variant="secondary" label={data.vendor.name} size={15} onPress={() => router.push(adminVendorHref(data.vendor.id))} />
          <Text style={[text.body, { color: colors.muted }]}>
            {['(all POs of an SO go to the same vendor)', data.vendor.contactPerson, data.vendor.phone].filter(Boolean).join(' · ')}
          </Text>
        </>}
        actions={<Button label="Call vendor" variant="secondary" onPress={() => actions.openCall(contact)} />} />

      {actions.notice ? (
        <Pressable onPress={actions.clearNotice} accessibilityHint="Tap to hide">
          <InfoBox tone="green">{actions.notice}</InfoBox>
        </Pressable>
      ) : null}

      <PortalCard>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', rowGap: space.md }} testID="so-summary">
          <Stat label="POs" value={String(pos.length)} />
          <Stat label="Completed" value={`${group.progress.done} of ${group.progress.total}`} />
          <Stat label="At risk" value={String(atRisk)} tone={atRisk ? 'amber' : undefined} />
          <Stat label="Late" value={String(late)} tone={late ? 'red' : undefined} />
          <Stat label="Latest dispatch date" value={formatShort(group.latestDispatchDate)} />
          <View style={{ gap: 2, flexShrink: 1, minWidth: 240 }}>
            <Text style={text.meta}>Holding up this SO</Text>
            <Text style={{ fontFamily: font.semibold, fontSize: 15, color: holdingColor }} testID="holding-up">
              {holding ?? 'Nothing – all POs are dispatched'}
            </Text>
          </View>
        </View>
      </PortalCard>

      <TwoColumns
        main={
          <PortalCard padded={false} title="Purchase orders in this SO">
            <Table columns={PO_COLUMNS} minWidth={640}>
              {pos.map((j) => (
                <TableRow key={j.id} columns={PO_COLUMNS} testID={`po-row-${j.poNumber}`} onPress={() => openPo(j.id)}
                  needsAction={items.some((i) => i.job.id === j.id)} cells={[
                  <TableLink key="po" label={j.poNumber} onPress={() => openPo(j.id)} />,
                  `${partDescription(j.part)} · ${j.quantity}`,
                  <StageCell key="stage" job={j} />,
                  <DispatchCell key="d" job={j} today={today} />,
                  <StatusBadges key="s" job={j} today={today} />,
                ]} />
              ))}
            </Table>
          </PortalCard>
        }
        side={<>
          <NeedsActionSide items={items}
            renderActions={(item) => (
              <AdminActionButtons item={item} onCall={() => actions.openCall(contact)}
                onEscalate={() => actions.openEscalate(item.job)} onReview={() => openPo(item.job.id)}
                escalatedAt={lastEscalationAt(item.job.id, escalations ?? [])} />
            )} />
          <PortalCard>
            <Text style={text.section}>RECENT ACTIVITY IN THIS SO</Text>
            {(activity ?? []).length === 0 ? <Text style={text.bodySmall}>No activity yet.</Text> : null}
            {(activity ?? []).map((a) => (
              <Text key={a.id} style={text.bodySmall}>{formatDateTime(a.createdAt)} · {a.text} · {a.poNumber}</Text>
            ))}
            <LinkText label="Full activity log →" onPress={() => router.push({ pathname: '/admin/activity', params: { so: encodeURIComponent(data.salesOrder.soNumber) } } as Href)}
              style={{ fontSize: 13 }} />
          </PortalCard>
        </>} />

      <CallVendorDialog {...actions.dialogs.call} />
      <EscalateDialog {...actions.dialogs.escalate} />
    </>
  );
}
