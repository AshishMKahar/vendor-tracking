import { Href, router, useLocalSearchParams } from 'expo-router';
import { StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { formatDate, messageFor, nextStageAfter, proofSummary, shortStageName, STAGE_COUNT } from '@/data';
import { useJob } from '@/hooks';
import { Button, Card, EmptyState, ErrorText, InfoBox, KeyValue, Loading, Screen } from '@/ui/components';
import { colors, font, space, text, tones } from '@/ui/theme';
import { backToJob, backToList } from '@/utils/navigation';

/**
 * V6 Stage completed: check, "<stage> completed", SOP/EOP (locked) + proof, next stage card,
 * "Start <next> now" → V7, "Back to my jobs" → V2. After Dispatch (13): "Job completed", no next stage.
 */
export default function StageDone() {
  const { id, stageId } = useLocalSearchParams<{ id: string; stageId: string }>();
  const { data: job, isLoading, error } = useJob(id);
  const stage = job?.stages.find((s) => s.id === stageId);
  const next = job && stage ? nextStageAfter(job.stages, stage) : undefined;

  // Right after V5 the job may still be the old version for a moment – wait for the completed stage.
  if (!job || !stage || stage.status !== 'completed') {
    return (
      <SafeAreaView edges={['top']} style={{ flex: 1, backgroundColor: colors.white }}>
        <Screen background={colors.white}>
          {isLoading || (stage && stage.status !== 'completed') ? <Loading /> : null}
          <ErrorText message={error ? messageFor(error) : null} />
          {!isLoading && !error && !stage ? <EmptyState title="Stage not found" action={<Button label="Back to my jobs" onPress={backToList} />} /> : null}
        </Screen>
      </SafeAreaView>
    );
  }

  const jobDone = !next;
  const proof = proofSummary(job.updates, stage.id);

  return (
    <SafeAreaView edges={['top']} style={{ flex: 1, backgroundColor: colors.white }}>
      <Screen background={colors.white} footer={
        <View style={{ gap: space.md }}>
          {next ? (
            <Card tone="blue" style={{ gap: 4 }}>
              <Text style={text.meta}>Next stage</Text>
              <Text style={[text.cardTitle, { fontSize: 19 }]}>{next.name}</Text>
              <Text style={[text.bodySmall, { color: colors.muted }]}>Stage {next.position} of {STAGE_COUNT} · ready to start</Text>
            </Card>
          ) : null}
          {next ? (
            <Button label={`Start ${shortStageName(next.name)} now`}
              onPress={() => router.push({ pathname: '/job/[id]/stage/[stageId]', params: { id: job.id, stageId: next.id } } as Href)} />
          ) : (
            <Button label="Back to job" onPress={() => backToJob(job.id)} />
          )}
          <Button label="Back to my jobs" variant="secondary" onPress={backToList} />
        </View>
      }>
        <View style={{ alignItems: 'center', gap: space.sm, marginTop: space.xl }}>
          <View style={styles.checkCircle}><Text style={styles.check}>✓</Text></View>
          <Text style={styles.title}>{jobDone ? 'Job completed' : `${stage.name} completed`}</Text>
          <Text style={[text.body, { color: colors.muted, fontSize: 15, textAlign: 'center' }]}>
            {jobDone ? `${job.poNumber} is dispatched. The purchase team can see it now.` : 'The purchase team can see it now.'}
          </Text>
        </View>
        <Card>
          <KeyValue label="Started (SOP)" value={formatDate(stage.startDate)} locked />
          <KeyValue label="Finished (EOP)" value={formatDate(stage.endDate)} locked />
          <KeyValue label="Proof" value={proof || '—'} />
        </Card>
        <InfoBox tone="grey">This stage is now locked. Need a correction? Contact the purchase team.</InfoBox>
      </Screen>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  checkCircle: { width: 84, height: 84, borderRadius: 42, backgroundColor: tones.green.bg, alignItems: 'center', justifyContent: 'center' },
  check: { fontSize: 40, fontFamily: font.bold, color: tones.green.strong },
  title: { fontSize: 26, fontFamily: font.bold, color: colors.ink, textAlign: 'center' },
});
