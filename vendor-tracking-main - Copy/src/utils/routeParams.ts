/**
 * SO numbers contain a slash ("SO2526/01543"), which would break a URL path segment.
 * Links encode it (encodeURIComponent); the route decodes it again. Depending on the platform the
 * router may encode once more, so decode until the value stops changing (max 3 times). A broken
 * value (e.g. a lone "%") is returned as it is instead of crashing.
 */
export function decodeParam(value: string | string[] | undefined): string | undefined {
  if (value === undefined) return undefined;
  let v = Array.isArray(value) ? value.join('/') : value;
  for (let i = 0; i < 3; i++) {
    try {
      const next = decodeURIComponent(v);
      if (next === v) break;
      v = next;
    } catch {
      break;
    }
  }
  return v;
}
