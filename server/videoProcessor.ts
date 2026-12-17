import { execFile, spawn } from 'child_process';
import crypto from 'crypto';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { promisify } from 'util';
import type {
  CaptionStyleId,
  ClipCaption,
  FramingMode,
  HorizontalFocus,
  RenderJobStatus,
  VideoSettings,
} from '../src/types.ts';

const execFileAsync = promisify(execFile);

export const BASE_TEMP_DIR = path.resolve(os.tmpdir(), 'ai-shorts-studio');
export const MAX_SOURCE_DURATION_SEC = 3900; // Up to ~1 hour (65 min tolerance)
const SESSION_ID_REGEX = /^[a-zA-Z0-9_-]{8,64}$/;
const SESSION_TTL_MS = 2 * 60 * 60 * 1000; // 2 hours

export interface ProbedVideoMeta {
  durationSec: number;
  width: number;
  height: number;
  fps: number;
  hasAudio: boolean;
}

interface InternalRenderJob {
  status: RenderJobStatus;
  sessionId: string;
  outputPath: string;
  createdAt: number;
}

const renderJobs = new Map<string, InternalRenderJob>();

export function formatSeconds(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(totalSeconds));
  const h = Math.floor(safe / 3600);
  const m = Math.floor((safe % 3600) / 60);
  const s = safe % 60;
  if (h > 0) {
    return `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  }
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

export function ensureBaseTempDir(): void {
  fs.mkdirSync(BASE_TEMP_DIR, { recursive: true });
}

export function validateSafeId(id: string): string | null {
  const clean = id.trim();
  return SESSION_ID_REGEX.test(clean) ? clean : null;
}

export function resolveSessionDir(sessionId: string): string {
  const safeId = validateSafeId(sessionId);
  if (!safeId) {
    throw new Error('Invalid session identifier.');
  }
  ensureBaseTempDir();
  const resolved = path.resolve(BASE_TEMP_DIR, safeId);
  if (!resolved.startsWith(BASE_TEMP_DIR + path.sep)) {
    throw new Error('Invalid session path.');
  }
  return resolved;
}

export function findSourceVideoInSession(sessionDir: string): string | null {
  if (!fs.existsSync(sessionDir)) return null;
  const entries = fs.readdirSync(sessionDir);
  const match = entries.find((f) => /^source\.(mp4|mov|webm)$/i.test(f));
  return match ? path.resolve(sessionDir, match) : null;
}

export function cleanupSessionDir(sessionId: string): boolean {
  try {
    const dir = resolveSessionDir(sessionId);
    if (fs.existsSync(dir)) {
      fs.rmSync(dir, { recursive: true, force: true });
    }
    for (const [jobId, job] of renderJobs.entries()) {
      if (job.sessionId === sessionId) {
        renderJobs.delete(jobId);
      }
    }
    return true;
  } catch {
    return false;
  }
}

export function cleanupExpiredSessions(): void {
  try {
    if (!fs.existsSync(BASE_TEMP_DIR)) return;
    const now = Date.now();
    for (const entry of fs.readdirSync(BASE_TEMP_DIR)) {
      const full = path.resolve(BASE_TEMP_DIR, entry);
      if (!full.startsWith(BASE_TEMP_DIR + path.sep)) continue;
      const stat = fs.statSync(full);
      if (stat.isDirectory() && now - stat.mtimeMs > SESSION_TTL_MS) {
        fs.rmSync(full, { recursive: true, force: true });
      }
    }
    for (const [jobId, job] of renderJobs.entries()) {
      if (now - job.createdAt > SESSION_TTL_MS) {
        renderJobs.delete(jobId);
      }
    }
  } catch {
    // Non-fatal cleanup sweep
  }
}

export async function checkFfmpegAvailable(): Promise<boolean> {
  try {
    await execFileAsync('ffmpeg', ['-version'], { timeout: 4000 });
    return true;
  } catch {
    return false;
  }
}

export async function probeVideoFile(filePath: string): Promise<ProbedVideoMeta> {
  const { stdout } = await execFileAsync(
    'ffprobe',
    [
      '-v',
      'quiet',
      '-print_format',
      'json',
      '-show_format',
      '-show_streams',
      filePath,
    ],
    { timeout: 20000 }
  );

  const parsed = JSON.parse(stdout) as {
    format?: { duration?: string };
    streams?: Array<{
      codec_type?: string;
      width?: number;
      height?: number;
      r_frame_rate?: string;
    }>;
  };

  const videoStream = parsed.streams?.find((s) => s.codec_type === 'video');
  if (!videoStream || !videoStream.width || !videoStream.height) {
    throw new Error('Uploaded file does not contain a readable video stream.');
  }

  const audioStream = parsed.streams?.find((s) => s.codec_type === 'audio');
  const durationSec = Math.max(0, Number(parsed.format?.duration ?? 0));

  let fps = 30;
  if (videoStream.r_frame_rate && videoStream.r_frame_rate.includes('/')) {
    const [num, den] = videoStream.r_frame_rate.split('/').map(Number);
    if (den > 0 && Number.isFinite(num / den)) {
      fps = Math.min(120, Math.max(10, Math.round(num / den)));
    }
  }

  return {
    durationSec,
    width: videoStream.width,
    height: videoStream.height,
    fps,
    hasAudio: Boolean(audioStream),
  };
}

export interface ExtractedAnalysisChunk {
  index: number;
  startSec: number;
  endSec: number;
  audioBase64?: string;
  audioMimeType?: string;
  framesBase64: string[];
}

export async function extractMediaForAnalysis(params: {
  sourcePath: string;
  sessionDir: string;
  meta: ProbedVideoMeta;
  onProgress?: (pct: number, stageLabel: string) => void;
}): Promise<ExtractedAnalysisChunk[]> {
  const { sourcePath, sessionDir, meta, onProgress } = params;
  const totalDur = Math.max(1, Math.ceil(meta.durationSec));
  const chunkSpanSec = 20 * 60; // 20-minute chunks keep MP3 < 4MB for Gemini inlineData
  const overlapSec = 30;
  const tempFilesToClean: string[] = [];

  // Estimate chunk count for clear user progress updates
  const estimatedChunks = Math.max(
    1,
    totalDur <= chunkSpanSec ? 1 : Math.ceil((totalDur - overlapSec) / (chunkSpanSec - overlapSec))
  );

  const chunks: ExtractedAnalysisChunk[] = [];
  let cursor = 0;
  let index = 0;

  try {
    while (cursor < totalDur) {
      const endSec = Math.min(totalDur, cursor + chunkSpanSec);
      const span = Math.max(1, endSec - cursor);

      onProgress?.(
        Math.min(38, 6 + Math.round((index / estimatedChunks) * 32)),
        `Extracting audio & keyframes (${index + 1}/${estimatedChunks})...`
      );

      let audioBase64: string | undefined;
      let audioMimeType: string | undefined;

      if (meta.hasAudio) {
        const audioOut = path.resolve(sessionDir, `analysis-chunk-${index}.mp3`);
        tempFilesToClean.push(audioOut);
        await execFileAsync(
          'ffmpeg',
          [
            '-y',
            '-ss',
            String(cursor),
            '-t',
            String(span),
            '-i',
            sourcePath,
            '-vn',
            '-ac',
            '1',
            '-ar',
            '16000',
            '-b:a',
            '24k',
            audioOut,
          ],
          { timeout: 180000 }
        );
        if (fs.existsSync(audioOut)) {
          audioBase64 = fs.readFileSync(audioOut).toString('base64');
          audioMimeType = 'audio/mp3';
        }
      }

      // Extract up to 6 lightweight keyframes across this chunk for visual context
      const frameCount = Math.min(6, Math.max(2, Math.floor(span / 15) + 1));
      const framesBase64: string[] = [];
      for (let f = 0; f < frameCount; f++) {
        const sampleTime = cursor + Math.floor(((f + 0.5) / frameCount) * span);
        const frameOut = path.resolve(sessionDir, `analysis-frame-${index}-${f}.jpg`);
        tempFilesToClean.push(frameOut);
        try {
          await execFileAsync(
            'ffmpeg',
            [
              '-y',
              '-ss',
              String(sampleTime),
              '-i',
              sourcePath,
              '-frames:v',
              '1',
              '-vf',
              'scale=384:-2',
              '-q:v',
              '6',
              frameOut,
            ],
            { timeout: 20000 }
          );
          if (fs.existsSync(frameOut)) {
            framesBase64.push(fs.readFileSync(frameOut).toString('base64'));
          }
        } catch {
          // Non-fatal if a trailing frame fails
        }
      }

      chunks.push({
        index,
        startSec: cursor,
        endSec,
        audioBase64,
        audioMimeType,
        framesBase64,
      });

      if (endSec >= totalDur) break;
      cursor = Math.max(cursor + 60, endSec - overlapSec);
      index++;
    }
  } finally {
    for (const file of tempFilesToClean) {
      try {
        if (fs.existsSync(file)) fs.rmSync(file, { force: true });
      } catch {
        // Ignore cleanup failure
      }
    }
  }

  return chunks;
}

function formatAssTime(sec: number): string {
  const safe = Math.max(0, sec);
  const h = Math.floor(safe / 3600);
  const m = Math.floor((safe % 3600) / 60);
  const s = Math.floor(safe % 60);
  const cs = Math.floor((safe - Math.floor(safe)) * 100);
  return `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}.${String(cs).padStart(2, '0')}`;
}

function escapeAssText(text: string): string {
  return text
    .replace(/\\/g, '\\\\')
    .replace(/\{/g, '(')
    .replace(/\}/g, ')')
    .replace(/\r?\n/g, '\\N')
    .trim();
}

export function buildAssSubtitles(params: {
  captions: ClipCaption[];
  style: CaptionStyleId;
  width: number;
  height: number;
  durationSec: number;
}): string {
  const { captions, style, width, height, durationSec } = params;
  const is1080 = width >= 1000;
  const fontSize =
    style === 'minimal' ? (is1080 ? 50 : 34) : is1080 ? 64 : 44;
  const marginV = is1080 ? 320 : 215;

  const hasGujarati = captions.some((c) => /[\u0A80-\u0AFF]/.test(c.text));
  const fontFamily = hasGujarati ? 'Noto Sans Gujarati' : 'Noto Sans';

  // ASS colors use &HAABBGGRR (BGR order)
  let styleLine = `Style: Default,${fontFamily},${fontSize},&H00FFFFFF,&H0000D4FF,&H0012121A,&H80000000,-1,0,0,0,100,100,0,0,1,4,2,2,48,48,${marginV},1`;
  let highlightTag = '{\\c&H00D4FF&}';
  let animPrefix = '{\\fscx112\\fscy112\\t(0,110,\\fscx100\\fscy100)}';

  if (style === 'clean-box') {
    styleLine = `Style: Default,${fontFamily},${fontSize},&H00FFFFFF,&H00FFFFFF,&HAA0B0E17,&HAA0B0E17,-1,0,0,0,100,100,0,0,3,14,0,2,52,52,${marginV},1`;
    highlightTag = '{\\c&HF65C8B&}';
    animPrefix = '{\\fad(60,60)}';
  } else if (style === 'neon-highlight') {
    styleLine = `Style: Default,${fontFamily},${fontSize},&H00FFFFFF,&H00F65C8B,&H007C3AED,&H90000000,-1,0,0,0,100,100,0,0,1,5,3,2,48,48,${marginV},1`;
    highlightTag = '{\\c&H00F5FF&\\b1}';
    animPrefix = '{\\fscx110\\fscy110\\t(0,120,\\fscx100\\fscy100)}';
  } else if (style === 'minimal') {
    styleLine = `Style: Default,${fontFamily},${fontSize},&H00F8FAFC,&H00F8FAFC,&H00000000,&H99000000,0,0,0,0,100,100,0,0,1,2,2,2,52,52,${is1080 ? 250 : 170},1`;
    highlightTag = '{\\c&HC4B5FD&}';
    animPrefix = '{\\fad(80,80)}';
  }

  const header = [
    '[Script Info]',
    'ScriptType: v4.00+',
    `PlayResX: ${width}`,
    `PlayResY: ${height}`,
    'WrapStyle: 1',
    'ScaledBorderAndShadow: yes',
    '',
    '[V4+ Styles]',
    'Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding',
    styleLine,
    '',
    '[Events]',
    'Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text',
  ];

  const events: string[] = [];
  for (const cap of captions) {
    const start = Math.max(0, Math.min(durationSec - 0.2, cap.startOffsetSec));
    const end = Math.max(start + 0.35, Math.min(durationSec, cap.endOffsetSec));
    let safeText = escapeAssText(cap.text);
    if (!safeText) continue;

    if (cap.highlightWord && cap.highlightWord.trim()) {
      const target = escapeAssText(cap.highlightWord.trim());
      const idx = safeText.toLowerCase().indexOf(target.toLowerCase());
      if (idx !== -1) {
        const before = safeText.slice(0, idx);
        const matched = safeText.slice(idx, idx + target.length);
        const after = safeText.slice(idx + target.length);
        safeText = `${before}${highlightTag}${matched}{\\r}${after}`;
      }
    }

    events.push(
      `Dialogue: 0,${formatAssTime(start)},${formatAssTime(end)},Default,,0,0,0,,${animPrefix}${safeText}`
    );
  }

  return [...header, ...events, ''].join('\n');
}

function escapeFilterPath(filePath: string): string {
  return filePath
    .replace(/\\/g, '/')
    .replace(/:/g, '\\:')
    .replace(/'/g, "\\'");
}

export async function startClipRenderJob(params: {
  sessionId: string;
  momentId: string;
  startSec: number;
  endSec: number;
  title: string;
  captions: ClipCaption[];
  settings: VideoSettings;
  meta: ProbedVideoMeta;
}): Promise<RenderJobStatus> {
  const { sessionId, momentId, startSec, endSec, title, captions, settings, meta } = params;
  const sessionDir = resolveSessionDir(sessionId);
  const sourcePath = findSourceVideoInSession(sessionDir);
  if (!sourcePath) {
    throw new Error('Uploaded source video was not found in this session.');
  }

  const durationSec = Math.max(2, Math.min(90, endSec - startSec));
  const outWidth = settings.resolution === '1080p' ? 1080 : 720;
  const outHeight = settings.resolution === '1080p' ? 1920 : 1280;

  const jobId = crypto.randomBytes(8).toString('hex');
  const safeSlug =
    title
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 32) || 'short';
  const fileName = `${safeSlug}-${jobId.slice(0, 6)}.mp4`;
  const outputPath = path.resolve(sessionDir, `clip-${jobId}.mp4`);

  const job: InternalRenderJob = {
    sessionId,
    outputPath,
    createdAt: Date.now(),
    status: {
      jobId,
      momentId,
      status: 'rendering',
      progress: 4,
      stageLabel: 'Preparing video filters & subtitles...',
      fileName,
    },
  };
  renderJobs.set(jobId, job);

  // Build temp ASS subtitle file if captions enabled & present
  let assPath: string | null = null;
  if (settings.captionStyle !== 'none' && captions.length > 0) {
    assPath = path.resolve(sessionDir, `subs-${jobId}.ass`);
    const assContent = buildAssSubtitles({
      captions,
      style: settings.captionStyle,
      width: outWidth,
      height: outHeight,
      durationSec,
    });
    fs.writeFileSync(assPath, assContent, 'utf-8');
  }

  // Generate local royalty-free music & SFX WAV if requested
  let musicPath: string | null = null;
  if (settings.musicEnabled) {
    musicPath = path.resolve(sessionDir, `music-${jobId}.wav`);
    try {
      await execFileAsync(
        'ffmpeg',
        [
          '-y',
          '-f',
          'lavfi',
          '-i',
          `aevalsrc=0.04*sin(2*PI*261.63*t)+0.03*sin(2*PI*329.63*t)+0.03*sin(2*PI*392.00*t)+0.02*sin(2*PI*493.88*t*(1+0.002*sin(2*PI*0.25*t))):s=44100:d=${durationSec.toFixed(2)}`,
          '-af',
          `lowpass=f=900,afade=t=in:st=0:d=0.6,afade=t=out:st=${Math.max(0, durationSec - 0.8).toFixed(2)}:d=0.8`,
          musicPath,
        ],
        { timeout: 15000 }
      );
    } catch {
      musicPath = null;
    }
  }

  let sfxPath: string | null = null;
  if (settings.sfxEnabled) {
    sfxPath = path.resolve(sessionDir, `sfx-${jobId}.wav`);
    try {
      await execFileAsync(
        'ffmpeg',
        [
          '-y',
          '-f',
          'lavfi',
          '-i',
          `aevalsrc=0.14*sin(2*PI*(520+240*t)*t)*exp(-5*t):s=44100:d=0.45`,
          sfxPath,
        ],
        { timeout: 10000 }
      );
    } catch {
      sfxPath = null;
    }
  }

  // Assemble FFmpeg filter_complex cleanly
  const videoChains: string[] = [];
  const framingMode: FramingMode = settings.framingMode;
  const focus: HorizontalFocus = settings.horizontalFocus;

  if (framingMode === 'blur-fit') {
    videoChains.push(
      `[0:v]split=2[bg][fg]`,
      `[bg]scale=${outWidth}:${outHeight}:force_original_aspect_ratio=increase,crop=${outWidth}:${outHeight},boxblur=22:4,eq=brightness=-0.10[bgblur]`,
      `[fg]scale=${outWidth}:${outHeight}:force_original_aspect_ratio=decrease[fgfit]`,
      `[bgblur][fgfit]overlay=(W-w)/2:(H-h)/2[vbase]`
    );
  } else {
    const srcRatio = meta.width / Math.max(1, meta.height);
    const targetRatio = 9 / 16;

    if (srcRatio > targetRatio + 0.02) {
      const cropXExpr =
        focus === 'left'
          ? '0'
          : focus === 'right'
            ? 'iw-ow'
            : '(iw-ow)/2';
      videoChains.push(
        `[0:v]scale=-2:${outHeight},crop=${outWidth}:${outHeight}:${cropXExpr}:0[vbase]`
      );
    } else {
      videoChains.push(
        `[0:v]scale=${outWidth}:${outHeight}:force_original_aspect_ratio=increase,crop=${outWidth}:${outHeight}[vbase]`
      );
    }
  }

  let currentVideoLabel = 'vbase';
  if (settings.effectsEnabled) {
    const fadeOutStart = Math.max(0.4, durationSec - 0.35).toFixed(2);
    // Subtle hook zoom + crisp Shorts color polish + fade in/out transitions
    videoChains.push(
      `[${currentVideoLabel}]crop=w='iw/(1+0.07*min(t/2.4,1))':h='ih/(1+0.07*min(t/2.4,1))':x='(iw-ow)/2':y='(ih-oh)/2',scale=${outWidth}:${outHeight},eq=contrast=1.04:saturation=1.08,fade=t=in:st=0:d=0.30,fade=t=out:st=${fadeOutStart}:d=0.35[vfx]`
    );
    currentVideoLabel = 'vfx';
  }

  if (assPath) {
    videoChains.push(
      `[${currentVideoLabel}]ass='${escapeFilterPath(assPath)}'[vsub]`
    );
    currentVideoLabel = 'vsub';
  }

  videoChains.push(`[${currentVideoLabel}]setsar=1,format=yuv420p[vout]`);

  const args: string[] = [
    '-y',
    '-ss',
    String(startSec),
    '-t',
    String(durationSec),
    '-i',
    sourcePath,
  ];

  let nextInputIdx = 1;
  const audioInputs: string[] = [];

  if (meta.hasAudio) {
    const fadeOutStart = Math.max(0.4, durationSec - 0.35).toFixed(2);
    if (settings.effectsEnabled) {
      videoChains.push(
        `[0:a]afade=t=in:st=0:d=0.25,afade=t=out:st=${fadeOutStart}:d=0.30[amain]`
      );
      audioInputs.push('[amain]');
    } else {
      audioInputs.push('[0:a]');
    }
  } else {
    args.push('-f', 'lavfi', '-t', String(durationSec), '-i', 'anullsrc=r=44100:cl=stereo');
    audioInputs.push(`[${nextInputIdx}:a]`);
    nextInputIdx++;
  }

  if (musicPath) {
    args.push('-i', musicPath);
    audioInputs.push(`[${nextInputIdx}:a]`);
    nextInputIdx++;
  }

  if (sfxPath) {
    args.push('-i', sfxPath);
    audioInputs.push(`[${nextInputIdx}:a]`);
    nextInputIdx++;
  }

  if (audioInputs.length === 1) {
    videoChains.push(`${audioInputs[0]}anull[aout]`);
  } else {
    videoChains.push(
      `${audioInputs.join('')}amix=inputs=${audioInputs.length}:duration=first:dropout_transition=2:normalize=0[aout]`
    );
  }

  args.push(
    '-filter_complex',
    videoChains.join(';'),
    '-map',
    '[vout]',
    '-map',
    '[aout]',
    '-c:v',
    'libx264',
    '-preset',
    'veryfast',
    '-crf',
    '23',
    '-c:a',
    'aac',
    '-b:a',
    '128k',
    '-movflags',
    '+faststart',
    '-progress',
    'pipe:1',
    '-nostats',
    outputPath
  );

  const proc = spawn('ffmpeg', args);
  let stderrTail = '';

  proc.stdout.on('data', (chunk: Buffer) => {
    const text = chunk.toString('utf-8');
    const match = /out_time_ms=(\d+)/.exec(text);
    if (match) {
      const outSec = Number(match[1]) / 1_000_000;
      const pct = Math.min(97, Math.max(8, Math.round((outSec / durationSec) * 100)));
      job.status.progress = pct;
      job.status.stageLabel = `Encoding 9:16 MP4 (${pct}%)`;
    }
  });

  proc.stderr.on('data', (chunk: Buffer) => {
    stderrTail = (stderrTail + chunk.toString('utf-8')).slice(-2500);
  });

  const cleanupTempArtifacts = () => {
    for (const f of [assPath, musicPath, sfxPath]) {
      if (f && fs.existsSync(f)) {
        try {
          fs.rmSync(f, { force: true });
        } catch {
          // Ignore
        }
      }
    }
  };

  proc.on('error', (err) => {
    cleanupTempArtifacts();
    job.status.status = 'failed';
    job.status.error = `FFmpeg failed to start: ${err.message}`;
  });

  proc.on('close', (code) => {
    cleanupTempArtifacts();
    if (code === 0 && fs.existsSync(outputPath)) {
      const stat = fs.statSync(outputPath);
      job.status.status = 'completed';
      job.status.progress = 100;
      job.status.stageLabel = 'MP4 ready';
      job.status.sizeBytes = stat.size;
      job.status.outputUrl = `/api/video/clip/${jobId}`;
      job.status.downloadUrl = `/api/video/clip/${jobId}?download=1`;
    } else {
      job.status.status = 'failed';
      job.status.error = `FFmpeg exited with code ${code ?? 'unknown'}. ${stderrTail.slice(-300)}`;
    }
  });

  return { ...job.status };
}

export function getRenderJob(jobId: string): InternalRenderJob | null {
  if (!validateSafeId(jobId)) return null;
  return renderJobs.get(jobId) ?? null;
}
