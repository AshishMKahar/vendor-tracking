import { useEffect, useRef, useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import {
  adminActionFor, computeHealth, createForecaster, decisionHints, forecastBasisText, forecastText, isForecastLate, formatShort, hasUnreviewedUpdate, HistoryItem, lastEscalationAt, isNewSinceReview, JobDetail, messageFor,
  isJobCompleted, poHistory, reminderSchedule, StageName, todayISO, upcomingItems,
} from '@/data';
import { MovePo } from '@/screens/admin/MovePo';
import { useActivity, useAdminActions, useAllJobs, useJob, useMarkJobReviewed, useSalesOrder } from '@/hooks';
import {
  AdminActionButtons, ApproveDialog, CallVendorDialog, EscalateDialog, RejectDialog, VendorContact,
} from '@/ui/AdminDialogs';
import { Badge, Button, ErrorText, InfoBox, LinkText, Loading, Tag } from '@/ui/components';
import { CompanyFieldsCard, DateRequestDetails, DecisionHints, ProcessStagesTable } from '@/ui/PoDetail';
import { TimelinePanel } from '@/ui/History';
import { ActionBanner, NewPill, TableLink, TwoColumns } from '@/ui/portal';
import { PageHeader } from '@/ui/Sidebar';
import { SpecUpload } from '@/ui/SpecUpload';
import { colors, healthStyle, text } from '@/ui/theme';
import { backToOverview, adminPoHref, adminSoHref, adminVendorHref } from '@/utils/navigation';

/** What the vendor did since the previous review → NEW marks on stage rows, photos, the date request panel and the timeline. */
function newSince(history: HistoryItem[], reviewedBefore: { at?: string } | null) {
  const items = reviewedBefore ? history.filter((i) => isNewSinceReview(i, reviewedBefore.at)) : [];
  return {
    items,
    ids: new Set(items.map((i) => i.id)),
    stages: new Set(items.map((i) => i.stageName).filter((n): n is StageName => !!n)),
    mediaIds: new Set(items.flatMap((i) => i.media ?? []).map((m) => m.id)),
    dates: items.some((i) => i.dates),
  };
}

function contactOf(job: JobDetail): VendorContact {
  return { name: job.vendor.name, contactPerson: job.vendor.contactPerson, phone: job.vendor.phone };
}

/**
 * C2 PO detail (layout of the 23 Dec Phase 7b review): "Needs your action" panel (date request with all details +
 * Approve / Reject, or late / at risk) · compact company strip incl. other POs of the SO · stages table · timeline side
 * panel (upcoming + history).
 */
export default function PoDetail() {
  const { id, created } = useLocalSearchParams<{ id: string; created?: string }>();
  const { data: job, isLoading, error } = useJob(id);
  const { data: so } = useSalesOrder(job?.salesOrder.soNumber);
  const { data: activity } = useActivity({ jobId: id }, { enabled: !!job });
  const { data: allJobs } = useAllJobs(); // finished POs = basis of the forecast
  const actions = useAdminActions();
  const today = todayISO();
  const [justCreated] = useState(created === '1'); // shown once: the URL is cleared, so a reload does not repeat it
  useEffect(() => { if (created) router.setParams({ created: undefined }); }, [created]);
  const markReviewed = useMarkJobReviewed();
  // Opening the PO = the team has reviewed the vendor's updates (decided 23 Dec). Remember the previous review
  // time first: the NEW marks stay while the admin is on the page and are gone on the next visit (decided 23 Dec).
  const [reviewedBefore, setReviewedBefore] = useState<{ jobId: string; at?: string } | null>(null);
  const markedFor = useRef<string | null>(null);
  useEffect(() => {
    if (!job || job.id !== id || !hasUnreviewedUpdate(job)) return;
    const key = `${job.id}@${job.lastVendorActivityAt}`;
    if (markedFor.current === key) return;
    markedFor.current = key;
    setReviewedBefore((prev) => (prev?.jobId === job.id ? prev : { jobId: job.id, at: job.reviewedAt }));
    markReviewed.mutate(job.id);
  }, [job, id, markReviewed]);

  const back = <LinkText label="← Overview" onPress={backToOverview} />;
  if (isLoading) return <>{back}<Loading /></>;
  if (!job) return <>{back}<ErrorText message={error ? messageFor(error) : 'Purchase order not found.'} /></>;

  const health = healthStyle[computeHealth(job, today)];
  const req = job.pendingDateRequest;
  const action = adminActionFor(job, today);
  const openSo = () => router.push(adminSoHref(job.salesOrder.soNumber));
  const forecast = allJobs ? createForecaster(allJobs, today)(job) : null;
  const history = poHistory(job, activity ?? []);
  const fresh = newSince(history, reviewedBefore?.jobId === job.id ? reviewedBefore : null);
  const upcoming = upcomingItems(job, reminderSchedule(job, activity ?? [], today), today);

  return (
    <>
      {back}
      <PageHeader title={job.poNumber}
        badges={<>
          <Badge label={health.label} tone={health.tone} />
          {req ? <Badge label="Date request – decide" tone="purple" /> : null}
        </>}
        subtitle={<>
          <TableLink variant="secondary" label={job.vendorName} size={15} onPress={() => router.push(adminVendorHref(job.vendor.id))} />
          <Text style={[text.body, { color: colors.muted }]}>· {job.part} · Qty {job.quantity}</Text>
        </>}
        actions={<>
          <Button label="Call vendor" variant="secondary" onPress={() => actions.openCall(contactOf(job))} />
          {isJobCompleted(job) ? null : <MovePo job={job} />}
        </>} />

      {justCreated && job.status === 'new' ? (
        <InfoBox tone="green">
          {`Purchase order created with all 13 stages. ${job.vendorName} sees it in the app as a new job to accept (ACCEPT TODAY).`}
        </InfoBox>
      ) : null}
      {fresh.items.length > 0 ? (
        <InfoBox tone="blue" testID="new-since-review">
          {`${fresh.items.length} new vendor update${fresh.items.length === 1 ? '' : 's'} since the team last opened this PO – marked NEW below: `}
          {fresh.items.slice(0, 3).map((i) => i.title).join(' · ')}
          {fresh.items.length > 3 ? ` · +${fresh.items.length - 3} more` : ''}
        </InfoBox>
      ) : null}
      {actions.notice ? (
        <Pressable onPress={actions.clearNotice} accessibilityHint="Tap to hide">
          <InfoBox tone="green">{actions.notice}</InfoBox>
        </Pressable>
      ) : null}

      {req ? (
        <ActionBanner actions={<>
          <Button label={`Approve ${formatShort(req.requestedDate)}`} loading={actions.deciding} onPress={() => actions.approve(job)} />
          <Button label="Reject with comment" variant="secondary" disabled={actions.deciding} onPress={() => actions.openReject(job)} />
        </>}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
            <Tag label="DATE REQUEST" tone="purple" />
            {fresh.dates ? <NewPill /> : null}
          </View>
          <Text style={[text.cardTitle, { fontSize: 17 }]}>Vendor asks to move the dispatch date</Text>
          <DateRequestDetails request={req} />
          <DecisionHints hints={decisionHints(job, allJobs ?? [], today)} />
        </ActionBanner>
      ) : action ? (
        <ActionBanner actions={
          <AdminActionButtons item={action} onCall={() => actions.openCall(contactOf(job))}
            onEscalate={() => actions.openEscalate(job)} onReview={() => {}} escalatedAt={lastEscalationAt(job.id, activity ?? [])} />
        }>
          <Tag label={action.label} tone={action.tone} />
          <Text style={[text.cardTitle, { fontSize: 17 }]}>{action.text}</Text>
        </ActionBanner>
      ) : null}
      <ErrorText message={actions.approveError} />
      {forecast && !req ? (
        <InfoBox tone={isForecastLate(forecast) ? 'amber' : 'grey'} testID="forecast">
          {`Forecast: dispatch ${forecastText(forecast)}. ${forecastBasisText(forecast, job.vendorName)}.`}
        </InfoBox>
      ) : null}

      <CompanyFieldsCard job={job} onOpenSo={openSo} today={today} onOpenVendor={() => router.push(adminVendorHref(job.vendor.id))}
        otherJobs={(so?.jobs ?? []).filter((j) => j.id !== job.id)} onOpenPo={(poId) => router.push(adminPoHref(poId))} />
      {isJobCompleted(job) ? null : <SpecUpload jobId={job.id} hasFile={!!job.specifications?.fileUrl} />}

      <TwoColumns
        main={<ProcessStagesTable job={job} newStages={fresh.stages} newMediaIds={fresh.mediaIds} />}
        side={<TimelinePanel title={`History of ${job.poNumber}`} history={history} upcoming={upcoming} newIds={fresh.ids} today={today} />} />

      <CallVendorDialog {...actions.dialogs.call} />
      <EscalateDialog {...actions.dialogs.escalate} />
      <RejectDialog {...actions.dialogs.reject} />
      <ApproveDialog {...actions.dialogs.approve} />
    </>
  );
}
