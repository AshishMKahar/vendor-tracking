/**
 * C5 vendor cards, shared by the vendors list (side panel) and the vendor page: profile + performance.
 */
import { Text, View } from 'react-native';
import { Href, router } from 'expo-router';
import {
  avgDelayText, avgDelayTone, dateRequestSummaryText, onTimeTone, percentText, PERFORMANCE_COMPARES_TO,
  PERFORMANCE_PERIOD_DAYS, VendorSummary,
} from '@/data';
import { Button, KeyValue } from '@/ui/components';
import { PortalCard } from '@/ui/portal';
import { colors, space, text, tones } from '@/ui/theme';

export const PERIOD_TEXT = `completed jobs, last ${Math.round(PERFORMANCE_PERIOD_DAYS / 30)} months`;
const COMPARED_WITH = PERFORMANCE_COMPARES_TO === 'original'
  ? 'the original dispatch date of the PO' : 'the current dispatch date (incl. approved changes)';

/** Contact details; `onOpen` → "Open vendor page →" (not shown on the vendor page itself). */
export function VendorProfileCard({ summary: s, onOpen }: { summary: VendorSummary; onOpen?: () => void }) {
  const v = s.vendor;
  return (
    <PortalCard>
      <Text style={text.section}>VENDOR PROFILE</Text>
      <Text style={[text.screenTitle, { fontSize: 20 }]} testID="vendor-profile-name">{v.name}</Text>
      <KeyValue label="Contact person" value={v.contactPerson ?? '—'} />
      <KeyValue label="Phone" value={v.phone ?? '—'} />
      <KeyValue label="Email" value={v.email ?? '—'} />
      <KeyValue label="Address" value={v.address ?? '—'} />
      <View style={{ flexDirection: 'row', gap: space.sm, flexWrap: 'wrap', marginTop: space.sm }}>
        {onOpen ? <Button label="Open vendor page →" variant="secondary" size="sm" onPress={onOpen} /> : null}
        <Button label="Orders →" variant="secondary" size="sm"
          onPress={() => router.push({ pathname: '/admin', params: { vendor: v.id } } as Href)} />
      </View>
    </PortalCard>
  );
}

export function VendorPerformanceCard({ summary: s }: { summary: VendorSummary }) {
  const onTimeCount = s.onTimeRate !== null ? Math.round(s.onTimeRate * s.completedJobs) : 0;
  const onTime = onTimeTone(s.onTimeRate);
  const delay = avgDelayTone(s.avgDelayDays);
  return (
    <PortalCard>
      <Text style={text.section}>PERFORMANCE – {s.vendor.name.toUpperCase()}</Text>
      <KeyValue label="On-time delivery"
        value={s.onTimeRate === null ? '–' : `${percentText(s.onTimeRate)} (${onTimeCount} of ${s.completedJobs})`}
        valueStyle={onTime ? { color: tones[onTime].text } : undefined} />
      <KeyValue label="Average delay" value={avgDelayText(s.avgDelayDays, true)}
        valueStyle={delay ? { color: tones[delay].text } : undefined} />
      <KeyValue label="Dispatch date requests" value={dateRequestSummaryText(s.dateRequests)} />
      <KeyValue label="Late right now" value={String(s.lateNow)} valueStyle={s.lateNow ? { color: colors.red } : undefined} />
      <Text style={text.meta}>
        On-time = Dispatch completed on or before the dispatch date. Average delay = days after the dispatch date
        (on-time = 0). Compared with {COMPARED_WITH}. Period: {PERIOD_TEXT}.
      </Text>
    </PortalCard>
  );
}
