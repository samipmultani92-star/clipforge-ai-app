import React, { useEffect, useRef, useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  Download,
  Film,
  Pause,
  Play,
  RotateCcw,
  Share2,
} from 'lucide-react';
import type { ShortMoment } from '../types';
import type { Translations } from '../lib/i18n';

interface LocalVideoPreviewProps {
  sessionId?: string;
  activeMoment: ShortMoment | null;
  cachedClipBlobUrl?: string | null;
  hasPrevMoment: boolean;
  hasNextMoment: boolean;
  onPrevMoment: () => void;
  onNextMoment: () => void;
  onShareToPhone?: (moment: ShortMoment) => void;
  canShareFiles?: boolean;
  previewRequestKey?: number;
  t: Translations;
}

export const LocalVideoPreview: React.FC<LocalVideoPreviewProps> = ({
  sessionId,
  activeMoment,
  cachedClipBlobUrl,
  hasPrevMoment,
  hasNextMoment,
  onPrevMoment,
  onNextMoment,
  onShareToPhone,
  canShareFiles = false,
  previewRequestKey,
  t,
}) => {
  const renderedSrc =
    cachedClipBlobUrl || activeMoment?.renderedClip?.previewUrl || null;
  const sourceSrc = sessionId ? `/api/video/source/${sessionId}` : null;

  const [viewMode, setViewMode] = useState<'rendered' | 'source'>(
    renderedSrc ? 'rendered' : 'source'
  );
  const [isPlaying, setIsPlaying] = useState(false);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const stopAtEndRef = useRef<number | null>(null);

  useEffect(() => {
    if (renderedSrc) {
      setViewMode('rendered');
    } else if (sourceSrc) {
      setViewMode('source');
    }
  }, [renderedSrc, sourceSrc]);

  useEffect(() => {
    if (!previewRequestKey || !activeMoment) return;
    const el = videoRef.current;
    if (!el) return;

    if (renderedSrc) {
      setViewMode('rendered');
      stopAtEndRef.current = null;
      window.setTimeout(() => {
        if (videoRef.current) {
          videoRef.current.currentTime = 0;
          void videoRef.current.play().catch(() => {});
        }
      }, 60);
    } else if (sourceSrc) {
      setViewMode('source');
      stopAtEndRef.current = activeMoment.endSec;
      window.setTimeout(() => {
        if (videoRef.current) {
          videoRef.current.currentTime = activeMoment.startSec;
          void videoRef.current.play().catch(() => {});
        }
      }, 60);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [previewRequestKey]);

  const activeVideoSrc = viewMode === 'rendered' && renderedSrc ? renderedSrc : sourceSrc;
  const isVerticalPreview = viewMode === 'rendered' && Boolean(renderedSrc);

  const handleTogglePlay = () => {
    const el = videoRef.current;
    if (!el) return;
    if (el.paused) {
      void el.play().catch(() => {});
    } else {
      el.pause();
    }
  };

  const handleJumpToStart = () => {
    const el = videoRef.current;
    if (!el || !activeMoment) return;
    if (viewMode === 'rendered') {
      el.currentTime = 0;
    } else {
      stopAtEndRef.current = null;
      el.currentTime = activeMoment.startSec;
    }
    void el.play().catch(() => {});
  };

  const handlePreviewClip = () => {
    const el = videoRef.current;
    if (!el || !activeMoment) return;
    if (viewMode === 'rendered' && renderedSrc) {
      stopAtEndRef.current = null;
      el.currentTime = 0;
    } else {
      stopAtEndRef.current = activeMoment.endSec;
      el.currentTime = activeMoment.startSec;
    }
    void el.play().catch(() => {});
  };

  const downloadHref =
    cachedClipBlobUrl || activeMoment?.renderedClip?.downloadUrl || null;
  const downloadFileName =
    activeMoment?.renderedClip?.fileName ||
    `${activeMoment?.title?.toLowerCase().replace(/[^a-z0-9]+/g, '-') || 'ai-short'}.mp4`;

  return (
    <div className="rounded-2xl border border-slate-800 bg-[#111522] overflow-hidden">
      {renderedSrc && sourceSrc && (
        <div className="grid grid-cols-2 border-b border-slate-800 bg-[#090B12]">
          <button
            type="button"
            onClick={() => setViewMode('rendered')}
            className={`min-h-[42px] px-3 text-xs font-medium transition-colors ${
              viewMode === 'rendered'
                ? 'border-b-2 border-violet-500 text-white bg-[#111522]'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            {t.previewRenderedTab}
          </button>
          <button
            type="button"
            onClick={() => setViewMode('source')}
            className={`min-h-[42px] px-3 text-xs font-medium transition-colors ${
              viewMode === 'source'
                ? 'border-b-2 border-blue-500 text-white bg-[#111522]'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            {t.previewSourceTab}
          </button>
        </div>
      )}

      <div className="relative bg-black flex items-center justify-center">
        {activeVideoSrc ? (
          <video
            key={activeVideoSrc}
            ref={videoRef}
            src={activeVideoSrc}
            controls
            playsInline
            onPlay={() => setIsPlaying(true)}
            onPause={() => setIsPlaying(false)}
            onTimeUpdate={(e) => {
              const cur = e.currentTarget.currentTime;
              if (stopAtEndRef.current !== null && cur >= stopAtEndRef.current) {
                e.currentTarget.pause();
                stopAtEndRef.current = null;
              }
            }}
            className={
              isVerticalPreview
                ? 'mx-auto aspect-[9/16] max-h-[460px] w-auto bg-black'
                : 'aspect-video w-full max-h-[340px] bg-black'
            }
          />
        ) : (
          <div className="flex aspect-video w-full flex-col items-center justify-center gap-2 p-6 text-center text-slate-400">
            <Film className="h-8 w-8 text-slate-500" />
            <p className="text-xs max-w-xs">{t.emptyPreviewHint}</p>
          </div>
        )}
      </div>

      <div className="border-t border-slate-800 p-3 sm:p-4 space-y-3">
        {activeMoment && (
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <div className="min-w-0">
              <span className="font-mono tabular-nums text-violet-300 font-semibold">
                #{activeMoment.momentNumber} · {activeMoment.startTimestamp} –{' '}
                {activeMoment.endTimestamp}
              </span>
              <p className="truncate text-sm font-medium text-white mt-0.5">
                {activeMoment.title}
              </p>
            </div>
            <span className="font-mono tabular-nums text-xs font-semibold text-blue-300">
              {activeMoment.durationSec}s
            </span>
          </div>
        )}

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleTogglePlay}
            disabled={!activeVideoSrc}
            className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl bg-violet-600 px-3.5 py-2 text-xs font-medium text-white transition-colors hover:bg-violet-500 disabled:opacity-40"
          >
            {isPlaying ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
            <span>{isPlaying ? t.pause : t.play}</span>
          </button>

          {activeMoment && (
            <>
              <button
                type="button"
                onClick={handleJumpToStart}
                disabled={!activeVideoSrc}
                className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-xs font-medium text-slate-200 hover:bg-slate-800 disabled:opacity-40"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                <span>{t.jumpStart}</span>
              </button>

              <button
                type="button"
                onClick={handlePreviewClip}
                disabled={!activeVideoSrc}
                className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-blue-500/40 bg-blue-600/15 px-3 py-2 text-xs font-medium text-blue-200 hover:bg-blue-600/25 disabled:opacity-40"
              >
                <Play className="h-3.5 w-3.5" />
                <span>{t.previewClip}</span>
              </button>
            </>
          )}

          {downloadHref && (
            <a
              href={downloadHref}
              download={downloadFileName}
              className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl bg-emerald-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-emerald-500"
            >
              <Download className="h-3.5 w-3.5" />
              <span>{t.downloadMp4Btn}</span>
            </a>
          )}

          {canShareFiles && activeMoment?.renderedClip && onShareToPhone && (
            <button
              type="button"
              onClick={() => onShareToPhone(activeMoment)}
              className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-emerald-500/50 bg-emerald-950/30 px-3 py-2 text-xs font-medium text-emerald-200 hover:bg-emerald-900/40"
            >
              <Share2 className="h-3.5 w-3.5" />
              <span>{t.sharePhoneBtn}</span>
            </button>
          )}

          {(hasPrevMoment || hasNextMoment) && (
            <div className="ml-auto flex items-center gap-1.5">
              <button
                type="button"
                onClick={onPrevMoment}
                disabled={!hasPrevMoment}
                aria-label={t.prevMoment}
                className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl border border-slate-700 bg-slate-900 text-slate-200 hover:bg-slate-800 disabled:opacity-35"
              >
                <ChevronLeft className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={onNextMoment}
                disabled={!hasNextMoment}
                aria-label={t.nextMoment}
                className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl border border-slate-700 bg-slate-900 text-slate-200 hover:bg-slate-800 disabled:opacity-35"
              >
                <ChevronRight className="h-4 w-4" />
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
