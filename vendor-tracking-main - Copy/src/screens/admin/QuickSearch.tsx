/** Quick search of the portal: opens with Ctrl/Cmd + K or the sidebar button; arrows + Enter open a result. */
import { router } from 'expo-router';
import { useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { quickSearch, SearchHit, todayISO } from '@/data';
import { useAllJobs, useVendors } from '@/hooks';
import { HOTKEY_LABEL, useHotkey } from '@/platform/useHotkey';
import { Dot } from '@/ui/components';
import { Dialog } from '@/ui/portal';
import { colors, font, radius, space, text, tones } from '@/ui/theme';
import { adminPoHref, adminSoHref, adminVendorHref } from '@/utils/navigation';

const hrefOf = (h: SearchHit) => (h.kind === 'po' ? adminPoHref(h.id) : h.kind === 'so' ? adminSoHref(h.id) : adminVendorHref(h.id));

export function QuickSearch() {
  const [visible, setVisible] = useState(false);
  const [query, setQuery] = useState('');
  const [active, setActive] = useState(0);
  const { data: jobs } = useAllJobs();
  const { data: vendors } = useVendors();
  const hits = useMemo(() => quickSearch(jobs ?? [], (vendors ?? []).map((v) => v.vendor), query, todayISO()), [jobs, vendors, query]);

  const show = () => { setQuery(''); setActive(0); setVisible(true); };
  useHotkey('k', () => (visible ? setVisible(false) : show()));
  const open = (hit?: SearchHit) => {
    if (!hit) return;
    setVisible(false);
    router.push(hrefOf(hit));
  };
  const move = (n: number) => setActive((i) => (hits.length ? (i + n + hits.length) % hits.length : 0));

  return (
    <>
      <Pressable accessibilityRole="button" accessibilityLabel="Search everything" onPress={show} style={({ pressed }) => [styles.trigger, pressed && { opacity: 0.7 }]}>
        <Text style={{ color: colors.muted, fontSize: 15 }}>⌕</Text>
        <Text style={[text.bodySmall, { flex: 1, color: colors.muted }]}>Search</Text>
        {HOTKEY_LABEL ? <Text style={styles.key}>{HOTKEY_LABEL}</Text> : null}
      </Pressable>
      <Dialog visible={visible} title="Search" onClose={() => setVisible(false)} maxWidth={620}>
        <TextInput autoFocus value={query} onChangeText={(q) => { setQuery(q); setActive(0); }} placeholder="PO, sales order, part or vendor"
          placeholderTextColor={colors.muted} accessibilityLabel="Search text" autoCapitalize="none" autoCorrect={false} style={styles.input}
          onSubmitEditing={() => open(hits[active])}
          onKeyPress={(e) => {
            if (e.nativeEvent.key === 'ArrowDown') { e.preventDefault(); move(1); }
            if (e.nativeEvent.key === 'ArrowUp') { e.preventDefault(); move(-1); }
          }} />
        <View style={{ minHeight: 120 }}>
          {hits.map((h, i) => (
            <Pressable key={`${h.kind}-${h.id}`} accessibilityRole="link" accessibilityLabel={`${h.title}, ${h.detail}`} onPress={() => open(h)}
              accessibilityState={{ selected: i === active }} style={({ pressed }) => [styles.hit, i === active && { backgroundColor: tones.blue.bgLight }, pressed && { opacity: 0.7 }]}>
              <View style={{ width: 10 }}>{h.kind === 'po' ? <Dot tone={h.tone} /> : null}</View>
              <View style={{ flex: 1 }}>
                <Text style={text.title}>{h.title}</Text>
                <Text style={text.meta} numberOfLines={1}>{h.detail}</Text>
              </View>
            </Pressable>
          ))}
          {hits.length === 0 ? (
            <Text style={[text.bodySmall, { padding: space.md, color: colors.muted }]}>
              {query.trim() ? 'Nothing found.' : 'Type a number, a part or a vendor name, e.g. “shaft vestal”.'}
            </Text>
          ) : null}
        </View>
        {HOTKEY_LABEL ? <Text style={text.meta}>↑ ↓ to choose · Enter to open · {HOTKEY_LABEL} to close</Text> : null}
      </Dialog>
    </>
  );
}

const styles = StyleSheet.create({
  trigger: { flexDirection: 'row', alignItems: 'center', gap: space.sm, borderWidth: 1, borderColor: colors.line, borderRadius: radius.md, paddingHorizontal: 10, paddingVertical: 7, marginBottom: space.md },
  key: { ...text.meta, fontFamily: font.medium, borderWidth: 1, borderColor: colors.line, borderRadius: 4, paddingHorizontal: 5 },
  input: { borderWidth: 1, borderColor: colors.blue, borderRadius: radius.input, paddingHorizontal: 14, paddingVertical: 11, fontSize: 16, fontFamily: font.regular, color: colors.ink },
  hit: { flexDirection: 'row', alignItems: 'center', gap: space.sm, paddingHorizontal: space.md, paddingVertical: 8, borderRadius: radius.md },
});
