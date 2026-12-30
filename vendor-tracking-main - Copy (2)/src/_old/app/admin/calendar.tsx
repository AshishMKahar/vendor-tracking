import { Text, View } from 'react-native';
import { InfoBox } from '@/ui/components';
import { text } from '@/ui/theme';

/** C3 Calendar (timeline) – placeholder for the next iteration. */
export default function AdminCalendar() {
  return (
    <View style={{ gap: 12 }}>
      <Text style={text.h1}>Calendar</Text>
      <InfoBox tone="grey">Timeline of all jobs with stage bars, expected finish and dispatch targets (Figma C3). Planned as a web-only component (Calendar.web.tsx) using a timeline library.</InfoBox>
    </View>
  );
}
