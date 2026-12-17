import React from 'react';
import type { AppLanguage } from '../types';
import type { Translations } from '../lib/i18n';
import { PWAInstallButton } from './PWAInstallButton';

interface HeaderProps {
  language: AppLanguage;
  onChangeLanguage: (lang: AppLanguage) => void;
  t: Translations;
}

export const Header: React.FC<HeaderProps> = ({ language, onChangeLanguage, t }) => {
  return (
    <header className="border-b border-slate-800/80 bg-[#090B12]">
      <div className="mx-auto flex h-14 md:h-16 max-w-7xl items-center justify-between gap-4 px-4 sm:px-6">
        <span className="text-base sm:text-lg font-bold tracking-tight text-white whitespace-nowrap shrink-0">
          {t.appName}
        </span>

        <div className="flex items-center gap-2 sm:gap-3 shrink-0">
          <div
            role="group"
            aria-label="Language"
            className="inline-flex rounded-xl border border-slate-800 bg-[#111522] p-0.5"
          >
            <button
              type="button"
              onClick={() => onChangeLanguage('en')}
              className={`min-h-[36px] rounded-lg px-2.5 text-xs font-medium transition-colors ${
                language === 'en'
                  ? 'bg-violet-600 text-white'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              EN
            </button>
            <button
              type="button"
              onClick={() => onChangeLanguage('gu')}
              className={`min-h-[36px] rounded-lg px-2.5 text-xs font-medium transition-colors ${
                language === 'gu'
                  ? 'bg-violet-600 text-white'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              ગુજરાતી
            </button>
          </div>

          <PWAInstallButton t={t} compact />
        </div>
      </div>
    </header>
  );
};
