import React, { useState } from 'react';
import {
  Captions,
  Clock,
  Download,
  Edit3,
  Film,
  Loader2,
  Play,
  Plus,
  Share2,
  Trash2,
} from 'lucide-react';
import type { ClipCaption, RenderJobStatus, ShortMoment } from '../types';
import type { Translations } from '../lib/i18n';
import { formatTimeClock, parseTimeClock } from '../lib/time';

interface MomentCardProps {
  moment: ShortMoment;
  isActive: boolean;
  maxDurationSec?: number;
  canRender: boolean;
  cachedBlobUrl?: string | null;
  canShareFiles?: boolean;
  renderJob?: RenderJobStatus | null;
  onRenderClip: () => void;
  onShareToPhone?: () => void;
  onPreview: () => void;
  onDelete: () => void;
  onUpdate: (updated: ShortMoment) => void;
  t: Translations;
}

export const MomentCard: React.FC<MomentCardProps> = ({
  moment,
  isActive,
  maxDurationSec,
  canRender,
  cachedBlobUrl,
  canShareFiles = false,
  renderJob,
  onRenderClip,
  onShareToPhone,
  onPreview,
  onDelete,
  onUpdate,
  t,
}) => {
  const [editingTitle, setEditingTitle] = useState(false);
  const [titleDraft, setTitleDraft] = useState(moment.title);
  const [editingTimes, setEditingTimes] = useState(false);
  const [startDraft, setStartDraft] = useState(moment.startTimestamp);
  const [endDraft, setEndDraft] = useState(moment.endTimestamp);
  const [timeError, setTimeError] = useState<string | null>(null);
  const [editingCaptions, setEditingCaptions] = useState(false);
  const [captionsDraft, setCaptionsDraft] = useState<ClipCaption[]>(moment.captions ?? []);

  const isRendering =
    renderJob?.status === 'rendering' || renderJob?.status === 'queued';

  const handleSaveTitle = () => {
    const clean = titleDraft.trim();
    if (clean) {
      onUpdate({ ...moment, title: clean });
    }
    setEditingTitle(false);
  };

  const handleSaveTimes = () => {
    const parsedStart = parseTimeClock(startDraft);
    const parsedEnd = parseTimeClock(endDraft);
    if (parsedStart === null || parsedEnd === null || parsedEnd <= parsedStart) {
      setTimeError('Enter valid MM:SS timestamps where End > Start.');
      return;
    }
    const clampedEnd =
      maxDurationSec && maxDurationSec > 0 ? Math.min(maxDurationSec, parsedEnd) : parsedEnd;
    if (clampedEnd <= parsedStart) {
      setTimeError('End time exceeds video duration.');
      return;
    }
    setTimeError(null);
    onUpdate({
      ...moment,
      startSec: parsedStart,
      endSec: clampedEnd,
      startTimestamp: formatTimeClock(parsedStart),
      endTimestamp: formatTimeClock(clampedEnd),
      durationSec: clampedEnd - parsedStart,
    });
    setEditingTimes(false);
  };

  const handleOpenCaptions = () => {
    setCaptionsDraft(moment.captions ? [...moment.captions] : []);
    setEditingCaptions((v) => !v);
  };

  const handleSaveCaptions = () => {
    const cleaned = captionsDraft
      .filter((c) => c.text.trim().length > 0)
      .map((c) => ({
        startOffsetSec: Math.max(0, Number(c.startOffsetSec) || 0),
        endOffsetSec: Math.max(
          (Number(c.startOffsetSec) || 0) + 0.4,
          Number(c.endOffsetSec) || (Number(c.startOffsetSec) || 0) + 2
        ),
        text: c.text.trim().slice(0, 120),
        highlightWord: c.highlightWord?.trim() || undefined,
      }));
    onUpdate({ ...moment, captions: cleaned });
    setEditingCaptions(false);
  };

  const renderedSizeMb = moment.renderedClip
    ? `${(moment.renderedClip.sizeBytes / (1024 * 1024)).toFixed(1)} MB`
    : null;
  const downloadHref = cachedBlobUrl || moment.renderedClip?.downloadUrl || null;

  return (
    <article
      className={`rounded-2xl border p-4 sm:p-5 transition-colors ${
        isActive
          ? 'border-violet-500/80 bg-[#151A2B]'
          : 'border-slate-800 bg-[#111522] hover:border-slate-700'
      }`}
    >
      {/* Top Unboxed Metadata Line */}
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-400">
        <div className="flex flex-wrap items-center gap-2 font-mono tabular-nums">
          <span className="font-semibold text-violet-300">#{moment.momentNumber}</span>
          <span aria-hidden="true">·</span>
          <span className="text-slate-200">
            {moment.startTimestamp} – {moment.endTimestamp}
          </span>
          <span aria-hidden="true">·</span>
          <span>{moment.durationSec}s</span>
          {renderedSizeMb && (
            <>
              <span aria-hidden="true">·</span>
              <span className="text-emerald-300">
                MP4 {moment.renderedClip?.resolution} ({renderedSizeMb})
              </span>
            </>
          )}
        </div>

        <div className="font-mono tabular-nums text-xs font-semibold text-blue-300">
          {moment.score}/100
        </div>
      </div>

      {/* Title */}
      <div className="mt-2.5">
        {editingTitle ? (
          <div className="flex flex-col sm:flex-row gap-2">
            <input
              type="text"
              value={titleDraft}
              onChange={(e) => setTitleDraft(e.target.value)}
              maxLength={100}
              className="w-full min-h-[44px] rounded-xl border border-slate-700 bg-[#090B12] px-3 py-2 text-sm text-white focus:border-violet-500 focus:outline-none"
            />
            <div className="flex gap-2 shrink-0">
              <button
                type="button"
                onClick={handleSaveTitle}
                className="min-h-[44px] rounded-xl bg-violet-600 px-4 text-xs font-medium text-white hover:bg-violet-500"
              >
                Save
              </button>
              <button
                type="button"
                onClick={() => {
                  setTitleDraft(moment.title);
                  setEditingTitle(false);
                }}
                className="min-h-[44px] rounded-xl border border-slate-700 px-3 text-xs font-medium text-slate-300 hover:bg-slate-800"
              >
                Cancel
              </button>
            </div>
          </div>
        ) : (
          <h3 className="text-base font-semibold leading-snug text-white">{moment.title}</h3>
        )}
      </div>

      {/* Inline Timestamp Editor */}
      {editingTimes && (
        <div className="mt-3 border-y border-slate-800 py-3 space-y-2">
          <div className="flex flex-wrap items-center gap-2">
            <label className="text-xs text-slate-400">
              Start
              <input
                type="text"
                value={startDraft}
                onChange={(e) => setStartDraft(e.target.value)}
                placeholder="02:25"
                className="ml-2 w-24 min-h-[40px] rounded-lg border border-slate-700 bg-[#090B12] px-2.5 py-1 font-mono text-xs text-white"
              />
            </label>
            <label className="text-xs text-slate-400">
              End
              <input
                type="text"
                value={endDraft}
                onChange={(e) => setEndDraft(e.target.value)}
                placeholder="03:06"
                className="ml-2 w-24 min-h-[40px] rounded-lg border border-slate-700 bg-[#090B12] px-2.5 py-1 font-mono text-xs text-white"
              />
            </label>
            <button
              type="button"
              onClick={handleSaveTimes}
              className="min-h-[40px] rounded-lg bg-violet-600 px-3 text-xs font-medium text-white hover:bg-violet-500"
            >
              Apply
            </button>
            <button
              type="button"
              onClick={() => {
                setTimeError(null);
                setEditingTimes(false);
              }}
              className="min-h-[40px] rounded-lg border border-slate-700 px-3 text-xs text-slate-300 hover:bg-slate-800"
            >
              Cancel
            </button>
          </div>
          {timeError && <p className="text-xs text-red-400">{timeError}</p>}
        </div>
      )}

      {/* Inline Caption Editor */}
      {editingCaptions && (
        <div className="mt-3 border-y border-slate-800 py-3 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <p className="text-xs font-semibold text-white">{t.captionsTitle}</p>
            <button
              type="button"
              onClick={() =>
                setCaptionsDraft((prev) => [
                  ...prev,
                  {
                    startOffsetSec: prev.length > 0 ? prev[prev.length - 1].endOffsetSec : 0,
                    endOffsetSec:
                      prev.length > 0 ? prev[prev.length - 1].endOffsetSec + 2.5 : 2.5,
                    text: '',
                    highlightWord: '',
                  },
                ])
              }
              className="inline-flex min-h-[36px] items-center gap-1 rounded-lg border border-slate-700 bg-slate-900 px-2.5 text-xs text-slate-200 hover:bg-slate-800"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>Add Line</span>
            </button>
          </div>

          <div className="space-y-2 max-h-60 overflow-y-auto pr-1">
            {captionsDraft.map((cap, i) => (
              <div key={i} className="grid grid-cols-12 gap-1.5 items-center">
                <input
                  type="number"
                  step="0.1"
                  min="0"
                  value={cap.startOffsetSec}
                  onChange={(e) => {
                    const val = Number(e.target.value);
                    setCaptionsDraft((prev) =>
                      prev.map((item, idx) =>
                        idx === i ? { ...item, startOffsetSec: val } : item
                      )
                    );
                  }}
                  aria-label="Caption start offset seconds"
                  className="col-span-2 min-h-[38px] rounded-lg border border-slate-700 bg-[#090B12] px-2 font-mono text-xs text-white"
                />
                <input
                  type="number"
                  step="0.1"
                  min="0.4"
                  value={cap.endOffsetSec}
                  onChange={(e) => {
                    const val = Number(e.target.value);
                    setCaptionsDraft((prev) =>
                      prev.map((item, idx) =>
                        idx === i ? { ...item, endOffsetSec: val } : item
                      )
                    );
                  }}
                  aria-label="Caption end offset seconds"
                  className="col-span-2 min-h-[38px] rounded-lg border border-slate-700 bg-[#090B12] px-2 font-mono text-xs text-white"
                />
                <input
                  type="text"
                  value={cap.text}
                  placeholder="Caption phrase..."
                  onChange={(e) => {
                    const val = e.target.value;
                    setCaptionsDraft((prev) =>
                      prev.map((item, idx) => (idx === i ? { ...item, text: val } : item))
                    );
                  }}
                  className="col-span-5 min-h-[38px] rounded-lg border border-slate-700 bg-[#090B12] px-2.5 text-xs text-white"
                />
                <input
                  type="text"
                  value={cap.highlightWord ?? ''}
                  placeholder="Highlight"
                  onChange={(e) => {
                    const val = e.target.value;
                    setCaptionsDraft((prev) =>
                      prev.map((item, idx) =>
                        idx === i ? { ...item, highlightWord: val } : item
                      )
                    );
                  }}
                  className="col-span-2 min-h-[38px] rounded-lg border border-slate-700 bg-[#090B12] px-2 text-xs text-violet-200"
                />
                <button
                  type="button"
                  onClick={() =>
                    setCaptionsDraft((prev) => prev.filter((_, idx) => idx !== i))
                  }
                  aria-label="Remove caption line"
                  className="col-span-1 flex min-h-[38px] items-center justify-center rounded-lg border border-slate-800 text-slate-400 hover:text-red-300"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            ))}
          </div>

          <div className="flex gap-2 justify-end">
            <button
              type="button"
              onClick={() => setEditingCaptions(false)}
              className="min-h-[38px] rounded-lg border border-slate-700 px-3 text-xs text-slate-300 hover:bg-slate-800"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={handleSaveCaptions}
              className="min-h-[38px] rounded-lg bg-violet-600 px-3.5 text-xs font-medium text-white hover:bg-violet-500"
            >
              Apply Captions
            </button>
          </div>
        </div>
      )}

      {/* Description & Hook */}
      <p className="mt-2 text-sm leading-relaxed text-slate-300">{moment.description}</p>

      <div className="mt-3 space-y-1.5 border-t border-slate-800/80 pt-3 text-xs leading-relaxed">
        <p className="text-slate-200">
          <span className="font-medium text-violet-300">{t.hookLabel}: </span>
          {moment.hook}
        </p>
        <p className="text-slate-400">
          <span className="font-medium text-slate-300">{t.whyInterestingLabel}: </span>
          {moment.whyInteresting}
        </p>
      </div>

      {/* Live FFmpeg Render Progress */}
      {isRendering && renderJob && (
        <div className="mt-3 space-y-1.5 border-t border-slate-800/80 pt-3">
          <div className="flex items-center justify-between text-xs text-blue-200 font-mono tabular-nums">
            <span>{renderJob.stageLabel}</span>
            <span>{renderJob.progress}%</span>
          </div>
          <div className="h-2 w-full overflow-hidden rounded-full bg-slate-800">
            <div
              className="h-full bg-blue-500 transition-all duration-300"
              style={{ width: `${renderJob.progress}%` }}
            />
          </div>
        </div>
      )}

      {renderJob?.status === 'failed' && renderJob.error && (
        <p className="mt-3 text-xs text-red-400 border-t border-slate-800/80 pt-2">
          {renderJob.error}
        </p>
      )}

      {/* Action Toolbar */}
      <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-slate-800/80 pt-3">
        <button
          type="button"
          onClick={onPreview}
          className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl bg-violet-600 px-3.5 py-2 text-xs font-medium text-white transition-colors hover:bg-violet-500 whitespace-nowrap"
        >
          <Play className="h-3.5 w-3.5" />
          <span>{t.previewMoment}</span>
        </button>

        {canRender && (
          <button
            type="button"
            disabled={isRendering}
            onClick={onRenderClip}
            className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl bg-blue-600 px-3.5 py-2 text-xs font-semibold text-white transition-colors hover:bg-blue-500 disabled:opacity-60 whitespace-nowrap"
          >
            {isRendering ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <Film className="h-3.5 w-3.5" />
            )}
            <span>
              {isRendering
                ? t.renderingLabel
                : moment.renderedClip
                  ? t.reRenderBtn
                  : t.renderMp4Btn}
            </span>
          </button>
        )}

        {downloadHref && (
          <a
            href={downloadHref}
            download={moment.renderedClip?.fileName || `short-${moment.momentNumber}.mp4`}
            className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl bg-emerald-600 px-3.5 py-2 text-xs font-semibold text-white transition-colors hover:bg-emerald-500 whitespace-nowrap"
          >
            <Download className="h-3.5 w-3.5" />
            <span>{t.downloadMp4Btn}</span>
          </a>
        )}

        {canShareFiles && moment.renderedClip && onShareToPhone && (
          <button
            type="button"
            onClick={onShareToPhone}
            className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-emerald-500/50 bg-emerald-950/30 px-3 py-2 text-xs font-medium text-emerald-200 hover:bg-emerald-900/40 whitespace-nowrap"
          >
            <Share2 className="h-3.5 w-3.5" />
            <span>{t.sharePhoneBtn}</span>
          </button>
        )}

        <button
          type="button"
          onClick={handleOpenCaptions}
          className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-xs font-medium text-slate-200 hover:bg-slate-800 whitespace-nowrap"
        >
          <Captions className="h-3.5 w-3.5 text-violet-400" />
          <span>{t.editCaptionsBtn}</span>
        </button>

        <button
          type="button"
          onClick={() => setEditingTitle((v) => !v)}
          aria-label={t.editTitle}
          title={t.editTitle}
          className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl border border-slate-800 bg-[#0D101B] text-slate-300 hover:bg-slate-800 hover:text-white"
        >
          <Edit3 className="h-3.5 w-3.5" />
        </button>

        <button
          type="button"
          onClick={() => setEditingTimes((v) => !v)}
          aria-label={t.editTimestamps}
          title={t.editTimestamps}
          className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl border border-slate-800 bg-[#0D101B] text-slate-300 hover:bg-slate-800 hover:text-white"
        >
          <Clock className="h-3.5 w-3.5" />
        </button>

        <button
          type="button"
          onClick={onDelete}
          aria-label={t.deleteShort}
          title={t.deleteShort}
          className="ml-auto inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl border border-slate-800 bg-[#0D101B] text-slate-400 hover:border-red-500/40 hover:bg-red-500/10 hover:text-red-300"
        >
          <Trash2 className="h-3.5 w-3.5" />
        </button>
      </div>
    </article>
  );
};
