import { Redirect, router } from 'expo-router';
import { useMemo, useState } from 'react';
import { Text, View } from 'react-native';
import { features } from '@/config/features';
import {
  compareVendors, computeVendorPerformance, deliveriesPerWeek, earlyWarnings, FORECAST_WARN_DAYS, formatShort, messageFor, MIN_STAGE_SAMPLES,
  onTimeTone, percentText, pluralDays, slowestStage, stageDurations, todayISO,
} from '@/data';
import { useAllJobs } from '@/hooks';
import { BarList, DeliveryColumns } from '@/ui/Charts';
import { EmptyState, ErrorText, LinkText, Loading } from '@/ui/components';
import { Column, PortalCard, StageCell, StatCard, Table, TableLink, TableRow, TwoColumns } from '@/ui/portal';
import { PageHeader } from '@/ui/Sidebar';
import { font, space, text, tones } from '@/ui/theme';
import { adminPoHref, adminVendorHref } from '@/utils/navigation';

/** Weeks in the delivery chart (UI choice): the 90 days of the vendor performance. */
const WEEKS = 13;

const WARNING_COLUMNS: Column[] = [
  { key: 'po', label: 'PO', flex: 1.2 },
  { key: 'vendor', label: 'Vendor', flex: 1.2 },
  { key: 'stage', label: 'Stage', flex: 1.6 },
  { key: 'dispatch', label: 'Dispatch date', flex: 1 },
  { key: 'forecast', label: 'Forecast', flex: 1.4 },
];
const WEEK_COLUMNS: Column[] = [
  { key: 'week', label: 'Week from', flex: 1 }, { key: 'onTime', label: 'On time', flex: 1 }, { key: 'late', label: 'Late', flex: 1 },
];

/**
 * Insights (EXPO_PUBLIC_FEATURE_REPORTS; replaces the placeholders C9 / C10): early warnings, deliveries per week, slow
 * stages, vendors compared. All numbers come from the POs the app already loads (src/data/interface/insights.ts).
 */
export default function Insights() {
  const { data, isLoading, error } = useAllJobs();
  const today = todayISO();
  const [table, setTable] = useState(false);
  const view = useMemo(() => {
    const jobs = data ?? [];
    const durations = stageDurations(jobs);
    return {
      performance: computeVendorPerformance(jobs, today), durations, slowest: slowestStage(durations),
      weeks: deliveriesPerWeek(jobs, WEEKS, today), vendors: compareVendors(jobs, today), warnings: earlyWarnings(jobs, today),
    };
  }, [data, today]);

  if (!features.reports) return <Redirect href="/admin" />;
  const { performance: p, slowest, warnings } = view;
  const weeks = view.weeks.map((w) => ({ key: w.start, label: formatShort(w.start), onTime: w.onTime, late: w.late }));
  return (
    <>
      <PageHeader title="Insights" subtitle="What will be late next, where the time goes, and how the vendors deliver" />
      {isLoading ? <Loading /> : null}
      <ErrorText message={error ? messageFor(error) : null} />
      {data ? (
        <>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.lg }} testID="insight-cards">
            <StatCard label="Early warnings" value={String(warnings.length)} tone={warnings.length ? 'amber' : null} note="look fine today, but probably late" />
            <StatCard label="On-time delivery" value={percentText(p.onTimeRate)} tone={onTimeTone(p.onTimeRate)} note={`${p.completedJobs} POs dispatched in 90 days`} />
            <StatCard label="Slowest stage" value={slowest ? `${slowest.avgDays!.toFixed(1)} days` : '–'} note={slowest ? `${slowest.name}, on average` : 'not enough finished stages'} />
          </View>

          <PortalCard title="Early warnings" padded={false}
            titleRight={<Text style={text.meta}>{`forecast at least ${pluralDays(FORECAST_WARN_DAYS)} after the dispatch date`}</Text>}>
            {warnings.length === 0 ? <EmptyState title="No early warnings" text="No PO that looks fine today is expected to miss its dispatch date." /> : (
              <Table columns={WARNING_COLUMNS} minWidth={720}>
                {warnings.map(({ job, forecast }) => (
                  <TableRow key={job.id} columns={WARNING_COLUMNS} testID={`warning-${job.poNumber}`} onPress={() => router.push(adminPoHref(job.id))} cells={[
                    <TableLink key="po" label={job.poNumber} size={14} onPress={() => router.push(adminPoHref(job.id))} />,
                    job.vendorName,
                    <StageCell key="stage" job={job} />,
                    formatShort(job.dispatchDate),
                    <View key="f">
                      <Text style={[text.body, { fontFamily: font.semibold }]}>about {formatShort(forecast.date)}</Text>
                      <Text style={[text.meta, { color: tones.amber.text }]}>{pluralDays(forecast.delayDays)} too late</Text>
                    </View>,
                  ]} />
                ))}
              </Table>
            )}
            <Text style={[text.meta, { padding: space.lg }]}>
              A forecast is an estimate from the usual stage times of the vendor. It does not change the status: at risk and late stay the agreed rules.
            </Text>
          </PortalCard>

          <TwoColumns
            main={<>
              <PortalCard title="Dispatched POs per week" titleRight={<>
                <View style={{ flex: 1 }} />
                <LinkText label={table ? 'Show chart' : 'Show as table'} style={{ fontSize: 13 }} onPress={() => setTable((t) => !t)} />
              </>}>
                {table ? (
                  <Table columns={WEEK_COLUMNS} minWidth={300}>
                    {weeks.map((w) => <TableRow key={w.key} columns={WEEK_COLUMNS} cells={[w.label, String(w.onTime), String(w.late)]} />)}
                  </Table>
                ) : <DeliveryColumns weeks={weeks} />}
              </PortalCard>
              <PortalCard title="Average days per stage">
                <BarList noteTitle="open POs there now" lines={view.durations.map((s) => ({
                  key: s.name, label: s.name, value: s.avgDays, valueText: s.avgDays === null ? '–' : `${s.avgDays.toFixed(1)} d`,
                  note: s.openNow ? String(s.openNow) : '–',
                }))} />
                <Text style={text.meta}>{`From SOP to EOP of finished stages. “–” = fewer than ${MIN_STAGE_SAMPLES} finished.`}</Text>
              </PortalCard>
            </>}
            side={
              <PortalCard title="On time per vendor">
                {view.vendors.length === 0 ? <Text style={text.bodySmall}>No finished POs yet.</Text> : view.vendors.map((v) => (
                  <View key={v.vendorId} style={{ gap: 0 }}>
                    <BarList max={1} labelWidth={110} lines={[{ key: v.vendorId, label: v.vendorName, value: v.rate, valueText: percentText(v.rate), onPress: () => router.push(adminVendorHref(v.vendorId)) }]} />
                    <Text style={[text.meta, { marginBottom: 6 }]}>
                      {`${v.onTime} of ${v.completed} · ${v.open} open${v.late ? `, ${v.late} late or probably late` : ''}`}
                    </Text>
                  </View>
                ))}
                <Text style={text.meta}>Lowest first. With only a few finished POs one late PO changes a lot.</Text>
              </PortalCard>
            } />
        </>
      ) : null}
    </>
  );
}
