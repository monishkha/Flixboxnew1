import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Hls from 'hls.js';
import {
  ArrowLeft,
  Maximize,
  Minimize,
  Pause,
  Play,
  RefreshCw,
  RotateCcw,
  RotateCw,
  SkipForward,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { resolvePlaybackSource } from '../services/api';
import { saveContinueWatchingProgress } from '../services/storage';
import { CatalogItem, SeriesEpisode, isSeriesItem } from '../types/catalog';

interface VideoPlayerModalProps {
  title: string;
  item: CatalogItem;
  platformId: string;
  season?: number;
  episode?: number;
  seriesEpisodes?: SeriesEpisode[];
  initialPositionMs?: number;
  directUrl?: string;
  isLive?: boolean;
  onClose: () => void;
  onProgressSaved?: () => void;
  onPlayNextEpisode?: (next: SeriesEpisode) => void;
}

function formatTime(totalSec: number): string {
  if (!Number.isFinite(totalSec) || totalSec <= 0) return '00:00';
  const s = Math.floor(totalSec);
  const hrs = Math.floor(s / 3600);
  const mins = Math.floor((s % 3600) / 60);
  const secs = s % 60;
  const pad = (n: number) => String(n).padStart(2, '0');
  return hrs > 0 ? `${hrs}:${pad(mins)}:${pad(secs)}` : `${pad(mins)}:${pad(secs)}`;
}

export const VideoPlayerModal: React.FC<VideoPlayerModalProps> = ({
  title,
  item,
  platformId,
  season,
  episode,
  seriesEpisodes = [],
  initialPositionMs = 0,
  directUrl,
  isLive = false,
  onClose,
  onProgressSaved,
  onPlayNextEpisode,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const hlsRef = useRef<Hls | null>(null);
  const hideTimerRef = useRef<number | null>(null);
  const resolvedUrlRef = useRef<string | null>(directUrl ?? null);
  const proxyAttemptedRef = useRef(false);

  const [resolving, setResolving] = useState(!directUrl);
  const [buffering, setBuffering] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [playing, setPlaying] = useState(false);
  const [muted, setMuted] = useState(false);
  const [volume, setVolume] = useState(1);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [controlsVisible, setControlsVisible] = useState(true);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [sourceTag, setSourceTag] = useState<string>('');

  const nextEpisode = useMemo(() => {
    if (!isSeriesItem(item) || season === undefined || episode === undefined || seriesEpisodes.length === 0) {
      return null;
    }
    const sorted = [...seriesEpisodes].sort((a, b) =>
      a.season !== b.season ? a.season - b.season : a.episode - b.episode,
    );
    const idx = sorted.findIndex((e) => e.season === season && e.episode === episode);
    if (idx < 0 || idx + 1 >= sorted.length) return null;
    return sorted[idx + 1];
  }, [item, season, episode, seriesEpisodes]);

  const persistProgress = useCallback(() => {
    if (isLive) return;
    const video = videoRef.current;
    if (!video) return;
    const posMs = Math.floor((video.currentTime || 0) * 1000);
    const durMs = Math.floor((video.duration || 0) * 1000);
    if (posMs <= 3000) return;
    saveContinueWatchingProgress({
      item,
      platformId,
      positionMs: posMs,
      durationMs: Number.isFinite(durMs) ? durMs : 0,
      season,
      episode,
    });
    onProgressSaved?.();
  }, [isLive, item, platformId, season, episode, onProgressSaved]);

  const cleanupHls = useCallback(() => {
    if (hlsRef.current) {
      hlsRef.current.destroy();
      hlsRef.current = null;
    }
  }, []);

  const attachStream = useCallback(
    (rawUrl: string, useProxy: boolean) => {
      const video = videoRef.current;
      if (!video) return;
      cleanupHls();

      const effectiveUrl = useProxy
        ? `/api/stream-proxy?url=${encodeURIComponent(rawUrl)}`
        : rawUrl;

      const looksLikeHls =
        rawUrl.toLowerCase().includes('.m3u8') ||
        rawUrl.toLowerCase().includes('mpegurl') ||
        isLive;

      const seekInitialIfNeeded = () => {
        if (!isLive && initialPositionMs > 3000) {
          const targetSec = initialPositionMs / 1000;
          if (!Number.isFinite(video.duration) || targetSec < video.duration - 3) {
            video.currentTime = targetSec;
          }
        }
      };

      if (looksLikeHls && Hls.isSupported()) {
        const hls = new Hls({
          enableWorker: true,
          lowLatencyMode: isLive,
          backBufferLength: 30,
        });
        hlsRef.current = hls;
        hls.loadSource(effectiveUrl);
        hls.attachMedia(video);

        hls.on(Hls.Events.MANIFEST_PARSED, () => {
          setBuffering(false);
          seekInitialIfNeeded();
          video.play().catch(() => {});
        });

        hls.on(Hls.Events.ERROR, (_evt, data) => {
          if (!data.fatal) return;
          if (!useProxy && !proxyAttemptedRef.current) {
            proxyAttemptedRef.current = true;
            attachStream(rawUrl, true);
            return;
          }
          // Try native playback if HLS parser rejected an MP4 masquerading or vice versa
          if (data.type === Hls.ErrorTypes.MEDIA_ERROR) {
            hls.recoverMediaError();
            return;
          }
          cleanupHls();
          setError('Unable to play this stream right now.');
          setBuffering(false);
        });
        return;
      }

      video.src = effectiveUrl;
      video.load();
      const onMeta = () => {
        setBuffering(false);
        seekInitialIfNeeded();
        video.play().catch(() => {});
      };
      const onNativeErr = () => {
        if (!useProxy && !proxyAttemptedRef.current) {
          proxyAttemptedRef.current = true;
          attachStream(rawUrl, true);
          return;
        }
        setError('Playback failed for this source.');
        setBuffering(false);
      };
      video.addEventListener('loadedmetadata', onMeta, { once: true });
      video.addEventListener('error', onNativeErr, { once: true });
    },
    [cleanupHls, initialPositionMs, isLive],
  );

  const initPlayback = useCallback(async () => {
    setError(null);
    proxyAttemptedRef.current = false;

    if (directUrl) {
      resolvedUrlRef.current = directUrl;
      setResolving(false);
      setBuffering(true);
      const shouldStartProxied =
        window.location.protocol === 'https:' && directUrl.startsWith('http://');
      if (shouldStartProxied) proxyAttemptedRef.current = true;
      attachStream(directUrl, shouldStartProxied);
      return;
    }

    setResolving(true);
    try {
      const resolved = await resolvePlaybackSource(item, season, episode);
      resolvedUrlRef.current = resolved.url;
      setSourceTag(resolved.provider ?? '');
      setResolving(false);
      setBuffering(true);
      const shouldStartProxied =
        window.location.protocol === 'https:' && resolved.url.startsWith('http://');
      if (shouldStartProxied) proxyAttemptedRef.current = true;
      attachStream(resolved.url, shouldStartProxied);
    } catch (err) {
      setResolving(false);
      setBuffering(false);
      setError(err instanceof Error ? err.message : 'No stream source available');
    }
  }, [attachStream, directUrl, episode, item, season]);

  useEffect(() => {
    initPlayback();
    return () => {
      persistProgress();
      cleanupHls();
    };
  }, [initPlayback, cleanupHls, persistProgress]);

  useEffect(() => {
    if (isLive) return;
    const id = window.setInterval(persistProgress, 5000);
    return () => window.clearInterval(id);
  }, [isLive, persistProgress]);

  const scheduleHide = useCallback(() => {
    if (hideTimerRef.current) window.clearTimeout(hideTimerRef.current);
    setControlsVisible(true);
    hideTimerRef.current = window.setTimeout(() => {
      if (videoRef.current && !videoRef.current.paused) {
        setControlsVisible(false);
      }
    }, 3500);
  }, []);

  const togglePlay = useCallback(() => {
    const v = videoRef.current;
    if (!v) return;
    if (v.paused) {
      v.play().catch(() => {});
      scheduleHide();
    } else {
      v.pause();
      setControlsVisible(true);
    }
  }, [scheduleHide]);

  const seekBy = useCallback(
    (deltaSec: number) => {
      const v = videoRef.current;
      if (!v || isLive) return;
      const target = Math.max(
        0,
        Math.min(Number.isFinite(v.duration) ? v.duration : 1e9, v.currentTime + deltaSec),
      );
      v.currentTime = target;
      setCurrentTime(target);
      scheduleHide();
    },
    [isLive, scheduleHide],
  );

  const toggleMute = useCallback(() => {
    const v = videoRef.current;
    if (!v) return;
    v.muted = !v.muted;
    setMuted(v.muted);
    scheduleHide();
  }, [scheduleHide]);

  const toggleFullscreen = useCallback(() => {
    const el = containerRef.current;
    if (!el) return;
    if (!document.fullscreenElement) {
      el.requestFullscreen?.().catch(() => {});
    } else {
      document.exitFullscreen?.().catch(() => {});
    }
  }, []);

  useEffect(() => {
    const onFs = () => setIsFullscreen(Boolean(document.fullscreenElement));
    document.addEventListener('fullscreenchange', onFs);
    return () => document.removeEventListener('fullscreenchange', onFs);
  }, []);

  const handleClose = useCallback(() => {
    persistProgress();
    if (document.fullscreenElement) {
      document.exitFullscreen?.().catch(() => {});
    }
    onClose();
  }, [onClose, persistProgress]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') handleClose();
      else if (e.key === ' ' || e.key.toLowerCase() === 'k') {
        e.preventDefault();
        togglePlay();
      } else if (e.key === 'ArrowLeft') {
        seekBy(-10);
      } else if (e.key === 'ArrowRight') {
        seekBy(10);
      } else if (e.key.toLowerCase() === 'm') {
        toggleMute();
      } else if (e.key.toLowerCase() === 'f') {
        toggleFullscreen();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [handleClose, seekBy, toggleFullscreen, toggleMute, togglePlay]);

  return (
    <div
      ref={containerRef}
      onMouseMove={scheduleHide}
      onClick={scheduleHide}
      className="fixed inset-0 z-50 bg-black flex flex-col justify-between select-none"
    >
      <video
        ref={videoRef}
        playsInline
        className="absolute inset-0 w-full h-full object-contain bg-black"
        onPlay={() => {
          setPlaying(true);
          setBuffering(false);
          scheduleHide();
        }}
        onPause={() => {
          setPlaying(false);
          persistProgress();
          setControlsVisible(true);
        }}
        onWaiting={() => setBuffering(true)}
        onPlaying={() => setBuffering(false)}
        onTimeUpdate={() => setCurrentTime(videoRef.current?.currentTime ?? 0)}
        onDurationChange={() => setDuration(videoRef.current?.duration ?? 0)}
      />

      {/* Loading / Error State */}
      {(resolving || (buffering && !error)) && (
        <div className="absolute inset-0 flex flex-col items-center justify-center bg-black/55 pointer-events-none z-10">
          <div className="w-12 h-12 rounded-full border-3 border-white/20 border-t-[#B24CFF] animate-spin" />
          <p className="mt-4 text-white font-bold text-sm">
            {resolving ? 'Finding best stream…' : 'Buffering stream…'}
          </p>
        </div>
      )}

      {error && (
        <div className="absolute inset-0 flex flex-col items-center justify-center bg-black/85 z-20 px-6 text-center gap-4">
          <p className="text-white font-bold text-base max-w-md">{error}</p>
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={initPlayback}
              className="px-5 py-2.5 rounded-xl bg-[#8B5CF6] text-white font-bold text-sm flex items-center gap-2 cursor-pointer"
            >
              <RefreshCw size={15} />
              Retry
            </button>
            <button
              type="button"
              onClick={handleClose}
              className="px-5 py-2.5 rounded-xl bg-white/10 text-white font-bold text-sm cursor-pointer"
            >
              Back
            </button>
          </div>
        </div>
      )}

      {/* Top Overlay Bar */}
      <div
        className={`relative z-10 p-4 sm:p-6 bg-gradient-to-b from-black/80 to-transparent flex items-center justify-between transition-opacity duration-200 ${
          controlsVisible || !playing ? 'opacity-100' : 'opacity-0 pointer-events-none'
        }`}
      >
        <div className="flex items-center gap-3 min-w-0">
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              handleClose();
            }}
            className="p-2 rounded-full bg-white/10 hover:bg-white/20 text-white cursor-pointer"
            title="Back"
          >
            <ArrowLeft size={20} />
          </button>
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <h2 className="text-white font-extrabold text-base sm:text-lg truncate">
                {title}
              </h2>
              {season !== undefined && episode !== undefined && (
                <span className="px-2 py-0.5 rounded bg-white/15 text-white text-xs font-bold shrink-0">
                  S{season} · E{episode}
                </span>
              )}
              {isLive && (
                <span className="px-2 py-0.5 rounded bg-red-600 text-white text-[10px] font-black tracking-wider shrink-0">
                  LIVE
                </span>
              )}
            </div>
            {sourceTag && (
              <p className="text-white/50 text-[11px]">{sourceTag}</p>
            )}
          </div>
        </div>

        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            toggleFullscreen();
          }}
          className="p-2 rounded-full bg-white/10 hover:bg-white/20 text-white cursor-pointer"
          title="Fullscreen"
        >
          {isFullscreen ? <Minimize size={18} /> : <Maximize size={18} />}
        </button>
      </div>

      {/* Center Transport Controls */}
      {!resolving && !error && (
        <div
          className={`relative z-10 flex items-center justify-center gap-8 transition-opacity duration-200 ${
            controlsVisible || !playing ? 'opacity-100' : 'opacity-0 pointer-events-none'
          }`}
        >
          {!isLive && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                seekBy(-10);
              }}
              className="w-12 h-12 rounded-full bg-black/55 hover:bg-black/80 text-white flex items-center justify-center border border-white/15 cursor-pointer"
              title="Back 10s"
            >
              <RotateCcw size={22} />
            </button>
          )}

          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              togglePlay();
            }}
            className="w-16 h-16 rounded-full bg-white/95 hover:bg-white text-black flex items-center justify-center shadow-2xl cursor-pointer"
            title={playing ? 'Pause' : 'Play'}
          >
            {playing ? (
              <Pause size={28} className="fill-black" />
            ) : (
              <Play size={28} className="fill-black ml-1" />
            )}
          </button>

          {!isLive && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                seekBy(10);
              }}
              className="w-12 h-12 rounded-full bg-black/55 hover:bg-black/80 text-white flex items-center justify-center border border-white/15 cursor-pointer"
              title="Forward 10s"
            >
              <RotateCw size={22} />
            </button>
          )}
        </div>
      )}

      {/* Bottom Scrubber & Options */}
      <div
        onClick={(e) => e.stopPropagation()}
        className={`relative z-10 p-4 sm:p-6 bg-gradient-to-t from-black/85 to-transparent space-y-2.5 transition-opacity duration-200 ${
          controlsVisible || !playing ? 'opacity-100' : 'opacity-0 pointer-events-none'
        }`}
      >
        {!isLive && (
          <div className="flex items-center gap-3">
            <span className="text-white/85 text-xs font-mono w-14">
              {formatTime(currentTime)}
            </span>
            <input
              type="range"
              min={0}
              max={duration > 0 ? duration : 100}
              step={1}
              value={Math.min(currentTime, duration > 0 ? duration : 100)}
              onChange={(e) => {
                const val = Number(e.target.value);
                if (videoRef.current) videoRef.current.currentTime = val;
                setCurrentTime(val);
              }}
              className="flex-1 accent-[#B24CFF] cursor-pointer h-1.5"
            />
            <span className="text-white/75 text-xs font-mono w-14 text-right">
              {formatTime(duration)}
            </span>
          </div>
        )}

        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={toggleMute}
              className="p-2 rounded-full hover:bg-white/10 text-white cursor-pointer"
              title="Mute / Unmute"
            >
              {muted || volume === 0 ? <VolumeX size={18} /> : <Volume2 size={18} />}
            </button>
            <input
              type="range"
              min={0}
              max={1}
              step={0.05}
              value={muted ? 0 : volume}
              onChange={(e) => {
                const v = Number(e.target.value);
                setVolume(v);
                setMuted(v === 0);
                if (videoRef.current) {
                  videoRef.current.volume = v;
                  videoRef.current.muted = v === 0;
                }
              }}
              className="w-20 sm:w-24 accent-white cursor-pointer h-1"
            />
          </div>

          {nextEpisode && onPlayNextEpisode && (
            <button
              type="button"
              onClick={() => {
                persistProgress();
                onPlayNextEpisode(nextEpisode);
              }}
              className="px-4 py-2 rounded-xl bg-white/15 hover:bg-white/25 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer"
            >
              <SkipForward size={15} />
              Next: S{nextEpisode.season} E{nextEpisode.episode}
            </button>
          )}
        </div>
      </div>
    </div>
  );
};
