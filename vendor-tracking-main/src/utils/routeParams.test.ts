import { decodeParam } from './routeParams';

describe('decodeParam (SO numbers in URLs)', () => {
  it('decodes once- and twice-encoded values', () => {
    expect(decodeParam('SO2526%2F01543')).toBe('SO2526/01543');
    expect(decodeParam('SO2526%252F01543')).toBe('SO2526/01543');
  });
  it('keeps plain values and joins catch-all segments', () => {
    expect(decodeParam('SO2526/01543')).toBe('SO2526/01543');
    expect(decodeParam(['SO2526', '01543'])).toBe('SO2526/01543');
  });
  it('does not crash on broken input', () => {
    expect(decodeParam('50%')).toBe('50%');
    expect(decodeParam(undefined)).toBeUndefined();
  });
});
