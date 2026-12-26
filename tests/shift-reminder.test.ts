import { describe, expect, it } from 'vitest';
import { estimate, type Schedule } from '../src/core/earnings';
import { dueShiftEnd } from '../src/core/shift-reminder';

const day: Schedule = {
  zone: 'Asia/Shanghai', rate: '100', basis: 'day', days: [1, 2, 3, 4, 5],
  start: '09:00', end: '18:00', breakStart: '12:00', breakEnd: '13:00', exceptions: {}
};
const night = { ...day, days: [1], start: '22:00', end: '06:00', breakStart: '01:00', breakEnd: '01:30' };

function due(config: Schedule, stamp: string, gap = 1000) {
  const at = Date.parse(stamp);
  return dueShiftEnd(estimate(config, at - gap), at - gap, at);
}

describe('shift-end reminders', () => {
  it('uses the real end instant even if the timer is a little late', () => {
    const end = Date.parse('2026-11-02T18:00:00+08:00');
    expect(due(day, '2026-11-02T18:00:02+08:00', 3400)).toBe(end);
    expect(due(day, '2026-11-02T18:00:01+08:00')).toBeUndefined();
    expect(due(day, '2026-11-02T12:00:00+08:00')).toBeUndefined();
  });

  it('does not confuse midnight with an overnight shift ending on a non-working day', () => {
    expect(due(night, '2026-11-03T00:00:00+08:00')).toBeUndefined();
    const end = '2026-11-03T06:00:00+08:00';
    expect(due(night, end)).toBe(Date.parse(end));
    expect(due({ ...night, end: '00:00', breakStart: '', breakEnd: '' }, '2026-11-03T00:00:00+08:00'))
      .toBe(Date.parse('2026-11-03T00:00:00+08:00'));
  });

  it('uses the shift start date when New Year’s Day is marked as leave', () => {
    const holiday: Schedule = { ...night, days: [4, 5], exceptions: { '2027-01-01': 'unpaid' } };
    const end = '2027-01-01T06:00:00+08:00';
    expect(due(holiday, end)).toBe(Date.parse(end));
    expect(due(holiday, '2027-01-02T06:00:00+08:00')).toBeUndefined();
  });

  it('accepts a 60 second pause but skips one millisecond more', () => {
    const late = '2026-11-03T06:00:30+08:00';
    expect(due(night, late, 60_000)).toBe(Date.parse('2026-11-03T06:00:00+08:00'));
    expect(due(night, late, 60_001)).toBeUndefined();
  });

  it('reminds at shift end even if the last interval is a break', () => {
    const finalBreak = { ...night, breakStart: '05:30', breakEnd: '06:00' };
    const end = '2026-11-03T06:00:00+08:00';
    expect(due(finalBreak, '2026-11-03T05:30:00+08:00')).toBeUndefined();
    expect(due(finalBreak, end)).toBe(Date.parse(end));
    expect(due(finalBreak, '2026-11-03T06:00:01+08:00')).toBeUndefined();
  });

  it.each(['paid', 'unpaid'] as const)('ignores %s leave on the shift start date', kind => {
    expect(due({ ...night, basis: 'month', exceptions: { '2026-11-02': kind } }, '2026-11-03T06:00:00+08:00')).toBeUndefined();
  });

  it('ignores off days, long pauses, clock rollback and invalid estimates', () => {
    expect(due(day, '2026-11-01T18:00:00+08:00')).toBeUndefined();
    expect(due(day, '2026-11-02T18:00:10+08:00', 90000)).toBeUndefined();
    expect(due(day, '2026-11-02T17:59:00+08:00', -10000)).toBeUndefined();
    expect(dueShiftEnd(null, 0, 1000)).toBeUndefined();
  });

  it('respects the scheduled time zone through a DST change', () => {
    const config = { ...night, days: [6], zone: 'America/New_York' };
    const end = '2026-11-01T11:00:00Z';
    expect(due(config, '2026-11-01T10:00:00Z')).toBeUndefined();
    expect(due(config, end)).toBe(Date.parse(end));
  });
});
