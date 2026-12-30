/**
 * Temporary stand-in for a screen that is built in a later phase (Phase 3 = navigation only).
 * Shows the screen ID, title, the phase that builds it, and optional content (e.g. a raw data list).
 */
import { ReactNode } from 'react';
import { Pressable, Text, View } from 'react-native';
import { Card, Chevron, Tag } from './components';
import { colors, space, text } from './theme';

export function Placeholder({ screenId, title, phase, note, children }: {
  /** Phase of docs/plan.md that builds the screen; 'optional' = behind a feature flag, not scheduled. */
  screenId: string; title: string; phase: number | 'optional'; note?: string; children?: ReactNode;
}) {
  return (
    <Card>
      <View style={{ flexDirection: 'row', gap: space.sm, flexWrap: 'wrap', alignItems: 'center' }}>
        <Tag label={screenId} tone="blue" />
        <Tag label={phase === 'optional' ? 'optional – not planned' : `built in phase ${phase}`} tone="grey" />
      </View>
      <Text style={text.cardTitle}>{title}</Text>
      {note ? <Text style={[text.bodySmall, { color: colors.muted }]}>{note}</Text> : null}
      {children}
    </Card>
  );
}

/** Plain tappable row for the temporary lists inside placeholders ("PO2627/03437 · Bending 5/13 ›"). */
export function PlaceholderRow({ title, subtitle, right, onPress }: { title: string; subtitle?: string; right?: ReactNode; onPress?: () => void }) {
  return (
    <Pressable accessibilityRole={onPress ? 'link' : undefined} onPress={onPress} disabled={!onPress}
      style={({ pressed }) => [{ flexDirection: 'row', alignItems: 'center', gap: space.md, paddingVertical: space.sm, borderTopWidth: 1, borderTopColor: colors.lineLight }, pressed && { opacity: 0.6 }]}>
      <View style={{ flex: 1, gap: 2 }}>
        <Text style={text.title}>{title}</Text>
        {subtitle ? <Text style={text.meta}>{subtitle}</Text> : null}
      </View>
      {right}
      {onPress ? <Chevron /> : null}
    </Pressable>
  );
}
