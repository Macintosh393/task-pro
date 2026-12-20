import { describe, expect, it } from 'vitest';
import {
  addMonths,
  formatDeadline,
  isIsoDate,
  monthWeeks,
  utcToday,
  weekdayIndex,
} from './calendar-dates';

describe('calendar dates', () => {
  it('accepts only real YYYY-MM-DD dates', () => {
    expect(isIsoDate('2024-02-29')).toBe(true);
    expect(isIsoDate('2023-02-29')).toBe(false);
    expect(isIsoDate('2023-2-1')).toBe(false);
    expect(isIsoDate(undefined)).toBe(false);
  });

  it('clamps a month step to the end of a shorter month', () => {
    expect(addMonths('2023-01-31', 1)).toBe('2023-02-28');
    expect(addMonths('2023-03-31', -1)).toBe('2023-02-28');
    expect(addMonths('2023-12-15', 1)).toBe('2024-01-15');
  });

  it('builds Monday-first weeks padded with the neighbouring months', () => {
    const weeks = monthWeeks('2023-03-08');
    expect(weeks).toHaveLength(5);
    expect(weeks[0][0]).toBe('2023-02-27');
    expect(weeks.at(-1)?.at(-1)).toBe('2023-04-02');
    expect(weekdayIndex('2023-03-05')).toBe(6);
  });

  it('labels today, other days of the year and days of other years', () => {
    expect(formatDeadline('2023-03-08', '2023-03-08')).toBe('Today, March 8');
    expect(formatDeadline('2023-03-09', '2023-03-08')).toBe('Thursday, March 9');
    expect(formatDeadline('2024-01-01', '2023-03-08')).toBe('Monday, January 1, 2024');
  });

  it('takes today in UTC, whatever the local time zone', () => {
    expect(utcToday(new Date('2026-12-12T23:30:00-05:00'))).toBe('2026-12-13');
  });
});
