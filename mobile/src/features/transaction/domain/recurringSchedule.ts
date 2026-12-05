import type { RecurringRule } from './entities/types';

/**
 * Computes the next scheduled occurrence after [fromDate] accurately across
 * month lengths (28/29/30/31) and leap years.
 */
export function computeNextRunAt(rule: RecurringRule, fromDate: Date): Date {
  const hours = rule.startDate.getHours();
  const minutes = rule.startDate.getMinutes();

  if (rule.frequency === 'daily') {
    return new Date(
      fromDate.getFullYear(),
      fromDate.getMonth(),
      fromDate.getDate() + 1,
      hours,
      minutes,
      0,
      0,
    );
  }

  if (rule.frequency === 'weekly') {
    const targetIsoWeekday = rule.dayOfWeek ?? (rule.startDate.getDay() === 0 ? 7 : rule.startDate.getDay());
    const currentIsoWeekday = fromDate.getDay() === 0 ? 7 : fromDate.getDay();
    let deltaDays = targetIsoWeekday - currentIsoWeekday;
    if (deltaDays <= 0) {
      deltaDays += 7;
    }
    return new Date(
      fromDate.getFullYear(),
      fromDate.getMonth(),
      fromDate.getDate() + deltaDays,
      hours,
      minutes,
      0,
      0,
    );
  }

  // Monthly: clamp dayOfMonth to the target month's last day (e.g., 31 -> 28/29 in Feb)
  const targetDay = rule.dayOfMonth ?? rule.startDate.getDate();
  const makeClamped = (year: number, monthIndex: number): Date => {
    const lastDayOfMonth = new Date(year, monthIndex + 1, 0).getDate();
    const clampedDay = Math.min(Math.max(1, targetDay), lastDayOfMonth);
    return new Date(year, monthIndex, clampedDay, hours, minutes, 0, 0);
  };

  let candidate = makeClamped(fromDate.getFullYear(), fromDate.getMonth());
  if (candidate.getTime() <= fromDate.getTime()) {
    candidate = makeClamped(fromDate.getFullYear(), fromDate.getMonth() + 1);
  }
  return candidate;
}
