import { router, useLocalSearchParams } from 'expo-router';
import { Text, View } from 'react-native';
import { groupBySalesOrder, messageFor, partDescription, SalesOrderGroup, todayISO } from '@/data';
import { usePaged } from '@/ui/usePaged';
import { ConfirmButton } from '@/ui/ConfirmButton';
import { useAllJobs, useRemoveVendor, useRemoveVendorLogin, useVendorLogin, useVendors } from '@/hooks';
import { VendorPerformanceCard, VendorProfileCard } from '@/screens/admin/VendorCards';
import { ErrorText, LinkText, Loading } from '@/ui/components';
import { Column, DispatchCell, PortalCard, StageCell, StatusBadges, Table, TableLink, TableRow, TwoColumns } from '@/ui/portal';
import { PageHeader } from '@/ui/Sidebar';
import { space, text } from '@/ui/theme';
import { CredentialsDialog, LoginAccountCard, LoginBadge } from '@/ui/VendorAccount';
import { decodeParam } from '@/utils/routeParams';
import { adminPoHref, adminSoHref } from '@/utils/navigation';

const PO_COLUMNS: Column[] = [
  { key: 'po', label: 'PO', flex: 1.3 },
  { key: 'part', label: 'Part', flex: 1.9 },
  { key: 'stage', label: 'Stage', flex: 1.8 },
  { key: 'dispatch', label: 'Dispatch', flex: 1.1 },
  { key: 'status', label: 'Status', flex: 1.6 },
];

/**
 * C5 vendor page (decided 29 Dec): the vendor's sales orders with their POs; contact, login account and performance
 * on the side. Opened from the vendors list, after "+ Add vendor" and from the Excel import result ("Go to vendor").
 */
export default function VendorScreen() {
  const id = decodeParam(useLocalSearchParams<{ id: string }>().id);
  const { data: vendors, isLoading, error } = useVendors();
  const { data: jobs } = useAllJobs(id ? { vendorId: id } : undefined);
  const loginActions = useVendorLogin();
  const removeVendor = useRemoveVendor();
  const removeLogin = useRemoveVendorLogin();
  const today = todayISO();

  const back = <LinkText label="← Vendors & performance" onPress={() => router.navigate('/admin/vendors')} />;
  const summary = vendors?.find((s) => s.vendor.id === id);
  const groups = groupBySalesOrder((jobs ?? []).filter((j) => j.vendorId === summary?.vendor.id), today);
  const paged = usePaged(groups, 20); // hooks come before the early returns
  if (isLoading) return <>{back}<Loading /></>;
  if (!summary) return <>{back}<ErrorText message={error ? messageFor(error) : 'Vendor not found.'} /></>;

  const v = summary.vendor;

  return (
    <>
      {back}
      <PageHeader title={v.name}
        subtitle={`${groups.length} sales order${groups.length === 1 ? '' : 's'} · ${summary.activeJobs} active PO${summary.activeJobs === 1 ? '' : 's'}`}
        badges={<LoginBadge vendor={v} />} />
      <TwoColumns
        main={
          <View style={{ gap: space.lg }} testID="vendor-sales-orders">
            {groups.length === 0 ? (
              <PortalCard>
                <Text style={text.bodySmall}>
                  No purchase orders for {v.name} yet. Add them on the Overview (“+ Add POs”) – manually or by Excel import.
                </Text>
              </PortalCard>
            ) : paged.shown.map((g) => <SalesOrderBlock key={g.salesOrder.id} group={g} today={today} />)}
            {paged.more}
          </View>
        }
        side={<>
          <VendorProfileCard summary={summary} />
          <LoginAccountCard vendor={v} busy={loginActions.busy} error={loginActions.error}
            onCreate={() => loginActions.create(v)} onReset={() => loginActions.resetPassword(v)} />
              <VendorPerformanceCard summary={summary} />
          {v.login ? (
            <ConfirmButton label="Turn off app login" question={`${v.name} can no longer sign in. Orders are kept.`}
              confirmLabel="Yes, turn off" loading={removeLogin.isPending} onConfirm={() => removeLogin.mutate(v.id)} />
          ) : null}
          {groups.length === 0 ? (
            <ConfirmButton label="Delete vendor" question={`Delete ${v.name}? This cannot be undone.`} confirmLabel="Yes, delete"
              loading={removeVendor.isPending}
              onConfirm={() => removeVendor.mutate(v.id, { onSuccess: () => router.navigate('/admin/vendors') })} />
          ) : null}
          <ErrorText message={removeVendor.error ? messageFor(removeVendor.error) : removeLogin.error ? messageFor(removeLogin.error) : null} />
        </>} />
      <CredentialsDialog {...loginActions.dialog} />
    </>
  );
}

function SalesOrderBlock({ group: g, today }: { group: SalesOrderGroup; today: string }) {
  const pos = [...g.jobs, ...g.completedJobs];
  return (
    <PortalCard padded={false}
      title={g.salesOrder.soNumber}
      titleRight={<Text style={text.meta}>{`${g.progress.done} of ${g.progress.total} PO${g.progress.total === 1 ? '' : 's'} dispatched`}</Text>}>
      <View style={{ paddingHorizontal: space.lg }}>
        <LinkText label="Open sales order →" onPress={() => router.push(adminSoHref(g.salesOrder.soNumber))} />
      </View>
      <Table columns={PO_COLUMNS} minWidth={640}>
        {pos.map((j) => (
          <TableRow key={j.id} columns={PO_COLUMNS} testID={`vendor-po-${j.poNumber}`} onPress={() => router.push(adminPoHref(j.id))} cells={[
            <TableLink key="po" label={j.poNumber} onPress={() => router.push(adminPoHref(j.id))} />,
            `${partDescription(j.part)} · ${j.quantity}`,
            <StageCell key="stage" job={j} />,
            <DispatchCell key="d" job={j} today={today} />,
            <StatusBadges key="s" job={j} today={today} />,
          ]} />
        ))}
      </Table>
    </PortalCard>
  );
}
