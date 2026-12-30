/**
 * Demo start on the login page: choose a scenario, open the portal or the vendor app with one click, download the Excel
 * files. Rendered only in demo mode (EXPO_PUBLIC_DEMO_MODE), never in the real app.
 */
import { router, Href } from 'expo-router';
import { useState } from 'react';
import { Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { Role, ScenarioId } from '@/data';
import { useDemo } from '@/hooks';
import { Button, LinkText, Tag } from '@/ui/components';
import { colors, font, radius, space, text, tones } from '@/ui/theme';

export function DemoStart({ wide }: { wide: boolean }) {
  const demo = useDemo();
  const [selected, setSelected] = useState<ScenarioId>(demo.status.scenario);
  const [busy, setBusy] = useState<Role | null>(null);
  const scenario = demo.scenarios.find((s) => s.id === selected)!;

  const start = async (role: Role) => {
    setBusy(role);
    try { await demo.start(selected, role); } finally { setBusy(null); }
  };
  const sideBySide = () => { demo.load(selected); router.push('/demo' as Href); };

  return (
    <View style={styles.box} testID="demo-start">
      <View style={{ gap: 4 }}>
        <Tag label="Demo mode" tone="purple" variant="solid" />
        <Text style={text.screenTitle}>Choose a demo scenario</Text>
        <Text style={text.bodySmall}>Invented data. Every start loads the scenario fresh, with dates that fit to today.</Text>
      </View>

      <View style={{ gap: space.sm }} accessibilityRole="radiogroup">
        {demo.scenarios.map((s) => {
          const on = s.id === selected;
          return (
            <Pressable key={s.id} accessibilityRole="radio" accessibilityLabel={s.title} accessibilityState={{ checked: on }}
              onPress={() => setSelected(s.id)} style={({ pressed }) => [styles.scenario, on && styles.scenarioOn, pressed && { opacity: 0.8 }]}>
              <View style={[styles.radio, on && { borderColor: colors.blue }]}>{on ? <View style={styles.radioDot} /> : null}</View>
              <View style={{ flex: 1, gap: 2 }}>
                <Text style={text.title}>{s.title}</Text>
                <Text style={text.bodySmall}>{s.story}</Text>
              </View>
            </Pressable>
          );
        })}
      </View>

      <View style={{ gap: 4 }}>
        <Text style={text.section}>WHAT TO SHOW</Text>
        {scenario.steps.map((step, i) => <Text key={step} style={text.bodySmall}>{i + 1}. {step}</Text>)}
      </View>

      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }}>
        <Button label="Open portal" style={styles.go} loading={busy === 'admin'} onPress={() => { void start('admin'); }} />
        <Button label="Open vendor app" variant="secondary" style={styles.go} loading={busy === 'vendor'} onPress={() => { void start('vendor'); }} />
      </View>
      {wide ? <LinkText label="Show portal and phone side by side →" onPress={sideBySide} /> : null}

      {Platform.OS === 'web' ? (
        <View style={{ gap: space.sm }}>
          <Text style={text.section}>EXCEL FILES FOR THE IMPORT</Text>
          {demo.files.map((f) => (
            <View key={f.file} style={{ flexDirection: 'row', alignItems: 'center', gap: space.md }}>
              <View style={{ flex: 1 }}>
                <Text style={[text.body, { fontFamily: font.medium }]}>{f.title}</Text>
                <Text style={text.meta}>{f.shows}</Text>
              </View>
              <LinkText label="Download" onPress={() => { void demo.download(f); }} />
            </View>
          ))}
          <Text style={text.meta}>The import dialog can also load these files directly, without a download.</Text>
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  box: { backgroundColor: colors.white, borderRadius: radius.card, borderWidth: 1, borderColor: tones.purple.bg, padding: space.xl, gap: space.lg },
  scenario: { flexDirection: 'row', gap: space.md, alignItems: 'center', borderWidth: 1, borderColor: colors.line, borderRadius: radius.input, padding: space.md },
  scenarioOn: { borderColor: colors.blue, backgroundColor: tones.blue.bgLight },
  radio: { width: 18, height: 18, borderRadius: 9, borderWidth: 2, borderColor: colors.line, alignItems: 'center', justifyContent: 'center' },
  radioDot: { width: 8, height: 8, borderRadius: 4, backgroundColor: colors.blue },
  go: { flexGrow: 1, minWidth: 160 },
});
