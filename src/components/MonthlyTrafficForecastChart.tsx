import React, { useMemo, useState } from 'react';
import { RefreshCw, TrendingUp } from 'lucide-react';
import type { AnalyticsRetentionSummary } from '../types';
import {
  buildMonthlyAnalyticsWithForecast,
  type MonthlyForecastChartPoint,
} from '../utils/analyticsForecast';

interface MonthlyTrafficForecastChartProps {
  analytics: AnalyticsRetentionSummary;
  isLiveConnected: boolean;
  lastUpdatedLabel: string;
  isRefreshing: boolean;
  onRefreshLive: () => void;
}

type ForecastHorizon = 0 | 3 | 6;

export const MonthlyTrafficForecastChart: React.FC<MonthlyTrafficForecastChartProps> = ({
  analytics,
  isLiveConnected,
  lastUpdatedLabel,
  isRefreshing,
  onRefreshLive,
}) => {
  const [forecastMonths, setForecastMonths] = useState<ForecastHorizon>(3);
  const [selectedMonth, setSelectedMonth] = useState<string | null>(null);

  const forecastResult = useMemo(
    () =>
      buildMonthlyAnalyticsWithForecast(analytics, {
        monthsAhead: forecastMonths === 0 ? 3 : forecastMonths,
      }),
    [analytics, forecastMonths]
  );

  const visiblePoints: MonthlyForecastChartPoint[] = useMemo(() => {
    if (forecastMonths === 0) {
      return forecastResult.points.filter((p) => !p.isForecast);
    }
    return forecastResult.points;
  }, [forecastResult.points, forecastMonths]);

  const activePoint = useMemo(() => {
    if (visiblePoints.length === 0) return null;
    if (selectedMonth) {
      const found = visiblePoints.find((p) => p.month === selectedMonth);
      if (found) return found;
    }
    // Default selection: first upcoming forecast month if shown, else latest actual month
    return (
      visiblePoints.find((p) => p.isForecast) ||
      visiblePoints[visiblePoints.length - 1] ||
      null
    );
  }, [visiblePoints, selectedMonth]);

  // Chart SVG Geometry
  const svgHeight = 240;
  const padLeft = 40;
  const padRight = 18;
  const padTop = 38;
  const padBottom = 34;
  const plotHeight = svgHeight - padTop - padBottom;
  const colWidth = Math.max(54, Math.min(82, Math.floor(620 / Math.max(1, visiblePoints.length))));
  const svgWidth = Math.max(520, padLeft + padRight + visiblePoints.length * colWidth);
  const plotWidth = svgWidth - padLeft - padRight;

  const maxVal = useMemo(() => {
    let peak = 5;
    for (const pt of visiblePoints) {
      peak = Math.max(
        peak,
        pt.views,
        pt.projectedMonthEndViews ?? 0,
        pt.uniqueVisitors
      );
    }
    // Round up cleanly for readable gridlines
    if (peak <= 10) return Math.ceil(peak / 2) * 2;
    if (peak <= 50) return Math.ceil(peak / 10) * 10;
    if (peak <= 200) return Math.ceil(peak / 25) * 25;
    return Math.ceil(peak / 50) * 50;
  }, [visiblePoints]);

  const yForValue = (val: number) => {
    const ratio = Math.max(0, Math.min(1, val / maxVal));
    return padTop + plotHeight * (1 - ratio);
  };

  const baselineY = padTop + plotHeight;
  const firstForecastIdx = visiblePoints.findIndex((p) => p.isForecast);
  const actualSegmentPoints =
    firstForecastIdx === -1 ? visiblePoints : visiblePoints.slice(0, firstForecastIdx);
  const forecastLineStartIdx =
    firstForecastIdx > 0 ? firstForecastIdx - 1 : firstForecastIdx;

  const actualPolylinePoints = actualSegmentPoints
    .map((pt, idx) => {
      const cx = padLeft + idx * colWidth + colWidth / 2;
      const cy = yForValue(pt.uniqueVisitors);
      return `${cx},${cy}`;
    })
    .join(' ');

  const forecastPolylinePoints =
    firstForecastIdx >= 0 && forecastLineStartIdx >= 0
      ? visiblePoints
          .slice(forecastLineStartIdx)
          .map((pt, relIdx) => {
            const idx = forecastLineStartIdx + relIdx;
            const cx = padLeft + idx * colWidth + colWidth / 2;
            const cy = yForValue(pt.uniqueVisitors);
            return `${cx},${cy}`;
          })
          .join(' ')
      : '';

  const gridTicks = [0, Math.round(maxVal / 2), maxVal];
  const actualCount = actualSegmentPoints.length;

  return (
    <div
      data-testid="live-monthly-analytics-chart"
      className="lg:col-span-8 bg-[#FFF9F6] border border-[#EBD8CE] rounded-xl p-4 sm:p-5 space-y-3.5 flex flex-col justify-between"
    >
      {/* Header + Live Status + Forecast Horizon Controls */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <p className="text-xs font-semibold text-[#1D1716]">
              Lifetime Monthly Views &amp; Unique Visitors
            </p>
            <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded bg-[#14532D]/10 text-[#14532D] text-[10px] font-semibold">
              <span
                className={`w-1.5 h-1.5 rounded-full ${
                  isLiveConnected ? 'bg-[#16A34A] animate-pulse' : 'bg-[#7A6B66]'
                }`}
              />
              <span>{isLiveConnected ? 'Live' : 'Synced'}</span>
            </span>
          </div>
          <p className="text-[11px] text-[#5E514C] mt-0.5">
            {actualCount} {actualCount === 1 ? 'month' : 'months'} recorded
            {forecastMonths > 0 ? ` · +${forecastMonths} mo expected forecast` : ''}
            {lastUpdatedLabel ? ` · Updated ${lastUpdatedLabel}` : ''}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div
            role="group"
            aria-label="Forecast horizon"
            className="inline-flex rounded-lg border border-[#EBD8CE] bg-white p-0.5 text-[11px]"
          >
            {(
              [
                [3, '+3 Mo Expected'],
                [6, '+6 Mo Expected'],
                [0, 'Actuals Only'],
              ] as const
            ).map(([val, label]) => (
              <button
                key={val}
                type="button"
                onClick={() => setForecastMonths(val)}
                className={`px-2.5 py-1 rounded-md font-semibold transition-colors ${
                  forecastMonths === val
                    ? 'bg-[#801824] text-white'
                    : 'text-[#5E514C] hover:text-[#1D1716]'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          <button
            type="button"
            disabled={isRefreshing}
            onClick={onRefreshLive}
            title="Refresh live traffic counts"
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-[#EBD8CE] bg-white text-[11px] font-semibold text-[#1D1716] hover:bg-[#FDF2EC] disabled:opacity-60"
          >
            <RefreshCw className={`w-3 h-3 text-[#801824] ${isRefreshing ? 'animate-spin' : ''}`} />
            <span>Sync</span>
          </button>
        </div>
      </div>

      {/* Legend */}
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-[#5E514C]">
        <span className="inline-flex items-center gap-1.5">
          <span className="w-2.5 h-2.5 rounded-xs bg-[#801824] inline-block" />
          <span>Views (Recorded)</span>
        </span>
        {forecastMonths > 0 && (
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-xs bg-[#FFF0F4] border border-dashed border-[#801824] inline-block" />
            <span>Views (Expected)</span>
          </span>
        )}
        <span className="inline-flex items-center gap-1.5">
          <span className="w-3 h-0.5 bg-[#C93262] inline-block" />
          <span>Unique Visitors (Live)</span>
        </span>
        {forecastMonths > 0 && (
          <span className="inline-flex items-center gap-1.5">
            <span className="w-3 h-0.5 border-t-2 border-dashed border-[#C93262] inline-block" />
            <span>Unique Visitors (Expected)</span>
          </span>
        )}
      </div>

      {/* Chart Canvas */}
      {!forecastResult.hasActualData || visiblePoints.length === 0 ? (
        <div className="py-10 text-center text-xs text-[#5E514C] bg-white border border-[#EBD8CE] rounded-xl">
          Live monthly bars and upcoming traffic projections appear as soon as visitor activity is recorded.
        </div>
      ) : (
        <div className="bg-white border border-[#EBD8CE] rounded-xl p-2 sm:p-3 overflow-x-auto">
          <svg
            viewBox={`0 0 ${svgWidth} ${svgHeight}`}
            className="w-full h-56 min-w-[460px] select-none"
            role="img"
            aria-label="Live monthly views and unique visitors chart with expected upcoming forecast"
          >
            <defs>
              <pattern
                id="ahuForecastHatch"
                width="6"
                height="6"
                patternTransform="rotate(45 0 0)"
                patternUnits="userSpaceOnUse"
              >
                <rect width="6" height="6" fill="#FFF2F6" />
                <line x1="0" y1="0" x2="0" y2="6" stroke="#801824" strokeOpacity="0.16" strokeWidth="2" />
              </pattern>
            </defs>

            {/* Forecast Shaded Backdrop */}
            {firstForecastIdx >= 0 && (
              <rect
                x={padLeft + firstForecastIdx * colWidth}
                y={padTop - 8}
                width={plotWidth - firstForecastIdx * colWidth}
                height={plotHeight + 12}
                rx={6}
                fill="#FFF8FA"
              />
            )}

            {/* Horizontal Gridlines & Y-Axis Labels */}
            {gridTicks.map((tick) => {
              const y = yForValue(tick);
              return (
                <g key={tick}>
                  <line
                    x1={padLeft}
                    y1={y}
                    x2={svgWidth - padRight}
                    y2={y}
                    stroke="#EBD8CE"
                    strokeDasharray={tick === 0 ? undefined : '3 3'}
                    strokeWidth={1}
                  />
                  <text
                    x={padLeft - 6}
                    y={y + 3.5}
                    textAnchor="end"
                    fontSize="10"
                    fill="#7A6B66"
                    fontFamily="ui-monospace, SFMono-Regular, Menlo, monospace"
                  >
                    {tick}
                  </text>
                </g>
              );
            })}

            {/* Divider between Recorded Actuals & Expected Future */}
            {firstForecastIdx > 0 && (
              <g>
                <line
                  x1={padLeft + firstForecastIdx * colWidth}
                  y1={padTop - 16}
                  x2={padLeft + firstForecastIdx * colWidth}
                  y2={baselineY + 4}
                  stroke="#C93262"
                  strokeOpacity={0.55}
                  strokeDasharray="4 3"
                  strokeWidth={1.2}
                />
                <text
                  x={padLeft + firstForecastIdx * colWidth + 6}
                  y={16}
                  fontSize="9.5"
                  fontWeight="600"
                  fill="#801824"
                >
                  Expected to come →
                </text>
              </g>
            )}

            {/* Page Views Bars */}
            {visiblePoints.map((pt, idx) => {
              const colX = padLeft + idx * colWidth;
              const barWidth = Math.min(34, Math.max(18, colWidth - 18));
              const barX = colX + (colWidth - barWidth) / 2;
              const barTop = yForValue(pt.views);
              const barHeight = Math.max(4, baselineY - barTop);
              const isSelected = activePoint?.month === pt.month;

              const projectedTop =
                pt.isCurrentMonth &&
                typeof pt.projectedMonthEndViews === 'number' &&
                pt.projectedMonthEndViews > pt.views
                  ? yForValue(pt.projectedMonthEndViews)
                  : null;

              return (
                <g
                  key={pt.month}
                  tabIndex={0}
                  role="button"
                  aria-label={`${pt.label}: ${pt.isForecast ? 'approximately ' : ''}${pt.views} views, ${pt.uniqueVisitors} unique visitors`}
                  className="cursor-pointer focus:outline-none"
                  onMouseEnter={() => setSelectedMonth(pt.month)}
                  onFocus={() => setSelectedMonth(pt.month)}
                  onClick={() => setSelectedMonth(pt.month)}
                >
                  {/* Hover/Selected Column Highlight */}
                  {isSelected && (
                    <rect
                      x={colX + 2}
                      y={padTop - 4}
                      width={colWidth - 4}
                      height={plotHeight + 8}
                      rx={6}
                      fill="#801824"
                      fillOpacity={0.05}
                    />
                  )}

                  {/* End-of-Month Pace Extension Cap on Active Current Month */}
                  {projectedTop !== null && (
                    <rect
                      x={barX}
                      y={projectedTop}
                      width={barWidth}
                      height={Math.max(2, barTop - projectedTop)}
                      rx={3}
                      fill="url(#ahuForecastHatch)"
                      stroke="#801824"
                      strokeOpacity={0.65}
                      strokeDasharray="3 2"
                      strokeWidth={1}
                    />
                  )}

                  {/* Main Views Bar */}
                  <rect
                    x={barX}
                    y={barTop}
                    width={barWidth}
                    height={barHeight}
                    rx={4}
                    fill={pt.isForecast ? 'url(#ahuForecastHatch)' : '#801824'}
                    fillOpacity={pt.isForecast ? 1 : isSelected ? 1 : 0.86}
                    stroke={pt.isForecast ? '#801824' : 'none'}
                    strokeOpacity={pt.isForecast ? (isSelected ? 1 : 0.72) : 0}
                    strokeDasharray={pt.isForecast ? '4 2' : undefined}
                    strokeWidth={pt.isForecast ? 1.25 : 0}
                  />

                  {/* Numeric Value Label above Bar/Pace */}
                  <text
                    x={colX + colWidth / 2}
                    y={Math.max(30, (projectedTop ?? barTop) - 6)}
                    textAnchor="middle"
                    fontSize="10"
                    fontWeight="600"
                    fill={pt.isForecast ? '#801824' : '#1D1716'}
                    fontFamily="ui-monospace, SFMono-Regular, Menlo, monospace"
                  >
                    {pt.isForecast
                      ? `~${pt.views}`
                      : projectedTop !== null
                        ? `${pt.views}→${pt.projectedMonthEndViews}`
                        : String(pt.views)}
                  </text>

                  {/* Month X-Axis Label */}
                  <text
                    x={colX + colWidth / 2}
                    y={baselineY + 15}
                    textAnchor="middle"
                    fontSize="10"
                    fontWeight={isSelected ? '700' : '500'}
                    fill={pt.isForecast ? '#801824' : '#5E514C'}
                    fontFamily="ui-monospace, SFMono-Regular, Menlo, monospace"
                  >
                    {pt.label}
                  </text>

                  {pt.isForecast && (
                    <text
                      x={colX + colWidth / 2}
                      y={baselineY + 26}
                      textAnchor="middle"
                      fontSize="8.5"
                      fill="#9E5E6C"
                    >
                      Est.
                    </text>
                  )}
                </g>
              );
            })}

            {/* Unique Visitors Overlaid Line (Recorded Solid) */}
            {actualSegmentPoints.length >= 2 && (
              <polyline
                fill="none"
                stroke="#C93262"
                strokeWidth={2.2}
                strokeLinecap="round"
                strokeLinejoin="round"
                points={actualPolylinePoints}
              />
            )}

            {/* Unique Visitors Overlaid Line (Expected Forecast Dashed) */}
            {forecastPolylinePoints && (
              <polyline
                fill="none"
                stroke="#C93262"
                strokeWidth={2}
                strokeDasharray="5 4"
                strokeLinecap="round"
                strokeLinejoin="round"
                points={forecastPolylinePoints}
              />
            )}

            {/* Unique Visitors Data Dots */}
            {visiblePoints.map((pt, idx) => {
              const cx = padLeft + idx * colWidth + colWidth / 2;
              const cy = yForValue(pt.uniqueVisitors);
              const isSelected = activePoint?.month === pt.month;
              return (
                <circle
                  key={`dot-${pt.month}`}
                  cx={cx}
                  cy={cy}
                  r={isSelected ? 5 : 3.8}
                  fill={pt.isForecast ? '#FFFFFF' : '#C93262'}
                  stroke="#C93262"
                  strokeWidth={pt.isForecast ? 2 : 1.5}
                  className="pointer-events-none"
                />
              );
            })}
          </svg>
        </div>
      )}

      {/* Interactive Selected Month Readout */}
      {activePoint && (
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 px-3.5 py-2.5 rounded-lg bg-white border border-[#EBD8CE] text-xs">
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-mono font-semibold text-[#1D1716]">{activePoint.label}</span>
            <span
              className={`px-2 py-0.5 rounded text-[10px] font-semibold uppercase tracking-wider ${
                activePoint.isForecast
                  ? 'bg-[#FFF0F4] text-[#801824] border border-[#F5C6D6]'
                  : activePoint.isCurrentMonth
                    ? 'bg-[#14532D]/10 text-[#14532D]'
                    : 'bg-[#FFF9F6] text-[#5E514C] border border-[#EBD8CE]'
              }`}
            >
              {activePoint.isForecast
                ? 'Expected Forecast'
                : activePoint.isCurrentMonth
                  ? 'Live Current Month'
                  : 'Recorded Actual'}
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-[#5E514C]">
            <span>
              Views:{' '}
              <strong className="font-mono text-[#1D1716]">
                {activePoint.isForecast ? `~${activePoint.views}` : activePoint.views}
              </strong>
              {activePoint.isCurrentMonth &&
                typeof activePoint.projectedMonthEndViews === 'number' &&
                activePoint.projectedMonthEndViews > activePoint.views && (
                  <span className="text-[#801824] font-semibold">
                    {' '}
                    (Pace: ~{activePoint.projectedMonthEndViews} by month-end)
                  </span>
                )}
              {activePoint.isForecast &&
                activePoint.viewsLow !== undefined &&
                activePoint.viewsHigh !== undefined && (
                  <span>
                    {' '}
                    (range {activePoint.viewsLow}–{activePoint.viewsHigh})
                  </span>
                )}
            </span>
            <span>
              Unique Visitors:{' '}
              <strong className="font-mono text-[#C93262]">
                {activePoint.isForecast
                  ? `~${activePoint.uniqueVisitors}`
                  : activePoint.uniqueVisitors}
              </strong>
              {!activePoint.isForecast ? (
                <span>
                  {' '}
                  ({activePoint.anonymousVisitors ?? 0} guest,{' '}
                  {activePoint.signedInVisitors ?? 0} signed-in)
                </span>
              ) : activePoint.uniqueLow !== undefined && activePoint.uniqueHigh !== undefined ? (
                <span>
                  {' '}
                  (range {activePoint.uniqueLow}–{activePoint.uniqueHigh})
                </span>
              ) : null}
            </span>
          </div>
        </div>
      )}

      {/* Expected to Come Summary Cards */}
      {forecastResult.hasActualData && (
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 text-xs">
          <div className="p-3 rounded-lg bg-white border border-[#EBD8CE]">
            <p className="text-[10px] uppercase tracking-wider text-[#5E514C]">
              This Month Pace ({forecastResult.summary.currentMonthLabel})
            </p>
            <p className="font-mono text-base font-semibold text-[#1D1716] mt-0.5 tabular-nums">
              {forecastResult.summary.currentMonthActualViews} → ~
              {forecastResult.summary.currentMonthProjectedViews} views
            </p>
            <p className="text-[10px] text-[#5E514C]">
              Live MTD views vs projected month finish
            </p>
          </div>

          <div className="p-3 rounded-lg bg-white border border-[#F5C6D6]">
            <p className="text-[10px] uppercase tracking-wider text-[#801824] flex items-center gap-1">
              <TrendingUp className="w-3 h-3" />
              <span>Next Month Expected ({forecastResult.summary.nextMonthLabel})</span>
            </p>
            <p className="font-mono text-base font-semibold text-[#801824] mt-0.5 tabular-nums">
              ~{forecastResult.summary.nextMonthExpectedViews} views · ~
              {forecastResult.summary.nextMonthExpectedUnique} unique
            </p>
            <p className="text-[10px] text-[#5E514C]">
              Expected range: {forecastResult.summary.nextMonthViewsLow}–
              {forecastResult.summary.nextMonthViewsHigh} views
            </p>
          </div>

          <div className="p-3 rounded-lg bg-white border border-[#EBD8CE]">
            <p className="text-[10px] uppercase tracking-wider text-[#14532D]">
              Next {forecastResult.summary.horizonMonths} Mo Expected Total
            </p>
            <p className="font-mono text-base font-semibold text-[#14532D] mt-0.5 tabular-nums">
              ~{forecastResult.summary.horizonTotalExpectedViews.toLocaleString()} views (
              {forecastResult.summary.expectedMonthlyGrowthPercent >= 0 ? '+' : ''}
              {forecastResult.summary.expectedMonthlyGrowthPercent}%/mo)
            </p>
            <p className="text-[10px] text-[#5E514C] truncate" title={forecastResult.summary.basisNote}>
              {forecastResult.summary.basisNote}
            </p>
          </div>
        </div>
      )}
    </div>
  );
};
