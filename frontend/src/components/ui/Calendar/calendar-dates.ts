/**
 * Calendar dates as `YYYY-MM-DD` strings. All arithmetic runs in UTC, so a date never shifts
 * with the user's time zone or a daylight saving change.
 */
export type IsoDate = string;

const isoDatePattern = /^(\d{4})-(\d{2})-(\d{2})$/;

/** Whether `value` is a real calendar date written as `YYYY-MM-DD`. */
export function isIsoDate(value: unknown): value is IsoDate {
  if (typeof value !== 'string') return false;
  const match = isoDatePattern.exec(value);
  if (!match) return false;
  const [, year, month, day] = match.map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));
  return date.getUTCMonth() === month - 1 && date.getUTCDate() === day;
}

export function toUtcDate(value: IsoDate): Date {
  const [year, month, day] = value.split('-').map(Number);
  const date = new Date(0);
  // setUTCFullYear keeps years 0–99 as written; Date.UTC would map them to 1900–1999.
  date.setUTCFullYear(year, month - 1, day);
  return date;
}

export function toIsoDate(date: Date): IsoDate {
  const year = String(date.getUTCFullYear()).padStart(4, '0');
  const month = String(date.getUTCMonth() + 1).padStart(2, '0');
  const day = String(date.getUTCDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

/** Today's calendar date in UTC, the day the cards API compares deadlines against. */
export function utcToday(now = new Date()): IsoDate {
  return toIsoDate(now);
}

export function addDays(value: IsoDate, days: number): IsoDate {
  const date = toUtcDate(value);
  date.setUTCDate(date.getUTCDate() + days);
  return toIsoDate(date);
}

/** The same day `months` later, clamped to the last day of a shorter month (Jan 31 → Feb 28). */
export function addMonths(value: IsoDate, months: number): IsoDate {
  const date = toUtcDate(value);
  const day = date.getUTCDate();
  date.setUTCDate(1);
  date.setUTCMonth(date.getUTCMonth() + months);
  date.setUTCDate(Math.min(day, daysInMonth(date)));
  return toIsoDate(date);
}

export function startOfMonth(value: IsoDate): IsoDate {
  return `${value.slice(0, 8)}01`;
}

export function endOfMonth(value: IsoDate): IsoDate {
  return `${value.slice(0, 8)}${String(daysInMonth(toUtcDate(value))).padStart(2, '0')}`;
}

/** Weeks start on Monday: 0 for Monday through 6 for Sunday. */
export function weekdayIndex(value: IsoDate): number {
  return (toUtcDate(value).getUTCDay() + 6) % 7;
}

export function clampDate(value: IsoDate, min?: IsoDate, max?: IsoDate): IsoDate {
  if (min && value < min) return min;
  if (max && value > max) return max;
  return value;
}

/** Monday-first weeks covering the month of `value`, padded with days of the months around it. */
export function monthWeeks(value: IsoDate): IsoDate[][] {
  // An invalid date would turn into 'NaN-NaN-NaN', which never passes `end` below.
  if (!isIsoDate(value)) return [];
  const first = startOfMonth(value);
  const last = endOfMonth(value);
  let day = addDays(first, -weekdayIndex(first));
  const end = addDays(last, 6 - weekdayIndex(last));
  const weeks: IsoDate[][] = [];
  while (day <= end) {
    const week: IsoDate[] = [];
    for (let index = 0; index < 7; index += 1) {
      week.push(day);
      day = addDays(day, 1);
    }
    weeks.push(week);
  }
  return weeks;
}

function daysInMonth(date: Date): number {
  const end = new Date(date);
  end.setUTCDate(1);
  end.setUTCMonth(end.getUTCMonth() + 1);
  end.setUTCDate(0);
  return end.getUTCDate();
}

function format(value: IsoDate, options: Intl.DateTimeFormatOptions): string {
  return toUtcDate(value).toLocaleDateString('en-US', { ...options, timeZone: 'UTC' });
}

/** "March 2023" */
export function formatMonth(value: IsoDate): string {
  return format(value, { month: 'long', year: 'numeric' });
}

/** "Wednesday, March 8, 2023" */
export function formatFullDate(value: IsoDate): string {
  return format(value, { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' });
}

/**
 * "Today, March 8" for today, "Thursday, March 9" for another day of this year, and
 * "Monday, January 1, 2024" once the year differs from today's.
 */
export function formatDeadline(value: IsoDate, today: IsoDate): string {
  const sameYear = value.slice(0, 4) === today.slice(0, 4);
  const dayAndMonth = format(value, {
    month: 'long',
    day: 'numeric',
    ...(sameYear ? {} : { year: 'numeric' }),
  });
  if (value === today) return `Today, ${dayAndMonth}`;
  return `${format(value, { weekday: 'long' })}, ${dayAndMonth}`;
}
