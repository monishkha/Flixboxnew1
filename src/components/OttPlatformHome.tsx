import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Bookmark,
  Check,
  ChevronLeft,
  ChevronRight,
  Globe,
  Info,
  Play,
  Plus,
  RefreshCw,
  Search,
  Star,
} from 'lucide-react';
import {
  OttPlatform,
  ZEE5_LANGUAGES,
  getOttTokens,
} from '../constants/platforms';
import {
  loadBrandLanguageMerged,
  loadBrowseData,
  loadDashboardCategories,
} from '../services/api';
import {
  CatalogItem,
  ContinueWatchingEntry,
  genreNamesFromItem,
  getTmdbId,
  imageUrl,
  isSeriesItem,
  matchesProviderCategory,
  matchesZee5Universe,
  parseCatalogItem,
  releaseDateMs,
} from '../types/catalog';
import { MovieCard } from './MovieCard';
import { OttBrandMark } from './OttRail';

interface OttPlatformHomeProps {
  platform: OttPlatform;
  worldRegion: boolean;
  onToggleWorldRegion: () => void;
  continueWatching: ContinueWatchingEntry[];
  savedIds: Set<string>;
  onToggleSaved: (item: CatalogItem) => void;
  onOpenSearch: (catalog: CatalogItem[]) => void;
  onOpenDetail: (item: CatalogItem, resume?: ContinueWatchingEntry) => void;
  onResumeEntry: (entry: ContinueWatchingEntry, item: CatalogItem) => void;
  onExploreAll: (title: string, items: CatalogItem[]) => void;
}

const BROWSE_TABS: Record<string, string[]> = {
  netflix: ['All', 'TV Shows', 'Movies', 'New & Popular', 'My List'],
  prime: ['Home', 'Movies', 'TV shows', 'Kids'],
  hotstar: ['For You', 'Movies', 'TV Shows', 'Sports', 'Disney', 'Kids', 'Sparks'],
  sonyliv: ['All', 'Movies', 'TV Shows', 'Sports', 'Originals'],
  discovery: ['Home', 'Movies', 'TV Series'],
  aha: ['Home', 'Movies', 'Series', 'Originals', 'Tamil', 'Kids'],
};

const ZEE5_UNIVERSES = ['Premium', 'Free 5', 'KidZ', 'TV', 'Sports'] as const;

interface ShelfRowProps {
  title: string;
  items: CatalogItem[];
  platformId: string;
  accentColor: string;
  ranked?: boolean;
  onTap: (item: CatalogItem) => void;
  onExplore?: () => void;
  continueEntries?: ContinueWatchingEntry[];
}

const ShelfRow: React.FC<ShelfRowProps> = ({
  title,
  items,
  platformId,
  accentColor,
  ranked = false,
  onTap,
  onExplore,
  continueEntries,
}) => {
  const rowRef = useRef<HTMLDivElement | null>(null);
  if (items.length === 0) return null;

  const scrollBy = (dx: number) => {
    rowRef.current?.scrollBy({ left: dx, behavior: 'smooth' });
  };

  return (
    <section className="mt-6">
      <div className="px-4 sm:px-6 flex items-center justify-between mb-3">
        <div className="flex items-center gap-2.5">
          {ranked && platformId === 'netflix' && (
            <span className="px-1.5 py-0.5 rounded-[2px] bg-[#E50914] text-white text-[10px] font-black tracking-wider">
              TOP 10
            </span>
          )}
          <h2 className="text-white text-base sm:text-lg font-extrabold tracking-tight">
            {title}
          </h2>
        </div>

        <div className="flex items-center gap-2">
          <div className="hidden sm:flex items-center gap-1">
            <button
              type="button"
              onClick={() => scrollBy(-460)}
              className="w-7 h-7 rounded-full bg-white/5 hover:bg-white/15 flex items-center justify-center text-white/80 cursor-pointer"
              title="Scroll left"
            >
              <ChevronLeft size={16} />
            </button>
            <button
              type="button"
              onClick={() => scrollBy(460)}
              className="w-7 h-7 rounded-full bg-white/5 hover:bg-white/15 flex items-center justify-center text-white/80 cursor-pointer"
              title="Scroll right"
            >
              <ChevronRight size={16} />
            </button>
          </div>
          {onExplore && (
            <button
              type="button"
              onClick={onExplore}
              style={{ color: accentColor }}
              className="text-xs font-bold hover:brightness-125 cursor-pointer"
            >
              See all
            </button>
          )}
        </div>
      </div>

      <div
        ref={rowRef}
        className="flex items-start gap-3 overflow-x-auto no-scrollbar px-4 sm:px-6 pb-1"
      >
        {items.map((item, idx) => {
          let cwProps:
            | { positionMs: number; durationMs: number; subtitle?: string }
            | undefined;
          if (continueEntries) {
            const match = continueEntries.find(
              (c) =>
                c.id === getTmdbId(item) &&
                isSeriesItem(parseCatalogItem(c.item)) === isSeriesItem(item),
            );
            if (match) {
              const mins = Math.floor((match.positionMs || 0) / 60000);
              const subtitle =
                match.season !== undefined && match.episode !== undefined
                  ? `S${match.season} · E${match.episode} · Resume`
                  : mins > 0
                    ? `Continue from ${mins}m`
                    : 'Resume watching';
              cwProps = {
                positionMs: match.positionMs,
                durationMs: match.durationMs,
                subtitle,
              };
            }
          }

          return (
            <MovieCard
              key={`${title}-${item.type}-${item.id}-${idx}`}
              item={item}
              platformId={platformId}
              rank={ranked ? idx + 1 : undefined}
              continueProgress={cwProps}
              onTap={onTap}
            />
          );
        })}
      </div>
    </section>
  );
};

export const OttPlatformHome: React.FC<OttPlatformHomeProps> = ({
  platform,
  worldRegion,
  onToggleWorldRegion,
  continueWatching,
  savedIds,
  onToggleSaved,
  onOpenSearch,
  onOpenDetail,
  onResumeEntry,
  onExploreAll,
}) => {
  const tokens = getOttTokens(platform);
  const supportsWorldRegion = !['apple', 'sonyliv', 'discovery', 'aha', 'hotstar'].includes(
    platform.id,
  );

  const [movies, setMovies] = useState<CatalogItem[]>([]);
  const [series, setSeries] = useState<CatalogItem[]>([]);
  const [genreShelves, setGenreShelves] = useState<Record<string, CatalogItem[]>>({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [selectedTab, setSelectedTab] = useState<string>('All');
  const [appleGenre, setAppleGenre] = useState<string>('All');
  const [zee5Universe, setZee5Universe] = useState<string>('Premium');
  const [zee5Language, setZee5Language] = useState<string | null>(null);
  const [zee5LangItems, setZee5LangItems] = useState<CatalogItem[]>([]);
  const [zee5LangLoading, setZee5LangLoading] = useState(false);

  const [heroIdx, setHeroIdx] = useState(0);

  const fetchBrandCatalog = useCallback(async () => {
    setLoading(true);
    setError(null);
    setSelectedTab(BROWSE_TABS[platform.id]?.[0] ?? 'All');
    setAppleGenre('All');
    setZee5Universe('Premium');
    setZee5Language(null);
    setZee5LangItems([]);
    setHeroIdx(0);

    try {
      const [catsRes, movRes, serRes] = await Promise.allSettled([
        loadDashboardCategories(platform.apiBrand),
        loadBrowseData('movie', platform.apiBrand, 'All', 0, worldRegion),
        loadBrowseData('series', platform.apiBrand, 'All', 0, worldRegion),
      ]);

      const cats = catsRes.status === 'fulfilled' ? catsRes.value : ['All'];
      const mov = movRes.status === 'fulfilled' ? movRes.value : [];
      const ser = serRes.status === 'fulfilled' ? serRes.value : [];

      if (mov.length === 0 && ser.length === 0) {
        throw new Error(`No titles loaded for ${platform.name}.`);
      }

      setMovies(mov);
      setSeries(ser);
      setLoading(false);

      // Load dynamic genre shelves for backend categories when needed
      const nonTrivialCats = cats
        .filter(
          (c) =>
            !['all', 'movies', 'tv series', 'tv shows', 'home', 'for you'].includes(
              c.toLowerCase(),
            ),
        )
        .slice(0, 6);

      if (nonTrivialCats.length > 0) {
        const shelfEntries = await Promise.all(
          nonTrivialCats.map(async (cat) => {
            try {
              const [cm, cs] = await Promise.all([
                loadBrowseData('movie', platform.apiBrand, cat, 15, worldRegion).catch(
                  () => [],
                ),
                loadBrowseData('series', platform.apiBrand, cat, 15, worldRegion).catch(
                  () => [],
                ),
              ]);
              const combined = [...cm, ...cs];
              return [cat, combined] as const;
            } catch {
              return [cat, [] as CatalogItem[]] as const;
            }
          }),
        );
        const map: Record<string, CatalogItem[]> = {};
        for (const [k, v] of shelfEntries) {
          if (v.length > 0) map[k] = v;
        }
        setGenreShelves(map);
      } else {
        setGenreShelves({});
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load catalogue');
      setLoading(false);
    }
  }, [platform.id, platform.apiBrand, platform.name, worldRegion]);

  useEffect(() => {
    fetchBrandCatalog();
  }, [fetchBrandCatalog]);

  const selectZee5Lang = async (code: string) => {
    if (zee5Language === code) {
      setZee5Language(null);
      setZee5LangItems([]);
      return;
    }
    setZee5Language(code);
    setZee5LangLoading(true);
    try {
      const merged = await loadBrandLanguageMerged('zee5', code);
      setZee5LangItems(merged);
    } catch {
      setZee5LangItems([]);
    } finally {
      setZee5LangLoading(false);
    }
  };

  const allItems = useMemo(() => {
    if (platform.id === 'zee5' && zee5Language) {
      return zee5LangItems;
    }
    const map = new Map<string, CatalogItem>();
    for (const item of [...movies, ...series]) {
      const key = `${item.type}:${getTmdbId(item) || item.id || item.title.toLowerCase()}`;
      if (!map.has(key)) map.set(key, item);
    }
    return Array.from(map.values()).sort(
      (a, b) => releaseDateMs(b) - releaseDateMs(a),
    );
  }, [platform.id, zee5Language, zee5LangItems, movies, series]);

  const mappedTabToCategory = (tab: string): string => {
    if (tab === 'Home' || tab === 'For You') return 'All';
    if (tab === 'TV shows' || tab === 'TV Shows') return 'TV Series';
    if (tab === 'Originals') {
      return platform.id === 'aha' ? 'Telugu Originals' : 'All';
    }
    return tab;
  };

  const filteredItems = useMemo(() => {
    let list = allItems;
    if (platform.id === 'zee5') {
      list = list.filter((i) => matchesZee5Universe(i, zee5Universe));
    }
    if (platform.id === 'apple' && appleGenre !== 'All') {
      list = list.filter((i) =>
        matchesProviderCategory(i, appleGenre, platform.id, savedIds),
      );
    } else {
      const cat = mappedTabToCategory(selectedTab);
      list = list.filter((i) =>
        matchesProviderCategory(i, cat, platform.id, savedIds),
      );
    }
    return list;
  }, [
    allItems,
    platform.id,
    zee5Universe,
    appleGenre,
    selectedTab,
    savedIds,
  ]);

  const appleGenres = useMemo(() => {
    if (platform.id !== 'apple') return [];
    const set = new Set<string>();
    for (const item of allItems) {
      for (const g of genreNamesFromItem(item)) set.add(g);
    }
    return ['All', ...Array.from(set).sort().slice(0, 10)];
  }, [platform.id, allItems]);

  const heroSlides = useMemo(() => {
    const count = platform.id === 'prime' || platform.id === 'apple' ? 6 : 5;
    return filteredItems
      .filter((i) => i.backdropPath || i.posterPath)
      .slice(0, count);
  }, [filteredItems, platform.id]);

  useEffect(() => {
    setHeroIdx(0);
  }, [platform.id, heroSlides.length, selectedTab]);

  useEffect(() => {
    if (heroSlides.length < 2) return;
    if (platform.id !== 'prime' && platform.id !== 'apple') return;
    const timer = window.setInterval(() => {
      setHeroIdx((i) => (i + 1) % heroSlides.length);
    }, 5000);
    return () => window.clearInterval(timer);
  }, [heroSlides.length, platform.id]);

  const activeHero = heroSlides[heroIdx] ?? heroSlides[0];
  const heroBg = activeHero
    ? imageUrl(activeHero.backdropPath || activeHero.posterPath, 1280)
    : '';
  const heroSaved = activeHero
    ? savedIds.has(getTmdbId(activeHero)) || savedIds.has(activeHero.id)
    : false;

  const trendingItems = useMemo(
    () =>
      [...filteredItems]
        .sort((a, b) => (b.voteAverage ?? 0) - (a.voteAverage ?? 0))
        .slice(0, 20),
    [filteredItems],
  );

  const filteredMovies = useMemo(
    () => filteredItems.filter((i) => !isSeriesItem(i)).slice(0, 24),
    [filteredItems],
  );

  const filteredSeries = useMemo(
    () => filteredItems.filter((i) => isSeriesItem(i)).slice(0, 24),
    [filteredItems],
  );

  const localGenreRows = useMemo(() => {
    if (Object.keys(genreShelves).length > 0) {
      return Object.entries(genreShelves);
    }
    const buckets = new Map<string, CatalogItem[]>();
    for (const item of filteredItems) {
      for (const g of genreNamesFromItem(item)) {
        const arr = buckets.get(g) ?? [];
        arr.push(item);
        buckets.set(g, arr);
      }
    }
    return Array.from(buckets.entries())
      .filter(([, list]) => list.length >= 4)
      .sort((a, b) => b[1].length - a[1].length)
      .slice(0, 5);
  }, [genreShelves, filteredItems]);

  const platformCwEntries = useMemo(
    () => continueWatching.filter((e) => e.platformId === platform.id),
    [continueWatching, platform.id],
  );

  const platformCwItems = useMemo(
    () => platformCwEntries.map((e) => parseCatalogItem(e.item)),
    [platformCwEntries],
  );

  const handleResumeTap = (item: CatalogItem) => {
    const match = platformCwEntries.find(
      (c) =>
        c.id === getTmdbId(item) &&
        isSeriesItem(parseCatalogItem(c.item)) === isSeriesItem(item),
    );
    if (match) onResumeEntry(match, item);
    else onOpenDetail(item);
  };

  const tabs = BROWSE_TABS[platform.id] ?? ['All', 'Movies', 'TV Series'];

  return (
    <div
      style={{ backgroundColor: platform.background }}
      className="flex-1 flex flex-col min-h-0 transition-colors duration-300"
    >
      {/* Top Bar */}
      <header
        style={{ backgroundColor: `${platform.background}E6` }}
        className="h-14 px-4 sm:px-6 border-b border-white/10 flex items-center justify-between gap-3 shrink-0 backdrop-blur-md"
      >
        <div className="flex items-center gap-3 min-w-0">
          <OttBrandMark platform={platform} size={32} />
          <span
            style={{ color: platform.mutedText }}
            className="hidden md:inline text-[11px] font-bold tracking-wider uppercase truncate"
          >
            {tokens.subtitle}
          </span>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {supportsWorldRegion && (
            <button
              type="button"
              onClick={onToggleWorldRegion}
              style={{
                borderColor: worldRegion ? platform.color : 'rgba(255,255,255,0.14)',
                backgroundColor: worldRegion ? `${platform.color}26` : platform.surface,
              }}
              className="px-2.5 py-1.5 rounded-lg text-xs font-bold text-white flex items-center gap-1.5 border cursor-pointer"
              title="Toggle India / World catalogue"
            >
              <Globe size={14} />
              <span>{worldRegion ? 'World' : 'India'}</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => onOpenSearch(allItems)}
            style={{ backgroundColor: platform.surface }}
            className="px-3 py-1.5 rounded-xl border border-white/10 text-white/90 flex items-center gap-2 text-xs font-semibold hover:border-white/30 cursor-pointer"
          >
            <Search size={15} style={{ color: platform.color }} />
            <span className="hidden sm:inline">Search {platform.name}</span>
          </button>
        </div>
      </header>

      {/* Platform Browse Tabs / Universes / Languages */}
      <div className="px-4 sm:px-6 pt-3 pb-1 shrink-0 space-y-2">
        {platform.id === 'zee5' ? (
          <>
            <div className="flex items-center gap-2 overflow-x-auto no-scrollbar">
              {ZEE5_UNIVERSES.map((u) => {
                const active = zee5Universe === u;
                return (
                  <button
                    key={u}
                    type="button"
                    onClick={() => setZee5Universe(u)}
                    className={`px-3.5 py-1.5 rounded-full text-xs font-bold shrink-0 border cursor-pointer transition-colors ${
                      active
                        ? 'bg-[#A26BFF] text-white border-[#A26BFF]'
                        : 'bg-[#1A1228] text-[#B8A9D4] border-white/10 hover:text-white'
                    }`}
                  >
                    {u}
                  </button>
                );
              })}
            </div>
            <div className="flex items-center gap-2 overflow-x-auto no-scrollbar">
              {ZEE5_LANGUAGES.map((lang) => {
                const active = zee5Language === lang.code;
                return (
                  <button
                    key={lang.code}
                    type="button"
                    onClick={() => selectZee5Lang(lang.code)}
                    className={`px-3 py-1 rounded-lg text-xs font-bold shrink-0 border cursor-pointer transition-colors ${
                      active
                        ? 'bg-white text-black border-white'
                        : 'bg-[#1A1228]/70 text-white/75 border-white/10 hover:text-white'
                    }`}
                  >
                    {lang.label}
                  </button>
                );
              })}
            </div>
          </>
        ) : platform.id === 'apple' ? (
          <div className="flex items-center gap-2 overflow-x-auto no-scrollbar">
            {appleGenres.map((g) => {
              const active = appleGenre === g;
              return (
                <button
                  key={g}
                  type="button"
                  onClick={() => setAppleGenre(g)}
                  className={`px-3.5 py-1.5 rounded-full text-xs font-bold shrink-0 border cursor-pointer transition-colors ${
                    active
                      ? 'bg-white text-black border-white'
                      : 'bg-[#1C1C1E] text-white/75 border-white/10 hover:text-white'
                  }`}
                >
                  {g}
                </button>
              );
            })}
          </div>
        ) : (
          <div className="flex items-center gap-2 overflow-x-auto no-scrollbar">
            {tabs.map((tab) => {
              const active = selectedTab === tab;
              if (platform.id === 'netflix') {
                return (
                  <button
                    key={tab}
                    type="button"
                    onClick={() => setSelectedTab(tab)}
                    className={`px-3 py-1.5 text-xs sm:text-sm font-bold shrink-0 border-b-2 cursor-pointer transition-colors ${
                      active
                        ? 'text-white border-[#E50914]'
                        : 'text-[#B3B3B3] border-transparent hover:text-white'
                    }`}
                  >
                    {tab}
                  </button>
                );
              }
              return (
                <button
                  key={tab}
                  type="button"
                  onClick={() => setSelectedTab(tab)}
                  style={{
                    backgroundColor: active ? platform.color : platform.surface,
                    color: active && platform.id === 'prime' ? '#04121C' : '#FFFFFF',
                    borderColor: active ? platform.color : 'rgba(255,255,255,0.1)',
                  }}
                  className="px-3.5 py-1.5 rounded-full text-xs font-bold shrink-0 border cursor-pointer transition-colors"
                >
                  {tab}
                </button>
              );
            })}
          </div>
        )}
      </div>

      {/* Main Content */}
      <div className="flex-1 overflow-y-auto pb-12">
        {loading || zee5LangLoading ? (
          <div className="p-4 sm:p-6 space-y-6">
            <div className="h-[300px] sm:h-[400px] rounded-2xl ott-shimmer" />
            <div className="flex gap-3 overflow-hidden">
              {Array.from({ length: 8 }).map((_, i) => (
                <div key={i} className="w-[148px] aspect-[2/3] rounded-xl ott-shimmer shrink-0" />
              ))}
            </div>
            <div className="flex gap-3 overflow-hidden">
              {Array.from({ length: 8 }).map((_, i) => (
                <div key={i} className="w-[148px] aspect-[2/3] rounded-xl ott-shimmer shrink-0" />
              ))}
            </div>
          </div>
        ) : error ? (
          <div className="h-80 flex flex-col items-center justify-center text-center px-6 gap-4">
            <p className="text-white/80 text-sm">{error}</p>
            <button
              type="button"
              onClick={fetchBrandCatalog}
              style={{ backgroundColor: platform.color }}
              className="px-5 py-2.5 rounded-xl text-white font-bold text-sm flex items-center gap-2 cursor-pointer"
            >
              <RefreshCw size={15} />
              Retry
            </button>
          </div>
        ) : filteredItems.length === 0 ? (
          <div className="h-72 flex flex-col items-center justify-center text-center px-6 gap-3">
            <Bookmark size={36} style={{ color: platform.color }} />
            <p className="text-white font-bold text-base">
              No titles match this filter yet
            </p>
            <button
              type="button"
              onClick={() => {
                setSelectedTab(tabs[0] ?? 'All');
                setAppleGenre('All');
                setZee5Universe('Premium');
              }}
              className="px-4 py-2 rounded-lg bg-white/10 text-white text-xs font-bold cursor-pointer"
            >
              Reset Filter
            </button>
          </div>
        ) : (
          <>
            {/* Featured Hero Banner */}
            {activeHero && (
              <div className="px-4 sm:px-6 pt-3">
                <div
                  style={{
                    borderRadius: `${tokens.heroRadius}px`,
                    backgroundColor: platform.surface,
                  }}
                  className="relative h-[300px] sm:h-[420px] lg:h-[460px] overflow-hidden border border-white/10"
                >
                  {heroBg && (
                    <img
                      src={heroBg}
                      alt={activeHero.title}
                      className="w-full h-full object-cover object-center"
                    />
                  )}
                  <div
                    style={{
                      background: `linear-gradient(90deg, ${platform.background} 0%, ${platform.background}A6 45%, transparent 100%)`,
                    }}
                    className="absolute inset-0"
                  />
                  <div
                    style={{
                      background: `linear-gradient(0deg, ${platform.background} 0%, transparent 55%)`,
                    }}
                    className="absolute inset-0"
                  />

                  <div className="absolute inset-y-0 left-0 flex flex-col justify-end p-5 sm:p-8 max-w-2xl">
                    <span
                      style={{ color: platform.color }}
                      className="text-[11px] font-extrabold tracking-[0.22em] uppercase mb-1.5"
                    >
                      {tokens.eyebrow}
                    </span>
                    <h1 className="text-2xl sm:text-4xl font-black text-white leading-tight line-clamp-2">
                      {activeHero.title}
                    </h1>
                    <div className="flex flex-wrap items-center gap-2 mt-2 text-xs font-bold text-white/85">
                      {activeHero.year && <span>{activeHero.year}</span>}
                      <span>·</span>
                      <span>{isSeriesItem(activeHero) ? 'TV Series' : 'Movie'}</span>
                      {activeHero.voteAverage !== null && activeHero.voteAverage > 0 && (
                        <>
                          <span>·</span>
                          <span className="inline-flex items-center gap-1 text-[#FBBF24]">
                            <Star size={12} className="fill-[#FBBF24]" />
                            {activeHero.voteAverage.toFixed(1)}
                          </span>
                        </>
                      )}
                    </div>
                    {activeHero.overview && (
                      <p className="mt-2.5 text-white/75 text-xs sm:text-sm line-clamp-2 sm:line-clamp-3">
                        {activeHero.overview}
                      </p>
                    )}

                    <div className="mt-4 flex flex-wrap items-center gap-2.5">
                      <button
                        type="button"
                        onClick={() => onOpenDetail(activeHero)}
                        style={{
                          backgroundColor:
                            platform.id === 'apple' ? '#FFFFFF' : platform.color,
                          color:
                            platform.id === 'apple' || platform.id === 'prime'
                              ? '#05070B'
                              : '#FFFFFF',
                        }}
                        className="px-5 py-2.5 rounded-xl font-extrabold text-sm flex items-center gap-2 shadow-lg hover:brightness-110 cursor-pointer"
                      >
                        <Play
                          size={16}
                          className={
                            platform.id === 'apple' || platform.id === 'prime'
                              ? 'fill-[#05070B]'
                              : 'fill-white'
                          }
                        />
                        {tokens.primaryAction}
                      </button>

                      <button
                        type="button"
                        onClick={() => onToggleSaved(activeHero)}
                        className="px-4 py-2.5 rounded-xl bg-white/10 hover:bg-white/20 text-white font-bold text-sm flex items-center gap-1.5 backdrop-blur-sm cursor-pointer"
                      >
                        {heroSaved ? <Check size={16} /> : <Plus size={16} />}
                        {heroSaved ? 'My List' : 'Watchlist'}
                      </button>

                      <button
                        type="button"
                        onClick={() => onOpenDetail(activeHero)}
                        className="p-2.5 rounded-xl bg-white/10 hover:bg-white/20 text-white backdrop-blur-sm cursor-pointer"
                        title="More info"
                      >
                        <Info size={16} />
                      </button>
                    </div>
                  </div>

                  {heroSlides.length > 1 && (
                    <>
                      <button
                        type="button"
                        onClick={() =>
                          setHeroIdx(
                            (i) => (i - 1 + heroSlides.length) % heroSlides.length,
                          )
                        }
                        className="hidden sm:flex absolute left-3 top-1/2 -translate-y-1/2 w-9 h-9 rounded-full bg-black/50 hover:bg-black/80 items-center justify-center text-white cursor-pointer"
                        title="Previous"
                      >
                        <ChevronLeft size={20} />
                      </button>
                      <button
                        type="button"
                        onClick={() => setHeroIdx((i) => (i + 1) % heroSlides.length)}
                        className="hidden sm:flex absolute right-3 top-1/2 -translate-y-1/2 w-9 h-9 rounded-full bg-black/50 hover:bg-black/80 items-center justify-center text-white cursor-pointer"
                        title="Next"
                      >
                        <ChevronRight size={20} />
                      </button>
                      <div className="absolute bottom-4 right-5 flex items-center gap-2">
                        {platform.id === 'apple' && (
                          <span className="px-2 py-0.5 rounded bg-black/60 text-white/85 text-[11px] font-bold">
                            {heroIdx + 1} / {heroSlides.length}
                          </span>
                        )}
                        <div className="flex items-center gap-1.5">
                          {heroSlides.map((_, idx) => (
                            <button
                              key={idx}
                              type="button"
                              onClick={() => setHeroIdx(idx)}
                              style={{
                                backgroundColor:
                                  idx === heroIdx ? platform.color : 'rgba(255,255,255,0.35)',
                              }}
                              className={`h-1.5 rounded-full transition-all cursor-pointer ${
                                idx === heroIdx ? 'w-6' : 'w-1.5'
                              }`}
                            />
                          ))}
                        </div>
                      </div>
                    </>
                  )}
                </div>
              </div>
            )}

            {/* Continue Watching */}
            <ShelfRow
              title="Continue Watching"
              items={platformCwItems}
              platformId={platform.id}
              accentColor={platform.color}
              continueEntries={platformCwEntries}
              onTap={handleResumeTap}
              onExplore={() =>
                onExploreAll(`${platform.name} · Continue Watching`, platformCwItems)
              }
            />

            {/* Top 10 / Trending */}
            <ShelfRow
              title={
                platform.id === 'netflix'
                  ? 'Top 10 in India Today'
                  : `Trending on ${platform.name}`
              }
              items={platform.id === 'netflix' ? trendingItems.slice(0, 10) : trendingItems}
              platformId={platform.id}
              accentColor={platform.color}
              ranked={platform.id === 'netflix'}
              onTap={(it) => onOpenDetail(it)}
              onExplore={() =>
                onExploreAll(`${platform.name} · Trending`, filteredItems)
              }
            />

            {/* Movies */}
            <ShelfRow
              title="Movies"
              items={filteredMovies}
              platformId={platform.id}
              accentColor={platform.color}
              onTap={(it) => onOpenDetail(it)}
              onExplore={() =>
                onExploreAll(`${platform.name} · Movies`, filteredMovies)
              }
            />

            {/* TV Series */}
            <ShelfRow
              title="TV Shows & Series"
              items={filteredSeries}
              platformId={platform.id}
              accentColor={platform.color}
              onTap={(it) => onOpenDetail(it)}
              onExplore={() =>
                onExploreAll(`${platform.name} · TV Series`, filteredSeries)
              }
            />

            {/* Dynamic Genre Rows */}
            {localGenreRows.map(([genreTitle, list]) => (
              <ShelfRow
                key={genreTitle}
                title={genreTitle}
                items={list.slice(0, 20)}
                platformId={platform.id}
                accentColor={platform.color}
                onTap={(it) => onOpenDetail(it)}
                onExplore={() =>
                  onExploreAll(`${platform.name} · ${genreTitle}`, list)
                }
              />
            ))}
          </>
        )}
      </div>
    </div>
  );
};
