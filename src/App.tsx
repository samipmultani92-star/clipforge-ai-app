/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Download,
  Film,
  Loader2,
  RefreshCw,
  Sparkles,
  Trash2,
  WifiOff,
} from 'lucide-react';
import type {
  AppLanguage,
  RenderJobStatus,
  ServerConfigStatus,
  ShortMoment,
  UploadedVideoInfo,
  VideoAnalysisJobStatus,
  VideoSettings,
} from './types';
import { TRANSLATIONS } from './lib/i18n';
import {
  clearCurrentProject,
  getAllRenderedClipBlobs,
  loadCurrentProject,
  saveCurrentProject,
  saveRenderedClipBlob,
} from './lib/db';
import {
  DEFAULT_VIDEO_SETTINGS,
  loadPreferences,
  savePreferences,
} from './lib/prefs';
import { formatBytesCompact } from './lib/time';
import { useOnlineStatus } from './hooks/useOnlineStatus';
import { Header } from './components/Header';
import { VideoUploadPanel } from './components/VideoUploadPanel';
import { VideoSettingsBar } from './components/VideoSettingsBar';
import { LocalVideoPreview } from './components/LocalVideoPreview';
import { MomentCard } from './components/MomentCard';
import { CopyrightNotice } from './components/CopyrightNotice';

export default function App() {
  const initialPrefs = useMemo(() => loadPreferences(), []);
  const [language, setLanguage] = useState<AppLanguage>(initialPrefs.language);
  const [settings, setSettings] = useState<VideoSettings>(initialPrefs.settings);

  const [serverStatus, setServerStatus] = useState<ServerConfigStatus | null>(null);
  const [uploadedVideo, setUploadedVideo] = useState<UploadedVideoInfo | null>(null);
  const [moments, setMoments] = useState<ShortMoment[]>([]);
  const [activeMomentId, setActiveMomentId] = useState<string | null>(null);
  const [previewRequestKey, setPreviewRequestKey] = useState(0);

  const [analysisJob, setAnalysisJob] = useState<VideoAnalysisJobStatus | null>(null);
  const [renderJobs, setRenderJobs] = useState<Record<string, RenderJobStatus>>({});
  const [cachedClipUrls, setCachedClipUrls] = useState<Record<string, string>>({});
  const cachedBlobsRef = useRef<Record<string, { blob: Blob; fileName: string }>>({});

  const [batchStatus, setBatchStatus] = useState<{
    running: boolean;
    currentIndex: number;
    total: number;
  } | null>(null);
  const [zipDownloading, setZipDownloading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [sourceExpired, setSourceExpired] = useState(false);

  const isOnline = useOnlineStatus();
  const t = TRANSLATIONS[language];
  const cancelBatchRef = useRef(false);

  const canShareFiles = useMemo(() => {
    if (typeof navigator === 'undefined' || typeof navigator.share !== 'function') {
      return false;
    }
    return typeof navigator.canShare === 'function';
  }, []);

  // Load saved project + offline MP4 blobs from IndexedDB on startup
  useEffect(() => {
    void (async () => {
      const [project, blobs] = await Promise.all([
        loadCurrentProject(),
        getAllRenderedClipBlobs(),
      ]);

      const urlMap: Record<string, string> = {};
      for (const item of blobs) {
        urlMap[item.id] = URL.createObjectURL(item.blob);
        cachedBlobsRef.current[item.id] = { blob: item.blob, fileName: item.fileName };
      }
      setCachedClipUrls(urlMap);

      if (project) {
        setUploadedVideo(project.uploadedVideo);
        setMoments(project.moments);
        setSettings(project.settings ?? DEFAULT_VIDEO_SETTINGS);
        if (project.moments.length > 0) {
          setActiveMomentId(project.moments[0].id);
        }
        // Check if temp source still exists on server for re-rendering
        try {
          const check = await fetch(`/api/video/source/${project.uploadedVideo.sessionId}`, {
            method: 'HEAD',
          });
          setSourceExpired(!check.ok);
        } catch {
          setSourceExpired(true);
        }
      }
    })();

    return () => {
      Object.values(cachedClipUrls).forEach((u) => URL.revokeObjectURL(u));
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (!isOnline) return;
    void fetch('/api/health')
      .then((r) => (r.ok ? r.json() : null))
      .then((data: ServerConfigStatus | null) => {
        if (data) setServerStatus(data);
      })
      .catch(() => {});
  }, [isOnline]);

  // Persist current project to IndexedDB whenever moments or video change
  const persistProject = (video: UploadedVideoInfo | null, list: ShortMoment[], cfg: VideoSettings) => {
    if (!video) return;
    void saveCurrentProject({
      id: 'current_project',
      uploadedVideo: video,
      moments: list,
      settings: cfg,
      updatedAt: new Date().toISOString(),
    });
  };

  const handleChangeLanguage = (nextLang: AppLanguage) => {
    setLanguage(nextLang);
    savePreferences({ language: nextLang, settings });
  };

  const handleChangeSettings = (nextSettings: VideoSettings) => {
    setSettings(nextSettings);
    savePreferences({ language, settings: nextSettings });
    if (uploadedVideo) {
      persistProject(uploadedVideo, moments, nextSettings);
    }
  };

  const handleVideoUploaded = (uploaded: UploadedVideoInfo) => {
    cancelBatchRef.current = true;
    setUploadedVideo(uploaded);
    setSourceExpired(false);
    setMoments([]);
    setActiveMomentId(null);
    setAnalysisJob(null);
    setRenderJobs({});
    setBatchStatus(null);
    setErrorMsg(null);
    persistProject(uploaded, [], settings);
  };

  const cacheCompletedClip = async (momentId: string, job: RenderJobStatus) => {
    if (!job.outputUrl || !job.fileName) return;
    try {
      const resp = await fetch(job.outputUrl);
      if (!resp.ok) return;
      const blob = await resp.blob();
      await saveRenderedClipBlob({
        id: momentId,
        fileName: job.fileName,
        blob,
        sizeBytes: blob.size,
        createdAt: new Date().toISOString(),
      });
      const blobUrl = URL.createObjectURL(blob);
      setCachedClipUrls((prev) => {
        if (prev[momentId]) URL.revokeObjectURL(prev[momentId]);
        return { ...prev, [momentId]: blobUrl };
      });
      cachedBlobsRef.current[momentId] = { blob, fileName: job.fileName };
    } catch {
      // Non-fatal
    }
  };

  const renderSingleMomentAsync = async (
    video: UploadedVideoInfo,
    moment: ShortMoment,
    cfg: VideoSettings
  ): Promise<ShortMoment> => {
    const startRes = await fetch('/api/video/render', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        sessionId: video.sessionId,
        momentId: moment.id,
        startSec: moment.startSec,
        endSec: moment.endSec,
        title: moment.title,
        captions: moment.captions ?? [],
        settings: cfg,
      }),
    });

    const startData = (await startRes.json()) as {
      job?: RenderJobStatus;
      error?: string;
    };

    if (!startRes.ok || !startData.job) {
      throw new Error(startData.error || 'Unable to start MP4 render.');
    }

    const initialJob = startData.job;
    setRenderJobs((prev) => ({ ...prev, [moment.id]: initialJob }));

    // Poll until completed or failed
    while (true) {
      await new Promise((r) => setTimeout(r, 900));
      const pollRes = await fetch(`/api/video/render/${initialJob.jobId}`);
      if (!pollRes.ok) {
        throw new Error('Lost connection to render status.');
      }
      const pollData = (await pollRes.json()) as { job: RenderJobStatus };
      const latest = pollData.job;
      setRenderJobs((prev) => ({ ...prev, [moment.id]: latest }));

      if (latest.status === 'completed') {
        await cacheCompletedClip(moment.id, latest);
        const updatedMoment: ShortMoment = {
          ...moment,
          renderedClip: {
            jobId: latest.jobId,
            previewUrl: latest.outputUrl || `/api/video/clip/${latest.jobId}`,
            downloadUrl: latest.downloadUrl || `/api/video/clip/${latest.jobId}?download=1`,
            fileName: latest.fileName || `short-${moment.momentNumber}.mp4`,
            sizeBytes: latest.sizeBytes || 0,
            resolution: cfg.resolution,
            renderedAt: new Date().toISOString(),
          },
        };
        return updatedMoment;
      }

      if (latest.status === 'failed') {
        throw new Error(latest.error || 'FFmpeg rendering failed.');
      }
    }
  };

  const runSequentialRenderForList = async (
    video: UploadedVideoInfo,
    initialList: ShortMoment[],
    cfg: VideoSettings
  ) => {
    cancelBatchRef.current = false;
    setBatchStatus({ running: true, currentIndex: 0, total: initialList.length });
    let workingList = [...initialList];

    for (let i = 0; i < workingList.length; i++) {
      if (cancelBatchRef.current) break;
      const target = workingList[i];
      setBatchStatus({ running: true, currentIndex: i + 1, total: workingList.length });

      try {
        const rendered = await renderSingleMomentAsync(video, target, cfg);
        workingList = workingList.map((m) => (m.id === rendered.id ? rendered : m));
        setMoments(workingList);
        persistProject(video, workingList, cfg);
        if (i === 0) {
          setActiveMomentId(rendered.id);
        }
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Render failed.';
        setRenderJobs((prev) => ({
          ...prev,
          [target.id]: {
            jobId: prev[target.id]?.jobId || target.id,
            momentId: target.id,
            status: 'failed',
            progress: 0,
            stageLabel: 'Failed',
            error: msg,
          },
        }));
      }
    }

    setBatchStatus(null);
  };

  // One-Tap Full Pipeline: Async Gemini Analysis -> Sequential 10-Clip Rendering
  const handleAutoCreate10Shorts = async () => {
    if (!uploadedVideo) return;
    setErrorMsg(null);
    cancelBatchRef.current = false;

    try {
      const res = await fetch('/api/video/analyze', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          uploadedVideo,
          targetDurationSec: settings.targetDurationSec,
          desiredCount: settings.shortsCount,
          language,
        }),
      });

      const startPayload = (await res.json()) as {
        job?: VideoAnalysisJobStatus;
        error?: string;
      };

      if (!res.ok || !startPayload.job) {
        setErrorMsg(startPayload.error || 'Could not start AI video analysis.');
        return;
      }

      const jobId = startPayload.job.jobId;
      setAnalysisJob(startPayload.job);

      let completedMoments: ShortMoment[] = [];
      while (true) {
        await new Promise((r) => setTimeout(r, 1200));
        const pollRes = await fetch(`/api/video/analyze/${jobId}`);
        if (!pollRes.ok) {
          throw new Error('Analysis job status unavailable.');
        }
        const pollData = (await pollRes.json()) as { job: VideoAnalysisJobStatus };
        setAnalysisJob(pollData.job);

        if (pollData.job.status === 'completed') {
          completedMoments = pollData.job.moments ?? [];
          break;
        }
        if (pollData.job.status === 'failed') {
          throw new Error(pollData.job.error || 'AI video analysis failed.');
        }
      }

      if (completedMoments.length === 0) {
        setErrorMsg('Gemini could not detect clear Shorts segments in this video.');
        return;
      }

      setMoments(completedMoments);
      setActiveMomentId(completedMoments[0].id);
      persistProject(uploadedVideo, completedMoments, settings);

      // Immediately render all discovered Shorts sequentially
      await runSequentialRenderForList(uploadedVideo, completedMoments, settings);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to create Shorts.');
    }
  };

  const handleRenderSingle = async (moment: ShortMoment) => {
    if (!uploadedVideo || sourceExpired) return;
    setErrorMsg(null);
    try {
      const updated = await renderSingleMomentAsync(uploadedVideo, moment, settings);
      setMoments((prev) => {
        const next = prev.map((m) => (m.id === updated.id ? updated : m));
        persistProject(uploadedVideo, next, settings);
        return next;
      });
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to render clip.');
    }
  };

  const handleUpdateMoment = (updated: ShortMoment) => {
    setMoments((prev) => {
      const next = prev.map((m) => (m.id === updated.id ? updated : m));
      if (uploadedVideo) persistProject(uploadedVideo, next, settings);
      return next;
    });
  };

  const handleDeleteMoment = (id: string) => {
    setMoments((prev) => {
      const filtered = prev
        .filter((m) => m.id !== id)
        .map((m, i) => ({ ...m, momentNumber: i + 1 }));
      if (uploadedVideo) persistProject(uploadedVideo, filtered, settings);
      if (activeMomentId === id) {
        setActiveMomentId(filtered[0]?.id ?? null);
      }
      return filtered;
    });
  };

  const handleShareToPhone = async (moment: ShortMoment) => {
    if (!canShareFiles) return;
    try {
      let fileBlob = cachedBlobsRef.current[moment.id]?.blob;
      const fileName =
        cachedBlobsRef.current[moment.id]?.fileName ||
        moment.renderedClip?.fileName ||
        `short-${moment.momentNumber}.mp4`;

      if (!fileBlob && moment.renderedClip?.previewUrl) {
        const r = await fetch(moment.renderedClip.previewUrl);
        if (r.ok) fileBlob = await r.blob();
      }
      if (!fileBlob) return;

      const file = new File([fileBlob], fileName, { type: 'video/mp4' });
      if (navigator.canShare({ files: [file] })) {
        await navigator.share({
          files: [file],
          title: moment.title,
        });
      }
    } catch {
      // User dismissed native share sheet
    }
  };

  const handleDownloadAllZip = async () => {
    const jobIds = moments
      .map((m) => m.renderedClip?.jobId)
      .filter((id): id is string => Boolean(id));
    if (jobIds.length === 0) return;

    setZipDownloading(true);
    setErrorMsg(null);
    try {
      const res = await fetch('/api/video/download-all', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ jobIds }),
      });
      if (!res.ok) {
        const errData = (await res.json().catch(() => ({}))) as { error?: string };
        throw new Error(
          errData.error ||
            'Server clips expired. Re-render or download individual MP4s saved in your browser.'
        );
      }
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'ai-shorts-studio-10-clips.zip';
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'ZIP download failed.');
    } finally {
      setZipDownloading(false);
    }
  };

  const handleClearTempSession = async () => {
    cancelBatchRef.current = true;
    if (uploadedVideo) {
      await fetch(`/api/video/session/${uploadedVideo.sessionId}`, { method: 'DELETE' }).catch(
        () => {}
      );
    }
    await clearCurrentProject();
    Object.values(cachedClipUrls).forEach((u) => URL.revokeObjectURL(u));
    cachedBlobsRef.current = {};
    setCachedClipUrls({});
    setUploadedVideo(null);
    setMoments([]);
    setActiveMomentId(null);
    setAnalysisJob(null);
    setRenderJobs({});
    setBatchStatus(null);
    setSourceExpired(false);
    setErrorMsg(null);
  };

  const activeIndex = moments.findIndex((m) => m.id === activeMomentId);
  const activeMoment = activeIndex >= 0 ? moments[activeIndex] : moments[0] ?? null;
  const completedCount = moments.filter((m) => Boolean(m.renderedClip)).length;
  const isAnalyzing = analysisJob?.status === 'processing';
  const isBusy = isAnalyzing || Boolean(batchStatus?.running);

  return (
    <div className="min-h-screen bg-[#090B12] text-slate-100 flex flex-col">
      <Header language={language} onChangeLanguage={handleChangeLanguage} t={t} />

      {!isOnline && (
        <div className="border-b border-amber-500/30 bg-amber-950/35 px-4 py-2 text-center text-xs text-amber-200">
          <span className="inline-flex items-center gap-2">
            <WifiOff className="h-3.5 w-3.5 shrink-0" />
            <span>{t.offlineBanner}</span>
          </span>
        </div>
      )}

      <main className="mx-auto w-full max-w-7xl flex-1 px-4 sm:px-6 py-6 sm:py-8 space-y-6">
        {/* Focused Single-Page Hero */}
        <section className="space-y-2 max-w-3xl">
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-white">
            {t.heroTitle}
          </h1>
          <p className="text-sm leading-relaxed text-slate-400">{t.heroSubtitle}</p>
        </section>

        {serverStatus && !serverStatus.hasGeminiKey && (
          <div className="flex items-start gap-2.5 rounded-xl border border-amber-500/30 bg-amber-950/25 p-3.5 text-xs text-amber-200">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-amber-400" />
            <span>{t.geminiMissingWarning}</span>
          </div>
        )}

        {/* Step 1: Upload Phone Video OR Show Active Uploaded Video Summary */}
        {!uploadedVideo ? (
          <VideoUploadPanel
            onUploaded={handleVideoUploaded}
            onError={(msg) => setErrorMsg(msg)}
            t={t}
          />
        ) : (
          <section className="rounded-2xl border border-slate-800 bg-[#111522] p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="flex items-start gap-3 min-w-0">
              <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-emerald-400" />
              <div className="min-w-0">
                <p className="truncate text-sm font-semibold text-white">
                  {uploadedVideo.fileName}
                </p>
                <p className="mt-0.5 text-xs font-mono tabular-nums text-slate-400">
                  {uploadedVideo.durationFormatted} · {uploadedVideo.width}×{uploadedVideo.height}{' '}
                  · {formatBytesCompact(uploadedVideo.sizeBytes)}
                </p>
                {sourceExpired && (
                  <p className="mt-1 text-xs text-amber-300">
                    Temp source file expired on server—cached MP4 downloads remain ready below, or upload again to re-edit.
                  </p>
                )}
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <button
                type="button"
                disabled={isBusy}
                onClick={() => void handleClearTempSession()}
                className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-900 px-3.5 py-2 text-xs font-medium text-slate-200 hover:bg-slate-800 disabled:opacity-40"
              >
                <Trash2 className="h-3.5 w-3.5 text-red-400" />
                <span>{t.changeVideoBtn}</span>
              </button>
            </div>
          </section>
        )}

        {/* Step 2: Editing Settings (Subtitles, Framing, Zoom, Music, SFX, Length, Quality) */}
        <VideoSettingsBar
          settings={settings}
          onChange={handleChangeSettings}
          t={t}
        />

        {/* Primary Action Bar */}
        {uploadedVideo && !sourceExpired && (
          <section className="rounded-2xl border border-violet-500/30 bg-[#131829] p-4 sm:p-5 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <button
                type="button"
                disabled={isBusy || !isOnline}
                onClick={() => void handleAutoCreate10Shorts()}
                className="inline-flex min-h-[50px] items-center justify-center gap-2 rounded-xl bg-violet-600 px-6 py-3 text-sm font-semibold text-white transition-colors hover:bg-violet-500 disabled:opacity-55"
              >
                {isBusy ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Sparkles className="h-4 w-4" />
                )}
                <span>
                  {isAnalyzing
                    ? analysisJob?.stageLabel
                    : batchStatus?.running
                      ? `${t.creatingProgressLabel} (${batchStatus.currentIndex}/${batchStatus.total})`
                      : t.createShortsBtn(settings.shortsCount)}
                </span>
              </button>

              {moments.length > 0 && !isBusy && (
                <button
                  type="button"
                  onClick={() =>
                    void runSequentialRenderForList(uploadedVideo, moments, settings)
                  }
                  className="inline-flex min-h-[46px] items-center justify-center gap-2 rounded-xl border border-blue-500/50 bg-blue-600/15 px-4 py-2 text-xs font-semibold text-blue-200 hover:bg-blue-600/25"
                >
                  <RefreshCw className="h-3.5 w-3.5" />
                  <span>{t.reRenderAllBtn(moments.length)}</span>
                </button>
              )}
            </div>

            {isAnalyzing && analysisJob && (
              <div className="space-y-1.5">
                <div className="flex items-center justify-between text-xs font-mono tabular-nums text-violet-200">
                  <span>{analysisJob.stageLabel}</span>
                  <span>{analysisJob.progress}%</span>
                </div>
                <div className="h-2 w-full overflow-hidden rounded-full bg-slate-800">
                  <div
                    className="h-full bg-violet-500 transition-all duration-300"
                    style={{ width: `${analysisJob.progress}%` }}
                  />
                </div>
              </div>
            )}

            {batchStatus?.running && (
              <div className="space-y-1.5">
                <div className="flex items-center justify-between text-xs font-mono tabular-nums text-blue-200">
                  <span>
                    {t.creatingProgressLabel}: Short {batchStatus.currentIndex} / {batchStatus.total}
                  </span>
                  <span>
                    {Math.round((batchStatus.currentIndex / Math.max(1, batchStatus.total)) * 100)}%
                  </span>
                </div>
                <div className="h-2 w-full overflow-hidden rounded-full bg-slate-800">
                  <div
                    className="h-full bg-blue-500 transition-all duration-300"
                    style={{
                      width: `${Math.round(
                        (batchStatus.currentIndex / Math.max(1, batchStatus.total)) * 100
                      )}%`,
                    }}
                  />
                </div>
              </div>
            )}
          </section>
        )}

        {errorMsg && (
          <div className="flex items-start gap-2.5 rounded-xl border border-red-500/40 bg-red-950/30 p-3.5 text-xs text-red-200">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-400" />
            <span>{errorMsg}</span>
          </div>
        )}

        {/* Step 3: Live 9:16 Preview + 10 Generated Shorts List */}
        {(uploadedVideo || moments.length > 0) && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            <div className="lg:col-span-5 lg:sticky lg:top-6 space-y-4">
              <LocalVideoPreview
                sessionId={sourceExpired ? undefined : uploadedVideo?.sessionId}
                activeMoment={activeMoment}
                cachedClipBlobUrl={activeMoment ? cachedClipUrls[activeMoment.id] : null}
                hasPrevMoment={activeIndex > 0}
                hasNextMoment={activeIndex >= 0 && activeIndex < moments.length - 1}
                onPrevMoment={() => {
                  if (activeIndex > 0) setActiveMomentId(moments[activeIndex - 1].id);
                }}
                onNextMoment={() => {
                  if (activeIndex < moments.length - 1) {
                    setActiveMomentId(moments[activeIndex + 1].id);
                  }
                }}
                canShareFiles={canShareFiles}
                onShareToPhone={(m) => void handleShareToPhone(m)}
                previewRequestKey={previewRequestKey}
                t={t}
              />

              {completedCount > 0 && (
                <div className="rounded-2xl border border-emerald-500/30 bg-[#111522] p-4 space-y-3">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-medium text-emerald-300 flex items-center gap-1.5">
                      <Film className="h-4 w-4" />
                      {completedCount} / {moments.length} Shorts ready for phone download
                    </span>
                  </div>

                  {!sourceExpired && (
                    <button
                      type="button"
                      disabled={zipDownloading}
                      onClick={() => void handleDownloadAllZip()}
                      className="inline-flex min-h-[46px] w-full items-center justify-center gap-2 rounded-xl bg-emerald-600 px-4 py-2.5 text-xs font-semibold text-white hover:bg-emerald-500 disabled:opacity-50"
                    >
                      {zipDownloading ? (
                        <Loader2 className="h-4 w-4 animate-spin" />
                      ) : (
                        <Download className="h-4 w-4" />
                      )}
                      <span>{t.downloadAllZipBtn}</span>
                    </button>
                  )}
                </div>
              )}
            </div>

            <div className="lg:col-span-7 space-y-4">
              {moments.length > 0 && (
                <div className="flex items-center justify-between">
                  <h2 className="text-base font-semibold text-white">
                    {t.resultsHeading} ({moments.length})
                  </h2>
                </div>
              )}

              {moments.map((moment) => (
                <MomentCard
                  key={moment.id}
                  moment={moment}
                  isActive={activeMoment?.id === moment.id}
                  maxDurationSec={uploadedVideo?.durationSec}
                  canRender={Boolean(uploadedVideo && !sourceExpired)}
                  cachedBlobUrl={cachedClipUrls[moment.id] ?? null}
                  canShareFiles={canShareFiles}
                  renderJob={renderJobs[moment.id] ?? null}
                  onRenderClip={() => void handleRenderSingle(moment)}
                  onShareToPhone={() => void handleShareToPhone(moment)}
                  onPreview={() => {
                    setActiveMomentId(moment.id);
                    setPreviewRequestKey((k) => k + 1);
                  }}
                  onDelete={() => handleDeleteMoment(moment.id)}
                  onUpdate={handleUpdateMoment}
                  t={t}
                />
              ))}
            </div>
          </div>
        )}

        <CopyrightNotice t={t} compact />
      </main>
    </div>
  );
}
