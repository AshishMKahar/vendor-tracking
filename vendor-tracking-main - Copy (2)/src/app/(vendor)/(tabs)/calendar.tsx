import { Href, Redirect, router } from 'expo-router';
import { useMemo, useState } from 'react';
import { features } from '@/config/features';
import { CALENDAR_KINDS, CalendarKind, formatDate, formatWeekday, groupByDate, messageFor, monthOf, todayISO, vendorCalendar } from '@/data';
import { useMyJobs } from '@/hooks';
import { DayEntry, DotCalendar, Legend, MonthNav } from '@/ui/Calendar';
import { AppBar, Card, EmptyState, ErrorText, Loading, Row, Screen, SectionTitle } from '@/ui/components';
import { SegmentedSwitch } from '@/ui/SegmentedSwitch';
import { jobHref } from '@/utils/navigation';

type Mode = 'month' | 'week';
const LEGEND: CalendarKind[] = ['stage_completed', 'running', 'reminder', 'dispatch', 'late'];

/** V10 Calendar (EXPO_PUBLIC_FEATURE_CALENDAR): month or week with colored dots, below the entries of the chosen day. */
export default function VendorCalendar() {
  const { data: jobs, isLoading, error, refetch, isRefetching } = useMyJobs();
  const today = todayISO();
  const [mode, setMode] = useState<Mode>('month');
  const [selected, setSelected] = useState(today);
  const [month, setMonth] = useState(monthOf(today));
  const byDate = useMemo(() => groupByDate(vendorCalendar(jobs ?? [], today)), [jobs, today]);
  const entries = byDate.get(selected) ?? [];
  const select = (day: string) => { setSelected(day); setMonth(monthOf(day)); };

  if (!features.calendar) return <Redirect href={'/jobs' as Href} />;
  return (
    <>
      <AppBar title="Calendar" back={false} />
      <Screen onRefresh={refetch} refreshing={isRefetching}>
        <SegmentedSwitch value={mode} onChange={setMode} segments={[{ value: 'month', label: 'Month' }, { value: 'week', label: 'Week' }]} />
        {isLoading ? <Loading /> : null}
        <ErrorText message={error ? messageFor(error) : null} />
        {jobs ? (
          <>
            <Card>
              <Row style={{ justifyContent: 'center' }}>
                <MonthNav month={month} today={today} onToday={() => select(today)}
                  onChange={(m) => { setMonth(m); setSelected(m === monthOf(today) ? today : m); }} />
              </Row>
              <DotCalendar month={month} week={mode === 'week'} selected={selected} today={today} onSelect={select}
                dots={(day) => (byDate.get(day) ?? []).map((e) => CALENDAR_KINDS[e.kind].tone)} />
              <Legend items={LEGEND.map((k) => ({ tone: CALENDAR_KINDS[k].tone, label: CALENDAR_KINDS[k].legend }))} />
            </Card>
            <SectionTitle>{formatWeekday(selected)} {formatDate(selected).slice(-4)}{selected === today ? ' · today' : ''}</SectionTitle>
            {entries.map((e) => (
              <DayEntry key={e.id} tone={CALENDAR_KINDS[e.kind].tone} title={e.title} detail={e.detail} label={e.label}
                onPress={() => router.push(jobHref(e.jobId))} />
            ))}
            {entries.length === 0 ? <EmptyState title="Nothing on this day" text="Days with a dot have entries." /> : null}
          </>
        ) : null}
      </Screen>
    </>
  );
}
