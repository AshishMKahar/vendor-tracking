import { Href, router, useLocalSearchParams } from 'expo-router';
import { StyleSheet, Text, View } from 'react-native';
import {
  canRequestDateChange, DateRequest, dateRequestReasonLabel, formatDateTime, formatShort, messageFor, partDescription,
  WITHDRAW_ALLOWED,
} from '@/data';
import { useJob, useWithdrawDateRequest } from '@/hooks';
import { AppBar, Button, Card, EmptyState, ErrorText, InfoBox, Loading, Screen, Tag } from '@/ui/components';
import { ConfirmButton } from '@/ui/ConfirmButton';
import { JobHeaderLine } from '@/ui/StageCards';
import { colors, font, space, text, Tone, tones } from '@/ui/theme';
import { DateRequestHistory } from '@/ui/DateRequestHistory';
import { backToJob } from '@/utils/navigation';

const STATUS: Record<DateRequest['status'], { tag: string; tone: Tone }> = {
  pending: { tag: 'Waiting for decision', tone: 'purple' },
  approved: { tag: 'Approved', tone: 'green' },
  rejected: { tag: 'Rejected', tone: 'red' },
  withdrawn: { tag: 'Withdrawn', tone: 'grey' },
};

/**
 * V8b Dispatch date request: the pending request (or, when none is pending, the latest one with its answer).
 * Pending: "What happens now" steps, Withdraw request, Back to job. Decided: the answer + "Ask again" if allowed.
 */
export default function DateRequestStatus() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { data: job, isLoading, error } = useJob(id);
  const withdraw = useWithdrawDateRequest();

  if (!job) {
    return (
      <>
        <AppBar title="Dispatch date request" />
        <Screen>
          {isLoading ? <Loading /> : null}
          <ErrorText message={error ? messageFor(error) : null} />
        </Screen>
      </>
    );
  }

  const request = job.pendingDateRequest ?? job.dateRequests[0]; // dateRequests: newest first
  const askAgain = () => router.replace({ pathname: '/job/[id]/date-request', params: { id: job.id } } as Href);

  if (!request) {
    return (
      <>
        <AppBar title="Dispatch date request" />
        <Screen>
          <EmptyState title="No date request yet"
            action={canRequestDateChange(job) ? <Button label="Ask for a new dispatch date" onPress={askAgain} /> : undefined} />
        </Screen>
      </>
    );
  }

  const s = STATUS[request.status];
  const t = tones[s.tone];
  const pending = request.status === 'pending';
  const from = formatShort(request.currentDate);
  const to = formatShort(request.requestedDate);

  return (
    <>
      <AppBar title="Dispatch date request" />
      <Screen footer={
        <View style={{ gap: space.sm }}>
          {pending && WITHDRAW_ALLOWED ? (
            <ConfirmButton label="Withdraw request" question="Withdraw this date request?" confirmLabel="Yes, withdraw"
              loading={withdraw.isPending} onConfirm={() => withdraw.mutate(request.id)} />
          ) : null}
          {!pending && canRequestDateChange(job) ? <Button label="Ask for another date" variant="secondary" onPress={askAgain} /> : null}
          <Button label="Back to job" onPress={() => backToJob(job.id)} />
        </View>
      }>
        <JobHeaderLine muted parts={[job.salesOrder.soNumber, job.poNumber, partDescription(job.part), `Qty ${job.quantity}`]} />

        <View testID={`request-${request.status}`} style={[styles.statusCard, { backgroundColor: t.bgLight, borderColor: t.strong }]}>
          <Tag label={s.tag} tone={s.tone} />
          <Text style={styles.dates}>{from}  →  {to}</Text>
          <Text style={styles.detail}>Reason: {dateRequestReasonLabel(request.reason)}</Text>
          {request.comment ? <Text style={styles.detail}>Comment: {request.comment}</Text> : null}
          <Text style={styles.detail}>Sent: {formatDateTime(request.createdAt)}</Text>
          {request.decidedAt ? <Text style={styles.detail}>{request.status === 'withdrawn' ? 'Withdrawn' : 'Decided'}: {formatDateTime(request.decidedAt)}</Text> : null}
          {request.decisionComment ? <Text style={[styles.detail, { color: t.text, fontFamily: font.semibold }]}>Purchase team: "{request.decisionComment}"</Text> : null}
        </View>

        {pending ? (
          <>
            <Card style={{ gap: space.sm }}>
              <Text style={[text.section, { textTransform: 'uppercase' }]}>What happens now</Text>
              <Step mark="done" label="Request sent to the purchase team" />
              <Step mark="now" label="Purchase team decides (now)" />
              <Step mark="later" label="You see the answer in Alerts and on the job" />
              <Text style={[text.bodySmall, { color: colors.muted }]}>
                Approved → {to} becomes your new dispatch date.{'\n'}Rejected → {from} stays; you see the comment.
              </Text>
            </Card>
            <InfoBox tone="grey">"Pending" means nobody has decided yet. Keep working towards {from} until you get the answer.</InfoBox>
          </>
        ) : request.status === 'approved' ? (
          <InfoBox tone="green">{to} is now your dispatch date.</InfoBox>
        ) : request.status === 'rejected' ? (
          <InfoBox tone="red">{`${from} stays your dispatch date.${request.decisionComment ? ' Please read the comment from the purchase team.' : ''}`}</InfoBox>
        ) : (
          <InfoBox tone="grey">You withdrew this request. {from} stays your dispatch date.</InfoBox>
        )}
        {job.dateRequests.some((r) => r.id !== request.id) ? (
          <DateRequestHistory requests={job.dateRequests.filter((r) => r.id !== request.id)} title="Earlier requests" />
        ) : null}
        <ErrorText message={withdraw.error ? messageFor(withdraw.error) : null} />
      </Screen>
    </>
  );
}

function Step({ mark, label }: { mark: 'done' | 'now' | 'later'; label: string }) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.md }}>
      {mark === 'done' ? <Text style={{ color: tones.green.strong, fontSize: 16, width: 14, fontFamily: font.bold }}>✓</Text>
        : <View style={[styles.stepDot, mark === 'now' ? { backgroundColor: tones.purple.strong, borderColor: tones.purple.strong } : null]} />}
      <Text style={[text.body, { fontSize: 16 }, mark === 'now' && { fontFamily: font.bold }]}>{label}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  statusCard: { borderWidth: 1.5, borderRadius: 12, padding: space.lg, gap: 6 },
  dates: { fontSize: 26, fontFamily: font.bold, color: colors.ink, marginVertical: 2 },
  detail: { fontSize: 15, fontFamily: font.regular, color: colors.text },
  stepDot: { width: 14, height: 14, borderRadius: 7, borderWidth: 2, borderColor: colors.muted },
});
