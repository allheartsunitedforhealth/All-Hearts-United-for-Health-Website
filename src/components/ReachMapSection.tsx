import React, { useMemo, useState } from 'react';
import { geoNaturalEarth1, geoPath, type GeoPermissibleObjects } from 'd3-geo';
import { feature } from 'topojson-client';
import worldAtlas from 'world-atlas/countries-110m.json';
import usAtlas from 'us-atlas/states-albers-10m.json';
import { ArrowRight, Globe2, MapPin } from 'lucide-react';
import type { ChapterDirectoryEntry, GeographicReachSummary } from '../types';
import {
  getChaptersForRegion,
  getCountryDisplayName,
  getStateAbbreviation,
  getStateFullName,
  isCountryReached,
  isUsStateReached,
} from '../utils/mapReach';

interface ReachMapSectionProps {
  reachSummary: GeographicReachSummary;
  chapters: ChapterDirectoryEntry[];
  onJoinToday: () => void;
  sectionNumber?: string;
}

type MapViewMode = 'both' | 'us' | 'world';

interface SelectedRegion {
  type: 'country' | 'state';
  key: string;
  label: string;
  reached: boolean;
}

interface AtlasFeature {
  type: 'Feature';
  id?: string | number;
  properties: { name?: string };
  geometry: GeoPermissibleObjects;
}

export const ReachMapSection: React.FC<ReachMapSectionProps> = ({
  reachSummary,
  chapters,
  onJoinToday,
  sectionNumber = '02',
}) => {
  const [viewMode, setViewMode] = useState<MapViewMode>('both');
  const [hoveredRegion, setHoveredRegion] = useState<SelectedRegion | null>(null);
  const [selectedRegion, setSelectedRegion] = useState<SelectedRegion | null>({
    type: 'state',
    key: 'MI',
    label: 'Michigan (MI, USA)',
    reached: true,
  });

  const worldPaths = useMemo(() => {
    const topo = worldAtlas as unknown as Parameters<typeof feature>[0] & {
      objects: { countries: Parameters<typeof feature>[1] };
    };
    const collection = feature(topo, topo.objects.countries) as unknown as {
      type: 'FeatureCollection';
      features: AtlasFeature[];
    };
    const filteredFeatures = collection.features.filter(
      (f) => String(f.id) !== '010' && f.properties?.name !== 'Antarctica'
    );
    const filteredCollection = {
      type: 'FeatureCollection',
      features: filteredFeatures,
    } as unknown as GeoPermissibleObjects;

    const projection = geoNaturalEarth1().fitExtent(
      [
        [10, 10],
        [690, 360],
      ],
      filteredCollection
    );
    const pathGen = geoPath(projection);

    return filteredFeatures
      .map((f, idx) => {
        const rawName = f.properties?.name || `Country ${idx}`;
        const d = pathGen(f as unknown as GeoPermissibleObjects) || '';
        return {
          id: String(f.id ?? rawName),
          rawName,
          displayName: getCountryDisplayName(rawName),
          d,
        };
      })
      .filter((item) => item.d.length > 0);
  }, []);

  const usPaths = useMemo(() => {
    const topo = usAtlas as unknown as Parameters<typeof feature>[0] & {
      objects: { states: Parameters<typeof feature>[1] };
    };
    const collection = feature(topo, topo.objects.states) as unknown as {
      type: 'FeatureCollection';
      features: AtlasFeature[];
    };
    const pathGen = geoPath();

    return collection.features
      .map((f, idx) => {
        const fullName = f.properties?.name || `State ${idx}`;
        const abbr = getStateAbbreviation(fullName);
        const d = pathGen(f as unknown as GeoPermissibleObjects) || '';
        return {
          id: String(f.id ?? abbr ?? fullName),
          fullName,
          abbr,
          d,
        };
      })
      .filter((item) => item.d.length > 0);
  }, []);

  const activeRegion = hoveredRegion || selectedRegion;

  const activeChapters = useMemo(() => {
    if (!activeRegion) return [];
    return getChaptersForRegion({
      regionType: activeRegion.type,
      codeOrName: activeRegion.key,
      chapters,
    });
  }, [activeRegion, chapters]);

  const sortedStateRows = useMemo(
    () =>
      reachSummary.states
        .map((abbr) => ({
          abbr,
          fullName: getStateFullName(abbr),
          chapters: getChaptersForRegion({
            regionType: 'state',
            codeOrName: abbr,
            chapters,
          }),
        }))
        .sort((a, b) => a.fullName.localeCompare(b.fullName)),
    [reachSummary.states, chapters]
  );

  const handleSelectCountry = (countryName: string) => {
    const displayName = getCountryDisplayName(countryName);
    const reached = isCountryReached(countryName, reachSummary.countries);
    setSelectedRegion({
      type: 'country',
      key: displayName,
      label: displayName,
      reached,
    });
  };

  const handleSelectState = (abbrOrName: string) => {
    const abbr = getStateAbbreviation(abbrOrName);
    const fullName = getStateFullName(abbr);
    const reached = isUsStateReached(fullName, reachSummary.states);
    setSelectedRegion({
      type: 'state',
      key: abbr,
      label: `${fullName} (${abbr}, USA)`,
      reached,
    });
  };

  return (
    <section
      id="reach-map"
      data-testid="reach-map-section"
      className="scroll-mt-32 py-14 sm:py-20 bg-[#FFFFFF] border-b border-[#EBD8CE]"
    >
      <div className="max-w-7xl mx-auto px-4 sm:px-6 space-y-6 sm:space-y-8">
        {/* Header & Segmented Controls */}
        <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-6">
          <div className="max-w-2xl">
            <p className="font-mono text-xs font-medium uppercase tracking-widest text-[#801824] mb-2 tabular-nums">
              {sectionNumber}. Community Reach
            </p>
            <h2
              className="font-serif text-3xl sm:text-4xl font-semibold tracking-tight text-[#1D1716]"
              style={{ textWrap: 'balance' }}
            >
              Where Our Members &amp; Chapters Are
            </h2>
            <p className="mt-2.5 text-sm sm:text-base text-[#5E514C] leading-relaxed">
              Countries and U.S. states fill in on the map as volunteers, members, and local chapters join from each area.
            </p>
          </div>

          <div className="flex flex-col sm:flex-row sm:items-center gap-4 shrink-0">
            {/* Color Key */}
            <div className="flex items-center gap-4 text-xs text-[#5E514C]">
              <span className="inline-flex items-center gap-2 whitespace-nowrap">
                <span
                  aria-hidden="true"
                  className="w-3.5 h-3.5 rounded-xs bg-[#801824] border border-[#63111B]"
                />
                <span>Reached ({reachSummary.countryCount} / {reachSummary.stateCount})</span>
              </span>
              <span className="inline-flex items-center gap-2 whitespace-nowrap">
                <span
                  aria-hidden="true"
                  className="w-3.5 h-3.5 rounded-xs bg-[#EFE0D8] border border-[#D9C0B4]"
                />
                <span>Not reached yet</span>
              </span>
            </div>

            {/* Segmented View Switch */}
            <div
              role="tablist"
              aria-label="Map view mode"
              className="flex flex-wrap sm:inline-flex items-center gap-1 p-1 bg-[#FDF2EC] border border-[#EBD8CE] rounded-lg w-full sm:w-auto"
            >
              {(
                [
                  { id: 'both', label: 'Both Maps' },
                  { id: 'us', label: `U.S. States (${reachSummary.stateCount})` },
                  { id: 'world', label: `World (${reachSummary.countryCount})` },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  role="tab"
                  aria-selected={viewMode === opt.id}
                  onClick={() => setViewMode(opt.id)}
                  className={`flex-1 sm:flex-initial px-3 py-2 min-h-[40px] text-xs font-semibold rounded-md transition-colors whitespace-nowrap text-center ${
                    viewMode === opt.id
                      ? 'bg-[#801824] text-white'
                      : 'text-[#5E514C] hover:text-[#1D1716]'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Region Inspector Readout */}
        <div
          data-testid="map-region-inspector"
          className="bg-[#FFF9F6] border border-[#EBD8CE] rounded-xl px-4 sm:px-5 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
        >
          {activeRegion ? (
            <>
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm">
                <span className="font-serif font-semibold text-[#1D1716] text-base">
                  {activeRegion.label}
                </span>
                <span aria-hidden="true" className="text-[#EBD8CE]">
                  ·
                </span>
                <span
                  className={`text-xs font-semibold uppercase tracking-wider ${
                    activeRegion.reached ? 'text-[#801824]' : 'text-[#5E514C]'
                  }`}
                >
                  {activeRegion.reached
                    ? 'Colored · Active Member Reach'
                    : 'Uncolored · Awaiting First Member'}
                </span>
                {activeChapters.length > 0 && (
                  <>
                    <span aria-hidden="true" className="text-[#EBD8CE]">
                      ·
                    </span>
                    <span className="text-xs text-[#14532D] font-medium">
                      Approved Chapter{activeChapters.length > 1 ? 's' : ''}:{' '}
                      {activeChapters.map((c) => c.chapterName).join(', ')}
                    </span>
                  </>
                )}
              </div>

              {!activeRegion.reached && (
                <a
                  href="#volunteer"
                  className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#801824] hover:underline underline-offset-4 whitespace-nowrap shrink-0"
                >
                  <span>Be the first member from here</span>
                  <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
                </a>
              )}
            </>
          ) : (
            <p className="text-xs text-[#5E514C]">
              Hover or click any country or U.S. state on the maps below to inspect member reach and active chapters.
            </p>
          )}
        </div>

        {/* Interactive Choropleth Map Grid */}
        <div
          className={`grid gap-6 ${
            viewMode === 'both' ? 'grid-cols-1 lg:grid-cols-2' : 'grid-cols-1'
          }`}
        >
          {(viewMode === 'both' || viewMode === 'world') && (
            <div className="bg-white border border-[#EBD8CE] rounded-2xl overflow-hidden flex flex-col">
              <div className="px-4 sm:px-5 py-3.5 border-b border-[#EBD8CE] bg-[#FFF9F6] flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 shrink-0">
                  <Globe2 className="w-4 h-4 text-[#801824] shrink-0" aria-hidden="true" />
                  <h3 className="font-serif text-lg font-semibold text-[#1D1716]">
                    Global Reach Map
                  </h3>
                </div>
                <span className="font-mono text-xs font-semibold text-[#801824] tabular-nums whitespace-nowrap">
                  {reachSummary.countryCount}{' '}
                  {reachSummary.countryCount === 1 ? 'country' : 'countries'} colored
                </span>
              </div>

              <div className="p-4 sm:p-5 flex-1 flex items-center justify-center bg-[#FFF9F6]/50">
                <svg
                  viewBox="0 0 700 370"
                  role="img"
                  data-testid="world-reach-svg"
                  aria-label={`World map with ${reachSummary.countryCount} reached countries colored crimson`}
                  className="w-full h-auto max-h-[380px] select-none"
                >
                  {worldPaths.map((country) => {
                    const reached = isCountryReached(
                      country.rawName,
                      reachSummary.countries
                    );
                    const isSelected =
                      selectedRegion?.type === 'country' &&
                      selectedRegion.key.toLowerCase() ===
                        country.displayName.toLowerCase();

                    return (
                      <path
                        key={country.id}
                        d={country.d}
                        tabIndex={0}
                        role="button"
                        data-region-name={country.displayName}
                        data-reached={reached ? 'true' : 'false'}
                        aria-label={`${country.displayName}: ${
                          reached ? 'Reached by members' : 'Not reached yet'
                        }`}
                        fill={
                          reached
                            ? isSelected
                              ? '#5D1019'
                              : '#801824'
                            : isSelected
                              ? '#DEC6BA'
                              : '#EFE0D8'
                        }
                        stroke={isSelected ? '#1D1716' : '#FFFFFF'}
                        strokeWidth={isSelected ? 1.5 : 0.65}
                        className="cursor-pointer transition-colors duration-150 focus:outline-none"
                        onMouseEnter={() =>
                          setHoveredRegion({
                            type: 'country',
                            key: country.displayName,
                            label: country.displayName,
                            reached,
                          })
                        }
                        onMouseLeave={() => setHoveredRegion(null)}
                        onClick={() => handleSelectCountry(country.rawName)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' || e.key === ' ') {
                            e.preventDefault();
                            handleSelectCountry(country.rawName);
                          }
                        }}
                      >
                        <title>
                          {country.displayName} —{' '}
                          {reached ? 'Reached' : 'Not reached yet'}
                        </title>
                      </path>
                    );
                  })}
                </svg>
              </div>
            </div>
          )}

          {(viewMode === 'both' || viewMode === 'us') && (
            <div className="bg-white border border-[#EBD8CE] rounded-2xl overflow-hidden flex flex-col">
              <div className="px-4 sm:px-5 py-3.5 border-b border-[#EBD8CE] bg-[#FFF9F6] flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 shrink-0">
                  <MapPin className="w-4 h-4 text-[#801824] shrink-0" aria-hidden="true" />
                  <h3 className="font-serif text-lg font-semibold text-[#1D1716]">
                    United States Reach Map
                  </h3>
                </div>
                <span className="font-mono text-xs font-semibold text-[#801824] tabular-nums whitespace-nowrap">
                  {reachSummary.stateCount} / 50 states colored
                </span>
              </div>

              <div className="p-4 sm:p-5 flex-1 flex items-center justify-center bg-[#FFF9F6]/50">
                <svg
                  viewBox="0 0 975 610"
                  role="img"
                  data-testid="us-reach-svg"
                  aria-label={`United States map with ${reachSummary.stateCount} reached states colored crimson`}
                  className="w-full h-auto max-h-[380px] select-none"
                >
                  {usPaths.map((st) => {
                    const reached = isUsStateReached(
                      st.fullName,
                      reachSummary.states
                    );
                    const isSelected =
                      selectedRegion?.type === 'state' &&
                      selectedRegion.key.toUpperCase() === st.abbr.toUpperCase();

                    return (
                      <path
                        key={st.id}
                        d={st.d}
                        tabIndex={0}
                        role="button"
                        data-state-abbr={st.abbr}
                        data-reached={reached ? 'true' : 'false'}
                        aria-label={`${st.fullName} (${st.abbr}): ${
                          reached ? 'Reached by members' : 'Not reached yet'
                        }`}
                        fill={
                          reached
                            ? isSelected
                              ? '#5D1019'
                              : '#801824'
                            : isSelected
                              ? '#DEC6BA'
                              : '#EFE0D8'
                        }
                        stroke={isSelected ? '#1D1716' : '#FFFFFF'}
                        strokeWidth={isSelected ? 2.4 : 1.05}
                        className="cursor-pointer transition-colors duration-150 focus:outline-none"
                        onMouseEnter={() =>
                          setHoveredRegion({
                            type: 'state',
                            key: st.abbr,
                            label: `${st.fullName} (${st.abbr}, USA)`,
                            reached,
                          })
                        }
                        onMouseLeave={() => setHoveredRegion(null)}
                        onClick={() => handleSelectState(st.abbr)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' || e.key === ' ') {
                            e.preventDefault();
                            handleSelectState(st.abbr);
                          }
                        }}
                      >
                        <title>
                          {st.fullName} ({st.abbr}) —{' '}
                          {reached ? 'Reached' : 'Not reached yet'}
                        </title>
                      </path>
                    );
                  })}
                </svg>
              </div>
            </div>
          )}
        </div>

        {/* Clickable Reached Countries & States Lists */}
        <div className="bg-white border border-[#EBD8CE] rounded-2xl p-4 sm:p-6 space-y-6">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 sm:gap-8">
            <div className="lg:col-span-4 space-y-3">
              <div className="flex items-center justify-between border-b border-[#EBD8CE] pb-2.5">
                <h3 className="font-serif text-lg font-semibold text-[#1D1716]">
                  Countries Reached
                </h3>
                <span className="font-mono text-xs font-semibold text-[#801824] tabular-nums">
                  {reachSummary.countryCount} total
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {reachSummary.countries.map((country) => {
                  const isActive =
                    selectedRegion?.type === 'country' &&
                    selectedRegion.key.toLowerCase() === country.toLowerCase();
                  return (
                    <button
                      key={country}
                      type="button"
                      onClick={() => handleSelectCountry(country)}
                      className={`px-3.5 py-2.5 min-h-[44px] rounded-lg border text-left text-xs font-semibold transition-colors flex items-center justify-between gap-2 ${
                        isActive
                          ? 'bg-[#801824] border-[#801824] text-white'
                          : 'bg-[#FFF9F6] border-[#EBD8CE] text-[#1D1716] hover:border-[#801824]'
                      }`}
                    >
                      <span className="truncate">{country}</span>
                      <span
                        className={`text-[10px] font-mono uppercase tracking-wider shrink-0 ${
                          isActive ? 'text-white/85' : 'text-[#801824]'
                        }`}
                      >
                        Active
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="lg:col-span-8 space-y-3">
              <div className="flex items-center justify-between border-b border-[#EBD8CE] pb-2.5">
                <h3 className="font-serif text-lg font-semibold text-[#1D1716]">
                  U.S. States Reached
                </h3>
                <span className="font-mono text-xs font-semibold text-[#801824] tabular-nums">
                  {reachSummary.stateCount} / 50
                </span>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-5 gap-2">
                {sortedStateRows.map((row) => {
                  const isActive =
                    selectedRegion?.type === 'state' &&
                    selectedRegion.key.toUpperCase() === row.abbr.toUpperCase();
                  return (
                    <button
                      key={row.abbr}
                      type="button"
                      onClick={() => handleSelectState(row.abbr)}
                      className={`px-3 py-2 min-h-[44px] rounded-lg border text-left transition-colors ${
                        isActive
                          ? 'bg-[#801824] border-[#801824] text-white'
                          : 'bg-[#FFF9F6] border-[#EBD8CE] text-[#1D1716] hover:border-[#801824]'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-1">
                        <span className="font-mono text-xs font-semibold tabular-nums">
                          {row.abbr}
                        </span>
                        {row.chapters.length > 0 && (
                          <span
                            className={`text-[10px] font-medium ${
                              isActive ? 'text-white/90' : 'text-[#801824]'
                            }`}
                          >
                            Chapter
                          </span>
                        )}
                      </div>
                      <p
                        className={`text-[11px] truncate ${
                          isActive ? 'text-white/90' : 'text-[#5E514C]'
                        }`}
                      >
                        {row.fullName}
                      </p>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          <div className="pt-4 border-t border-[#EBD8CE] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <p className="text-xs text-[#5E514C]">
              Live map updates automatically whenever a member signs up, logs their city/state/country, or launches an approved chapter.
            </p>
            <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5 sm:gap-3 shrink-0 w-full sm:w-auto">
              <button
                type="button"
                onClick={onJoinToday}
                className="w-full sm:w-auto px-4 py-2.5 min-h-[44px] bg-[#801824] text-white text-xs font-semibold rounded-lg hover:bg-[#63111B] transition-colors text-center"
              >
                Join Free &amp; Color Your State
              </button>
              <a
                href="#volunteer"
                className="w-full sm:w-auto px-4 py-2.5 min-h-[44px] inline-flex items-center justify-center bg-[#FFF9F6] border border-[#EBD8CE] text-[#1D1716] text-xs font-semibold rounded-lg hover:border-[#801824] transition-colors text-center"
              >
                Volunteer Sign-Up
              </a>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
};
