/**
 * Pictures for the demo data (addresses "mock://proof/<stage>/<id>.jpg"): a simple drawing that fits to the stage, made
 * of plain views. Clearly labelled "Demo", so nobody takes it for a real photo. Real photos are never drawn here.
 */
import { Text, View } from 'react-native';
import { STAGE_COUNT, STAGE_NAMES } from '@/data';
import { colors, font } from './theme';

/** Position and size in percent of the picture; r = corner radius (999 = round). */
interface Shape { x: number; y: number; w: number; h: number; c: string; r?: number; rot?: number }

const STEEL = '#94A3B8';
const LIGHT = '#CBD5E1';
const DARK = '#475569';
const HOLE = '#1E293B';

const PICTURES: { bg: string; shapes: Shape[] }[] = [
  { bg: '#64748B', shapes: [ // RM: bars on a rack
    { x: 12, y: 24, w: 76, h: 11, c: LIGHT, r: 3 }, { x: 12, y: 41, w: 76, h: 11, c: STEEL, r: 3 }, { x: 12, y: 58, w: 76, h: 11, c: LIGHT, r: 3 },
    { x: 22, y: 18, w: 5, h: 62, c: DARK }, { x: 73, y: 18, w: 5, h: 62, c: DARK }] },
  { bg: '#57728C', shapes: [ // Pre Machining: block with a first cut
    { x: 20, y: 38, w: 60, h: 34, c: LIGHT, r: 3 }, { x: 20, y: 38, w: 26, h: 12, c: '#57728C' }, { x: 48, y: 16, w: 8, h: 22, c: DARK, r: 2 }, { x: 14, y: 72, w: 72, h: 8, c: DARK, r: 2 }] },
  { bg: '#7C2D12', shapes: [ // Heat Treatment: glowing part in the furnace
    { x: 10, y: 14, w: 80, h: 72, c: '#451A03', r: 6 }, { x: 18, y: 22, w: 64, h: 56, c: '#C2410C', r: 6 }, { x: 28, y: 38, w: 44, h: 28, c: '#FDBA74', r: 4 }] },
  { bg: '#334155', shapes: [ // Laser Cutting: sheet, beam, bright spot
    { x: 8, y: 58, w: 84, h: 16, c: STEEL, r: 2 }, { x: 40, y: 8, w: 20, h: 18, c: LIGHT, r: 3 }, { x: 49, y: 26, w: 2, h: 34, c: '#F87171' }, { x: 45, y: 54, w: 10, h: 12, c: '#FDE68A', r: 999 }] },
  { bg: '#4B6584', shapes: [ // Bending: angle
    { x: 24, y: 20, w: 12, h: 58, c: LIGHT, r: 2 }, { x: 24, y: 66, w: 54, h: 12, c: STEEL, r: 2 }, { x: 52, y: 26, w: 12, h: 34, c: DARK, r: 2, rot: 45 }] },
  { bg: '#5B6B7F', shapes: [ // Fitting: parts put together
    { x: 14, y: 34, w: 38, h: 36, c: LIGHT, r: 3 }, { x: 48, y: 44, w: 38, h: 16, c: STEEL, r: 2 }, { x: 24, y: 44, w: 7, h: 9, c: HOLE, r: 999 }, { x: 38, y: 44, w: 7, h: 9, c: HOLE, r: 999 }] },
  { bg: '#3F5E78', shapes: [ // Milling/Boring: plate with bores
    { x: 14, y: 28, w: 72, h: 46, c: LIGHT, r: 4 }, { x: 24, y: 40, w: 16, h: 21, c: HOLE, r: 999 }, { x: 46, y: 44, w: 10, h: 13, c: HOLE, r: 999 }, { x: 64, y: 40, w: 14, h: 19, c: HOLE, r: 999 }] },
  { bg: '#475569', shapes: [ // Turning: stepped shaft in the chuck
    { x: 6, y: 24, w: 16, h: 52, c: HOLE, r: 3 }, { x: 22, y: 36, w: 26, h: 28, c: LIGHT }, { x: 48, y: 41, w: 24, h: 18, c: STEEL }, { x: 72, y: 45, w: 16, h: 10, c: LIGHT }, { x: 58, y: 60, w: 8, h: 26, c: '#EAB308', r: 2 }] },
  { bg: '#52525B', shapes: [ // SG/CG: grinding wheel on a part
    { x: 34, y: 8, w: 34, h: 46, c: '#A8A29E', r: 999 }, { x: 46, y: 24, w: 10, h: 14, c: HOLE, r: 999 }, { x: 14, y: 56, w: 72, h: 14, c: LIGHT, r: 2 }, { x: 66, y: 48, w: 14, h: 4, c: '#FDE68A', rot: -20 }] },
  { bg: '#1E3A5F', shapes: [ // EDM: wire through a block
    { x: 22, y: 34, w: 56, h: 38, c: STEEL, r: 3 }, { x: 49, y: 8, w: 2, h: 84, c: '#93C5FD' }, { x: 48, y: 34, w: 4, h: 20, c: '#1E3A5F' }, { x: 45, y: 50, w: 10, h: 12, c: '#BFDBFE', r: 999 }] },
  { bg: '#64748B', shapes: [ // Surface Finish: shiny plate
    { x: 14, y: 26, w: 72, h: 48, c: '#E2E8F0', r: 5 }, { x: 26, y: 24, w: 7, h: 52, c: '#F8FAFC', rot: 18 }, { x: 42, y: 24, w: 4, h: 52, c: '#F8FAFC', rot: 18 }] },
  { bg: '#3F6B5C', shapes: [ // Inspection: part between caliper jaws
    { x: 32, y: 44, w: 30, h: 30, c: LIGHT, r: 3 }, { x: 14, y: 22, w: 72, h: 10, c: HOLE, r: 2 }, { x: 24, y: 32, w: 8, h: 44, c: HOLE, r: 2 }, { x: 62, y: 32, w: 8, h: 44, c: HOLE, r: 2 }, { x: 58, y: 18, w: 20, h: 18, c: '#D1FAE5', r: 3 }] },
  { bg: '#57534E', shapes: [ // Dispatch: wooden box on a pallet
    { x: 20, y: 24, w: 60, h: 48, c: '#D6A666', r: 2 }, { x: 20, y: 38, w: 60, h: 3, c: '#A16207' }, { x: 20, y: 55, w: 60, h: 3, c: '#A16207' }, { x: 14, y: 74, w: 72, h: 7, c: '#92400E' }, { x: 42, y: 42, w: 16, h: 11, c: '#FEF3C7' }] },
];

/** "mock://proof/5/12.jpg" → 5 (Bending). undefined = not a demo picture with a stage. */
export function demoPhotoStage(url?: string): number | undefined {
  const m = /^mock:\/\/proof\/(\d+)\//.exec(url ?? '');
  const position = m ? Number(m[1]) : 0;
  return position >= 1 && position <= STAGE_COUNT ? position : undefined;
}

export function DemoPhoto({ stage, video, large }: { stage: number; video?: boolean; /** preview dialog: bigger label */ large?: boolean }) {
  const picture = PICTURES[stage - 1];
  return (
    <View accessibilityRole="image" accessibilityLabel={`Demo ${video ? 'video' : 'photo'} · ${STAGE_NAMES[stage - 1]}`}
      style={{ width: '100%', height: '100%', backgroundColor: picture.bg, overflow: 'hidden' }}>
      {picture.shapes.map((s, i) => (
        <View key={i} style={{
          position: 'absolute', left: `${s.x}%`, top: `${s.y}%`, width: `${s.w}%`, height: `${s.h}%`, backgroundColor: s.c,
          borderRadius: s.r ?? 0, transform: s.rot ? [{ rotate: `${s.rot}deg` }] : undefined,
        }} />
      ))}
      {video ? (
        <View style={{ position: 'absolute', left: 0, right: 0, top: 0, bottom: 0, alignItems: 'center', justifyContent: 'center' }}>
          <View style={{ width: large ? 72 : 22, height: large ? 72 : 22, borderRadius: 999, backgroundColor: 'rgba(17,24,39,0.7)', alignItems: 'center', justifyContent: 'center' }}>
            <Text style={{ color: colors.white, fontSize: large ? 30 : 10 }}>▶</Text>
          </View>
        </View>
      ) : null}
      {large ? (
        <View style={{ position: 'absolute', left: 12, bottom: 12, backgroundColor: 'rgba(17,24,39,0.75)', borderRadius: 6, paddingHorizontal: 8, paddingVertical: 4 }}>
          <Text style={{ color: colors.white, fontFamily: font.medium, fontSize: 12 }}>Demo picture – real photos come from the vendor’s camera</Text>
        </View>
      ) : null}
    </View>
  );
}
