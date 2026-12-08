import { ShieldCheck } from 'lucide-react';

export function BrandLogo({ variant = 'dark', showTagline = false }) {
  const isLightText = variant === 'light';

  return (
    <div className="flex items-center gap-3">
      <div
        className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl shadow-sm ${
          isLightText
            ? 'bg-teal-500/20 text-teal-300 ring-1 ring-teal-400/30'
            : 'bg-slate-900 text-teal-400'
        }`}
      >
        <ShieldCheck className="h-5 w-5" aria-hidden="true" />
      </div>
      <div className="min-w-0">
        <div
          className={`text-base font-bold tracking-tight ${
            isLightText ? 'text-white' : 'text-slate-900'
          }`}
        >
          NIRMAAN <span className={isLightText ? 'text-teal-300' : 'text-indigo-700'}>ONE</span>
        </div>
        {showTagline && (
          <p
            className={`truncate text-xs ${
              isLightText ? 'text-slate-300' : 'text-slate-500'
            }`}
          >
            One Identity. Every Opportunity.
          </p>
        )}
      </div>
    </div>
  );
}

