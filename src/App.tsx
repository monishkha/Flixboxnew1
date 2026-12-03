import { useCallback, useEffect, useState } from 'react';
import { ExploreAllModal } from './components/ExploreAllModal';
import { LiveTvView } from './components/LiveTvView';
import { MovieDetailModal } from './components/MovieDetailModal';
import { NexaMovixHome } from './components/NexaMovixHome';
import { OttPlatformHome } from './components/OttPlatformHome';
import { OttRail } from './components/OttRail';
import { OttSplashOverlay } from './components/OttSplashOverlay';
import { SearchModal } from './components/SearchModal';
import { VideoPlayerModal } from './components/VideoPlayerModal';
import { OTT_PLATFORMS, OttPlatform } from './constants/platforms';
import { setWorldRegionMode } from './services/api';
import {
  loadContinueWatching,
  loadSavedIds,
  loadWorldRegionPref,
  persistSavedIds,
  saveWorldRegionPref,
} from './services/storage';
import {
  CatalogItem,
  ContinueWatchingEntry,
  SeriesEpisode,
  getTmdbId,
  isSeriesItem,
  parseCatalogItem,
} from './types/catalog';

interface PlayerSession {
  title: string;
  item: CatalogItem;
  platformId: string;
  season?: number;
  episode?: number;
  seriesEpisodes: SeriesEpisode[];
  initialPositionMs: number;
  directUrl?: string;
  isLive?: boolean;
}

export default function App() {
  const [platform, setPlatform] = useState<OttPlatform>(OTT_PLATFORMS[0]);
  const [splashState, setSplashState] = useState<{
    platform: OttPlatform;
    isAppLaunch: boolean;
  } | null>({ platform: OTT_PLATFORMS[0], isAppLaunch: true });

  const [worldRegion, setWorldRegion] = useState<boolean>(() => {
    const initial = loadWorldRegionPref();
    setWorldRegionMode(initial);
    return initial;
  });

  const [savedIds, setSavedIds] = useState<Set<string>>(() => loadSavedIds());
  const [continueWatching, setContinueWatching] = useState<ContinueWatchingEntry[]>(() =>
    loadContinueWatching(),
  );

  const [searchState, setSearchState] = useState<{
    open: boolean;
    catalog: CatalogItem[];
  }>({ open: false, catalog: [] });

  const [exploreState, setExploreState] = useState<{
    open: boolean;
    title: string;
    items: CatalogItem[];
  }>({ open: false, title: '', items: [] });

  const [detailState, setDetailState] = useState<{
    item: CatalogItem;
    resume?: ContinueWatchingEntry;
  } | null>(null);

  const [playerSession, setPlayerSession] = useState<PlayerSession | null>(null);

  const refreshContinueWatching = useCallback(() => {
    setContinueWatching(loadContinueWatching());
  }, []);

  useEffect(() => {
    setWorldRegionMode(worldRegion);
    saveWorldRegionPref(worldRegion);
  }, [worldRegion]);

  const handleSelectPlatform = useCallback(
    (next: OttPlatform) => {
      if (next.id === platform.id) return;
      setPlatform(next);
      setDetailState(null);
      setExploreState({ open: false, title: '', items: [] });
      setSearchState({ open: false, catalog: [] });
      if (next.id !== 'live_tv') {
        setSplashState({ platform: next, isAppLaunch: false });
      } else {
        setSplashState(null);
      }
    },
    [platform.id],
  );

  const handleToggleSaved = useCallback((item: CatalogItem) => {
    const tmdbId = getTmdbId(item);
    setSavedIds((prev) => {
      const next = new Set(prev);
      if (next.has(tmdbId) || next.has(item.id)) {
        next.delete(tmdbId);
        next.delete(item.id);
      } else {
        if (tmdbId) next.add(tmdbId);
        if (item.id) next.add(item.id);
      }
      persistSavedIds(next);
      return next;
    });
  }, []);

  const findResumeEntry = useCallback(
    (item: CatalogItem, platformId: string): ContinueWatchingEntry | undefined => {
      const tmdbId = getTmdbId(item);
      const series = isSeriesItem(item);
      return continueWatching.find(
        (c) =>
          c.platformId === platformId &&
          c.id === tmdbId &&
          isSeriesItem(parseCatalogItem(c.item)) === series,
      );
    },
    [continueWatching],
  );

  const openDetail = useCallback(
    (item: CatalogItem, explicitResume?: ContinueWatchingEntry) => {
      const resume = explicitResume ?? findResumeEntry(item, platform.id);
      setDetailState({ item, resume });
    },
    [findResumeEntry, platform.id],
  );

  const isItemSaved = (item: CatalogItem) =>
    savedIds.has(getTmdbId(item)) || savedIds.has(item.id);

  return (
    <div className="h-screen w-screen overflow-hidden bg-[#07060F] text-[#F5F6FA] flex flex-col lg:flex-row">
      {/* Desktop / TV Vertical OTT Rail */}
      <div className="hidden lg:flex h-full">
        <OttRail selected={platform} onSelected={handleSelectPlatform} vertical />
      </div>

      {/* Main Column */}
      <div className="flex-1 flex flex-col min-w-0 min-h-0">
        {/* Mobile / Tablet Horizontal OTT Rail */}
        <div className="lg:hidden">
          <OttRail selected={platform} onSelected={handleSelectPlatform} />
        </div>

        {platform.id === 'desiflix' ? (
          <NexaMovixHome
            platform={platform}
            worldRegion={worldRegion}
            onToggleWorldRegion={() => setWorldRegion((w) => !w)}
            continueWatching={continueWatching}
            savedIds={savedIds}
            onSelectPlatform={handleSelectPlatform}
            onOpenSearch={(catalog) => setSearchState({ open: true, catalog })}
            onOpenDetail={(item, resume) => openDetail(item, resume)}
            onResumeEntry={(entry, item) =>
              setPlayerSession({
                title: item.title,
                item,
                platformId: 'desiflix',
                season: entry.season,
                episode: entry.episode,
                seriesEpisodes: [],
                initialPositionMs: entry.positionMs || 0,
              })
            }
            onExploreAll={(title, items) =>
              setExploreState({ open: true, title, items })
            }
          />
        ) : platform.id === 'live_tv' ? (
          <LiveTvView
            onPlayChannel={(ch, asItem) =>
              setPlayerSession({
                title: ch.name,
                item: asItem,
                platformId: 'live_tv',
                seriesEpisodes: [],
                initialPositionMs: 0,
                directUrl: ch.url,
                isLive: true,
              })
            }
          />
        ) : (
          <OttPlatformHome
            platform={platform}
            worldRegion={worldRegion}
            onToggleWorldRegion={() => setWorldRegion((w) => !w)}
            continueWatching={continueWatching}
            savedIds={savedIds}
            onToggleSaved={handleToggleSaved}
            onOpenSearch={(catalog) => setSearchState({ open: true, catalog })}
            onOpenDetail={(item, resume) => openDetail(item, resume)}
            onResumeEntry={(entry, item) =>
              setPlayerSession({
                title: item.title,
                item,
                platformId: platform.id,
                season: entry.season,
                episode: entry.episode,
                seriesEpisodes: [],
                initialPositionMs: entry.positionMs || 0,
              })
            }
            onExploreAll={(title, items) =>
              setExploreState({ open: true, title, items })
            }
          />
        )}
      </div>

      {/* Modals */}
      <SearchModal
        open={searchState.open}
        platform={platform}
        localCatalog={searchState.catalog}
        onClose={() => setSearchState({ open: false, catalog: [] })}
        onSelectItem={(item) => openDetail(item)}
      />

      <ExploreAllModal
        open={exploreState.open}
        title={exploreState.title}
        items={exploreState.items}
        platformId={platform.id}
        accentColor={platform.color}
        onClose={() => setExploreState({ open: false, title: '', items: [] })}
        onSelectItem={(item) => openDetail(item)}
      />

      {detailState && (
        <MovieDetailModal
          item={detailState.item}
          platform={platform}
          isSaved={isItemSaved(detailState.item)}
          resumeEntry={detailState.resume}
          onToggleSaved={handleToggleSaved}
          onClose={() => setDetailState(null)}
          onSelectRelated={(rel) => openDetail(rel)}
          onPlay={({
            item,
            season,
            episode,
            seriesEpisodes,
            initialPositionMs,
          }) =>
            setPlayerSession({
              title: item.title,
              item,
              platformId: platform.id,
              season,
              episode,
              seriesEpisodes,
              initialPositionMs,
            })
          }
        />
      )}

      {playerSession && (
        <VideoPlayerModal
          title={playerSession.title}
          item={playerSession.item}
          platformId={playerSession.platformId}
          season={playerSession.season}
          episode={playerSession.episode}
          seriesEpisodes={playerSession.seriesEpisodes}
          initialPositionMs={playerSession.initialPositionMs}
          directUrl={playerSession.directUrl}
          isLive={playerSession.isLive}
          onProgressSaved={refreshContinueWatching}
          onClose={() => {
            refreshContinueWatching();
            setPlayerSession(null);
          }}
          onPlayNextEpisode={(next) =>
            setPlayerSession((prev) =>
              prev
                ? {
                    ...prev,
                    title: prev.item.title,
                    season: next.season,
                    episode: next.episode,
                    initialPositionMs: 0,
                  }
                : null,
            )
          }
        />
      )}

      {splashState && (
        <OttSplashOverlay
          platform={splashState.platform}
          isAppLaunch={splashState.isAppLaunch}
          durationMs={splashState.isAppLaunch ? 1600 : 1400}
          onDone={() => setSplashState(null)}
        />
      )}
    </div>
  );
}
