import { Redirect, useLocalSearchParams } from 'expo-router';
import { ReactNode, useState } from 'react';
import { Text, View } from 'react-native';
import {
  canStart, currentStage, earliestStartDate, formatDate, formatShort, JobDetail, lockedStageReason, messageFor,
  partDescription, proofSummary, readyToStartText, RISK_DAYS_BEFORE_DISPATCH, showSurfaceFinishHint, SOP_BACKDATING_ALLOWED,
  Stage, STAGE_COUNT, surfaceFinishDeadline, todayISO,
} from '@/data';
import { useJob, useStartStage } from '@/hooks';
import { backToJob, jobHref } from '@/utils/navigation';
import {
  AppBar, Badge, Button, Card, CheckIcon, EmptyState, ErrorText, InfoBox, KeyValue, Loading, LockIcon, Screen,
} from '@/ui/components';
import { DateField } from '@/ui/DateField';
import { JobHeaderLine } from '@/ui/StageCards';
import { StageStepper } from '@/ui/stages';
import { colors, font, space, text } from '@/ui/theme';

/**
 * V7 Start stage: green "previous stage completed" note, status card, amber Surface Finish hint (when near),
 * Start date (SOP) – default today, earlier allowed back to the previous EOP / the acceptance day – then "Start stage".
 */
function StartStage({ job, stage, header, onStarted }: { job: JobDetail; stage: Stage; header: ReactNode; onStarted: () => void }) {
  const today = todayISO();
  const [startDate, setStartDate] = useState(today);
  const start = useStartStage();
  const earliest = earliestStartDate(job, stage);

  const submit = () =>
    start.mutate({ stageId: stage.id, startDate }, {
      onSuccess: () => { onStarted(); backToJob(job.id); }, // → V3 with the new running stage
    });

  return (
    <>
      <AppBar title={stage.name} />
      <Screen footer={<Button label="Start stage" onPress={submit} disabled={!startDate} loading={start.isPending} />}>
        {header}
        <StageStepper stages={job.stages} viewingPosition={stage.position} viewingNote="ready to start" />
        <InfoBox tone="green" icon={<CheckIcon size={18} />}>{readyToStartText(job, stage)}</InfoBox>
        <Card>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
            <Text style={[text.body, { color: colors.muted, fontSize: 15 }]}>Status</Text>
            <Badge label="Not started" tone="grey" />
          </View>
          <KeyValue label="Position" value={`Stage ${stage.position} of ${STAGE_COUNT}`} />
          <KeyValue label="Finished (EOP)" value="set when completed" />
        </Card>
        {showSurfaceFinishHint(job, stage, today) ? (
          <InfoBox tone="amber">
            {`Dispatch ${formatShort(job.dispatchDate)} · Surface Finish should be reached by ${formatShort(surfaceFinishDeadline(job))} (${RISK_DAYS_BEFORE_DISPATCH} days before dispatch).`}
          </InfoBox>
        ) : null}
        {SOP_BACKDATING_ALLOWED ? (
          <DateField label="Start date (SOP)" value={startDate} onChange={setStartDate} min={earliest} max={today}
            helper="Pick an earlier date only if you forgot to start it in the app. It is locked after you confirm." />
        ) : (
          <KeyValue label="Start date (SOP)" value={`Today, ${formatDate(today)}`} />
        )}
        <ErrorText message={start.error ? messageFor(start.error) : null} />
      </Screen>
    </>
  );
}

/**
 * One stage of a job:
 *  - running → back to V3 · completed → read-only summary (no own design)
 *  - can start now → V7 · otherwise → V4 locked
 */
export default function StageScreen() {
  const { id, stageId } = useLocalSearchParams<{ id: string; stageId: string }>();
  const { data: job, isLoading, error } = useJob(id);
  const stage = job?.stages.find((s) => s.id === stageId);
  // Set when V7 started the stage: the refetched job shows it running while we navigate back – don't redirect twice.
  const [leaving, setLeaving] = useState(false);

  if (leaving) return <><AppBar title={stage?.name ?? 'Stage'} back={false} /><Loading label="Stage started" /></>;

  if (!job || !stage) {
    return (
      <>
        <AppBar title="Stage" />
        <Screen>
          {isLoading ? <Loading /> : null}
          <ErrorText message={error ? messageFor(error) : null} />
          {!isLoading && !error ? <EmptyState title="Stage not found" /> : null}
        </Screen>
      </>
    );
  }
  if (stage.status === 'in_progress') return <Redirect href={jobHref(job.id)} />;

  const header = <JobHeaderLine muted parts={[job.salesOrder.soNumber, job.poNumber, partDescription(job.part), `Qty ${job.quantity}`]} />;
  const stepper = <StageStepper stages={job.stages} viewingPosition={stage.position} />;
  const position = `Stage ${stage.position} of ${STAGE_COUNT}`;

  if (stage.status === 'completed') {
    const proof = proofSummary(job.updates, stage.id);
    return (
      <>
        <AppBar title={stage.name} />
        <Screen>
          {header}
          {stepper}
          <Card>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
              <Text style={[text.screenTitle, { fontSize: 24 }]}>{stage.name}</Text>
              <Badge label="Completed" tone="green" />
            </View>
            <KeyValue label="Position" value={position} />
            <KeyValue label="Started (SOP)" value={formatDate(stage.startDate)} locked />
            <KeyValue label="Finished (EOP)" value={formatDate(stage.endDate)} locked />
            <KeyValue label="Proof" value={proof || '—'} />
          </Card>
          <InfoBox tone="grey">Completed stages are locked. Corrections only via the purchase team.</InfoBox>
        </Screen>
      </>
    );
  }

  if (canStart(job, stage, todayISO())) {
    return <StartStage job={job} stage={stage} header={header} onStarted={() => setLeaving(true)} />;
  }

  const cur = currentStage(job.stages);
  return (
    <>
      <AppBar title={stage.name} />
      <Screen footer={
        <View style={{ gap: space.sm }}>
          <Button label="Start stage (locked)" disabled />
          <Button label={job.status === 'new' || !cur ? 'Go to job' : `Go to current stage: ${cur.name}`} variant="secondary"
            onPress={() => backToJob(job.id)} />
        </View>
      }>
        {header}
        {stepper}
        <Card>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
            <Text style={[text.screenTitle, { fontSize: 24 }]}>{stage.name}</Text>
            <Badge label="Not started" tone="grey" />
          </View>
          <KeyValue label="Position" value={position} />
          <KeyValue label="Started (SOP)" value="— not started" valueStyle={{ fontFamily: font.semibold, color: colors.ink }} />
        </Card>
        <InfoBox tone="blue" icon={<View style={{ paddingTop: 2 }}><LockIcon color={colors.blue} /></View>}>
          {lockedStageReason(job, stage)}
        </InfoBox>
      </Screen>
    </>
  );
}
