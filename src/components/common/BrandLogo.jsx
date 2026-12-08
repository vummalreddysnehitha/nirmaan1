export function BrandLogo({ variant = 'dark', showTagline = false }) {
  const isLightText = variant === 'light';

  return (
    <div className="flex items-center gap-2.5">
      {/* Multi-color Nirmaan Organization emblem inspired by learn.nirmaan.org */}
      <div
        className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border shadow-xs ${
          isLightText
            ? 'border-white/20 bg-white/95'
            : 'border-slate-200/80 bg-white'
        }`}
      >
        <svg
          viewBox="0 0 36 30"
          className="h-6 w-7"
          fill="none"
          aria-hidden="true"
        >
          {/* Four collaborative Nirmaan pillars / figures in red, amber, green, sky-blue */}
          <circle cx="6.5" cy="6.5" r="2.6" fill="#EF4444" />
          <path d="M3 12.5C3 10.8 4.4 9.5 6.5 9.5C8.6 9.5 10 10.8 10 12.5V22H3V12.5Z" fill="#EF4444" />

          <circle cx="14.2" cy="5.5" r="2.6" fill="#F59E0B" />
          <path d="M10.7 11.5C10.7 9.8 12.1 8.5 14.2 8.5C16.3 8.5 17.7 9.8 17.7 11.5V22H10.7V11.5Z" fill="#F59E0B" />

          <circle cx="21.8" cy="5.5" r="2.6" fill="#10B981" />
          <path d="M18.3 11.5C18.3 9.8 19.7 8.5 21.8 8.5C23.9 8.5 25.3 9.8 25.3 11.5V22H18.3V11.5Z" fill="#10B981" />

          <circle cx="29.5" cy="6.5" r="2.6" fill="#0EA5E9" />
          <path d="M26 12.5C26 10.8 27.4 9.5 29.5 9.5C31.6 9.5 33 10.8 33 12.5V22H26V12.5Z" fill="#0EA5E9" />

          {/* Unified horizon arc */}
          <path
            d="M3 25.5C9.5 23.2 26.5 23.2 33 25.5"
            stroke="#6366F1"
            strokeWidth="2.2"
            strokeLinecap="round"
          />
        </svg>
      </div>

      <div className="min-w-0">
        <div
          className={`text-base font-extrabold tracking-tight ${
            isLightText ? 'text-white' : 'text-slate-900'
          }`}
        >
          nirmaan<span className={isLightText ? 'text-sky-200' : 'nirmaan-gradient-text'}>.one</span>
        </div>
        {showTagline && (
          <p
            className={`truncate text-[11px] font-medium ${
              isLightText ? 'text-white/85' : 'text-slate-500'
            }`}
          >
            One Identity. Every Opportunity.
          </p>
        )}
      </div>
    </div>
  );
}
