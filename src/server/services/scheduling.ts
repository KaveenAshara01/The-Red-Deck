/** Booking times are local at input and UTC epoch seconds at persistence boundaries. */
export interface BookingRules {
  timezone: string;
  slotMinutes: number;
  durationMinutes: number;
  maxPartySize: number;
}

export const demoBookingRules: BookingRules = {
  timezone: 'Asia/Colombo', slotMinutes: 30, durationMinutes: 90, maxPartySize: 8,
};

function localParts(epochMs: number, timezone: string): Record<string, number> {
  const formatter = new Intl.DateTimeFormat('en-GB', {
    timeZone: timezone, year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23',
  });
  return Object.fromEntries(formatter.formatToParts(epochMs)
    .filter(({ type }) => type !== 'literal')
    .map(({ type, value }) => [type, Number(value)]));
}

/** Convert an existing local wall-clock time to UTC; reject invalid or ambiguous times. */
export function localToEpoch(date: string, time: string, timezone: string): number {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date);
  const clock = /^(\d{2}):(\d{2})$/.exec(time);
  if (!match || !clock) throw new Error('Invalid date or time');
  const [, y, m, d] = match.map(Number);
  const [, h, min] = clock.map(Number);
  if (y < 1970 || m < 1 || m > 12 || d < 1 || h > 23 || min > 59) throw new Error('Invalid date or time');
  const wall = Date.UTC(y, m - 1, d, h, min);
  const check = new Date(wall);
  if (check.getUTCFullYear() !== y || check.getUTCMonth() !== m - 1 || check.getUTCDate() !== d) throw new Error('Invalid date');
  // Sample surrounding days to detect timezone offsets on either side of a transition.
  const offsets = new Set<number>();
  for (const day of [-2, -1, 0, 1, 2]) {
    const sample = wall + day * 86_400_000;
    const p = localParts(sample, timezone);
    offsets.add(Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second) - sample);
  }
  const matches: number[] = [];
  for (const offset of offsets) {
    const candidate = wall - offset;
    const parts = localParts(candidate, timezone);
    if (parts.year === y && parts.month === m && parts.day === d && parts.hour === h && parts.minute === min) matches.push(candidate);
  }
  if (matches.length !== 1) throw new Error('Local time does not uniquely exist');
  return matches[0] / 1000;
}

export function bookingSlots(date: string, time: string, partySize: number, rules: BookingRules, nowSeconds: number): number[] {
  if (!Number.isInteger(partySize) || partySize < 1 || partySize > rules.maxPartySize) throw new Error('Invalid party size');
  if (!Number.isInteger(rules.slotMinutes) || rules.slotMinutes <= 0 || !Number.isInteger(rules.durationMinutes) || rules.durationMinutes <= 0 || rules.durationMinutes % rules.slotMinutes !== 0) throw new Error('Invalid booking rules');
  const clock = /^(\d{2}):(\d{2})$/.exec(time);
  if (!clock || (Number(clock[1]) * 60 + Number(clock[2])) % rules.slotMinutes !== 0) throw new Error('Time is not aligned to a slot');
  const start = localToEpoch(date, time, rules.timezone);
  if (start <= nowSeconds) throw new Error('Start time must be in the future');
  return Array.from({ length: rules.durationMinutes / rules.slotMinutes }, (_, i) => start + i * rules.slotMinutes * 60);
}
