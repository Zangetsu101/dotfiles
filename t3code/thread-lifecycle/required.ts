import assert from 'node:assert/strict';

/** Returns `value`, or fails the test when it is `null` or `undefined`. */
export function required<T>(value: T, what = 'value'): NonNullable<T> {
  if (value === null || value === undefined) assert.fail(`Missing ${what}: got ${value}.`);
  return value;
}
