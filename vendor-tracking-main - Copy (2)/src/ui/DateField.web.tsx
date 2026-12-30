import { createElement, useState } from 'react';
import { Text, View } from 'react-native';
import { formatDate } from '@/utils/dates';
import { colors, font, radius, text } from './theme';

/** Web version: uses the browser's native date picker (same props as DateField.tsx). */
export function DateField({ label, value, onChange, min, max, helper, error, compact }: {
  label: string; value: string; onChange: (v: string) => void; min?: string; max?: string; helper?: string;
  /** red border + red text instead of the helper (e.g. "Required") */
  error?: string | null;
  /** small, without the visible label (table cells); the label stays for screen readers */
  compact?: boolean;
}) {
  // What is in the box. It can differ from `value`: a date outside min / max stays visible, but is reported as empty.
  const [entry, setEntry] = useState({ text: value, sent: value });
  const [left, setLeft] = useState(false);
  if (value !== entry.sent) setEntry({ text: value, sent: value }); // changed from outside
  const tooEarly = !!entry.text && !!min && entry.text < min;
  const tooLate = !!entry.text && !!max && entry.text > max;
  // while the year is being typed it reads 0002, 0020 …: no message until the field is left
  const rangeError = (tooEarly || tooLate) && (left || entry.text >= '1000')
    ? (tooEarly ? `Choose ${formatDate(min)} or later` : `Choose ${formatDate(max)} or earlier`)
    : null;
  const shownError = rangeError ?? error;
  const change = (typed: string) => {
    const sent = (min && typed < min) || (max && typed > max) ? '' : typed;
    setEntry({ text: typed, sent });
    onChange(sent);
  };
  return (
    <View style={{ gap: compact ? 2 : 6 }}>
      {compact ? null : <Text style={text.label}>{label}</Text>}
      {createElement('input', {
        type: 'date',
        value: entry.text,
        min,
        max,
        'aria-label': label,
        onChange: (e: { target: { value: string } }) => change(e.target.value),
        onBlur: () => setLeft(true),
        onFocus: () => setLeft(false),
        style: {
          fontSize: compact ? 14 : 17, padding: compact ? '5px 8px' : '12px 14px', borderRadius: radius.input, border: `1px solid ${shownError ? colors.red : colors.line}`,
          color: colors.ink, backgroundColor: colors.white, fontFamily: font.regular,
        },
      })}
      {shownError ? <Text style={[text.meta, { color: colors.red }]}>{shownError}</Text> : helper ? <Text style={text.meta}>{helper}</Text> : null}
    </View>
  );
}
