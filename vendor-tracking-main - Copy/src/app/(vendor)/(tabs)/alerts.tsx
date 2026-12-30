import { Href, router } from 'expo-router';
import { useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { Alert, formatDateTime, messageFor, todayISO } from '@/data';
import { useHiddenAlerts, useMyAlerts } from '@/hooks';
import { ALERT_STYLE, AlertCard } from '@/ui/AlertCard';
import { AppBar, EmptyState, ErrorText, Loading, Screen, SectionTitle, Tag } from '@/ui/components';
import { colors, font, radius, space, text } from '@/ui/theme';

/** Sections of V12, in this order. The tab badge counts "Needs your action" (late, at risk, new job) + answers not opened yet. */
const SECTIONS: { title: string; match: (a: Alert) => boolean }[] = [
  { title: 'Needs your action', match: (a) => a.needsAction },
  { title: 'Answers from the purchase team', match: (a) => !a.needsAction && a.type === 'date_request_answered' },
  { title: 'Reminders', match: (a) => !a.needsAction && a.type === 'reminder' },
];

/**
 * V12 Alerts: sections with counts, newest first; tap → the job screen of that PO. "Needs your action" alerts can be
 * hidden for 1 hour or until tomorrow (29 Dec, on this device only) – a grey line "2 hidden for now · Show" lists them.
 * An answer from the purchase team counts in the badge until it is opened, then it leaves the list (on this device).
 */
export default function Alerts() {
  const { data, isLoading, error, refetch, isRefetching } = useMyAlerts();
  const today = todayISO();
  const all = data ?? [];
  const hiding = useHiddenAlerts(all);
  // an answer leaves the list once opened (29 Dec); its history stays on the job (V8)
  const open = (a: Alert) => {
    hiding.markOpened(a);
    router.push({ pathname: '/job/[id]', params: { id: a.jobId } } as Href);
  };
  const [showHidden, setShowHidden] = useState(false);
  const alerts = hiding.visible;

  return (
    <>
      <AppBar title="Alerts" back={false} />
      <Screen onRefresh={refetch} refreshing={isRefetching}>
        {isLoading ? <Loading /> : null}
        <ErrorText message={error ? messageFor(error) : null} />
        {SECTIONS.map((section) => {
          const items = alerts.filter(section.match);
          if (items.length === 0) return null;
          return [
            <SectionTitle key={`${section.title}-title`}>{section.title} · {items.length}</SectionTitle>,
            ...items.map((a) => (
              <AlertCard key={a.id} alert={a} today={today} onPress={() => open(a)}
                onHide={a.needsAction ? (o) => hiding.hide(a, o) : undefined} />
            )),
          ];
        })}
        {hiding.hidden.length > 0 ? (
          <View testID="hidden-alerts" style={{ gap: space.sm, padding: space.md, borderRadius: radius.card, backgroundColor: colors.bgLight }}>
            <Pressable accessibilityRole="button" accessibilityState={{ expanded: showHidden }} onPress={() => setShowHidden((v) => !v)} hitSlop={6}>
              <Text style={text.bodySmall}>
                {`${hiding.hidden.length} hidden for now (only on this device) · `}
                <Text style={{ color: colors.blue, fontFamily: font.semibold }}>{showHidden ? 'Hide list' : 'Show'}</Text>
              </Text>
            </Pressable>
            {showHidden ? hiding.hidden.map((a) => {
              const until = hiding.hiddenUntil(a);
              return (
                <View key={a.id} testID={`hidden-alert-${a.id}`} style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm, flexWrap: 'wrap' }}>
                  <Tag label={ALERT_STYLE[a.type].tag} tone={ALERT_STYLE[a.type].tone} />
                  <Text style={[text.bodySmall, { fontFamily: font.semibold }]}>{a.poNumber}</Text>
                  <Text style={[text.meta, { flex: 1 }]}>{until ? `back ${formatDateTime(until)}` : ''}</Text>
                  <Pressable accessibilityRole="button" onPress={() => hiding.unhide(a)} hitSlop={6}>
                    <Text style={{ color: colors.blue, fontFamily: font.semibold, fontSize: 14 }}>Show again</Text>
                  </Pressable>
                </View>
              );
            }) : null}
          </View>
        ) : null}
        {!isLoading && !error && alerts.length === 0 && hiding.hidden.length === 0 ? (
          <EmptyState title="No alerts" text="Late or at-risk jobs, new jobs, answers to your date requests and reminders appear here." />
        ) : null}
        {!isLoading && !error && alerts.length === 0 && hiding.hidden.length > 0 ? (
          <Text style={[text.bodySmall, { color: colors.muted }]}>All alerts are hidden for now.</Text>
        ) : null}
      </Screen>
    </>
  );
}
