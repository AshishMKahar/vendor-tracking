/**
 * Portal sidebar (design.md §3, all C screens): 240 px, "Vendor Tracking / Synthesis Winding – Purchase",
 * nav items with optional red count, active item on light blue. Log out at the bottom.
 * On narrow windows it becomes a top bar with wrapping items.
 */
import { ReactNode, useEffect, useRef } from 'react';
import { Pressable, ScrollView, ScrollViewInstance, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { BrandMark } from './BrandMark';
import { CountBadge } from './components';
import { colors, font, radius, space, text, tones } from './theme';

export const SIDEBAR_WIDTH = 240;
export const PORTAL_WIDE_MIN = 900;

export interface SidebarItem {
  key: string;
  label: string;
  icon?: (color: string) => ReactNode;
  count?: number;
  active: boolean;
  onPress: () => void;
}

export function Sidebar({ items, footer, search }: { items: SidebarItem[]; footer?: ReactNode; /** quick search button above the items */ search?: ReactNode }) {
  const wide = useWindowDimensions().width >= PORTAL_WIDE_MIN;
  return (
    <View role="navigation" style={[styles.bar, wide ? styles.barWide : styles.barNarrow]}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, marginBottom: space.lg }}>
        <BrandMark size={36} />
        <View style={{ flexShrink: 1 }}>
          <Text style={[text.cardTitle, { fontSize: 17, fontFamily: font.bold }]}>Vendor Tracking</Text>
          <Text style={text.meta}>Synthesis Winding – Purchase</Text>
        </View>
      </View>
      {search}
      <View style={{ flexDirection: wide ? 'column' : 'row', flexWrap: 'wrap', gap: 4 }}>
        {items.map((i) => (
          <Pressable key={i.key} accessibilityRole="link" accessibilityState={{ selected: i.active }} onPress={i.onPress}
            {...({ 'aria-current': i.active ? 'page' : undefined } as object)}
            style={({ pressed }) => [styles.item, i.active ? styles.itemOn : pressed ? styles.itemHover : null]}>
            {i.icon ? i.icon(i.active ? tones.blue.text : colors.muted) : null}
            <Text style={[styles.itemText, { flexGrow: 1 }, i.active && { color: tones.blue.text, fontFamily: font.semibold }]}>{i.label}</Text>
            {i.count ? <CountBadge count={i.count} /> : null}
          </Pressable>
        ))}
      </View>
      {wide ? <View style={{ flex: 1 }} /> : null}
      {footer}
    </View>
  );
}

/**
 * Portal page frame: sidebar left, scrolling content right (padding 32). All pages share this one scroll area, so
 * without `page` (the current address) a PO opened from far down the list would also start far down. A new page starts at
 * the top; going back from a detail page (`isDetail`) to its list returns to the old position.
 */
export function PortalFrame({ sidebar, children, page = '', isDetail = () => false }: {
  sidebar: ReactNode; children: ReactNode; page?: string; isDetail?: (page: string) => boolean;
}) {
  const wide = useWindowDimensions().width >= PORTAL_WIDE_MIN;
  const scroll = useRef<ScrollViewInstance>(null);
  const offsets = useRef(new Map<string, number>());
  const last = useRef(page);
  useEffect(() => {
    if (last.current === page) return;
    const back = isDetail(last.current) && !isDetail(page);
    last.current = page;
    scroll.current?.scrollTo({ y: back ? (offsets.current.get(page) ?? 0) : 0, animated: false });
  }, [page, isDetail]);
  return (
    <View style={{ flex: 1, flexDirection: wide ? 'row' : 'column', backgroundColor: colors.bg }}>
      {sidebar}
      <ScrollView ref={scroll} role="main" scrollEventThrottle={100} onScroll={(e) => offsets.current.set(last.current, e.nativeEvent.contentOffset.y)}
        style={{ flex: 1 }} contentContainerStyle={{ padding: wide ? space.xxl : space.lg, gap: space.xl }}>
        {children}
      </ScrollView>
    </View>
  );
}

/**
 * Page header: big title (+ optional badges next to it), grey subtitle, buttons on the right
 * (C1 "Overview … [Export Excel] [+ Add POs]", C2 "PO2627/03437 [On track] [Date request – decide]").
 */
/** `subtitle`: plain text, or a row of text + links (e.g. C8 "vendor Vestal ↗"). */
export function PageHeader({ title, subtitle, actions, badges }: { title: string; subtitle?: ReactNode; actions?: ReactNode; badges?: ReactNode }) {
  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'flex-start', justifyContent: 'space-between', gap: space.lg }}>
      <View style={{ gap: 6, flexShrink: 1 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: space.md }}>
          <Text style={text.pageTitle}>{title}</Text>
          {badges}
        </View>
        {typeof subtitle === 'string' ? <Text style={[text.body, { color: colors.muted }]}>{subtitle}</Text>
          : subtitle ? <View style={{ flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 4 }}>{subtitle}</View> : null}
      </View>
      {actions ? <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.md }}>{actions}</View> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  bar: { backgroundColor: colors.white, borderColor: colors.line, padding: 20 },
  barWide: { width: SIDEBAR_WIDTH, borderRightWidth: 1 },
  barNarrow: { width: '100%', borderBottomWidth: 1 },
  item: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: space.sm, paddingHorizontal: 12, paddingVertical: 10, borderRadius: radius.md },
  itemOn: { backgroundColor: tones.blue.bg },
  itemHover: { backgroundColor: colors.bg },
  itemText: { fontSize: 14, fontFamily: font.regular, color: colors.ink },
});
