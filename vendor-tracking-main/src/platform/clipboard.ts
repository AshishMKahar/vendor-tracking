/**
 * Copy text – native version. The admin portal (where vendor logins are created) is web only, so the phone has no
 * clipboard package; the credentials stay selectable text there. The web version (clipboard.web.ts) copies.
 */
export async function copyText(value: string): Promise<boolean> {
  void value;
  return false;
}
