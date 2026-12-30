import { Href, router, useLocalSearchParams } from 'expo-router';
import { Linking } from 'react-native';
import {
  attentionExplanation, attentionLabel, currentStage, dateOfTimestamp, dispatchDelayDays, dispatchedOn, formatDate, formatShort, isJobCompleted,
  messageFor, nextStageAfter, partDescription, pluralDays, previousStage, runningStage, todayISO,
} from '@/data';
import { useAcceptJob, useJob } from '@/hooks';
import { AppBar, CheckIcon, EmptyState, ErrorText, InfoBox, LinkText, Loading, Screen } from '@/ui/components';
import { DispatchRow } from '@/ui/DispatchRow';
import { AcceptJobCard, AttentionBanner, CurrentStageCard, JobCompletedCard, JobHeaderLine, ReadyStageCard, UpNextCard } from '@/ui/StageCards';
import { StageStepper } from '@/ui/stages';
import { backToList } from '@/utils/navigation';

/**
 * V3 job screen – one route, the variant follows the data:
 *  V3 running stage · V3b/V3e pending date request · V3d late · V3f just accepted (nothing started) ·
 *  new job (not accepted, no own design) · completed (no own design).
 *  The answer to the latest date request shows as a tag on the DispatchRow (29 Dec); the history is on V8.
 */
export default function JobScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { data: job, isLoading, error, refetch, isRefetching } = useJob(id);
  const accept = useAcceptJob();
  const today = todayISO();

  const go = (pathname: string, params: Record<string, string> = {}) =>
    router.push({ pathname, params: { id: id!, ...params } } as Href);

  if (!job) {
    return (
      <>
        <AppBar title="Job" onBack={backToList} />
        <Screen>
          {isLoading ? <Loading /> : null}
          <ErrorText message={error ? messageFor(error) : null} />
          {!isLoading && !error ? <EmptyState title="Job not found" /> : null}
        </Screen>
      </>
    );
  }

  const completed = isJobCompleted(job);
  const running = runningStage(job.stages);
  const current = currentStage(job.stages); // running, else the next stage to start
  const next = current ? nextStageAfter(job.stages, current) : undefined;
  const lastUpdate = running ? job.updates.find((u) => u.stageId === running.id) : undefined;
  const delay = dispatchDelayDays(job);
  const attention = attentionLabel(job, today);
  const explanation = attentionExplanation(job, today); // only for late / at risk

  return (
    <>
      <AppBar title={job.poNumber} onBack={backToList} />
      <Screen onRefresh={refetch} refreshing={isRefetching}>
        <JobHeaderLine parts={[job.salesOrder.soNumber, partDescription(job.part), `Qty ${job.quantity}`]} />
        <ErrorText message={accept.error ? messageFor(accept.error) : null} />

        {/* LATE / AT RISK: same tag + text as the V2 row (decided 22 Dec, replaces the red V3d dispatch row). */}
        {attention && explanation ? (
          <AttentionBanner tone={attention.tone} tag={attention.label} headline={attention.todo} explanation={explanation} />
        ) : null}

        {job.status === 'accepted' && job.acceptedAt ? (
          <InfoBox tone="green" icon={<CheckIcon size={18} />}>
            Job accepted on {formatShort(dateOfTimestamp(job.acceptedAt))}. The purchase team can see this.
          </InfoBox>
        ) : null}

        {job.specifications?.text ? <InfoBox tone="grey">Specification: {job.specifications.text}</InfoBox> : null}
        {job.specifications?.fileUrl ? (
          <LinkText label={`Open ${job.specifications.fileName ?? 'specification file'}`}
            onPress={() => { void Linking.openURL(job.specifications!.fileUrl!); }} />
        ) : null}

        <DispatchRow job={job} today={today}
          onChange={() => go('/job/[id]/date-request')}
          onView={() => go('/job/[id]/date-request/status')} />

        <StageStepper stages={job.stages} onPress={() => go('/job/[id]/stages')} />

        {completed ? (
          <JobCompletedCard dispatchedText={formatDate(dispatchedOn(job) ?? job.dispatchDate)}
            delayText={delay ? `${pluralDays(delay)} after the dispatch date` : 'On time'} />
        ) : job.status === 'new' ? (
          <AcceptJobCard dispatchText={formatDate(job.dispatchDate)} accepting={accept.isPending}
            onAccept={() => accept.mutate(job.id)} />
        ) : running ? (
          <>
            <CurrentStageCard stage={running} lastUpdate={lastUpdate}
              onAddUpdate={() => go('/job/[id]/progress', { stageId: running.id })}
              onComplete={() => go('/job/[id]/complete', { stageId: running.id })} />
            {next ? <UpNextCard stage={next} after={running} onPress={() => go('/job/[id]/stage/[stageId]', { stageId: next.id })} /> : null}
          </>
        ) : current ? (
          <>
            <ReadyStageCard stage={current} previous={previousStage(job.stages, current)}
              onStart={() => go('/job/[id]/stage/[stageId]', { stageId: current.id })} />
            {next ? <UpNextCard stage={next} after={current} compact /> : null}
          </>
        ) : null}
      </Screen>
    </>
  );
}
