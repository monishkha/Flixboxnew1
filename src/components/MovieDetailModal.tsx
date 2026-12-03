import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  Check,
  Film,
  Play,
  Plus,
  RefreshCw,
  Star,
  User,
} from 'lucide-react';
import { OttPlatform, getOttTokens } from '../constants/platforms';
import { loadBrowseData, loadSeriesDetail } from '../services/api';
import {
  CatalogItem,
  ContinueWatchingEntry,
  SeriesEpisode,
  castFromItem,
  directorFromItem,
  getTmdbId,
  imageUrl,
  isSeriesItem,
} from '../types/catalog';
import { MovieCard } from './MovieCard';
import { OttBrandMark } from './OttRail';

interface MovieDetailModalProps {
  item: CatalogItem;
  platform: OttPlatform;
  isSaved: boolean;
  resumeEntry?: ContinueWatchingEntry;
  onToggleSaved: (item: CatalogItem) => void;
  onClose: () => void;
  onPlay: (params: {
    item: CatalogItem;
    season?: number;
    episode?: number;
    seriesEpisodes: SeriesEpisode[];
    initialPositionMs: number;
  }) => void;
  onSelectRelated: (item: CatalogItem) => void;
}

export const MovieDetailModal: React.FC<MovieDetailModalProps> = ({
  item,
  platform,
  isSaved,
  resumeEntry,
  onToggleSaved,
  onClose,
  onPlay,
  onSelectRelated,
}) => {
  const series = isSeriesItem(item);
  const tokens = getOttTokens(platform);
  const isNetflix = platform.id === 'netflix';
  const isPrime = platform.id === 'prime';
  const isZee5 = platform.id === 'zee5';

  const [selectedTab, setSelectedTab] = useState<'episodes' | 'related' | 'details'>(
    series ? 'episodes' : 'related',
  );
  const [seriesEpisodes, setSeriesEpisodes] = useState<SeriesEpisode[]>([]);
  const [seriesSeasons, setSeriesSeasons] = useState<number[]>([]);
  const [selectedSeason, setSelectedSeason] = useState<number>(1);
  const [seriesLoading, setSeriesLoading] = useState(false);
  const [seriesError, setSeriesError] = useState<string | null>(null);

  const [relatedItems, setRelatedItems] = useState<CatalogItem[]>([]);
  const [relatedLoading, setRelatedLoading] = useState(false);

  useEffect(() => {
    setSelectedTab(series ? 'episodes' : 'related');
    setSeriesEpisodes([]);
    setSeriesSeasons([]);
    setSelectedSeason(resumeEntry?.season ?? 1);
  }, [item.id, series, resumeEntry?.season]);

  const fetchSeriesEpisodes = useCallback(async () => {
    if (!series) return;
    setSeriesLoading(true);
    setSeriesError(null);
    try {
      const meta = await loadSeriesDetail(item);
      setSeriesEpisodes(meta.episodes);
      const visibleSeasons = meta.seasons.filter((s) => s > 0);
      const seasons = visibleSeasons.length > 0 ? visibleSeasons : meta.seasons;
      setSeriesSeasons(seasons);
      if (seasons.length > 0 && !seasons.includes(selectedSeason)) {
        setSelectedSeason(seasons[0]);
      }
    } catch {
      setSeriesError('Episodes could not be loaded.');
    } finally {
      setSeriesLoading(false);
    }
  }, [item, series, selectedSeason]);

  useEffect(() => {
    if (series) {
      fetchSeriesEpisodes();
    }
  }, [series, fetchSeriesEpisodes]);

  useEffect(() => {
    let active = true;
    setRelatedLoading(true);
    loadBrowseData(series ? 'series' : 'movie', platform.apiBrand, 'All', 20)
      .then((list) => {
        if (!active) return;
        const currentId = getTmdbId(item);
        setRelatedItems(
          list
            .filter((x) => getTmdbId(x) !== currentId && x.id !== item.id)
            .slice(0, 14),
        );
      })
      .catch(() => {
        if (active) setRelatedItems([]);
      })
      .finally(() => {
        if (active) setRelatedLoading(false);
      });
    return () => {
      active = false;
    };
  }, [item, platform.apiBrand, series]);

  const seasonEpisodes = useMemo(
    () =>
      seriesEpisodes
        .filter((e) => e.season === selectedSeason)
        .sort((a, b) => a.episode - b.episode),
    [seriesEpisodes, selectedSeason],
  );

  const hasResume =
    (resumeEntry?.positionMs ?? 0) > 0 ||
    (series &&
      resumeEntry?.season !== undefined &&
      resumeEntry?.episode !== undefined);

  const backdrop = imageUrl(item.backdropPath || item.posterPath, 1280);
  const poster = imageUrl(item.posterPath, 500);
  const release = String(
    item.raw.release_date ?? item.raw.first_air_date ?? item.year ?? '',
  );
  const runtimeRaw =
    item.raw.runtime ??
    (Array.isArray(item.raw.episode_run_time)
      ? item.raw.episode_run_time[0]
      : null);
  const cast = castFromItem(item.raw);
  const director = directorFromItem(item.raw);

  const startPrimaryPlayback = () => {
    const startSeason = series
      ? resumeEntry?.season ?? seriesSeasons[0] ?? 1
      : undefined;
    const startEpisode = series ? resumeEntry?.episode ?? 1 : undefined;
    onPlay({
      item,
      season: startSeason,
      episode: startEpisode,
      seriesEpisodes,
      initialPositionMs: resumeEntry?.positionMs ?? 0,
    });
  };

  return (
    <div
      style={{ backgroundColor: tokens.detailSurface }}
      className="fixed inset-0 z-40 overflow-y-auto animate-fade-in"
    >
      {/* Top sticky close bar */}
      <div className="sticky top-0 z-20 flex items-center justify-between px-4 sm:px-6 h-14 bg-gradient-to-b from-black/85 to-transparent pointer-events-none">
        <button
          type="button"
          onClick={onClose}
          className="pointer-events-auto p-2 rounded-full bg-black/60 hover:bg-black/90 text-white border border-white/15 cursor-pointer"
          title="Back"
        >
          <ArrowLeft size={20} />
        </button>
      </div>

      {/* Hero Backdrop */}
      <div className="-mt-14 relative h-[280px] sm:h-[400px] lg:h-[470px] w-full overflow-hidden bg-[#10121C]">
        {backdrop ? (
          <img
            src={backdrop}
            alt={item.title}
            className="w-full h-full object-cover object-center"
          />
        ) : poster ? (
          <img
            src={poster}
            alt={item.title}
            className="w-full h-full object-cover object-center opacity-50 blur-sm"
          />
        ) : null}
        <div
          style={{
            background: `linear-gradient(180deg, rgba(0,0,0,0.25) 0%, ${tokens.detailSurface} 100%)`,
          }}
          className="absolute inset-0"
        />
      </div>

      {/* Content */}
      <div className="max-w-6xl mx-auto px-4 sm:px-8 -mt-20 relative z-10 pb-14">
        <div className="flex flex-col sm:flex-row gap-6 items-start">
          {poster && (
            <img
              src={poster}
              alt={item.title}
              className="hidden sm:block w-36 md:w-44 aspect-[2/3] object-cover rounded-xl shadow-2xl border border-white/15 shrink-0"
            />
          )}

          <div className="flex-1 min-w-0">
            <div className="mb-2 flex items-center gap-2.5">
              <OttBrandMark platform={platform} size={24} />
              <span
                style={{ color: platform.color }}
                className="text-[11px] font-extrabold tracking-[0.2em] uppercase"
              >
                {platform.name}
              </span>
            </div>

            <h1 className="text-2xl sm:text-4xl font-black text-white leading-tight">
              {item.title}
            </h1>

            <div className="mt-3 flex flex-wrap items-center gap-2 text-xs font-bold">
              {item.voteAverage !== null && item.voteAverage > 0 && (
                <span className="px-2.5 py-1 rounded-md bg-white/10 text-[#FBBF24] inline-flex items-center gap-1">
                  <Star size={12} className="fill-[#FBBF24]" />
                  {item.voteAverage.toFixed(1)} TMDB
                </span>
              )}
              {item.year && (
                <span className="px-2.5 py-1 rounded-md bg-white/10 text-white/90">
                  {item.year}
                </span>
              )}
              <span className="px-2.5 py-1 rounded-md bg-white/10 text-white/90">
                {series ? 'TV Series' : 'Movie'}
              </span>
              <span className="px-2 py-1 rounded-md border border-white/20 text-white/75 text-[10px]">
                HD
              </span>
            </div>

            {/* Action Buttons */}
            <div className="mt-5 flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={startPrimaryPlayback}
                style={{
                  backgroundColor:
                    platform.id === 'apple' ? '#FFFFFF' : platform.color,
                  color:
                    platform.id === 'apple' || platform.id === 'prime'
                      ? '#05070B'
                      : '#FFFFFF',
                  borderRadius: isNetflix ? '3px' : isZee5 ? '24px' : '10px',
                }}
                className="px-7 py-3 font-extrabold text-sm flex items-center gap-2 shadow-lg hover:brightness-110 cursor-pointer"
              >
                <Play
                  size={18}
                  className={
                    platform.id === 'apple' || platform.id === 'prime'
                      ? 'fill-[#05070B]'
                      : 'fill-white'
                  }
                />
                {hasResume
                  ? series && resumeEntry?.season
                    ? `Resume S${resumeEntry.season} E${resumeEntry.episode ?? 1}`
                    : 'Resume'
                  : isPrime
                    ? 'Watch now'
                    : 'Play'}
              </button>

              <button
                type="button"
                onClick={() => onToggleSaved(item)}
                style={{
                  borderColor: isSaved
                    ? platform.color
                    : 'rgba(255,255,255,0.2)',
                  color: isSaved ? platform.color : '#FFFFFF',
                  borderRadius: isNetflix ? '3px' : isZee5 ? '24px' : '10px',
                }}
                className="px-5 py-3 border font-bold text-sm flex items-center gap-2 bg-white/5 hover:bg-white/10 cursor-pointer"
              >
                {isSaved ? <Check size={17} /> : <Plus size={17} />}
                {isSaved
                  ? 'Added to My List'
                  : isPrime
                    ? 'Watchlist'
                    : 'My List'}
              </button>
            </div>
          </div>
        </div>

        {/* Overview */}
        <div className="mt-7">
          <p
            style={{ color: isZee5 ? platform.color : '#9298A7' }}
            className="text-[10px] font-extrabold tracking-[0.18em] uppercase mb-2"
          >
            {isPrime
              ? 'ABOUT THIS TITLE'
              : isZee5
                ? 'THE STORY'
                : 'OVERVIEW'}
          </p>
          <p className="text-[#D1D4DD] text-sm sm:text-base leading-relaxed">
            {item.overview ||
              'A new story to discover. Open the catalogue for more details.'}
          </p>
        </div>

        {/* Release / Duration / Format Bar */}
        <div className="mt-6 py-4 border-y border-white/10 grid grid-cols-3 gap-4">
          <div>
            <p className="text-[10px] font-extrabold tracking-widest text-[#9298A7] uppercase">
              RELEASE
            </p>
            <p className="mt-1 text-white text-sm font-semibold">
              {release || '—'}
            </p>
          </div>
          <div>
            <p className="text-[10px] font-extrabold tracking-widest text-[#9298A7] uppercase">
              DURATION
            </p>
            <p className="mt-1 text-white text-sm font-semibold">
              {runtimeRaw
                ? typeof runtimeRaw === 'number'
                  ? `${runtimeRaw} min`
                  : String(runtimeRaw)
                : series
                  ? 'Series'
                  : 'Feature'}
            </p>
          </div>
          <div>
            <p className="text-[10px] font-extrabold tracking-widest text-[#9298A7] uppercase">
              FORMAT
            </p>
            <p className="mt-1 text-white text-sm font-semibold">
              {series ? 'TV Series' : 'Movie'}
            </p>
          </div>
        </div>

        {/* Tabs */}
        <div className="mt-5 flex items-center gap-6 border-b border-white/10">
          {series && (
            <button
              type="button"
              onClick={() => setSelectedTab('episodes')}
              style={{
                borderColor:
                  selectedTab === 'episodes' ? platform.color : 'transparent',
              }}
              className={`pb-3 text-sm font-extrabold border-b-2 cursor-pointer transition-colors ${
                selectedTab === 'episodes'
                  ? 'text-white'
                  : 'text-[#9298A7] hover:text-white'
              }`}
            >
              Episodes
            </button>
          )}
          <button
            type="button"
            onClick={() => setSelectedTab('related')}
            style={{
              borderColor:
                selectedTab === 'related' ? platform.color : 'transparent',
            }}
            className={`pb-3 text-sm font-extrabold border-b-2 cursor-pointer transition-colors ${
              selectedTab === 'related'
                ? 'text-white'
                : 'text-[#9298A7] hover:text-white'
            }`}
          >
            More Like This
          </button>
          <button
            type="button"
            onClick={() => setSelectedTab('details')}
            style={{
              borderColor:
                selectedTab === 'details' ? platform.color : 'transparent',
            }}
            className={`pb-3 text-sm font-extrabold border-b-2 cursor-pointer transition-colors ${
              selectedTab === 'details'
                ? 'text-white'
                : 'text-[#9298A7] hover:text-white'
            }`}
          >
            More Details
          </button>
        </div>

        {/* Tab Body */}
        <div className="mt-6">
          {selectedTab === 'episodes' && series && (
            <div>
              <div className="flex items-center justify-between mb-4">
                <h3 className="text-white font-bold text-lg">Episodes</h3>
                {seriesSeasons.length > 0 && (
                  <select
                    value={selectedSeason}
                    onChange={(e) => setSelectedSeason(Number(e.target.value))}
                    className="px-3.5 py-2 rounded-lg bg-[#20232C] text-white text-sm font-semibold border border-white/15 focus:outline-none cursor-pointer"
                  >
                    {seriesSeasons.map((s) => (
                      <option key={s} value={s}>
                        Season {s}
                      </option>
                    ))}
                  </select>
                )}
              </div>

              {seriesLoading ? (
                <div className="py-10 flex justify-center">
                  <div
                    style={{ borderTopColor: platform.color }}
                    className="w-8 h-8 rounded-full border-2 border-white/20 animate-spin"
                  />
                </div>
              ) : seriesError ? (
                <div className="py-6 flex items-center justify-between bg-white/5 rounded-xl px-4">
                  <p className="text-[#9298A7] text-sm">{seriesError}</p>
                  <button
                    type="button"
                    onClick={fetchSeriesEpisodes}
                    className="p-2 rounded-lg hover:bg-white/10 text-white cursor-pointer"
                  >
                    <RefreshCw size={18} />
                  </button>
                </div>
              ) : seasonEpisodes.length === 0 ? (
                <p className="text-[#9298A7] text-sm py-4">
                  No episodes available for this season.
                </p>
              ) : (
                <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-3.5">
                  {seasonEpisodes.map((ep) => {
                    const thumb = imageUrl(ep.thumbnail, 780) || backdrop;
                    const epResume =
                      resumeEntry?.season === ep.season &&
                      resumeEntry?.episode === ep.episode
                        ? resumeEntry.positionMs
                        : 0;
                    return (
                      <button
                        key={`${ep.season}-${ep.episode}`}
                        type="button"
                        onClick={() =>
                          onPlay({
                            item,
                            season: ep.season,
                            episode: ep.episode,
                            seriesEpisodes,
                            initialPositionMs: epResume,
                          })
                        }
                        className="text-left group cursor-pointer focus:outline-none"
                      >
                        <div className="relative aspect-video rounded-xl overflow-hidden bg-[#151822] border border-white/10">
                          {thumb ? (
                            <img
                              src={thumb}
                              alt={ep.title}
                              loading="lazy"
                              className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-200"
                            />
                          ) : (
                            <div className="w-full h-full flex items-center justify-center text-white/30">
                              <Film size={24} />
                            </div>
                          )}
                          <div className="absolute inset-0 bg-black/25 group-hover:bg-black/10 flex items-center justify-center transition-colors">
                            <div className="w-10 h-10 rounded-full bg-black/60 border border-white/30 flex items-center justify-center text-white group-hover:scale-110 transition-transform">
                              <Play size={18} className="fill-white ml-0.5" />
                            </div>
                          </div>
                        </div>
                        <p
                          style={{ color: platform.color }}
                          className="mt-2 text-[10px] font-extrabold tracking-widest uppercase"
                        >
                          EPISODE {ep.episode}
                        </p>
                        <p className="mt-0.5 text-white text-xs sm:text-sm font-semibold truncate">
                          {ep.title}
                        </p>
                        {ep.overview && (
                          <p className="text-[#9298A7] text-[11px] truncate">
                            {ep.overview}
                          </p>
                        )}
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {selectedTab === 'related' && (
            <div>
              {relatedLoading ? (
                <div className="flex gap-3 overflow-hidden">
                  {Array.from({ length: 6 }).map((_, i) => (
                    <div
                      key={i}
                      className="w-[140px] aspect-[2/3] rounded-xl ott-shimmer shrink-0"
                    />
                  ))}
                </div>
              ) : relatedItems.length === 0 ? (
                <p className="text-[#9298A7] text-sm">
                  Explore more titles from {platform.name} on the home feed.
                </p>
              ) : (
                <div className="grid grid-cols-2 sm:grid-cols-4 md:grid-cols-5 lg:grid-cols-6 gap-3.5">
                  {relatedItems.map((rel, idx) => (
                    <MovieCard
                      key={`${rel.id}-${idx}`}
                      item={rel}
                      platformId={platform.id}
                      fullWidth
                      onTap={onSelectRelated}
                    />
                  ))}
                </div>
              )}
            </div>
          )}

          {selectedTab === 'details' && (
            <div className="space-y-6">
              {item.voteAverage !== null && (
                <div>
                  <p className="text-[10px] font-extrabold tracking-[0.16em] text-[#9298A7] uppercase mb-2">
                    REVIEW RATINGS
                  </p>
                  <div className="flex items-end gap-2">
                    <span className="text-4xl font-black text-white leading-none">
                      {item.voteAverage.toFixed(1)}
                    </span>
                    <span className="text-xs font-bold text-[#9298A7] pb-1">
                      TMDB
                    </span>
                  </div>
                </div>
              )}

              {cast.length > 0 && (
                <div>
                  <h4 className="text-white font-bold text-sm mb-3">Cast</h4>
                  <div className="flex gap-3 overflow-x-auto no-scrollbar pb-1">
                    {cast.map((person, idx) => {
                      const img = imageUrl(
                        String(person.profile_path ?? ''),
                        185,
                      );
                      return (
                        <div
                          key={idx}
                          className="w-24 shrink-0 text-center space-y-1.5"
                        >
                          <div className="w-16 h-16 mx-auto rounded-full overflow-hidden bg-white/10 flex items-center justify-center border border-white/10">
                            {img ? (
                              <img
                                src={img}
                                alt={String(person.name ?? '')}
                                className="w-full h-full object-cover"
                              />
                            ) : (
                              <User size={22} className="text-white/40" />
                            )}
                          </div>
                          <p className="text-white text-xs font-semibold truncate">
                            {String(person.name ?? '')}
                          </p>
                          {typeof person.character === 'string' && person.character && (
                            <p className="text-[#9298A7] text-[10px] truncate">
                              {person.character}
                            </p>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              {director.length > 0 && (
                <div>
                  <h4 className="text-white font-bold text-sm mb-2">Director</h4>
                  <div className="flex flex-wrap gap-2">
                    {director.map((d, idx) => (
                      <span
                        key={idx}
                        className="px-3 py-1.5 rounded-lg bg-white/10 text-white text-xs font-semibold"
                      >
                        {String(d.name ?? '')}
                      </span>
                    ))}
                  </div>
                </div>
              )}

              {cast.length === 0 && director.length === 0 && (
                <p className="text-[#9298A7] text-xs">
                  Cast and crew credits are not available for this title.
                </p>
              )}
            </div>
          )}
        </div>

        <div className="mt-8 pt-4 border-t border-white/10 text-[#9298A7] text-[11px]">
          Available in your {platform.name} catalogue
        </div>
      </div>
    </div>
  );
};
