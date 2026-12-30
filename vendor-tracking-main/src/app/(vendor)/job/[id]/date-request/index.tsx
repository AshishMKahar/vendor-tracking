import { Href, Redirect, router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Text } from 'react-native';
import {
  canRequestDateChange, DATE_REQUEST_REASONS, DateRequestReason, daysLate, formatDate,
  formatShort, messageFor, pluralDays, todayISO,
} from '@/data';
import { useJob, useRequestDateChange } from '@/hooks';
import { AppBar, Button, Card, EmptyState, ErrorText, InfoBox, Loading, Screen, Select, TextField } from '@/ui/components';
import { DateField } from '@/ui/DateField';
import { DateRequestHistory } from '@/ui/DateRequestHistory';
import { colors, font, text, tones } from '@/ui/theme';

/**
 * V8 Ask for a new dispatch date (V8c when the job is already late). Only for accepted, not completed jobs;
 * with a pending request the form is not shown – V8b opens instead.
 */
export default function DateRequestForm() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { data: job, isLoading, error } = useJob(id);
  const request = useRequestDateChange();
  const today = todayISO();
  const [requestedDate, setRequestedDate] = useState<string>();
  const [reason, setReason] = useState<DateRequestReason>();
  const [comment, setComment] = useState('');
  const [leaving, setLeaving] = useState(false); // sent → navigating to V8b

  const statusHref = { pathname: '/job/[id]/date-request/status', params: { id: id! } } as Href;

  if (leaving) return <><AppBar title="Ask for a new dispatch date" back={false} /><Loading label="Request sent" /></>;
  if (!job) {
    return (
      <>
        <AppBar title="Ask for a new dispatch date" />
        <Screen>
          {isLoading ? <Loading /> : null}
          <ErrorText message={error ? messageFor(error) : null} />
        </Screen>
      </>
    );
  }
  if (job.pendingDateRequest) return <Redirect href={statusHref} />;
  if (!canRequestDateChange(job)) {
    return (
      <>
        <AppBar title="Ask for a new dispatch date" />
        <Screen>
          <EmptyState title="Not possible for this job"
            text={job.status === 'new' ? 'Accept the job first – then you can ask for a new dispatch date.' : 'The job is already dispatched.'} />
        </Screen>
      </>
    );
  }

  const late = daysLate(job, today);
  const date = requestedDate ?? ''; // the vendor chooses it
  const sameAsCurrent = date === job.dispatchDate;

  const submit = () => {
    if (!reason || !date) return;
    request.mutate({ jobId: job.id, requestedDate: date, reason, comment: comment.trim() || undefined }, {
      onSuccess: () => { setLeaving(true); router.replace(statusHref); },
    });
  };

  return (
    <>
      <AppBar title="Ask for a new dispatch date" />
      <Screen footer={
        <Button label="Send request to purchase team" onPress={submit} disabled={!reason || !date || sameAsCurrent} loading={request.isPending} />
      }>
        <Card style={{ gap: 4 }}>
          <Text style={text.meta}>{job.poNumber} · {job.salesOrder.soNumber} · current dispatch date</Text>
          <Text style={{ fontSize: 22, fontFamily: font.bold, color: late > 0 ? tones.red.text : colors.ink }}>
            {formatDate(job.dispatchDate)}{late > 0 ? ` · ${pluralDays(late)} late` : ''}
          </Text>
          <Text style={[text.bodySmall, { color: colors.muted }]}>
            {late > 0
              ? 'Already passed. It stays the official date until the purchase team approves a new one.'
              : 'Stays valid until the purchase team approves a change.'}
          </Text>
        </Card>
        {/* earlier requests with the purchase team's answers – before asking again (29 Dec, test feedback) */}
        <DateRequestHistory requests={job.dateRequests} />
        <DateField label="Requested dispatch date" value={date} onChange={setRequestedDate} min={today}
          helper={sameAsCurrent ? 'This is the current dispatch date – pick another day.' : undefined} />
        <Select label="Reason" value={reason} options={DATE_REQUEST_REASONS} onChange={setReason} placeholder="Choose a reason" />
        <TextField label="Comment (optional)" value={comment} onChangeText={setComment} placeholder="e.g. Coating supplier delivers 3 days late" multiline />
        <InfoBox tone="purple">
          {`This does not change the date yet. The purchase team approves or rejects your request – you see the answer in Alerts, in My jobs and here. Until then, ${formatShort(job.dispatchDate)} ${late > 0 ? 'stays the official date' : 'stays valid'}.`}
        </InfoBox>
        <ErrorText message={request.error ? messageFor(request.error) : null} />
      </Screen>
    </>
  );
}
