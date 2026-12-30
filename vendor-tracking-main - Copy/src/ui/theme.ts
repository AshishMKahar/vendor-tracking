/**
 * Design tokens (docs/design.md §1). Color MEANING must stay consistent:
 *   green  = done (stage completed, uploads, success)
 *   blue   = current stage, primary buttons, links, new job to accept
 *   grey   = not started / locked, on track, reminders, information
 *   amber  = at risk
 *   red    = late, "Needs your action" box, alert badges
 *   purple = dispatch date requests (pending / approved / rejected)
 * The old dark orange (#c2410c) is not used anymore.
 */
import { Health, Tone } from '@/data';

export type { Tone };

export const colors = {
  ink: '#111827',
  text: '#374151',
  // was #6B7280: only 4.39:1 on bg (login, overview) – now ≥ 4.5:1 on every light background (bug report #5)
  muted: '#5B6370',
  mutedDark: '#4B5563',
  line: '#D1D5DB',
  lineLight: '#E5E7EB',
  bg: '#F3F4F6',
  bgLight: '#F9FAFB',
  white: '#FFFFFF',
  blue: '#2563EB',
  green: '#15803D',
  red: '#B91C1C',
  amber: '#D97706',
  purple: '#7C3AED',
  yellowBg: '#FEFCE8', // highlights the company fields
  yellowLine: '#FACC15',
  disabled: '#E5E7EB',
} as const;

/** Per tone: text (on light bg), strong (stripes, solid tags, icons), bg (tags, badges), bgLight (tinted rows, boxes). */
export const tones: Record<Tone, { text: string; strong: string; bg: string; bgLight: string }> = {
  green: { text: '#15803D', strong: '#15803D', bg: '#DCFCE7', bgLight: '#F0FDF4' },
  blue: { text: '#1D4ED8', strong: '#2563EB', bg: '#DBEAFE', bgLight: '#EFF6FF' },
  grey: { text: '#4B5563', strong: '#6B7280', bg: '#F3F4F6', bgLight: '#F9FAFB' },
  amber: { text: '#B45309', strong: '#D97706', bg: '#FEF3C7', bgLight: '#FFFBEB' },
  red: { text: '#B91C1C', strong: '#B91C1C', bg: '#FEE2E2', bgLight: '#FEF2F2' },
  purple: { text: '#6D28D9', strong: '#7C3AED', bg: '#EDE9FE', bgLight: '#F5F3FF' },
};

/** Status of a PO → color + label (badges in tables, tags). One mapping for the whole app. */
export const healthStyle: Record<Health, { tone: Tone; label: string }> = {
  late: { tone: 'red', label: 'Late' },
  at_risk: { tone: 'amber', label: 'At risk' },
  new: { tone: 'blue', label: 'Not accepted' }, // vendor hasn't accepted yet (renamed 23 Dec – "NEW" is the unreviewed pill)
  on_track: { tone: 'grey', label: 'On track' },
  done: { tone: 'green', label: 'Completed' },
};

/** Inter font families (loaded in src/app/_layout.tsx). On Android a weight needs its own family. */
export const font = {
  regular: 'Inter_400Regular',
  medium: 'Inter_500Medium',
  semibold: 'Inter_600SemiBold',
  bold: 'Inter_700Bold',
} as const;

export const space = { xs: 4, sm: 8, md: 12, lg: 16, xl: 24, xxl: 32 } as const;
export const radius = { tag: 6, md: 8, input: 10, card: 12, pill: 999 } as const;

/** Text styles: 26 bold portal title, 22 bold phone title, 15–16 semibold card titles, 13–14 body, 11–12 meta, 10–11 tags. */
export const text = {
  pageTitle: { fontFamily: font.bold, fontSize: 26, color: colors.ink },
  screenTitle: { fontFamily: font.bold, fontSize: 22, color: colors.ink },
  cardTitle: { fontFamily: font.semibold, fontSize: 16, color: colors.ink },
  title: { fontFamily: font.semibold, fontSize: 15, color: colors.ink },
  body: { fontFamily: font.regular, fontSize: 14, color: colors.ink },
  bodySmall: { fontFamily: font.regular, fontSize: 13, color: colors.text },
  meta: { fontFamily: font.regular, fontSize: 12, color: colors.muted },
  label: { fontFamily: font.medium, fontSize: 13, color: colors.muted },
  section: { fontFamily: font.semibold, fontSize: 12, color: colors.muted, letterSpacing: 0.5 },
  tag: { fontFamily: font.bold, fontSize: 11, letterSpacing: 0.3 },
  link: { fontFamily: font.semibold, fontSize: 14, color: colors.blue },
} as const;
