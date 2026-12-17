import React from 'react';
import { Hash, Music, SlidersHorizontal, Sparkles, Volume2 } from 'lucide-react';
import type {
  CaptionStyleId,
  FramingMode,
  HorizontalFocus,
  RenderResolution,
  TargetDurationPreset,
  VideoSettings,
} from '../types';
import type { Translations } from '../lib/i18n';
import { clampShortsCount } from '../lib/prefs';

interface VideoSettingsBarProps {
  settings: VideoSettings;
  onChange: (next: VideoSettings) => void;
  t: Translations;
}

const COUNT_PRESETS = [3, 5, 10, 15, 20];
const LENGTH_OPTIONS: TargetDurationPreset[] = [15, 30, 45, 60];
const RESOLUTION_OPTIONS: RenderResolution[] = ['720p', '1080p'];
const CAPTION_STYLE_OPTIONS: CaptionStyleId[] = [
  'viral-pop',
  'clean-box',
  'neon-highlight',
  'minimal',
  'none',
];

export const VideoSettingsBar: React.FC<VideoSettingsBarProps> = ({
  settings,
  onChange,
  t,
}) => {
  const [draftCount, setDraftCount] = React.useState(String(settings.shortsCount));

  React.useEffect(() => {
    setDraftCount(String(settings.shortsCount));
  }, [settings.shortsCount]);

  return (
    <section className="rounded-2xl border border-slate-800 bg-[#111522] p-4 sm:p-5 space-y-4">
      <div className="flex items-center gap-2">
        <SlidersHorizontal className="h-4 w-4 text-blue-400" />
        <h3 className="text-sm font-semibold text-white">{t.settingsTitle}</h3>
      </div>

      {/* Custom Shorts Count Selector (1 to 25) */}
      <div className="rounded-xl border border-slate-800 bg-[#090B12] p-3.5 space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-200">
            <Hash className="h-3.5 w-3.5 text-violet-400" />
            <span>{t.shortsCountLabel}</span>
          </span>
          <span className="font-mono tabular-nums text-xs font-semibold text-violet-300">
            {settings.shortsCount}
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {COUNT_PRESETS.map((num) => (
            <button
              key={num}
              type="button"
              onClick={() => onChange({ ...settings, shortsCount: num })}
              className={`min-h-[42px] min-w-[48px] rounded-xl border px-3 text-xs font-mono tabular-nums font-medium transition-colors ${
                settings.shortsCount === num
                  ? 'border-violet-500 bg-violet-600/25 text-white'
                  : 'border-slate-800 bg-[#111522] text-slate-300 hover:border-slate-700'
              }`}
            >
              {num}
            </button>
          ))}

          <label className="ml-auto inline-flex items-center gap-2 text-xs text-slate-400">
            <span>{t.customCountHint}:</span>
            <input
              type="number"
              inputMode="numeric"
              min={1}
              max={25}
              value={draftCount}
              onChange={(e) => {
                const raw = e.target.value;
                setDraftCount(raw);
                if (raw.trim() !== '') {
                  const parsed = Number(raw);
                  if (Number.isFinite(parsed) && parsed >= 1) {
                    onChange({ ...settings, shortsCount: clampShortsCount(parsed) });
                  }
                }
              }}
              onBlur={() => {
                const clamped = clampShortsCount(draftCount);
                setDraftCount(String(clamped));
                onChange({ ...settings, shortsCount: clamped });
              }}
              aria-label={t.shortsCountLabel}
              className="w-20 min-h-[42px] rounded-xl border border-slate-700 bg-[#111522] px-3 text-center font-mono tabular-nums text-xs font-semibold text-white focus:border-violet-500 focus:outline-none"
            />
          </label>
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        {/* Target Clip Length */}
        <div className="space-y-1.5">
          <span className="block text-xs text-slate-400">{t.targetLengthLabel}</span>
          <div className="grid grid-cols-4 gap-1.5">
            {LENGTH_OPTIONS.map((sec) => (
              <button
                key={sec}
                type="button"
                onClick={() => onChange({ ...settings, targetDurationSec: sec })}
                className={`min-h-[44px] rounded-xl border text-xs font-mono tabular-nums font-medium transition-colors ${
                  settings.targetDurationSec === sec
                    ? 'border-violet-500 bg-violet-600/25 text-white'
                    : 'border-slate-800 bg-[#090B12] text-slate-300 hover:border-slate-700'
                }`}
              >
                {sec}s
              </button>
            ))}
          </div>
        </div>

        {/* Output Quality */}
        <div className="space-y-1.5">
          <span className="block text-xs text-slate-400">{t.resolutionLabel}</span>
          <div className="grid grid-cols-2 gap-1.5">
            {RESOLUTION_OPTIONS.map((res) => (
              <button
                key={res}
                type="button"
                onClick={() => onChange({ ...settings, resolution: res })}
                className={`min-h-[44px] rounded-xl border text-xs font-mono tabular-nums font-medium transition-colors ${
                  settings.resolution === res
                    ? 'border-blue-500 bg-blue-600/25 text-white'
                    : 'border-slate-800 bg-[#090B12] text-slate-300 hover:border-slate-700'
                }`}
              >
                {res}
              </button>
            ))}
          </div>
        </div>

        {/* Caption Style */}
        <div className="space-y-1.5">
          <label htmlFor="caption-style-select" className="block text-xs text-slate-400">
            {t.captionStyleLabel}
          </label>
          <select
            id="caption-style-select"
            value={settings.captionStyle}
            onChange={(e) =>
              onChange({ ...settings, captionStyle: e.target.value as CaptionStyleId })
            }
            className="w-full min-h-[44px] rounded-xl border border-slate-700 bg-[#090B12] px-3 text-xs text-white focus:border-violet-500 focus:outline-none"
          >
            {CAPTION_STYLE_OPTIONS.map((id) => (
              <option key={id} value={id}>
                {t.captionStyles[id]}
              </option>
            ))}
          </select>
        </div>

        {/* 9:16 Framing Mode */}
        <div className="space-y-1.5">
          <span className="block text-xs text-slate-400">{t.framingModeLabel}</span>
          <div className="grid grid-cols-2 gap-1.5">
            {(['smart-crop', 'blur-fit'] as FramingMode[]).map((mode) => (
              <button
                key={mode}
                type="button"
                onClick={() => onChange({ ...settings, framingMode: mode })}
                className={`min-h-[44px] rounded-xl border px-2 text-xs font-medium transition-colors truncate ${
                  settings.framingMode === mode
                    ? 'border-violet-500 bg-violet-600/25 text-white'
                    : 'border-slate-800 bg-[#090B12] text-slate-300 hover:border-slate-700'
                }`}
              >
                {mode === 'smart-crop' ? t.smartCrop : t.blurFit}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Subject Focus + Audio/Effect Toggles */}
      <div className="flex flex-wrap items-center gap-3 border-t border-slate-800/80 pt-3">
        {settings.framingMode === 'smart-crop' && (
          <div className="flex items-center gap-1.5">
            <span className="text-xs text-slate-400 mr-1">{t.focusLabel}:</span>
            {(['left', 'center', 'right'] as HorizontalFocus[]).map((pos) => (
              <button
                key={pos}
                type="button"
                onClick={() => onChange({ ...settings, horizontalFocus: pos })}
                className={`min-h-[40px] rounded-lg border px-2.5 text-xs font-medium transition-colors ${
                  settings.horizontalFocus === pos
                    ? 'border-blue-500 bg-blue-600/20 text-blue-200'
                    : 'border-slate-800 bg-[#090B12] text-slate-400 hover:text-slate-200'
                }`}
              >
                {pos === 'left'
                  ? t.focusLeft
                  : pos === 'right'
                    ? t.focusRight
                    : t.focusCenter}
              </button>
            ))}
          </div>
        )}

        <div className="flex flex-wrap items-center gap-2 ml-auto">
          <button
            type="button"
            aria-pressed={settings.effectsEnabled}
            onClick={() => onChange({ ...settings, effectsEnabled: !settings.effectsEnabled })}
            className={`inline-flex min-h-[42px] items-center gap-1.5 rounded-xl border px-3 text-xs font-medium transition-colors ${
              settings.effectsEnabled
                ? 'border-violet-500/70 bg-violet-600/20 text-violet-200'
                : 'border-slate-800 bg-[#090B12] text-slate-400'
            }`}
          >
            <Sparkles className="h-3.5 w-3.5" />
            <span>{t.effectsToggle}</span>
          </button>

          <button
            type="button"
            aria-pressed={settings.musicEnabled}
            onClick={() => onChange({ ...settings, musicEnabled: !settings.musicEnabled })}
            className={`inline-flex min-h-[42px] items-center gap-1.5 rounded-xl border px-3 text-xs font-medium transition-colors ${
              settings.musicEnabled
                ? 'border-blue-500/70 bg-blue-600/20 text-blue-200'
                : 'border-slate-800 bg-[#090B12] text-slate-400'
            }`}
          >
            <Music className="h-3.5 w-3.5" />
            <span>{t.musicToggle}</span>
          </button>

          <button
            type="button"
            aria-pressed={settings.sfxEnabled}
            onClick={() => onChange({ ...settings, sfxEnabled: !settings.sfxEnabled })}
            className={`inline-flex min-h-[42px] items-center gap-1.5 rounded-xl border px-3 text-xs font-medium transition-colors ${
              settings.sfxEnabled
                ? 'border-emerald-500/70 bg-emerald-600/20 text-emerald-200'
                : 'border-slate-800 bg-[#090B12] text-slate-400'
            }`}
          >
            <Volume2 className="h-3.5 w-3.5" />
            <span>{t.sfxToggle}</span>
          </button>
        </div>
      </div>
    </section>
  );
};
