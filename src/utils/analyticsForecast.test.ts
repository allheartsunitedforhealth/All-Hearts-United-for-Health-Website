import test from 'node:test';
import assert from 'node:assert/strict';
import type { AnalyticsRetentionSummary } from '../types.ts';
import {
  addMonthsToKey,
  buildMonthlyAnalyticsWithForecast,
  formatMonthShortLabel,
} from './analyticsForecast.ts';

function makeAnalytics(overrides: Partial<AnalyticsRetentionSummary> = {}): AnalyticsRetentionSummary {
  return {
    totalPageViews: 180,
    last14DaysPageViews: 90,
    totalUniqueVisitors: 95,
    signedInUniqueVisitors: 25,
    anonymousUniqueVisitors: 70,
    returningVisitorsTotal: 30,
    returningAnonymousVisitors: 18,
    lifetimeReturnRatePercent: 32,
    anonymousReturnRatePercent: 26,
    signedInReturnRatePercent: 48,
    averageVisitsPerVisitor: 1.9,
    activeLast7Days: 35,
    activeLast14Days: 60,
    totalDaysTracked: 45,
    multiSessionBreakdown: {
      singleVisit: 65,
      twoToThreeVisits: 20,
      fourPlusVisits: 10,
    },
    dailyTrend: [],
    monthlyTrend: [],
    ...overrides,
  };
}

test('addMonthsToKey and formatMonthShortLabel handle year rollover cleanly', () => {
  assert.equal(addMonthsToKey('2026-12', 1), '2027-01');
  assert.equal(addMonthsToKey('2026-12', 3), '2027-03');
  assert.equal(formatMonthShortLabel('2026-12'), "Dec '26");
  assert.equal(formatMonthShortLabel('2027-01'), "Jan '27");
});

test('buildMonthlyAnalyticsWithForecast builds multi-month trend forecast with ranges and unique visitor projections', () => {
  const analytics = makeAnalytics({
    monthlyTrend: [
      {
        month: '2026-10',
        views: 42,
        uniqueVisitors: 26,
        signedInVisitors: 8,
        anonymousVisitors: 18,
      },
      {
        month: '2026-11',
        views: 74,
        uniqueVisitors: 44,
        signedInVisitors: 12,
        anonymousVisitors: 32,
      },
      {
        month: '2026-12',
        views: 64,
        uniqueVisitors: 38,
        signedInVisitors: 11,
        anonymousVisitors: 27,
      },
    ],
  });

  const now = new Date('2026-12-14T18:00:00Z');
  const res = buildMonthlyAnalyticsWithForecast(analytics, { monthsAhead: 3, now });

  assert.equal(res.hasActualData, true);
  assert.equal(res.points.length, 6);

  const actuals = res.points.filter((p) => !p.isForecast);
  const forecasts = res.points.filter((p) => p.isForecast);
  assert.equal(actuals.length, 3);
  assert.equal(forecasts.length, 3);
  assert.deepEqual(
    forecasts.map((f) => f.month),
    ['2027-01', '2027-02', '2027-03']
  );

  // Current partial month calculates an end-of-month pace >= recorded MTD views
  const decActual = actuals[2];
  assert.equal(decActual.isCurrentMonth, true);
  assert.ok((decActual.projectedMonthEndViews ?? 0) >= decActual.views);

  for (const f of forecasts) {
    assert.ok(f.views > 0);
    assert.ok(f.uniqueVisitors > 0);
    assert.ok((f.viewsLow ?? 0) <= f.views);
    assert.ok((f.viewsHigh ?? 0) >= f.views);
    assert.ok((f.uniqueLow ?? 0) <= f.uniqueVisitors);
    assert.ok((f.uniqueHigh ?? 0) >= f.uniqueVisitors);
  }

  assert.equal(res.summary.horizonMonths, 3);
  assert.equal(
    res.summary.horizonTotalExpectedViews,
    forecasts.reduce((s, f) => s + f.views, 0)
  );
  assert.equal(res.summary.nextMonthLabel, "Jan '27");
});

test('buildMonthlyAnalyticsWithForecast handles single active month and 6-month horizon', () => {
  const analytics = makeAnalytics({
    totalPageViews: 30,
    last14DaysPageViews: 30,
    totalUniqueVisitors: 15,
    monthlyTrend: [
      {
        month: '2026-12',
        views: 30,
        uniqueVisitors: 15,
        signedInVisitors: 5,
        anonymousVisitors: 10,
      },
    ],
  });

  const res = buildMonthlyAnalyticsWithForecast(analytics, {
    monthsAhead: 6,
    now: new Date('2026-12-15T12:00:00Z'),
  });

  assert.equal(res.hasActualData, true);
  assert.equal(res.points.length, 7);
  assert.equal(res.points.filter((p) => p.isForecast).length, 6);
  assert.ok(res.summary.currentMonthProjectedViews >= 30);
  assert.ok(res.summary.nextMonthExpectedViews >= res.summary.currentMonthProjectedViews);
});

test('buildMonthlyAnalyticsWithForecast returns safe empty summary when zero visits exist', () => {
  const analytics = makeAnalytics({
    totalPageViews: 0,
    last14DaysPageViews: 0,
    totalUniqueVisitors: 0,
    lifetimeReturnRatePercent: 0,
    monthlyTrend: [],
  });

  const res = buildMonthlyAnalyticsWithForecast(analytics, {
    monthsAhead: 3,
    now: new Date('2026-12-14T12:00:00Z'),
  });

  assert.equal(res.hasActualData, false);
  assert.equal(res.points.length, 0);
  assert.equal(res.summary.horizonTotalExpectedViews, 0);
  assert.equal(res.summary.nextMonthExpectedViews, 0);
});
