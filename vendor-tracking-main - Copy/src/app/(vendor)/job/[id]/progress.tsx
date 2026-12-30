import { useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Text } from 'react-native';
import { formatShort, messageFor, STAGE_COUNT } from '@/data';
import { useAddProgressUpdate, useJob, useProofCapture } from '@/hooks';
import { AppBar, Button, Card, EmptyState, ErrorText, Loading, Screen, TextField } from '@/ui/components';
import { ProofTiles } from '@/ui/Proof';
import { font, text, tones } from '@/ui/theme';
import { backToJob } from '@/utils/navigation';

/** V11 Progress update: one camera photo or video (≤ 10 s) while the stage runs, optional "What was done?" → back to V3. */
export default function ProgressUpdate() {
  const { id, stageId } = useLocalSearchParams<{ id: string; stageId: string }>();
  const { data: job, isLoading, error } = useJob(id);
  const stage = job?.stages.find((s) => s.id === stageId);
  const capture = useProofCapture(stage?.position);
  const send = useAddProgressUpdate();
  const [comment, setComment] = useState('');

  const submit = () => {
    if (!capture.proof || !stage || !job) return;
    send.mutate({ stageId: stage.id, proof: capture.proof, comment: comment.trim() || undefined }, {
      onSuccess: () => backToJob(job.id),
    });
  };

  if (!job || !stage) {
    return (
      <>
        <AppBar title="Progress update" />
        <Screen>
          {isLoading ? <Loading /> : null}
          <ErrorText message={error ? messageFor(error) : null} />
          {!isLoading && !error ? <EmptyState title="Stage not found" /> : null}
        </Screen>
      </>
    );
  }

  const running = stage.status === 'in_progress';
  return (
    <>
      <AppBar title={`Progress update · ${stage.name}`} />
      <Screen footer={running ? <Button label="Send update" onPress={submit} disabled={!capture.proof} loading={send.isPending} /> : undefined}>
        <Card style={{ gap: 4 }}>
          <Text style={{ fontSize: 13, fontFamily: font.bold, color: tones.blue.strong, textTransform: 'uppercase' }}>
            Current stage · {stage.position} of {STAGE_COUNT}
          </Text>
          <Text style={[text.cardTitle, { fontSize: 17, lineHeight: 24 }]}>
            {stage.name} · started {formatShort(stage.startDate)} · {job.poNumber} · {job.salesOrder.soNumber}
          </Text>
        </Card>
        {running ? (
          <>
            <ProofTiles title="Photo or video of the work – required" proof={capture.proof} busy={capture.busy}
              onTakePhoto={capture.takePhoto} onRecordVideo={capture.recordVideo} />
            <ErrorText message={capture.error} />
            <TextField label="What was done? (optional)" value={comment} onChangeText={setComment} placeholder="e.g. Second piece bent" multiline />
            <ErrorText message={send.error ? messageFor(send.error) : null} />
          </>
        ) : (
          <EmptyState title={`${stage.name} is not running`} text="Progress updates are only possible for the stage in progress." />
        )}
      </Screen>
    </>
  );
}
