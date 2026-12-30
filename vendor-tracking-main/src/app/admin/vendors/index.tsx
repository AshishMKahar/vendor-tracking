import { useState } from 'react';
import { Text, View } from 'react-native';
import { router } from 'expo-router';
import {
  avgDelayText, avgDelayTone, computeVendorPerformance, messageFor, onTimeTone, percentText, todayISO, vendorContactText,
  vendorLoginCounts
} from '@/data';
import { useAllJobs, useVendorLogin, useVendors } from '@/hooks';
import { AddVendorDialog } from '@/screens/admin/AddVendorDialog';
import { PERIOD_TEXT, VendorPerformanceCard, VendorProfileCard } from '@/screens/admin/VendorCards';
import { useKeptState } from '@/utils/keptState';
import { adminVendorHref } from '@/utils/navigation';
import { usePaged } from '@/ui/usePaged';
import { Button, ErrorText, Loading } from '@/ui/components';
import { FilterChips } from '@/ui/FilterChips';
import { Column, PortalCard, StatCard, Table, TableLink, TableRow, TwoColumns } from '@/ui/portal';
import { PageHeader } from '@/ui/Sidebar';
import { font, space, text, Tone, tones } from '@/ui/theme';
import { CredentialsDialog, LoginAccountCard, LoginBadge } from '@/ui/VendorAccount';

const COLUMNS: Column[] = [
  { key: 'vendor', label: 'Vendor', flex: 1.4 },
  { key: 'login', label: 'Login', flex: 1.5 },
  { key: 'contact', label: 'Contact', flex: 1.8 },
  { key: 'active', label: 'Active', flex: 0.7 },
  { key: 'completed', label: 'Completed', flex: 0.9 },
  { key: 'ontime', label: 'On-time', flex: 0.8 },
  { key: 'delay', label: 'Avg delay', flex: 0.8 },
  { key: 'late', label: 'Late now', flex: 0.8 },
];

/** Number cell, amber / red when bad. */
function Num({ value, tone }: { value: string; tone?: Tone | null }) {
  return <Text style={[text.body, tone && { color: tones[tone].text, fontFamily: font.medium }]}>{value}</Text>;
}

type LoginFilter = 'all' | 'without';

/**
 * C5 Vendors & performance: KPI cards, "5 vendors · 2 without login" filter, vendor table with login badges,
 * profile + login + performance of the selected vendor. "+ Add vendor" (decided 29 Dec: only the purchase team).
 */
export default function Vendors() {
  const { data: vendors, isLoading, error } = useVendors();
  const { data: jobs } = useAllJobs();
  const [selectedId, setSelectedId] = useKeptState<string | null>('vendors.selected', null);
  const [filter, setFilter] = useState<LoginFilter>('all');
  const [adding, setAdding] = useState(false);
  const loginActions = useVendorLogin();
  const today = todayISO();

  const all = vendors ?? [];
  const counts = vendorLoginCounts(all.map((s) => s.vendor));
  const list = filter === 'without' ? all.filter((s) => !s.vendor.login) : all;
  const paged = usePaged(list, 50);
  const selected = list.find((s) => s.vendor.id === selectedId) ?? list[0];
  const total = jobs ? computeVendorPerformance(jobs, today) : null;
  const onTimeCount = total?.onTimeRate != null ? Math.round(total.onTimeRate * total.completedJobs) : 0;

  return (
    <>
      <PageHeader title="Vendors & performance"
        subtitle={`Contact details, app logins and on-time delivery per vendor · ${PERIOD_TEXT}`}
        actions={<Button label="+ Add vendor" onPress={() => setAdding(true)} />} />
      {isLoading ? <Loading /> : null}
      <ErrorText message={error ? messageFor(error) : null} />

      {total ? (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.lg }} testID="kpi-cards">
          <StatCard label="Vendors" value={String(all.length)} note={`${all.filter((s) => s.activeJobs > 0).length} with active jobs`} />
          <StatCard label="On-time delivery" value={percentText(total.onTimeRate)} tone={onTimeTone(total.onTimeRate)}
            note={`${onTimeCount} of ${total.completedJobs} completed jobs dispatched on time`} />
          <StatCard label="Average delay" value={avgDelayText(total.avgDelayDays, true)} tone={avgDelayTone(total.avgDelayDays)}
            note="late jobs counted, on-time jobs = 0" />
          <StatCard label="Late right now" value={String(total.lateNow)} tone={total.lateNow ? 'red' : null} note="dispatch date passed" />
        </View>
      ) : null}

      {vendors ? (
        <TwoColumns
          main={
            <PortalCard padded={false}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.md, flexWrap: 'wrap', padding: space.lg, paddingBottom: space.sm }}
                testID="login-summary">
                <Text style={text.bodySmall}>
                  {`${counts.total} vendor${counts.total === 1 ? '' : 's'} · `}
                  <Text style={counts.withoutLogin ? { color: tones.amber.text, fontFamily: font.semibold } : undefined}>
                    {`${counts.withoutLogin} without login`}
                  </Text>
                </Text>
                <FilterChips<LoginFilter> value={filter} onChange={setFilter} chips={[
                  { value: 'all', label: 'All', count: counts.total },
                  { value: 'without', label: 'No login yet', count: counts.withoutLogin, tone: 'amber' },
                ]} />
              </View>
              <Table columns={COLUMNS} minWidth={820} footer={paged.more}>
                {paged.shown.map((s) => (
                  <TableRow key={s.vendor.id} columns={COLUMNS} tint={s.vendor.id === selected?.vendor.id} testID={`vendor-row-${s.vendor.id}`}
                    onPress={() => setSelectedId(s.vendor.id)} cells={[
                    <TableLink key="v" label={s.vendor.name} onPress={() => setSelectedId(s.vendor.id)} />,
                    <View key="login" style={{ alignItems: 'flex-start' }}><LoginBadge vendor={s.vendor} /></View>,
                    vendorContactText(s.vendor),
                    String(s.activeJobs),
                    String(s.completedJobs),
                    <Num key="o" value={percentText(s.onTimeRate)} tone={onTimeTone(s.onTimeRate)} />,
                    <Num key="d" value={avgDelayText(s.avgDelayDays)} tone={avgDelayTone(s.avgDelayDays)} />,
                    <Num key="l" value={String(s.lateNow)} tone={s.lateNow ? 'red' : null} />,
                  ]} />
                ))}
              </Table>
              {list.length === 0 ? (
                <Text style={[text.bodySmall, { padding: space.lg }]}>Every vendor has a login.</Text>
              ) : null}
            </PortalCard>
          }
          side={selected ? (
            <>
              <VendorProfileCard summary={selected} onOpen={() => router.push(adminVendorHref(selected.vendor.id))} />
              <LoginAccountCard vendor={selected.vendor} busy={loginActions.busy} error={loginActions.error}
                onCreate={() => loginActions.create(selected.vendor)} onReset={() => loginActions.resetPassword(selected.vendor)}
                onRemove={() => loginActions.remove(selected.vendor)} />
              <VendorPerformanceCard summary={selected} />
            </>
          ) : null} />
      ) : null}

      <AddVendorDialog visible={adding} onClose={() => setAdding(false)}
        onCreated={(v) => { setAdding(false); router.push(adminVendorHref(v.id)); }} />
      <CredentialsDialog {...loginActions.dialog} />
    </>
  );
}
