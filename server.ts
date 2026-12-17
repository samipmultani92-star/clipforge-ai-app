import 'dotenv/config';
import crypto from 'crypto';
import express from 'express';
import fs from 'fs';
import http from 'http';
import path from 'path';
import { fileURLToPath } from 'url';
import type {
  AppLanguage,
  ClipCaption,
  TargetDurationPreset,
  UploadedVideoInfo,
  VideoAnalysisJobStatus,
  VideoSettings,
} from './src/types.ts';
import { analyzeUploadedVideoWithGemini, GeminiAnalysisError } from './server/gemini.ts';
import {
  checkFfmpegAvailable,
  cleanupExpiredSessions,
  cleanupSessionDir,
  extractMediaForAnalysis,
  findSourceVideoInSession,
  formatSeconds,
  getRenderJob,
  MAX_SOURCE_DURATION_SEC,
  probeVideoFile,
  resolveSessionDir,
  startClipRenderJob,
  validateSafeId,
} from './server/videoProcessor.ts';
import { buildStoreZipFromFiles } from './server/zip.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
const PORT = Number(process.env.PORT) || 3000;
const MAX_UPLOAD_BYTES = 2.5 * 1024 * 1024 * 1024; // 2.5 GB cap for up to 1-hour phone videos
const JOB_TTL_MS = 2 * 60 * 60 * 1000;

app.set('trust proxy', 1);

// Security headers
app.use((_req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  next();
});

// Sliding-window in-memory rate limiter per IP
interface RateBucket {
  timestamps: number[];
}
const rateBuckets = new Map<string, RateBucket>();

function createRateLimiter(maxRequests: number, windowMs: number) {
  return (req: express.Request, res: express.Response, next: express.NextFunction) => {
    const ip = req.ip || 'unknown';
    const key = `${req.path}:${ip}`;
    const now = Date.now();
    const bucket = rateBuckets.get(key) ?? { timestamps: [] };
    bucket.timestamps = bucket.timestamps.filter((t) => now - t < windowMs);

    if (bucket.timestamps.length >= maxRequests) {
      res.status(429).json({
        error: 'Too many requests. Please wait a moment before trying again.',
        code: 'RATE_LIMITED',
      });
      return;
    }

    bucket.timestamps.push(now);
    rateBuckets.set(key, bucket);
    next();
  };
}

const generalLimiter = createRateLimiter(120, 60_000);
const aiLimiter = createRateLimiter(15, 60_000);

interface InternalAnalysisJob {
  status: VideoAnalysisJobStatus;
  createdAt: number;
}
const analysisJobs = new Map<string, InternalAnalysisJob>();

function cleanupExpiredAnalysisJobs() {
  const now = Date.now();
  for (const [id, job] of analysisJobs.entries()) {
    if (now - job.createdAt > JOB_TTL_MS) {
      analysisJobs.delete(id);
    }
  }
}

function streamFileWithRange(
  req: express.Request,
  res: express.Response,
  filePath: string,
  mimeType: string,
  downloadFileName?: string
) {
  if (!fs.existsSync(filePath)) {
    res.status(404).json({ error: 'File not found or expired.', code: 'FILE_NOT_FOUND' });
    return;
  }

  const stat = fs.statSync(filePath);
  const fileSize = stat.size;

  if (downloadFileName) {
    res.setHeader('Content-Disposition', `attachment; filename="${downloadFileName}"`);
  }

  const range = req.headers.range;
  if (range) {
    const parts = range.replace(/bytes=/, '').split('-');
    const start = parseInt(parts[0], 10);
    const end = parts[1] ? parseInt(parts[1], 10) : fileSize - 1;
    if (!Number.isFinite(start) || start >= fileSize || end >= fileSize || start > end) {
      res.status(416).setHeader('Content-Range', `bytes */${fileSize}`).end();
      return;
    }
    const chunkSize = end - start + 1;
    res.writeHead(206, {
      'Content-Range': `bytes ${start}-${end}/${fileSize}`,
      'Accept-Ranges': 'bytes',
      'Content-Length': chunkSize,
      'Content-Type': mimeType,
    });
    fs.createReadStream(filePath, { start, end }).pipe(res);
    return;
  }

  res.writeHead(200, {
    'Content-Length': fileSize,
    'Content-Type': mimeType,
    'Accept-Ranges': 'bytes',
  });
  fs.createReadStream(filePath).pipe(res);
}

// Raw streaming video upload route BEFORE express.json() so phone videos up to 2.5 GB stream straight to temp disk
app.post('/api/video/upload', generalLimiter, async (req, res) => {
  const permissionConfirmed = req.header('x-permission-confirmed') === 'true';
  if (!permissionConfirmed) {
    res.status(403).json({
      error: 'You must confirm that you own or have permission to edit this video before uploading.',
      code: 'PERMISSION_REQUIRED',
    });
    return;
  }

  const rawFileName = decodeURIComponent(req.header('x-filename') || 'video.mp4');
  const safeBaseName = path.basename(rawFileName).replace(/[^a-zA-Z0-9._-]/g, '_');
  const extMatch = /\.(mp4|mov|webm)$/i.exec(safeBaseName);
  if (!extMatch) {
    res.status(400).json({
      error: 'Unsupported video format. Please upload an MP4, MOV, or WEBM file.',
      code: 'UNSUPPORTED_FORMAT',
    });
    return;
  }

  const ext = extMatch[1].toLowerCase();
  const contentLength = Number(req.header('content-length') || 0);
  if (contentLength > MAX_UPLOAD_BYTES) {
    res.status(413).json({
      error: 'Video file exceeds the 2.5 GB upload limit.',
      code: 'FILE_TOO_LARGE',
    });
    return;
  }

  const sessionId = crypto.randomBytes(12).toString('hex');
  let sessionDir: string;
  try {
    sessionDir = resolveSessionDir(sessionId);
    fs.mkdirSync(sessionDir, { recursive: true });
  } catch {
    res.status(500).json({ error: 'Unable to prepare upload workspace.', code: 'STORAGE_ERROR' });
    return;
  }

  const targetPath = path.resolve(sessionDir, `source.${ext}`);
  const writeStream = fs.createWriteStream(targetPath);
  let receivedBytes = 0;
  let aborted = false;

  req.on('data', (chunk: Buffer) => {
    receivedBytes += chunk.length;
    if (receivedBytes > MAX_UPLOAD_BYTES && !aborted) {
      aborted = true;
      writeStream.destroy();
      cleanupSessionDir(sessionId);
      res.status(413).json({
        error: 'Video file exceeds the 2.5 GB upload limit.',
        code: 'FILE_TOO_LARGE',
      });
    }
  });

  req.on('error', () => {
    if (!aborted) {
      aborted = true;
      writeStream.destroy();
      cleanupSessionDir(sessionId);
      res.status(400).json({ error: 'Upload stream interrupted.', code: 'UPLOAD_FAILED' });
    }
  });

  req.pipe(writeStream);

  writeStream.on('finish', async () => {
    if (aborted) return;
    if (receivedBytes === 0) {
      cleanupSessionDir(sessionId);
      res.status(400).json({ error: 'Uploaded file is empty.', code: 'EMPTY_FILE' });
      return;
    }

    try {
      const probed = await probeVideoFile(targetPath);
      if (probed.durationSec > MAX_SOURCE_DURATION_SEC) {
        cleanupSessionDir(sessionId);
        res.status(400).json({
          error:
            'Video is longer than 1 hour (65 min max). Please select a phone video up to 1 hour long.',
          code: 'VIDEO_TOO_LONG',
        });
        return;
      }

      const uploadedVideo: UploadedVideoInfo = {
        sessionId,
        fileName: safeBaseName,
        mimeType: ext === 'webm' ? 'video/webm' : ext === 'mov' ? 'video/quicktime' : 'video/mp4',
        sizeBytes: receivedBytes,
        durationSec: Math.round(probed.durationSec),
        durationFormatted: formatSeconds(probed.durationSec),
        width: probed.width,
        height: probed.height,
        fps: probed.fps,
        hasAudio: probed.hasAudio,
        permissionConfirmed: true,
      };

      res.json({ uploadedVideo });
    } catch (err) {
      cleanupSessionDir(sessionId);
      res.status(400).json({
        error: err instanceof Error ? err.message : 'Unable to read uploaded video metadata.',
        code: 'INVALID_VIDEO_FILE',
      });
    }
  });
});

// Stream original uploaded video for preview
app.get('/api/video/source/:sessionId', (req, res) => {
  const sessionId = validateSafeId(req.params.sessionId || '');
  if (!sessionId) {
    res.status(400).json({ error: 'Invalid session ID.', code: 'INVALID_SESSION' });
    return;
  }

  try {
    const sessionDir = resolveSessionDir(sessionId);
    const sourcePath = findSourceVideoInSession(sessionDir);
    if (!sourcePath) {
      res.status(404).json({ error: 'Uploaded video not found or expired.', code: 'NOT_FOUND' });
      return;
    }
    const ext = path.extname(sourcePath).toLowerCase();
    const mime =
      ext === '.webm' ? 'video/webm' : ext === '.mov' ? 'video/quicktime' : 'video/mp4';
    streamFileWithRange(req, res, sourcePath, mime);
  } catch {
    res.status(400).json({ error: 'Invalid session.', code: 'INVALID_SESSION' });
  }
});

// JSON body parser for all JSON API routes
app.use(express.json({ limit: '2mb' }));

// Health & server configuration status (never exposes secret values)
app.get('/api/health', async (_req, res) => {
  const hasFfmpeg = await checkFfmpegAvailable();
  res.json({
    ok: true,
    hasGeminiKey: Boolean(process.env.GEMINI_API_KEY?.trim()),
    hasFfmpeg,
    geminiModel: 'gemini-4-hydrogen',
    maxDurationSec: MAX_SOURCE_DURATION_SEC,
    maxUploadBytes: MAX_UPLOAD_BYTES,
  });
});

// Async AI video analysis job: avoids HTTP timeouts on up to 1-hour videos
app.post('/api/video/analyze', aiLimiter, async (req, res) => {
  const uploadedVideo = req.body?.uploadedVideo as UploadedVideoInfo | undefined;
  const targetDurationSec = ([15, 30, 45, 60].includes(Number(req.body?.targetDurationSec))
    ? Number(req.body?.targetDurationSec)
    : 45) as TargetDurationPreset;
  const rawCount = Math.round(Number(req.body?.desiredCount ?? 10));
  const desiredCount = Number.isFinite(rawCount) ? Math.min(25, Math.max(1, rawCount)) : 10;
  const language: AppLanguage = req.body?.language === 'gu' ? 'gu' : 'en';

  if (!uploadedVideo || !validateSafeId(uploadedVideo.sessionId)) {
    res.status(400).json({
      error: 'Valid uploaded video session is required.',
      code: 'INVALID_SESSION',
    });
    return;
  }

  if (!uploadedVideo.permissionConfirmed) {
    res.status(403).json({
      error: 'Ownership or editing permission confirmation is required.',
      code: 'PERMISSION_REQUIRED',
    });
    return;
  }

  const geminiKey = process.env.GEMINI_API_KEY?.trim() || '';
  if (!geminiKey) {
    res.status(412).json({
      error: 'GEMINI_API_KEY is not configured on the server.',
      code: 'MISSING_GEMINI_KEY',
    });
    return;
  }

  let sessionDir: string;
  let sourcePath: string | null = null;
  try {
    sessionDir = resolveSessionDir(uploadedVideo.sessionId);
    sourcePath = findSourceVideoInSession(sessionDir);
  } catch {
    res.status(400).json({ error: 'Invalid upload session.', code: 'INVALID_SESSION' });
    return;
  }

  if (!sourcePath) {
    res.status(404).json({
      error: 'Uploaded video file expired or was deleted. Please re-upload your video.',
      code: 'SOURCE_NOT_FOUND',
    });
    return;
  }

  const jobId = crypto.randomBytes(10).toString('hex');
  const internalJob: InternalAnalysisJob = {
    createdAt: Date.now(),
    status: {
      jobId,
      sessionId: uploadedVideo.sessionId,
      status: 'processing',
      progress: 3,
      stageLabel: 'Inspecting video stream...',
    },
  };
  analysisJobs.set(jobId, internalJob);

  res.status(202).json({ job: internalJob.status });

  // Execute FFmpeg chunk extraction + Gemini analysis in background
  void (async () => {
    try {
      const probed = await probeVideoFile(sourcePath);
      if (probed.durationSec > MAX_SOURCE_DURATION_SEC) {
        internalJob.status.status = 'failed';
        internalJob.status.error = 'Video exceeds the 1-hour (65 min max) duration limit.';
        return;
      }

      const chunks = await extractMediaForAnalysis({
        sourcePath,
        sessionDir,
        meta: probed,
        onProgress: (pct, stageLabel) => {
          internalJob.status.progress = pct;
          internalJob.status.stageLabel = stageLabel;
        },
      });

      const moments = await analyzeUploadedVideoWithGemini({
        apiKey: geminiKey,
        uploadedVideo: {
          ...uploadedVideo,
          durationSec: Math.round(probed.durationSec),
          width: probed.width,
          height: probed.height,
          fps: probed.fps,
          hasAudio: probed.hasAudio,
        },
        chunks,
        targetDurationSec,
        language,
        desiredCount,
        onProgress: (pct, stageLabel) => {
          internalJob.status.progress = pct;
          internalJob.status.stageLabel = stageLabel;
        },
      });

      internalJob.status.status = 'completed';
      internalJob.status.progress = 100;
      internalJob.status.stageLabel = `${moments.length} Shorts moments ready`;
      internalJob.status.moments = moments;
    } catch (err) {
      internalJob.status.status = 'failed';
      internalJob.status.error =
        err instanceof GeminiAnalysisError
          ? err.message
          : err instanceof Error
            ? err.message
            : 'Failed to analyze uploaded video.';
    }
  })();
});

// Poll async AI video analysis progress & results
app.get('/api/video/analyze/:jobId', (req, res) => {
  const jobId = validateSafeId(req.params.jobId || '');
  const job = jobId ? analysisJobs.get(jobId) : null;
  if (!job) {
    res.status(404).json({ error: 'Analysis job not found or expired.', code: 'JOB_NOT_FOUND' });
    return;
  }
  res.json({ job: job.status });
});

// Render a 9:16 MP4 Short with FFmpeg
app.post('/api/video/render', generalLimiter, async (req, res) => {
  const sessionId = typeof req.body?.sessionId === 'string' ? req.body.sessionId : '';
  const momentId = typeof req.body?.momentId === 'string' ? req.body.momentId : '';
  const startSec = Number(req.body?.startSec);
  const endSec = Number(req.body?.endSec);
  const title = typeof req.body?.title === 'string' ? req.body.title : 'Short';
  const captions = Array.isArray(req.body?.captions) ? (req.body.captions as ClipCaption[]) : [];
  const settings = req.body?.settings as VideoSettings | undefined;

  if (!validateSafeId(sessionId) || !momentId) {
    res.status(400).json({ error: 'Invalid session or moment identifier.', code: 'INVALID_PARAMS' });
    return;
  }

  if (!Number.isFinite(startSec) || !Number.isFinite(endSec) || endSec <= startSec) {
    res.status(400).json({ error: 'Invalid clip start/end timestamps.', code: 'INVALID_TIMESTAMPS' });
    return;
  }

  const hasFfmpeg = await checkFfmpegAvailable();
  if (!hasFfmpeg) {
    res.status(503).json({
      error: 'FFmpeg is not available on this server environment.',
      code: 'FFMPEG_UNAVAILABLE',
    });
    return;
  }

  try {
    const sessionDir = resolveSessionDir(sessionId);
    const sourcePath = findSourceVideoInSession(sessionDir);
    if (!sourcePath) {
      res.status(404).json({
        error: 'Uploaded source video not found or expired. Re-upload the video to render clips.',
        code: 'SOURCE_NOT_FOUND',
      });
      return;
    }

    const meta = await probeVideoFile(sourcePath);
    const clampedStart = Math.max(0, Math.min(meta.durationSec - 1, startSec));
    const clampedEnd = Math.min(meta.durationSec, Math.max(clampedStart + 2, endSec));

    const safeSettings: VideoSettings = {
      shortsCount: Math.min(25, Math.max(1, Math.round(Number(settings?.shortsCount) || 10))),
      targetDurationSec: ([15, 30, 45, 60].includes(Number(settings?.targetDurationSec))
        ? Number(settings?.targetDurationSec)
        : 45) as TargetDurationPreset,
      resolution: settings?.resolution === '1080p' ? '1080p' : '720p',
      captionStyle: settings?.captionStyle ?? 'viral-pop',
      framingMode: settings?.framingMode === 'blur-fit' ? 'blur-fit' : 'smart-crop',
      horizontalFocus:
        settings?.horizontalFocus === 'left' || settings?.horizontalFocus === 'right'
          ? settings.horizontalFocus
          : 'center',
      musicEnabled: Boolean(settings?.musicEnabled),
      effectsEnabled: settings?.effectsEnabled !== false,
      sfxEnabled: Boolean(settings?.sfxEnabled),
    };

    const job = await startClipRenderJob({
      sessionId,
      momentId,
      startSec: clampedStart,
      endSec: clampedEnd,
      title,
      captions,
      settings: safeSettings,
      meta,
    });

    res.json({ job });
  } catch (err) {
    res.status(500).json({
      error: err instanceof Error ? err.message : 'Failed to start FFmpeg render job.',
      code: 'RENDER_START_FAILED',
    });
  }
});

// Poll FFmpeg render job status & progress
app.get('/api/video/render/:jobId', (req, res) => {
  const job = getRenderJob(req.params.jobId || '');
  if (!job) {
    res.status(404).json({ error: 'Render job not found.', code: 'JOB_NOT_FOUND' });
    return;
  }
  res.json({ job: job.status });
});

// Stream or download rendered MP4 clip
app.get('/api/video/clip/:jobId', (req, res) => {
  const job = getRenderJob(req.params.jobId || '');
  if (!job || job.status.status !== 'completed') {
    res.status(404).json({ error: 'Rendered clip is not ready or expired.', code: 'CLIP_NOT_FOUND' });
    return;
  }
  const download = req.query.download === '1';
  streamFileWithRange(
    req,
    res,
    job.outputPath,
    'video/mp4',
    download ? job.status.fileName || 'ai-short.mp4' : undefined
  );
});

// Download all completed clips in one ZIP archive
app.post('/api/video/download-all', generalLimiter, (req, res) => {
  const jobIds = Array.isArray(req.body?.jobIds) ? (req.body.jobIds as string[]) : [];
  const entries = jobIds
    .map((id) => getRenderJob(id))
    .filter((job): job is NonNullable<typeof job> => Boolean(job && job.status.status === 'completed'))
    .map((job, idx) => ({
      fileName: job.status.fileName || `short-${idx + 1}.mp4`,
      filePath: job.outputPath,
    }));

  if (entries.length === 0) {
    res.status(404).json({ error: 'No completed rendered MP4 clips found.', code: 'NO_CLIPS' });
    return;
  }

  const zipBuf = buildStoreZipFromFiles(entries);
  res.setHeader('Content-Type', 'application/zip');
  res.setHeader('Content-Disposition', 'attachment; filename="ai-shorts-studio-10-clips.zip"');
  res.setHeader('Content-Length', zipBuf.length);
  res.send(zipBuf);
});

// Cleanup temp session files explicitly
app.delete('/api/video/session/:sessionId', generalLimiter, (req, res) => {
  const ok = cleanupSessionDir(req.params.sessionId || '');
  res.json({ ok });
});

async function startServer() {
  cleanupExpiredSessions();
  setInterval(() => {
    cleanupExpiredSessions();
    cleanupExpiredAnalysisJobs();
  }, 15 * 60 * 1000);

  const httpServer = http.createServer(app);

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const hmrDisabled = process.env.DISABLE_HMR === 'true';
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        port: PORT,
        hmr: !hmrDisabled,
        ws: { server: httpServer },
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    if (fs.existsSync(distDir)) {
      app.use(express.static(distDir));
      app.get('*', (_req, res) => {
        res.sendFile(path.join(distDir, 'index.html'));
      });
    }
  }

  httpServer.listen(PORT, '0.0.0.0', () => {
    console.log(`AI Shorts Studio server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer();
