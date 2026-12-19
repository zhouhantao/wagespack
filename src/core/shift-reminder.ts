import type { estimate } from './earnings';

type Shift = Pick<ReturnType<typeof estimate>, 'state' | 'end'>;

// Look at the shift active on the previous tick. At an overnight end the new
// estimate can already describe the next workday, or a day off.
export function dueShiftEnd(previous: Shift | null, before: number, now: number): number | undefined {
  if (!previous || (previous.state !== 'working' && previous.state !== 'break')) return;
  const end = previous.end;
  if (end !== undefined && before < end && end <= now && now - before <= 60_000) return end;
}
