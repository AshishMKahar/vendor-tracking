import { Redirect, router } from 'expo-router';
import { useMemo } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { features } from '@/config/features';
import {
  dispatchCalendar, DispatchEntry, formatShort, formatWeekday, groupByDate, messageFor, monthOf, todayISO, Tone, weeklyLoad, WeekLoad,
} from '@/data';
import { useAllJobs } from '@/hooks';
import { Legend, MonthGrid, MonthNav } from '@/ui/Calendar';
import { ErrorText, Loading } from '@/ui/components';
import { ChipSelect } from '@/ui/FilterChips';
import { PortalCard, StatusBadges, TableLink, TwoColumns } from '@/ui/portal';
import { PageHeader } from '@/ui/Sidebar';
import { colors, font, healthStyle, radius, space, text, tones } from '@/ui/theme';
import { useKeptState } from '@/utils/keptState';
import { adminPoHref } from '@/utils/navigation';

/** Entries shown per day before "+2" and weeks in the side card (UI choices). */
const PER_DAY = 3;
const WEEKS_AHEAD = 6;

const toneOf = (e: DispatchEntry): Tone => (e.requested ? 'purple' : healthStyle[e.health].tone);

/** C3 Calendar (EXPO_PUBLIC_FEATURE_CALENDAR): dispatch dates of all vendors, colored by status; workload of the next weeks. */
export default function AdminCalendar() {
  const { data: jobs, isLoading, error } = useAllJobs();
  const today = todayISO();
  const [month, setMonth] = useKeptState('calendar.month', monthOf(today));
  const [selected, setSelected] = useKeptState('calendar.day', today);
  const [vendor, setVendor] = useKeptState('calendar.vendor', '');
  const vendors = useMemo(() => [...new Set((jobs ?? []).map((j) => j.vendorName))].sort(), [jobs]);
  const shown = useMemo(() => (jobs ?? []).filter((j) => !vendor || j.vendorName === vendor), [jobs, vendor]);
  const byDate = useMemo(() => groupByDate(dispatchCalendar(shown, today)), [shown, today]);
  const load = useMemo(() => weeklyLoad(shown, WEEKS_AHEAD, today), [shown, today]);
  const goTo = (day: string) => { setSelected(day); setMonth(monthOf(day)); };
  const open = (e: DispatchEntry) => router.push(adminPoHref(e.job.id));

  if (!features.calendar) return <Redirect href="/admin" />;
  const entries = byDate.get(selected) ?? [];
  return (
    <>
      <PageHeader title="Calendar" subtitle="When which PO leaves the vendor – planned dispatch dates, and the real day for dispatched POs" />
      {isLoading ? <Loading /> : null}
      <ErrorText message={error ? messageFor(error) : null} />
      {jobs ? (
        <TwoColumns
          main={
            <PortalCard>
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: space.md }}>
                <MonthNav month={month} onChange={setMonth} today={today} onToday={() => goTo(today)} />
                <View style={{ flex: 1 }} />
                <ChipSelect label="Vendor" allLabel="all vendors" value={vendor} options={vendors} onChange={setVendor} />
              </View>
              <MonthGrid month={month} selected={selected} today={today} onSelect={setSelected} renderDay={(day) => {
                const list = byDate.get(day) ?? [];
                return (
                  <>
                    {list.slice(0, PER_DAY).map((e) => <EntryChip key={`${e.job.id}${e.requested}`} entry={e} onPress={() => open(e)} />)}
                    {list.length > PER_DAY ? <Text style={[text.meta, { fontSize: 11 }]}>+{list.length - PER_DAY} more</Text> : null}
                  </>
                );
              }} />
              <Legend items={[
                { tone: 'red', label: 'Late' }, { tone: 'amber', label: 'At risk' }, { tone: 'grey', label: 'On track' },
                { tone: 'blue', label: 'Not accepted' }, { tone: 'green', label: 'Dispatched' }, { tone: 'purple', label: 'Requested date (not decided)' },
              ]} />
            </PortalCard>
          }
          side={<>
            <PortalCard title={formatWeekday(selected)}>
              {entries.length === 0 ? <Text style={text.bodySmall}>No dispatch on this day.</Text> : entries.map((e) => (
                <View key={`${e.job.id}${e.requested}`} style={styles.dayRow} testID={`calendar-entry-${e.job.poNumber}`}>
                  <TableLink label={e.job.poNumber} size={14} onPress={() => open(e)} />
                  <Text style={text.meta}>{e.job.vendorName} · {e.job.part} · Qty {e.job.quantity}</Text>
                  {e.requested
                    ? <Text style={[text.bodySmall, { color: tones.purple.text }]}>Vendor asks for this date (now {formatShort(e.job.dispatchDate)})</Text>
                    : <StatusBadges job={e.job} today={today} />}
                </View>
              ))}
            </PortalCard>
            <WorkloadCard load={load} onWeek={goTo} />
          </>} />
      ) : null}
    </>
  );
}

function EntryChip({ entry: e, onPress }: { entry: DispatchEntry; onPress: () => void }) {
  const t = tones[toneOf(e)];
  return (
    <Pressable accessibilityRole="link" accessibilityLabel={`${e.job.poNumber}, ${e.job.vendorName}, ${e.requested ? 'requested date' : healthStyle[e.health].label}`}
      onPress={onPress} style={({ pressed }) => [styles.chip, { backgroundColor: t.bg, borderLeftColor: t.strong }, e.requested && styles.requested, pressed && { opacity: 0.7 }]}>
      <Text numberOfLines={1} style={{ fontSize: 11, fontFamily: font.semibold, color: t.text }}>{e.job.poNumber.split('/').pop()} {e.job.vendorName}</Text>
    </Pressable>
  );
}

/** Open dispatches per week: shows a week that is too full before it happens. */
function WorkloadCard({ load, onWeek }: { load: WeekLoad[]; onWeek: (day: string) => void }) {
  const max = Math.max(1, ...load.map((w) => w.open));
  const bar = (n: number, color: string) => (n > 0 ? <View style={{ flex: n, backgroundColor: color, height: 12 }} /> : null);
  return (
    <PortalCard title="Dispatches per week">
      {load.map((w, i) => (
        <Pressable key={w.start} accessibilityRole="button" onPress={() => onWeek(w.start)}
          accessibilityLabel={`Week ${w.week}: ${w.open} dispatches${w.late ? `, ${w.late} late` : ''}${w.atRisk ? `, ${w.atRisk} at risk` : ''}`}
          style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm, paddingVertical: 3 }}>
          <Text style={[text.meta, { width: 86 }]}>{i === 0 ? 'This week' : `from ${formatShort(w.start)}`}</Text>
          <View style={{ flex: 1 }}>
            <View style={{ width: `${(w.open / max) * 100}%`, flexDirection: 'row', gap: 2, borderRadius: 3, overflow: 'hidden' }}>
              {bar(w.late, tones.red.strong)}{bar(w.atRisk, tones.amber.strong)}{bar(w.open - w.late - w.atRisk, '#9CA3AF')}
            </View>
          </View>
          <Text style={[text.bodySmall, { width: 20, textAlign: 'right', fontFamily: font.semibold }]}>{w.open}</Text>
        </Pressable>
      ))}
      <Text style={text.meta}>Open POs by dispatch date; red = late, amber = at risk. Late POs count in this week.</Text>
    </PortalCard>
  );
}

const styles = StyleSheet.create({
  chip: { borderLeftWidth: 3, borderRadius: 4, paddingHorizontal: 5, paddingVertical: 2, overflow: 'hidden' },
  requested: { borderWidth: 1, borderLeftWidth: 3, borderStyle: 'dashed', borderColor: tones.purple.strong, backgroundColor: colors.white },
  dayRow: { gap: 3, paddingVertical: 6, borderBottomWidth: 1, borderBottomColor: colors.lineLight, borderRadius: radius.tag },
});
