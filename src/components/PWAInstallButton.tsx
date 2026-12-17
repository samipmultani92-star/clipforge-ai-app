import React, { useState } from 'react';
import { Check, Copy, Download, Smartphone, X } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';
import type { Translations } from '../lib/i18n';

interface PWAInstallButtonProps {
  t: Translations;
  compact?: boolean;
}

export const PWAInstallButton: React.FC<PWAInstallButtonProps> = ({ t, compact = false }) => {
  const { isInstallable, isInstalled, install } = usePWAInstall();
  const [showGuideModal, setShowGuideModal] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);

  if (isInstalled) {
    return null;
  }

  const handleClick = async () => {
    if (isInstallable) {
      const accepted = await install();
      if (accepted) return;
    }
    setShowGuideModal(true);
  };

  const handleCopyUrl = async () => {
    try {
      await navigator.clipboard.writeText(window.location.href);
      setCopiedLink(true);
      window.setTimeout(() => setCopiedLink(false), 2000);
    } catch {
      // Ignore if clipboard permission denied
    }
  };

  const isInIframe = typeof window !== 'undefined' && window.self !== window.top;

  return (
    <>
      <button
        type="button"
        onClick={() => void handleClick()}
        className={`inline-flex min-h-[42px] items-center gap-1.5 rounded-xl bg-violet-600 px-3 sm:px-4 py-2 text-xs sm:text-sm font-medium text-white transition-colors hover:bg-violet-500 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-violet-400 whitespace-nowrap shrink-0 ${
          compact ? '' : 'w-full sm:w-auto justify-center'
        }`}
      >
        <Download className="h-4 w-4 shrink-0" />
        <span className="sm:hidden">{compact ? t.installShortLabel : t.installApp}</span>
        <span className="hidden sm:inline">{t.installApp}</span>
      </button>

      {showGuideModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm">
          <div className="w-full max-w-md rounded-2xl border border-slate-800 bg-[#111522] p-5 sm:p-6 space-y-4">
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-violet-600/20 text-violet-400">
                  <Smartphone className="h-4 w-4" />
                </div>
                <h3 className="text-base font-semibold text-white">{t.pwaInstallTitle}</h3>
              </div>
              <button
                type="button"
                onClick={() => setShowGuideModal(false)}
                aria-label="Close"
                className="inline-flex min-h-[40px] min-w-[40px] items-center justify-center rounded-lg text-slate-400 hover:bg-slate-800 hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <p className="text-xs sm:text-sm leading-relaxed text-slate-300">
              {t.pwaModalIntro}
            </p>

            <div className="space-y-2.5 rounded-xl border border-slate-800 bg-[#090B12] p-3.5 text-xs leading-relaxed text-slate-200">
              <p>{t.pwaAndroidSteps}</p>
              <p className="border-t border-slate-800 pt-2.5">{t.pwaIOSSteps}</p>
            </div>

            {isInIframe && (
              <p className="text-xs leading-relaxed text-amber-200/90">
                {t.pwaIframeNote}
              </p>
            )}

            <div className="flex flex-col sm:flex-row gap-2.5 pt-1">
              <button
                type="button"
                onClick={() => void handleCopyUrl()}
                className="inline-flex min-h-[44px] flex-1 items-center justify-center gap-2 rounded-xl border border-slate-700 bg-slate-900 px-4 text-xs font-medium text-slate-100 hover:bg-slate-800"
              >
                {copiedLink ? (
                  <Check className="h-4 w-4 text-emerald-400" />
                ) : (
                  <Copy className="h-4 w-4 text-violet-400" />
                )}
                <span>{copiedLink ? t.pwaCopiedLinkBtn : t.pwaCopyLinkBtn}</span>
              </button>

              <button
                type="button"
                onClick={() => setShowGuideModal(false)}
                className="inline-flex min-h-[44px] sm:w-28 items-center justify-center rounded-xl bg-violet-600 px-4 text-xs font-semibold text-white hover:bg-violet-500"
              >
                OK
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
};
