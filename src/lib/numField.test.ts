import { describe, expect, it } from 'vitest';
import { MAX_WEIGHT, readNumber, showNumber, stepNumber } from './numField';

describe('number boxes', () => {
  it('leaving a box as it was changes nothing', () => {
    expect(readNumber('50', 50)).toBeUndefined();
    expect(readNumber('50,0', 50, { decimals: true })).toBeUndefined();
    expect(readNumber('', 50)).toBeUndefined();
    expect(readNumber('', undefined)).toBeUndefined();
    expect(readNumber('abc', 50)).toBeUndefined();
    // a value shown rounded isn't rounded for good by tapping in and out
    expect(readNumber(showNumber(22.6796), 22.6796, { decimals: true })).toBeUndefined();
  });

  it('reads a new number, comma or point, whole where only whole ones make sense', () => {
    expect(readNumber('52,5', 50, { decimals: true })).toBe(52.5);
    expect(readNumber('8.4', 10)).toBe(8);
    expect(readNumber('8.4', 8)).toBeUndefined();
    expect(readNumber('0', 3, { min: 1 })).toBe(1);
  });

  it('refuses a weight that must be a slip', () => {
    expect(readNumber('5250', 52.5, { decimals: true, max: MAX_WEIGHT })).toBeUndefined();
    expect(readNumber('500', 52.5, { decimals: true, max: MAX_WEIGHT })).toBe(500);
    expect(stepNumber(499, 2.5, 0, MAX_WEIGHT)).toBe(500);
    expect(stepNumber(1, -2.5)).toBe(0);
  });
});
