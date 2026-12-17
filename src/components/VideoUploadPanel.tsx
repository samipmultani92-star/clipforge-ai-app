import React, { useRef, useState } from 'react';
import { CheckSquare, FileVideo, Loader2, Square, UploadCloud } from 'lucide-react';
import type { UploadedVideoInfo } from '../types';
import type { Translations } from '../lib/i18n';
import { formatBytesCompact } from '../lib/time';

const MAX_CLIENT_BYTES = 2.5 * 1024 * 1024 * 1024; // 2.5 GB

interface VideoUploadPanelProps {
  onUploaded: (uploaded: UploadedVideoInfo) => void;
  onError: (msg: string) => void;
  t: Translations;
}

export const VideoUploadPanel: React.FC<VideoUploadPanelProps> = ({
  onUploaded,
  onError,
  t,
}) => {
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [permissionConfirmed, setPermissionConfirmed] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [uploadPct, setUploadPct] = useState(0);
  const [uploadedBytes, setUploadedBytes] = useState(0);
  const [dragActive, setDragActive] = useState(false);
  const [localError, setLocalError] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const validateAndSelectFile = (file: File | null) => {
    if (!file) return;
    const extOk = /\.(mp4|mov|webm)$/i.test(file.name);
    if (!extOk) {
      setLocalError('Unsupported format. Please select an MP4, MOV, or WEBM video file.');
      return;
    }
    if (file.size > MAX_CLIENT_BYTES) {
      setLocalError('Video exceeds the 2.5 GB upload limit.');
      return;
    }
    setLocalError(null);
    setSelectedFile(file);
  };

  const handleStartUpload = () => {
    if (!selectedFile) {
      setLocalError('Please choose an MP4, MOV, or WEBM phone video first.');
      return;
    }
    if (!permissionConfirmed) {
      setLocalError(t.permissionRequiredError);
      return;
    }

    setLocalError(null);
    setUploading(true);
    setUploadPct(0);
    setUploadedBytes(0);

    const xhr = new XMLHttpRequest();
    xhr.open('POST', '/api/video/upload', true);
    xhr.setRequestHeader('x-filename', encodeURIComponent(selectedFile.name));
    xhr.setRequestHeader('x-permission-confirmed', 'true');

    xhr.upload.onprogress = (ev) => {
      if (ev.lengthComputable && ev.total > 0) {
        setUploadedBytes(ev.loaded);
        setUploadPct(Math.min(99, Math.round((ev.loaded / ev.total) * 100)));
      }
    };

    xhr.onload = () => {
      setUploading(false);
      try {
        const data = JSON.parse(xhr.responseText || '{}') as {
          uploadedVideo?: UploadedVideoInfo;
          error?: string;
        };
        if (xhr.status >= 200 && xhr.status < 300 && data.uploadedVideo) {
          setUploadPct(100);
          onUploaded(data.uploadedVideo);
        } else {
          const msg = data.error || 'Video upload failed.';
          setLocalError(msg);
          onError(msg);
        }
      } catch {
        const msg = 'Unexpected response from server during upload.';
        setLocalError(msg);
        onError(msg);
      }
    };

    xhr.onerror = () => {
      setUploading(false);
      const msg = 'Network connection lost while uploading video.';
      setLocalError(msg);
      onError(msg);
    };

    xhr.send(selectedFile);
  };

  return (
    <section className="rounded-2xl border border-slate-800 bg-[#111522] p-4 sm:p-5 space-y-4">
      <div>
        <h2 className="text-base font-semibold text-white">{t.uploadTitle}</h2>
        <p className="mt-1 text-xs leading-relaxed text-slate-400">{t.uploadSubtitle}</p>
      </div>

      {/* Dropzone & Mobile File Picker */}
      <div
        onDragOver={(e) => {
          e.preventDefault();
          setDragActive(true);
        }}
        onDragLeave={() => setDragActive(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDragActive(false);
          validateAndSelectFile(e.dataTransfer.files?.[0] ?? null);
        }}
        className={`flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 rounded-xl border border-dashed p-4 transition-colors ${
          dragActive
            ? 'border-violet-400 bg-violet-950/20'
            : 'border-slate-700 bg-[#090B12]'
        }`}
      >
        <div className="flex items-center gap-3 min-w-0">
          <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-violet-600/15 text-violet-400">
            <FileVideo className="h-5 w-5" />
          </div>
          <div className="min-w-0">
            {selectedFile ? (
              <>
                <p className="truncate text-sm font-medium text-white">{selectedFile.name}</p>
                <p className="mt-0.5 text-xs font-mono tabular-nums text-slate-400">
                  {formatBytesCompact(selectedFile.size)}
                </p>
              </>
            ) : (
              <>
                <p className="text-sm font-medium text-slate-200">
                  MP4, MOV, WEBM (Max 1 hour · 2.5 GB)
                </p>
                <p className="mt-0.5 text-xs text-slate-400">
                  Tap &ldquo;{t.selectVideoBtn}&rdquo; to pick from your phone gallery or files
                </p>
              </>
            )}
          </div>
        </div>

        <label className="inline-flex min-h-[44px] w-full sm:w-auto shrink-0 cursor-pointer items-center justify-center gap-2 rounded-xl border border-slate-700 bg-slate-900 px-4 py-2 text-xs font-medium text-slate-100 hover:bg-slate-800 whitespace-nowrap">
          <UploadCloud className="h-4 w-4 text-violet-400" />
          <span>{t.selectVideoBtn}</span>
          <input
            ref={fileInputRef}
            type="file"
            accept=".mp4,.mov,.webm,video/mp4,video/quicktime,video/webm"
            onChange={(e) => {
              validateAndSelectFile(e.target.files?.[0] ?? null);
              e.target.value = '';
            }}
            className="hidden"
          />
        </label>
      </div>

      {/* Mandatory Ownership / Permission Checkbox */}
      <button
        type="button"
        role="checkbox"
        aria-checked={permissionConfirmed}
        onClick={() => {
          setPermissionConfirmed((v) => !v);
          if (localError === t.permissionRequiredError) {
            setLocalError(null);
          }
        }}
        className={`flex w-full min-h-[48px] items-start gap-3 rounded-xl border p-3.5 text-left transition-colors ${
          permissionConfirmed
            ? 'border-emerald-500/50 bg-emerald-950/20 text-slate-100'
            : 'border-slate-800 bg-[#090B12] text-slate-300 hover:border-slate-700'
        }`}
      >
        {permissionConfirmed ? (
          <CheckSquare className="mt-0.5 h-5 w-5 shrink-0 text-emerald-400" />
        ) : (
          <Square className="mt-0.5 h-5 w-5 shrink-0 text-slate-500" />
        )}
        <span className="text-xs leading-relaxed">{t.permissionLabel}</span>
      </button>

      {localError && <p className="text-xs text-red-400">{localError}</p>}

      {uploading && selectedFile && (
        <div className="space-y-1.5">
          <div className="flex items-center justify-between text-xs text-slate-300 font-mono tabular-nums">
            <span>{t.uploadingLabel}</span>
            <span>
              {formatBytesCompact(uploadedBytes)} / {formatBytesCompact(selectedFile.size)} ({uploadPct}%)
            </span>
          </div>
          <div className="h-2 w-full overflow-hidden rounded-full bg-slate-800">
            <div
              className="h-full bg-violet-500 transition-all duration-200"
              style={{ width: `${uploadPct}%` }}
            />
          </div>
        </div>
      )}

      <div className="flex justify-end">
        <button
          type="button"
          disabled={uploading || !selectedFile}
          onClick={handleStartUpload}
          className="inline-flex min-h-[48px] w-full sm:w-auto items-center justify-center gap-2 rounded-xl bg-violet-600 px-5 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-violet-500 disabled:opacity-50"
        >
          {uploading ? (
            <Loader2 className="h-4 w-4 animate-spin" />
          ) : (
            <UploadCloud className="h-4 w-4" />
          )}
          <span>{uploading ? `${uploadPct}%` : t.uploadAndLoadBtn}</span>
        </button>
      </div>
    </section>
  );
};
