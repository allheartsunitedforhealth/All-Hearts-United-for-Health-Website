import type { AnalyticsMonthPoint, AnalyticsRetentionSummary } from '../types.ts';

export interface MonthlyForecastChartPoint {
  month: string; // YYYY-MM
  label: string; // e.g. "Dec '26"
  isForecast: boolean;
  isCurrentMonth: boolean;
  views: number;
  projectedMonthEndViews?: number;
  viewsLow?: number;
  viewsHigh?: number;
  uniqueVisitors: number;
  uniqueLow?: number;
  uniqueHigh?: number;
  signedInVisitors?: number;
  anonymousVisitors?: number;
}

export interface MonthlyForecastSummary {
  currentMonthLabel: string;
  currentMonthActualViews: number;
  currentMonthProjectedViews: number;
  nextMonthLabel: string;
  nextMonthExpectedViews: number;
  nextMonthExpectedUnique: number;
  nextMonthViewsLow: number;
  nextMonthViewsHigh: number;
  horizonMonths: number;
  horizonTotalExpectedViews: number;
  horizonTotalExpectedUnique: number;
  expectedMonthlyGrowthPercent: number;
  basisNote: string;
}

export interface MonthlyForecastResult {
  points: MonthlyForecastChartPoint[];
  summary: MonthlyForecastSummary;
  hasActualData: boolean;
}

const MONTH_SHORT_NAMES = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'May',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Oct',
  'Nov',
  'Dec',
] as const;

export function formatMonthShortLabel(monthKey: string): string {
  const match = /^(\d{4})-(\d{2})$/.exec(String(monthKey || '').trim());
  if (!match) return monthKey;
  const yearShort = match[1].slice(2);
  const monthIdx = Number(match[2]) - 1;
  const name = MONTH_SHORT_NAMES[monthIdx] ?? match[2];
  return `${name} '${yearShort}`;
}

export function addMonthsToKey(monthKey: string, deltaMonths: number): string {
  const match = /^(\d{4})-(\d{2})$/.exec(String(monthKey || '').trim());
  if (!match) return monthKey;
  const baseYear = Number(match[1]);
  const baseMonthZero = Number(match[2]) - 1;
  const totalMonths = baseYear * 12 + baseMonthZero + deltaMonths;
  const nextYear = Math.floor(totalMonths / 12);
  const nextMonth = ((totalMonths % 12) + 12) % 12;
  return `${nextYear}-${String(nextMonth + 1).padStart(2, '0')}`;
}

function getDaysInUtcMonth(year: number, monthOneBased: number): number {
  return new Date(Date.UTC(year, monthOneBased, 0)).getUTCDate();
}

export function buildMonthlyAnalyticsWithForecast(
  analytics: AnalyticsRetentionSummary | null | undefined,
  options?: { monthsAhead?: number; now?: Date }
): MonthlyForecastResult {
  const now = options?.now ?? new Date();
  const monthsAhead = Math.max(1, Math.min(12, Math.floor(options?.monthsAhead ?? 3)));

  const currentYear = now.getUTCFullYear();
  const currentMonth = now.getUTCMonth() + 1;
  const currentDay = Math.max(1, now.getUTCDate());
  const currentMonthKey = `${currentYear}-${String(currentMonth).padStart(2, '0')}`;
  const daysInCurrentMonth = getDaysInUtcMonth(currentYear, currentMonth);

  const rawMonthly: AnalyticsMonthPoint[] = Array.isArray(analytics?.monthlyTrend)
    ? [...analytics.monthlyTrend]
        .filter((m) => m && /^\d{4}-\d{2}$/.test(m.month))
        .sort((a, b) => a.month.localeCompare(b.month))
    : [];

  const totalPageViews = Math.max(0, Number(analytics?.totalPageViews || 0));
  const totalUniqueVisitors = Math.max(0, Number(analytics?.totalUniqueVisitors || 0));
  const last14DaysViews = Math.max(0, Number(analytics?.last14DaysPageViews || 0));
  const returnRatePct = Math.max(0, Math.min(100, Number(analytics?.lifetimeReturnRatePercent || 0)));

  if (rawMonthly.length === 0 && totalPageViews > 0) {
    rawMonthly.push({
      month: currentMonthKey,
      views: totalPageViews,
      uniqueVisitors: Math.max(1, totalUniqueVisitors),
      signedInVisitors: Math.max(0, Number(analytics?.signedInUniqueVisitors || 0)),
      anonymousVisitors: Math.max(0, Number(analytics?.anonymousUniqueVisitors || 0)),
    });
  }

  const hasActualData = rawMonthly.length > 0 && rawMonthly.some((m) => m.views > 0 || m.uniqueVisitors > 0);
  const effectiveAvgVisits =
    totalUniqueVisitors > 0 && totalPageViews > 0
      ? Math.max(1, Math.min(8, totalPageViews / totalUniqueVisitors))
      : Math.max(1, Number(analytics?.averageVisitsPerVisitor || 1.4));

  const actualPoints: MonthlyForecastChartPoint[] = rawMonthly.map((m) => {
    const isCurrentMonth = m.month === currentMonthKey;
    let projectedMonthEndViews: number | undefined;
    if (isCurrentMonth && m.views > 0) {
      const mtdPace = Math.round((m.views / currentDay) * daysInCurrentMonth);
      const twoWeekMonthlyPace = last14DaysViews > 0 ? Math.round((last14DaysViews / 14) * daysInCurrentMonth) : mtdPace;
      const blended = Math.round(mtdPace * 0.65 + twoWeekMonthlyPace * 0.35);
      projectedMonthEndViews = Math.max(m.views, Math.min(blended, Math.max(m.views * 6, 50)));
    }
    return {
      month: m.month,
      label: formatMonthShortLabel(m.month),
      isForecast: false,
      isCurrentMonth,
      views: Math.max(0, Math.round(m.views)),
      projectedMonthEndViews,
      uniqueVisitors: Math.max(0, Math.round(m.uniqueVisitors)),
      signedInVisitors: Math.max(0, Math.round(m.signedInVisitors || 0)),
      anonymousVisitors: Math.max(0, Math.round(m.anonymousVisitors || 0)),
    };
  });

  // Compute expected monthly baseline & slope from recorded actuals
  const lastActual = actualPoints[actualPoints.length - 1];
  const anchorMonthKey = lastActual
    ? lastActual.month > currentMonthKey
      ? lastActual.month
      : currentMonthKey
    : currentMonthKey;

  const seriesValues = actualPoints.map((p) =>
    p.isCurrentMonth && typeof p.projectedMonthEndViews === 'number'
      ? p.projectedMonthEndViews
      : p.views
  );

  let baselineViews = 0;
  let monthlySlope = 0;
  let monthlyGrowthRate = 0.08;
  let basisNote = 'Projects upcoming months from recorded traffic pace and visitor return retention.';

  if (seriesValues.length >= 2) {
    const n = seriesValues.length;
    const xMean = (n - 1) / 2;
    const yMean = seriesValues.reduce((s, v) => s + v, 0) / n;
    let num = 0;
    let den = 0;
    for (let i = 0; i < n; i += 1) {
      num += (i - xMean) * (seriesValues[i] - yMean);
      den += (i - xMean) * (i - xMean);
    }
    const rawSlope = den > 0 ? num / den : 0;
    const lastVal = seriesValues[n - 1];
    const prevVal = seriesValues[n - 2];
    const recentDelta = lastVal - prevVal;
    baselineViews = Math.max(1, Math.round(lastVal * 0.7 + (yMean + rawSlope * (n - 1 - xMean)) * 0.3));
    const blendedSlope = rawSlope * 0.6 + recentDelta * 0.4;
    const retentionBoost = returnRatePct >= 20 ? 0.04 : 0.02;
    const maxStep = Math.max(3, Math.round(baselineViews * 0.35));
    monthlySlope = Math.max(
      -Math.round(baselineViews * 0.15),
      Math.min(maxStep, Math.round(blendedSlope + baselineViews * retentionBoost))
    );
    monthlyGrowthRate = baselineViews > 0 ? monthlySlope / baselineViews : 0.06;
    basisNote = `Based on ${n}-month trend + ${returnRatePct}% visitor return rate.`;
  } else if (seriesValues.length === 1) {
    const singleMonthPace = Math.max(1, seriesValues[0]);
    baselineViews = singleMonthPace;
    // Steady organic growth weighted gently by repeat-visit retention
    monthlyGrowthRate = Math.min(0.25, Math.max(0.06, 0.06 + (returnRatePct / 100) * 0.14));
    monthlySlope = Math.max(1, Math.round(baselineViews * monthlyGrowthRate));
    basisNote = lastActual?.isCurrentMonth
      ? `Based on current month-to-date pace (${lastActual.views} recorded → ~${singleMonthPace} EOM pace) & ${returnRatePct}% return rate.`
      : `Based on latest recorded month (${singleMonthPace} views) & ${returnRatePct}% return rate.`;
  } else {
    baselineViews = 0;
    monthlySlope = 0;
    monthlyGrowthRate = 0;
    basisNote = 'Forecast begins automatically as visitor traffic is recorded.';
  }

  const forecastPoints: MonthlyForecastChartPoint[] = [];
  if (hasActualData && baselineViews > 0) {
    let runningViews = baselineViews;
    for (let step = 1; step <= monthsAhead; step += 1) {
      const futureMonthKey = addMonthsToKey(anchorMonthKey, step);
      // Slight damping over distant months so projections stay grounded
      const damping = Math.pow(0.88, step - 1);
      runningViews = Math.max(
        1,
        Math.round(runningViews + monthlySlope * damping)
      );
      const spreadPct = Math.min(0.35, 0.1 + step * 0.05);
      const viewsLow = Math.max(1, Math.round(runningViews * (1 - spreadPct)));
      const viewsHigh = Math.max(runningViews + 1, Math.round(runningViews * (1 + spreadPct)));

      const expectedUnique = Math.max(1, Math.round(runningViews / effectiveAvgVisits));
      const uniqueLow = Math.max(1, Math.round(viewsLow / effectiveAvgVisits));
      const uniqueHigh = Math.max(expectedUnique, Math.round(viewsHigh / effectiveAvgVisits));

      forecastPoints.push({
        month: futureMonthKey,
        label: formatMonthShortLabel(futureMonthKey),
        isForecast: true,
        isCurrentMonth: false,
        views: runningViews,
        viewsLow,
        viewsHigh,
        uniqueVisitors: expectedUnique,
        uniqueLow,
        uniqueHigh,
      });
    }
  }

  const currentPoint = actualPoints.find((p) => p.isCurrentMonth) ?? lastActual;
  const nextForecast = forecastPoints[0];
  const horizonTotalExpectedViews = forecastPoints.reduce((acc, p) => acc + p.views, 0);
  const horizonTotalExpectedUnique = forecastPoints.reduce((acc, p) => acc + p.uniqueVisitors, 0);

  return {
    points: [...actualPoints, ...forecastPoints],
    hasActualData,
    summary: {
      currentMonthLabel: currentPoint ? currentPoint.label : formatMonthShortLabel(currentMonthKey),
      currentMonthActualViews: currentPoint ? currentPoint.views : 0,
      currentMonthProjectedViews: currentPoint
        ? currentPoint.projectedMonthEndViews ?? currentPoint.views
        : 0,
      nextMonthLabel: nextForecast ? nextForecast.label : formatMonthShortLabel(addMonthsToKey(anchorMonthKey, 1)),
      nextMonthExpectedViews: nextForecast ? nextForecast.views : 0,
      nextMonthExpectedUnique: nextForecast ? nextForecast.uniqueVisitors : 0,
      nextMonthViewsLow: nextForecast?.viewsLow ?? 0,
      nextMonthViewsHigh: nextForecast?.viewsHigh ?? 0,
      horizonMonths: monthsAhead,
      horizonTotalExpectedViews,
      horizonTotalExpectedUnique,
      expectedMonthlyGrowthPercent: Math.round(monthlyGrowthRate * 100),
      basisNote,
    },
  };
}
