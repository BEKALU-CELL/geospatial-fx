import type { FxMarketContext, FxSession } from '../types/gold.ts';

const SESSION_SCHEDULES = [
  { id: 'sydney', name: 'Sydney', timeZone: 'Australia/Sydney', startHour: 8, endHour: 17 },
  { id: 'tokyo', name: 'Tokyo', timeZone: 'Asia/Tokyo', startHour: 9, endHour: 18 },
  { id: 'london', name: 'London', timeZone: 'Europe/London', startHour: 8, endHour: 17 },
  { id: 'new-york', name: 'New York', timeZone: 'America/New_York', startHour: 8, endHour: 17 },
] as const;

const formatters = new Map<string, Intl.DateTimeFormat>();

function getParts(date: Date, timeZone: string): Record<string, string> {
  let formatter = formatters.get(timeZone);
  if (!formatter) {
    formatter = new Intl.DateTimeFormat('en-US', {
      timeZone,
      weekday: 'short',
      hour: '2-digit',
      minute: '2-digit',
      hourCycle: 'h23',
    });
    formatters.set(timeZone, formatter);
  }

  return Object.fromEntries(
    formatter.formatToParts(date).map(({ type, value }) => [type, value])
  );
}

function isForexMarketOpen(date: Date): boolean {
  const parts = getParts(date, 'America/New_York');
  const weekday = parts.weekday;
  const minutes = Number(parts.hour) * 60 + Number(parts.minute);

  if (weekday === 'Sat') return false;
  if (weekday === 'Sun') return minutes >= 17 * 60;
  if (weekday === 'Fri') return minutes < 17 * 60;
  return true;
}

function formatLocalTime(date: Date, timeZone: string): string {
  return new Intl.DateTimeFormat('en-GB', {
    timeZone,
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).format(date);
}

export function getFxMarketContext(date: Date): FxMarketContext {
  if (!Number.isFinite(date.getTime())) {
    throw new RangeError('A valid timestamp is required to determine FX market sessions.');
  }

  const isOpen = isForexMarketOpen(date);
  const activeSessions: FxSession[] = isOpen
    ? SESSION_SCHEDULES.flatMap((session) => {
        const parts = getParts(date, session.timeZone);
        const minutes = Number(parts.hour) * 60 + Number(parts.minute);
        if (minutes < session.startHour * 60 || minutes >= session.endHour * 60) return [];

        return [{
          id: session.id,
          name: session.name,
          timeZone: session.timeZone,
          localTime: formatLocalTime(date, session.timeZone),
          localHours: `${String(session.startHour).padStart(2, '0')}:00-${String(session.endHour).padStart(2, '0')}:00`,
        }];
      })
    : [];

  return { status: isOpen ? 'open' : 'closed', activeSessions };
}

export const FX_SESSION_CALENDAR = {
  id: 'global-fx-standard',
  description: 'Conventional FX sessions; hours use local market clocks and daylight-saving rules. Broker-specific schedules and holiday closures are not modeled.',
  week: 'Opens Sunday 17:00 and closes Friday 17:00 America/New_York',
  sessions: SESSION_SCHEDULES.map(({ id, name, timeZone, startHour, endHour }) => ({
    id,
    name,
    timeZone,
    localHours: `${String(startHour).padStart(2, '0')}:00-${String(endHour).padStart(2, '0')}:00`,
  })),
} as const;
