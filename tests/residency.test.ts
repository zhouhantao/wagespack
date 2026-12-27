import { describe, expect, it } from 'vitest';
import { liveReason, residentOptions } from '../src/pet/residency';
import motions from '../src/pet/motions.json';

const base = { mini: false, custom: false, shiftReminder: false, liveChat: false, idleChat: true,
  character: 'boy', topmost: true, scale: 100, reduced: false, private: false };

describe('resident window', () => {
  it('uses a sleeping native pet by default and ignores irrelevant live features', () => {
    expect(liveReason(base, false)).toBeNull();
    expect(liveReason({ ...base, custom: true }, false)).toBeNull();
    expect(liveReason({ ...base, liveChat: true, idleChat: false }, true)).toBeNull();
    expect(liveReason({ ...base, liveChat: true, private: true }, true)).toBeNull();
  });
  it.each(['mini', 'custom', 'shiftReminder', 'liveChat'] as const)('keeps %s functional', key => {
    expect(liveReason({ ...base, [key]: true }, true)).toBe(key);
  });
  it('sends appearance flags only, including when input has other local data', () => {
    const input = { ...base, character: 'girl', scale: 1000, data: 'do not serialize', private: true };
    expect(residentOptions(input, false)).toEqual({
      girl: true, scale: 100, reduced: false, topmost: true, idle: true, live: false
    });
  });
  it('never requires an infinite animation clock for reactions', () => {
    expect(motions.length).toBeGreaterThanOrEqual(10);
    expect(new Set(motions.map(m => m.name)).size).toBe(motions.length);
    for (const { frames } of motions) {
      expect(frames.length).toBeGreaterThan(1);
      let duration = 0;
      for (const [pose, ms, dx, dy] of frames) {
        expect(pose).toMatch(/^(idle|open-[01]|working-[01]|break-[01]|walk|peek|point)$/);
        expect(ms).toBeGreaterThanOrEqual(80);
        expect(Math.abs(Number(dx))).toBeLessThanOrEqual(12);
        expect(Number(dy)).toBeLessThanOrEqual(0);
        duration += Number(ms);
      }
      expect(duration).toBeLessThanOrEqual(2200);
    }
  });
});
