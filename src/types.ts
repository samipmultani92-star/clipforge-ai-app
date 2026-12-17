export type AppLanguage = 'en' | 'gu';

export type TargetDurationPreset = 15 | 30 | 45 | 60;
export type RenderResolution = '720p' | '1080p';
export type CaptionStyleId = 'viral-pop' | 'clean-box' | 'neon-highlight' | 'minimal' | 'none';
export type FramingMode = 'smart-crop' | 'blur-fit';
export type HorizontalFocus = 'left' | 'center' | 'right';

export interface VideoSettings {
  shortsCount: number;
  targetDurationSec: TargetDurationPreset;
  resolution: RenderResolution;
  captionStyle: CaptionStyleId;
  framingMode: FramingMode;
  horizontalFocus: HorizontalFocus;
  musicEnabled: boolean;
  effectsEnabled: boolean;
  sfxEnabled: boolean;
}

export interface ClipCaption {
  startOffsetSec: number;
  endOffsetSec: number;
  text: string;
  highlightWord?: string;
}

export interface UploadedVideoInfo {
  sessionId: string;
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  durationSec: number;
  durationFormatted: string;
  width: number;
  height: number;
  fps: number;
  hasAudio: boolean;
  permissionConfirmed: boolean;
}

export interface ShortMoment {
  id: string;
  momentNumber: number;
  startSec: number;
  endSec: number;
  startTimestamp: string;
  endTimestamp: string;
  durationSec: number;
  title: string;
  description: string;
  whyInteresting: string;
  hook: string;
  score: number;
  captions: ClipCaption[];
  renderedClip?: {
    jobId: string;
    previewUrl: string;
    downloadUrl: string;
    fileName: string;
    sizeBytes: number;
    resolution: RenderResolution;
    renderedAt: string;
  };
}

export interface VideoAnalysisJobStatus {
  jobId: string;
  sessionId: string;
  status: 'processing' | 'completed' | 'failed';
  progress: number;
  stageLabel: string;
  moments?: ShortMoment[];
  error?: string;
}

export interface RenderJobStatus {
  jobId: string;
  momentId: string;
  status: 'queued' | 'rendering' | 'completed' | 'failed';
  progress: number;
  stageLabel: string;
  outputUrl?: string;
  downloadUrl?: string;
  fileName?: string;
  sizeBytes?: number;
  error?: string;
}

export interface SavedProjectState {
  id: 'current_project';
  uploadedVideo: UploadedVideoInfo;
  moments: ShortMoment[];
  settings: VideoSettings;
  updatedAt: string;
}

export interface ServerConfigStatus {
  hasGeminiKey: boolean;
  hasFfmpeg: boolean;
  geminiModel: string;
  maxDurationSec: number;
  maxUploadBytes: number;
}
