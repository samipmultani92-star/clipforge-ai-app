import type { AppLanguage, VideoSettings } from '../types';

const PREFS_KEY = 'ai_shorts_studio_single_prefs_v1';

export interface UserPreferences {
  language: AppLanguage;
  settings: VideoSettings;
}

export const DEFAULT_VIDEO_SETTINGS: VideoSettings = {
  shortsCount: 10,
  targetDurationSec: 45,
  resolution: '720p',
  captionStyle: 'viral-pop',
  framingMode: 'smart-crop',
  horizontalFocus: 'center',
  musicEnabled: false,
  effectsEnabled: true,
  sfxEnabled: false,
};

const DEFAULT_PREFS: UserPreferences = {
  language: 'en',
  settings: DEFAULT_VIDEO_SETTINGS,
};

export function clampShortsCount(val: unknown): number {
  const num = Math.round(Number(val));
  if (!Number.isFinite(num)) return 10;
  return Math.min(25, Math.max(1, num));
}

export function loadPreferences(): UserPreferences {
  try {
    const raw = window.localStorage.getItem(PREFS_KEY);
    if (!raw) return DEFAULT_PREFS;
    const parsed = JSON.parse(raw) as Partial<UserPreferences>;
    return {
      language: parsed.language === 'gu' ? 'gu' : 'en',
      settings: {
        ...DEFAULT_VIDEO_SETTINGS,
        ...(parsed.settings ?? {}),
        shortsCount: clampShortsCount(parsed.settings?.shortsCount ?? 10),
      },
    };
  } catch {
    return DEFAULT_PREFS;
  }
}

export function savePreferences(prefs: UserPreferences): void {
  try {
    window.localStorage.setItem(PREFS_KEY, JSON.stringify(prefs));
  } catch {
    // Ignore storage quota errors gracefully
  }
}
