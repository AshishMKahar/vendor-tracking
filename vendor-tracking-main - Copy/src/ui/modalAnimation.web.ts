/**
 * Web: no fade. react-native-web removes a fading Modal's full-screen layer only when the browser fires
 * "animationend"; when that does not arrive (e.g. closed while still fading in) the invisible layer stays on top and
 * covers the page ("+ Add POs" could not be clicked after opening and closing dialogs – bug report, possible #2).
 */
export const MODAL_ANIMATION = 'none' as const;
