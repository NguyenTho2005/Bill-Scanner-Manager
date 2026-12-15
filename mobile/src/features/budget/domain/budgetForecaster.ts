import {
  formatCanonicalDecimal,
  normalizeCanonicalDecimal,
  parseScaledAmount,
  type DecimalString,
} from '@/core/utils/money';
import type {
  BudgetForecast,
  BudgetForecastSeverity,
} from './entities/budget';

const MS_PER_DAY = 86_400_000;

// Dự báo tổng chi cuối kỳ ngân sách dựa trên tốc độ chi tiêu trung bình mỗi ngày
export function forecastBudget(params: {
  readonly spentAmount: DecimalString;
  readonly amountLimit: DecimalString;
  readonly periodStart: Date;
  readonly periodEnd: Date;
  readonly now: Date;
  readonly nearLimitFraction?: number;
}): BudgetForecast {
  const { spentAmount, amountLimit, periodStart, periodEnd, now } = params;
  const nearLimitFraction = params.nearLimitFraction ?? 0.8;

  const periodMinutes = Math.abs(periodEnd.getTime() - periodStart.getTime()) / 60_000;
  const rawTotalDays = periodMinutes / 1440;
  const totalDays = rawTotalDays < 1 ? 1 : rawTotalDays;

  if (now.getTime() < periodStart.getTime()) {
    return buildForecast('0.0000', amountLimit, 0, totalDays, nearLimitFraction);
  }
  if (now.getTime() > periodEnd.getTime()) {
    return buildForecast(spentAmount, amountLimit, totalDays, totalDays, nearLimitFraction);
  }

  // Ép tối thiểu 0.5 ngày đã trôi qua ở đầu kỳ để tránh chia cho 0 hoặc dự báo vọt quá cao ngày đầu tháng
  const elapsedDaysRaw = (now.getTime() - periodStart.getTime()) / MS_PER_DAY;
  const daysElapsed = elapsedDaysRaw < 0.5 ? 0.5 : elapsedDaysRaw;
  return buildForecast(spentAmount, amountLimit, daysElapsed, totalDays, nearLimitFraction);
}

function buildForecast(
  spentAmount: DecimalString,
  amountLimit: DecimalString,
  daysElapsed: number,
  totalDays: number,
  nearLimitFraction: number,
): BudgetForecast {
  const spentScaled = parseScaledAmount(normalizeCanonicalDecimal(spentAmount));
  const limitScaled = parseScaledAmount(normalizeCanonicalDecimal(amountLimit));

  // Use integer micro-day scaling (x1000) to keep projection deterministic without float drift
  const elapsedMillis = Math.round(daysElapsed * 1000);
  const totalMillis = Math.round(totalDays * 1000);

  const avgDailyScaled =
    elapsedMillis > 0 ? (spentScaled * 1000n) / BigInt(elapsedMillis) : 0n;
  const projectedScaled =
    elapsedMillis > 0 ? (avgDailyScaled * BigInt(totalMillis)) / 1000n : spentScaled;

  const overspendScaled = projectedScaled > limitScaled ? projectedScaled - limitScaled : 0n;
  const nearLimitScaled =
    (limitScaled * BigInt(Math.round(nearLimitFraction * 1000))) / 1000n;

  // Phân loại mức độ rủi ro vượt ngân sách theo ngưỡng nearLimitFraction (mặc định 0.8)
  let severity: BudgetForecastSeverity = 'on_track';
  if (overspendScaled > 0n) {
    severity = 'likely_exceed';
  } else if (projectedScaled >= nearLimitScaled) {
    severity = 'near_limit';
  }

  return {
    spentSoFar: formatCanonicalDecimal(spentScaled),
    amountLimit: formatCanonicalDecimal(limitScaled),
    avgDailySpend: formatCanonicalDecimal(avgDailyScaled),
    projectedTotal: formatCanonicalDecimal(projectedScaled),
    projectedOverspend: formatCanonicalDecimal(overspendScaled),
    daysElapsed,
    totalDays,
    severity,
  };
}
