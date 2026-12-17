import React from 'react';
import { ShieldAlert } from 'lucide-react';
import type { Translations } from '../lib/i18n';

interface CopyrightNoticeProps {
  t: Translations;
  compact?: boolean;
}

export const CopyrightNotice: React.FC<CopyrightNoticeProps> = ({ t, compact = false }) => {
  return (
    <section className="rounded-2xl border border-amber-500/25 bg-[#121521] p-4 sm:p-5">
      <div className="flex items-start gap-3">
        <ShieldAlert className="mt-0.5 h-5 w-5 shrink-0 text-amber-400" />
        <div className="space-y-2">
          <h3 className="text-sm font-semibold text-amber-200">{t.copyrightTitle}</h3>
          <p className="text-sm leading-relaxed text-slate-200">{t.copyrightDisclaimer}</p>
          {!compact && (
            <ul className="space-y-1.5 pt-1 text-xs leading-relaxed text-slate-400">
              {t.copyrightPoints.map((point, idx) => (
                <li key={idx}>• {point}</li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </section>
  );
};
