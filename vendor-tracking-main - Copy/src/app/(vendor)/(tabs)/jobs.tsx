import { Href, router, useLocalSearchParams } from 'expo-router';
import { useMemo, useState } from 'react';
import { Text } from 'react-native';
import { filterNeedsAttention, groupBySalesOrder, isJobCompleted, Job, messageFor, needsVendorAttention, todayISO } from '@/data';
import { useAcceptJob, useMyJobs } from '@/hooks';
import { decodeParam } from '@/utils/routeParams';
import { usePaged } from '@/ui/usePaged';
import { AppBar, EmptyState, ErrorText, LinkText, Loading, Row, Screen } from '@/ui/components';
import { SalesOrderCard } from '@/ui/JobList';
import { SegmentedSwitch, UnderlineTabs } from '@/ui/SegmentedSwitch';
import { colors, text } from '@/ui/theme';

type Tab = 'active' | 'completed';
type Filter = 'all' | 'attention';

/**
 * V2 My jobs (All) / V2b (Needs attention). Tabs Active / Completed.
 * URL params: ?tab=completed&so=<SO number> – used by the "2 completed POs ›" row of an SO.
 */
export default function MyJobs() {
  const params = useLocalSearchParams<{ tab?: string; so?: string }>();
  const tab: Tab = params.tab === 'completed' ? 'completed' : 'active';
  const soFilter = tab === 'completed' ? decodeParam(params.so) : undefined;
  const [filter, setFilter] = useState<Filter>('all');

  const { data: jobs, isLoading, error, refetch, isRefetching } = useMyJobs();
  const accept = useAcceptJob();
  const [acceptingId, setAcceptingId] = useState<string>();
  const today = todayISO();

  const view = useMemo(() => {
    const all = jobs ?? [];
    const active = all.filter((j) => !isJobCompleted(j));
    const completed = all.filter(isJobCompleted);
    const groups = groupBySalesOrder(all, today);
    return {
      activeCount: active.length,
      completedCount: completed.length,
      attentionCount: active.filter((j) => needsVendorAttention(j, today)).length,
      activeGroups: groups.filter((g) => g.jobs.length > 0),
      attentionGroups: filterNeedsAttention(groups, today),
      completedGroups: groups.filter((g) => g.completedJobs.length > 0 && (!soFilter || g.salesOrder.soNumber === soFilter)),
    };
  }, [jobs, today, soFilter]);

  const setTab = (t: Tab, so?: string) => router.setParams({ tab: t === 'completed' ? 'completed' : undefined, so: so ? encodeURIComponent(so) : undefined });
  const openJob = (job: Job) => router.push({ pathname: '/job/[id]', params: { id: job.id } } as Href);
  const acceptJob = (job: Job) => {
    setAcceptingId(job.id);
    accept.mutate(job.id, {
      onSuccess: () => openJob(job), // → V3f "Job accepted"
      onSettled: () => setAcceptingId(undefined),
    });
  };

  const groups = tab === 'completed' ? view.completedGroups : filter === 'attention' ? view.attentionGroups : view.activeGroups;
  const paged = usePaged(groups, 20);
  const mode = tab === 'completed' ? 'completed' : filter === 'attention' ? 'attention' : 'active';

  return (
    <>
      <AppBar title="My jobs" back={false} />
      <UnderlineTabs value={tab} onChange={(t) => setTab(t)} tabs={[
        { value: 'active', label: `Active (${view.activeCount})` },
        { value: 'completed', label: `Completed (${view.completedCount})` },
      ]} />
      <Screen onRefresh={refetch} refreshing={isRefetching}>
        {tab === 'active' && view.activeCount > 0 ? (
          <SegmentedSwitch value={filter} onChange={setFilter} segments={[
            { value: 'all', label: 'All', count: view.activeCount, countTone: 'grey' },
            { value: 'attention', label: 'Needs attention', count: view.attentionCount, countTone: 'red' },
          ]} />
        ) : null}
        {soFilter ? (
          <Row style={{ justifyContent: 'space-between' }}>
            <Text style={[text.bodySmall, { color: colors.mutedDark }]}>Completed POs of {soFilter}</Text>
            <LinkText label="Show all" onPress={() => setTab('completed')} />
          </Row>
        ) : null}

        <ErrorText message={error ? messageFor(error) : accept.error ? messageFor(accept.error) : null} />
        {isLoading ? <Loading /> : null}

        {paged.shown.map((g) => (
          <SalesOrderCard key={g.salesOrder.soNumber} group={g} mode={mode} today={today}
            onOpenJob={openJob} onAccept={acceptJob} acceptingJobId={acceptingId}
            onShowCompleted={() => setTab('completed', g.salesOrder.soNumber)} />
        ))}
        {paged.more}

        {!isLoading && !error && groups.length === 0 ? (
          tab === 'completed'
            ? <EmptyState title="No completed jobs" text="Jobs dispatched in the last 3 months appear here." />
            : filter === 'attention' && view.activeCount > 0
              ? <EmptyState title="Nothing needs your attention" text="All active jobs are on track." />
              : <EmptyState title="No active jobs" text="New jobs from the purchase team will appear here." />
        ) : null}
      </Screen>
    </>
  );
}
