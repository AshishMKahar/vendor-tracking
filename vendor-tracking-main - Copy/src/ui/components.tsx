/**
 * UI kit (docs/design.md §1) – mirrors the components of the Figma wireframe kit.
 * No data logic in here: components get plain values and callbacks.
 */
import { ReactNode, useState } from 'react';
import {
  ActivityIndicator, KeyboardAvoidingView, Modal, Platform, Pressable, RefreshControl, ScrollView, StyleProp, StyleSheet, Text, TextInput, TextInputProps, TextStyle,
  View, ViewStyle,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { router } from 'expo-router';
import { colors, font, radius, space, text, Tone, tones } from './theme';
import { MODAL_ANIMATION } from './modalAnimation';

// =====================================================================================
// Layout
// =====================================================================================
/** Phone screen body: grey page background, centered column (max 520 wide on web), optional sticky footer, pull to refresh. */
export function Screen({ children, scroll = true, maxWidth = 520, footer, background = colors.bg, refreshing, onRefresh }: {
  children: ReactNode; scroll?: boolean; maxWidth?: number; footer?: ReactNode; background?: string;
  refreshing?: boolean; onRefresh?: () => void;
}) {
  const inner = <View style={[styles.screenInner, { maxWidth }]}>{children}</View>;
  return (
    <SafeAreaView role="main" style={[styles.screen, { backgroundColor: background }]} edges={['bottom', 'left', 'right']}>
      <KeyboardAvoidingView style={{ flex: 1 }} behavior="padding" enabled={Platform.OS !== 'web'}>
      {scroll ? (
        <ScrollView contentContainerStyle={styles.scrollContent} keyboardShouldPersistTaps="handled"
          refreshControl={onRefresh ? <RefreshControl refreshing={!!refreshing} onRefresh={onRefresh} /> : undefined}>
          {inner}
        </ScrollView>
      ) : (
        <View style={[styles.scrollContent, { flex: 1 }]}>{inner}</View>
      )}
      {footer ? <View style={styles.footer}><View style={[styles.screenInner, { maxWidth }]}>{footer}</View></View> : null}
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

/** White app bar with optional back button (‹) and title. */
export function AppBar({ title, back = true, right, onBack }: { title: string; back?: boolean; right?: ReactNode; onBack?: () => void }) {
  return (
    <SafeAreaView role="banner" edges={['top']} style={styles.appBarWrap}>
      <View style={styles.appBar}>
        {back ? (
          <Pressable accessibilityRole="button" accessibilityLabel="Back" hitSlop={12} style={styles.backBtn}
            onPress={onBack ?? (() => (router.canGoBack() ? router.back() : router.replace('/')))}>
            <Text style={styles.backIcon}>‹</Text>
          </Pressable>
        ) : null}
        <Text style={[text.screenTitle, { flex: 1 }]} numberOfLines={1}>{title}</Text>
        {right}
      </View>
    </SafeAreaView>
  );
}

/** White card, 1 px grey border, radius 12. `tone` draws a 2 px colored border (e.g. blue = current stage). */
export function Card({ children, style, tone, padded = true }: {
  children: ReactNode; style?: StyleProp<ViewStyle>; tone?: Tone; padded?: boolean;
}) {
  return (
    <View style={[styles.card, !padded && { padding: 0 }, tone && { borderColor: tones[tone].strong, borderWidth: 2 }, style]}>
      {children}
    </View>
  );
}

export function Row({ children, style, gap = space.sm }: { children: ReactNode; style?: StyleProp<ViewStyle>; gap?: number }) {
  return <View style={[{ flexDirection: 'row', alignItems: 'center', gap }, style]}>{children}</View>;
}

export function Spacer({ size = space.sm }: { size?: number }) {
  return <View style={{ height: size, width: size }} />;
}

export function Divider({ style }: { style?: StyleProp<ViewStyle> }) {
  return <View style={[{ height: 1, backgroundColor: colors.lineLight }, style]} />;
}

/** "Started (SOP)   🔒 07 Dec 2026" */
export function KeyValue({ label, value, locked, valueStyle }: { label: string; value: string; locked?: boolean; valueStyle?: StyleProp<TextStyle> }) {
  return (
    <Row style={{ justifyContent: 'space-between' }}>
      <Text style={[text.body, { color: colors.muted }]}>{label}</Text>
      <Row gap={6}>
        {locked ? <LockIcon /> : null}
        <Text style={[text.title, valueStyle]}>{value}</Text>
      </Row>
    </Row>
  );
}

/** Uppercase grey section title, e.g. "NEEDS YOUR ACTION · 3". */
export function SectionTitle({ children, style }: { children: ReactNode; style?: StyleProp<TextStyle> }) {
  return <Text style={[text.section, { textTransform: 'uppercase', marginTop: space.sm }, style]}>{children}</Text>;
}

// =====================================================================================
// Controls
// =====================================================================================
export type ButtonVariant = 'primary' | 'secondary' | 'success' | 'danger';
const buttonColors: Record<ButtonVariant | 'disabled', { bg: string; fg: string; border: string }> = {
  primary: { bg: colors.blue, fg: colors.white, border: colors.blue },
  secondary: { bg: colors.white, fg: colors.ink, border: colors.line },
  success: { bg: colors.green, fg: colors.white, border: colors.green },
  danger: { bg: colors.red, fg: colors.white, border: colors.red },
  disabled: { bg: colors.disabled, fg: colors.muted, border: colors.disabled },
};

/** Button: primary blue / secondary white / success green / danger red; grey when disabled. size "sm" for tables and portal toolbars. */
export function Button({ label, onPress, variant = 'primary', disabled, loading, size = 'md', style, accessibilityLabel }: {
  label: string; onPress?: () => void; variant?: ButtonVariant; disabled?: boolean; loading?: boolean;
  size?: 'sm' | 'md'; style?: StyleProp<ViewStyle>; accessibilityLabel?: string;
}) {
  const off = disabled || loading;
  const c = buttonColors[disabled ? 'disabled' : variant];
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={accessibilityLabel ?? label} accessibilityState={{ disabled: !!off }}
      disabled={off} onPress={onPress}
      style={({ pressed }) => [
        styles.button, size === 'sm' && styles.buttonSm,
        { backgroundColor: c.bg, borderColor: c.border }, pressed && !off && { opacity: 0.85 }, style,
      ]}>
      {loading ? <ActivityIndicator color={c.fg} /> : (
        <Text style={[styles.buttonText, size === 'sm' && { fontSize: 14 }, { color: c.fg }]}>{label}</Text>
      )}
    </Pressable>
  );
}

/** Blue text link, e.g. "All 13 stages ›" or "Change ›". */
export function LinkText({ label, onPress, style, tone = 'blue' }: { label: string; onPress?: () => void; style?: StyleProp<TextStyle>; tone?: Tone }) {
  return (
    <Pressable accessibilityRole="link" onPress={onPress} hitSlop={8}>
      <Text style={[text.link, { color: tones[tone].strong }, style]}>{label}</Text>
    </Pressable>
  );
}

export function TextField({ label, helper, error, ...props }: TextInputProps & { label: string; helper?: string; error?: string | null }) {
  return (
    <View style={{ gap: 6 }}>
      <Text style={text.label}>{label}</Text>
      <TextInput placeholderTextColor={colors.muted} accessibilityLabel={label} maxLength={props.multiline ? 2000 : 200} {...props}
        style={[styles.input, props.multiline && { minHeight: 84, textAlignVertical: 'top' }, error ? { borderColor: colors.red } : null, props.style]} />
      {error ? <Text style={[text.meta, { color: colors.red }]}>{error}</Text> : helper ? <Text style={text.meta}>{helper}</Text> : null}
    </View>
  );
}

export interface SelectOption<T extends string> { value: T; label: string }

/** Select with a simple list dialog (works on phone and web without extra packages). */
export function Select<T extends string>({ label, value, options, onChange, placeholder = 'Choose …', error }: {
  label: string; value: T | undefined; options: readonly SelectOption<T>[]; onChange: (v: T) => void; placeholder?: string;
  /** red border + red text below (e.g. "Required") */
  error?: string | null;
}) {
  const [open, setOpen] = useState(false);
  const current = options.find((o) => o.value === value);
  return (
    <View style={{ gap: 6 }}>
      <Text style={text.label}>{label}</Text>
      <Pressable accessibilityRole="button" accessibilityLabel={label} onPress={() => setOpen(true)}
        style={[styles.input, styles.selectBox, error ? { borderColor: colors.red } : null]}>
        <Text style={[text.body, { fontSize: 16, color: current ? colors.ink : colors.muted, flex: 1 }]}>{current?.label ?? placeholder}</Text>
        <Text style={{ color: colors.muted, fontSize: 16 }}>▾</Text>
      </Pressable>
      {error ? <Text style={[text.meta, { color: colors.red }]}>{error}</Text> : null}
      <Modal visible={open} transparent animationType={MODAL_ANIMATION} onRequestClose={() => setOpen(false)} aria-label={label}>
        <Pressable style={styles.modalBackdrop} onPress={() => setOpen(false)}>
          <View style={styles.modalSheet}>
            <Text style={[text.cardTitle, { marginBottom: space.sm }]}>{label}</Text>
            {options.map((o) => (
              <Pressable key={o.value} accessibilityRole="button" onPress={() => { onChange(o.value); setOpen(false); }}
                style={({ pressed }) => [styles.option, o.value === value && { backgroundColor: tones.blue.bgLight }, pressed && { opacity: 0.7 }]}>
                <Text style={[text.body, { fontSize: 16 }, o.value === value && { color: tones.blue.text, fontFamily: font.semibold }]}>{o.label}</Text>
              </Pressable>
            ))}
          </View>
        </Pressable>
      </Modal>
    </View>
  );
}

// =====================================================================================
// Status markers
// =====================================================================================
/** Small uppercase pill: solid (white on strong color – V2 attention rows) or soft (colored on light – tables, alerts). */
export function Tag({ label, tone, variant = 'soft', style }: { label: string; tone: Tone; variant?: 'solid' | 'soft'; style?: StyleProp<ViewStyle> }) {
  const t = tones[tone];
  const solid = variant === 'solid';
  // amber: white on the strong amber is only 3.2:1, so the solid tag uses the darker amber text color (5.0:1, bug report #5)
  const solidBg = tone === 'amber' ? t.text : t.strong;
  return (
    <View style={[styles.tag, { backgroundColor: solid ? solidBg : t.bg }, style]}>
      <Text style={[text.tag, { color: solid ? colors.white : t.text, textTransform: 'uppercase' }]}>{label}</Text>
    </View>
  );
}

/** Status pill in normal case (tables): "On track", "Late", "Date request". */
export function Badge({ label, tone, style }: { label: string; tone: Tone; style?: StyleProp<ViewStyle> }) {
  const t = tones[tone];
  return (
    <View style={[styles.badge, { backgroundColor: t.bg }, style]}>
      <Text style={[styles.badgeText, { color: t.text }]}>{label}</Text>
    </View>
  );
}

/** Red circle with a number (sidebar "Overview 3", tab "Alerts 3"). Grey variant for neutral counts ("All 4"). Hidden at 0 unless showZero. */
export function CountBadge({ count, tone = 'red', showZero = false }: { count: number; tone?: 'red' | 'grey'; showZero?: boolean }) {
  if (count <= 0 && !showZero) return null;
  const red = tone === 'red';
  return (
    <View style={[styles.count, { backgroundColor: red ? colors.red : colors.lineLight }]} accessibilityLabel={`${count}`}>
      <Text style={[styles.countText, { color: red ? colors.white : colors.mutedDark }]}>{count}</Text>
    </View>
  );
}

// =====================================================================================
// Feedback
// =====================================================================================
/** Tinted info box in a tone (blue info, green success, amber hint, purple date request, grey note, red error). */
export function InfoBox({ children, tone = 'blue', icon, style, testID }: {
  children: ReactNode; tone?: Tone; icon?: ReactNode; style?: StyleProp<ViewStyle>; testID?: string;
}) {
  const t = tones[tone];
  return (
    <View style={[styles.info, { backgroundColor: t.bgLight, borderColor: t.bg }, style]} testID={testID}>
      {icon}
      <Text style={[text.bodySmall, { color: t.text, fontFamily: font.medium, flex: 1 }]}>{children}</Text>
    </View>
  );
}

/** Error message from `messageFor(error)`; renders nothing without a message. */
export function ErrorText({ message }: { message?: string | null }) {
  if (!message) return null;
  return <InfoBox tone="red">{message}</InfoBox>;
}

export function Loading({ label }: { label?: string }) {
  return (
    <View style={{ padding: 40, alignItems: 'center', gap: space.sm }}>
      <ActivityIndicator color={colors.blue} />
      {label ? <Text style={text.meta}>{label}</Text> : null}
    </View>
  );
}

export function EmptyState({ title, text: body, action }: { title: string; text?: string; action?: ReactNode }) {
  return (
    <View style={{ padding: space.xl, alignItems: 'center', gap: space.sm }}>
      <Text style={[text.cardTitle, { textAlign: 'center' }]}>{title}</Text>
      {body ? <Text style={[text.bodySmall, { textAlign: 'center', color: colors.muted }]}>{body}</Text> : null}
      {action}
    </View>
  );
}

// =====================================================================================
// Icons (drawn with views – no icon font needed)
// =====================================================================================
export function CheckIcon({ size = 22, color = colors.green }: { size?: number; color?: string }) {
  return (
    <View style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: color, alignItems: 'center', justifyContent: 'center' }}>
      <Text style={{ color: colors.white, fontSize: size * 0.6, fontFamily: font.bold, lineHeight: size * 0.8 }}>✓</Text>
    </View>
  );
}

export function LockIcon({ color = colors.muted }: { color?: string }) {
  return (
    <View style={{ width: 12, height: 14, alignItems: 'center' }} accessibilityRole="image" accessibilityLabel="locked">
      <View style={{ width: 8, height: 6, borderWidth: 1.5, borderColor: color, borderBottomWidth: 0, borderTopLeftRadius: 4, borderTopRightRadius: 4 }} />
      <View style={{ width: 12, height: 8, backgroundColor: color, borderRadius: 2 }} />
    </View>
  );
}

export function Chevron({ color = colors.muted, size = 20 }: { color?: string; size?: number }) {
  return <Text style={{ color, fontSize: size, lineHeight: size + 2, fontFamily: font.regular }}>›</Text>;
}

export function Dot({ tone, size = 8 }: { tone: Tone; size?: number }) {
  return <View style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: tones[tone].strong }} />;
}

/** Grey placeholder for a photo/video thumbnail. */
export function Thumb({ size = 56, label }: { size?: number; label?: string }) {
  return (
    <View style={{ width: size, height: size, borderRadius: radius.md, backgroundColor: colors.line, alignItems: 'center', justifyContent: 'center' }}>
      {label ? <Text style={[text.meta, { color: colors.mutedDark }]}>{label}</Text> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  scrollContent: { padding: space.lg, alignItems: 'center' },
  screenInner: { width: '100%', gap: space.md },
  footer: { padding: space.lg, paddingTop: space.sm, backgroundColor: colors.bg, alignItems: 'center' },
  appBarWrap: { backgroundColor: colors.white, borderBottomWidth: 1, borderBottomColor: colors.line },
  appBar: { flexDirection: 'row', alignItems: 'center', gap: space.md, paddingHorizontal: space.lg, paddingVertical: space.md, minHeight: 56 },
  backBtn: { paddingRight: 2 },
  backIcon: { fontSize: 32, lineHeight: 32, color: colors.ink, marginTop: -4 },
  card: { backgroundColor: colors.white, borderRadius: radius.card, borderWidth: 1, borderColor: colors.line, padding: space.lg, gap: space.sm },
  button: { minHeight: 48, borderRadius: radius.input, borderWidth: 1, alignItems: 'center', justifyContent: 'center', paddingHorizontal: space.lg },
  buttonSm: { minHeight: 40, paddingHorizontal: space.md, borderRadius: radius.md },
  buttonText: { fontSize: 16, fontFamily: font.semibold },
  input: {
    backgroundColor: colors.white, borderWidth: 1, borderColor: colors.line, borderRadius: radius.input,
    paddingHorizontal: 14, paddingVertical: 12, fontSize: 16, color: colors.ink, fontFamily: font.regular,
  },
  selectBox: { flexDirection: 'row', alignItems: 'center' },
  modalBackdrop: { flex: 1, backgroundColor: 'rgba(17,24,39,0.4)', justifyContent: 'center', padding: space.xl },
  modalSheet: { backgroundColor: colors.white, borderRadius: radius.card, padding: space.lg, gap: 2, maxWidth: 420, width: '100%', alignSelf: 'center' },
  option: { paddingVertical: 12, paddingHorizontal: space.md, borderRadius: radius.md },
  tag: { borderRadius: radius.tag, paddingHorizontal: 8, paddingVertical: 3, alignSelf: 'flex-start' },
  badge: { borderRadius: radius.tag, paddingHorizontal: 8, paddingVertical: 3, alignSelf: 'flex-start' },
  badgeText: { fontSize: 12, fontFamily: font.semibold },
  count: { minWidth: 20, height: 20, borderRadius: 10, paddingHorizontal: 6, alignItems: 'center', justifyContent: 'center' },
  countText: { fontSize: 12, fontFamily: font.bold },
  info: { borderRadius: radius.md, borderWidth: 1, paddingHorizontal: 14, paddingVertical: 10, flexDirection: 'row', gap: space.sm, alignItems: 'flex-start' },
});
