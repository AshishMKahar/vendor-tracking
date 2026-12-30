import { Href, router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { formatDate, messageFor, todayISO } from '@/data';
import { useCompleteStage, useJob, useProofCapture } from '@/hooks';
import { Button, EmptyState, ErrorText, InfoBox, KeyValue, Loading, Screen, TextField } from '@/ui/components';
import { ProofTiles } from '@/ui/Proof';
import { colors, font, space, text } from '@/ui/theme';

/**
 * V5 Complete stage (opens as a sheet over V3): SOP locked, EOP = today (automatic), ONE camera photo or
 * video (≤ 10 s) required, optional comment, amber "locked after confirming" note → V6.
 */
export default function CompleteStage() {
  const { id, stageId } = useLocalSearchParams<{ id: string; stageId: string }>();
  const { data: job, isLoading, error } = useJob(id);
  const stage = job?.stages.find((s) => s.id === stageId);
  const capture = useProofCapture(stage?.position);
  const complete = useCompleteStage();
  const [comment, setComment] = useState('');
  const [leaving, setLeaving] = useState(false); // completed → navigating to V6

  const cancel = () => (router.canGoBack() ? router.back() : router.replace({ pathname: '/job/[id]', params: { id: id! } } as Href));
  const confirm = () => {
    if (!capture.proof || !stage) return;
    complete.mutate({ stageId: stage.id, proof: capture.proof, comment: comment.trim() || undefined }, {
      onSuccess: () => {
        setLeaving(true);
        router.replace({ pathname: '/job/[id]/done', params: { id: id!, stageId: stage.id } } as Href);
      },
    });
  };

  let body;
  if (leaving) body = <Loading label="Stage completed" />;
  else if (!job || !stage) {
    body = (
      <>
        {isLoading ? <Loading /> : null}
        <ErrorText message={error ? messageFor(error) : null} />
        {!isLoading && !error ? <EmptyState title="Stage not found" /> : null}
      </>
    );
  } else if (stage.status !== 'in_progress') {
    body = <EmptyState title={`${stage.name} is not running`} text="Only the stage in progress can be completed." action={<Button label="Back" variant="secondary" onPress={cancel} />} />;
  } else {
    body = (
      <>
        <Text style={styles.title}>Complete “{stage.name}”</Text>
        <KeyValue label="Started (SOP)" value={formatDate(stage.startDate)} locked />
        <View style={{ gap: 6 }}>
          <Text style={text.label}>Finished (EOP)</Text>
          <View style={styles.readonly}>
            <Text style={styles.readonlyText}>Today, {formatDate(todayISO())} (set automatically)</Text>
          </View>
        </View>
        <ProofTiles proof={capture.proof} busy={capture.busy} onTakePhoto={capture.takePhoto} onRecordVideo={capture.recordVideo} />
        <ErrorText message={capture.error} />
        <TextField label="Comment (optional)" value={comment} onChangeText={setComment} placeholder="e.g. Both pieces bent, ready for fitting" multiline />
        <InfoBox tone="amber">After confirming, the stage is locked. Corrections only via the purchase team.</InfoBox>
        <ErrorText message={complete.error ? messageFor(complete.error) : null} />
        <Button label="Confirm completion" variant="success" onPress={confirm} disabled={!capture.proof} loading={complete.isPending} />
        <Pressable accessibilityRole="button" onPress={cancel} style={{ alignItems: 'center', paddingVertical: space.sm }}>
          <Text style={[text.body, { color: colors.muted, fontFamily: font.semibold, fontSize: 16 }]}>Cancel</Text>
        </Pressable>
      </>
    );
  }

  return (
    <SafeAreaView edges={['top']} style={{ flex: 1, backgroundColor: colors.white }}>
      <View style={styles.handle} />
      <Screen background={colors.white}>{body}</Screen>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  handle: { alignSelf: 'center', width: 40, height: 5, borderRadius: 3, backgroundColor: colors.line, marginTop: space.sm },
  title: { fontSize: 24, fontFamily: font.bold, color: colors.ink },
  readonly: { borderWidth: 1, borderColor: colors.line, borderRadius: 10, paddingHorizontal: 14, paddingVertical: 13, backgroundColor: colors.white },
  readonlyText: { fontSize: 17, fontFamily: font.regular, color: colors.ink },
});
