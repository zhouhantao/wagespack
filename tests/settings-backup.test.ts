import { describe, expect, it } from 'vitest';
import { encodeBackup, parseBackup } from '../src/core/settings-backup';

const display = { language: 'zh-TW', theme: 'orchid', precision: 4, reduced: true, idleChat: false, mini: true };
const backup = { format: 'wagespack.settings', version: 1, display };

describe('local settings backup', () => {
  it('writes only the six portable fields and round-trips them', () => {
    const saved = { ...display, rate: '1234', startup: true, private: true, custom: true, token: 'synthetic',
      character: 'girl', goals: ['demo'], versions: [{ from: 0 }], shiftReminder: true, currency: 'USD' };
    const text = encodeBackup(saved);
    expect(JSON.parse(text)).toEqual(backup);
    expect(parseBackup(text)).toEqual(display);
  });

  it('refuses unexpected values on export as well as import', () => {
    const bad = { ...display, theme: 'unexpected text' };
    expect(() => encodeBackup(bad)).toThrow();
    expect(() => parseBackup(JSON.stringify({ ...backup, display: bad }))).toThrow();
  });

  it('accepts exactly 4096 bytes and rejects one more byte of otherwise valid JSON', () => {
    const exact = JSON.stringify(backup).padEnd(4096);
    expect(parseBackup(exact)).toEqual(display);
    expect(() => parseBackup(exact + ' ')).toThrow();
  });

  it.each([
    ['syntax', '{'], ['empty', ''], ['null', 'null'], ['array', '[]'],
    ['wrong format', JSON.stringify({ ...backup, format: 'settings' })],
    ['future version', JSON.stringify({ ...backup, version: 2 })],
    ['string version', JSON.stringify({ ...backup, version: '1' })],
    ['extra section', JSON.stringify({ ...backup, schedule: {} })],
    ['absent section', JSON.stringify({ format: backup.format, version: 1 })],
    ['incomplete', JSON.stringify({ ...backup, display: { ...display, reduced: undefined } })],
    ['oversized', ' '.repeat(4096) + JSON.stringify(backup)],
  ])('rejects %s', (_, text) => {
    expect(() => parseBackup(text)).toThrow();
  });

  it.each([
    { language: 'de' }, { language: 'constructor' }, { theme: '__proto__' }, { precision: 3 }, { precision: '2' },
    { reduced: 1 }, { mini: null }, { idleChat: 'false' }, { startup: true }, { private: false }, { rate: '6000' },
    { shiftReminder: true }, { lastShiftEnd: 1234 },
  ])('rejects invalid or non-portable fields %j', fields => {
    expect(() => parseBackup(JSON.stringify({ ...backup, display: { ...display, ...fields } }))).toThrow();
  });
});
