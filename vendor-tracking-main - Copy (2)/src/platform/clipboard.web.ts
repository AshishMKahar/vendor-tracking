/** Copy text – web version (browser clipboard). false when the browser refuses (e.g. page not focused). */
export async function copyText(value: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(value);
    return true;
  } catch {
    return false;
  }
}
