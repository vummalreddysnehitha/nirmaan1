/**
 * Pure decorative translucent circles and soft ambient glows inspired by learn.nirmaan.org.
 * Always pointer-events-none, aria-hidden, and layered cleanly behind foreground content.
 */
export function DecorativeBackdrop({ variant = 'banner' }) {
  if (variant === 'auth') {
    return (
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 z-0 overflow-hidden select-none"
      >
        {/* Soft ambient corner glows */}
        <div className="absolute -left-24 top-8 h-72 w-72 rounded-full bg-gradient-to-br from-sky-200/40 via-indigo-200/25 to-violet-200/30 blur-3xl" />
        <div className="absolute -right-24 bottom-8 h-72 w-72 rounded-full bg-gradient-to-br from-violet-200/35 via-fuchsia-200/25 to-sky-200/25 blur-3xl" />

        {/* Reference-style crisp translucent floating circles */}
        <div className="nirmaan-float-slow absolute left-6 top-12 hidden h-16 w-16 rounded-full bg-gradient-to-br from-sky-300/35 via-indigo-300/30 to-violet-300/25 ring-1 ring-indigo-200/35 backdrop-blur-[1px] sm:block lg:left-14 lg:top-16 lg:h-20 lg:w-20" />
        <div className="nirmaan-float-reverse absolute bottom-12 right-6 hidden h-16 w-16 rounded-full bg-gradient-to-br from-fuchsia-300/30 via-purple-300/30 to-indigo-200/25 ring-1 ring-purple-200/35 backdrop-blur-[1px] sm:block lg:bottom-16 lg:right-14 lg:h-20 lg:w-20" />
      </div>
    );
  }

  if (variant === 'passport') {
    return (
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 z-0 overflow-hidden select-none"
      >
        <div className="nirmaan-float-slow absolute -right-10 -top-12 h-44 w-44 rounded-full bg-white/12 blur-md" />
        <div className="nirmaan-float-reverse absolute -bottom-16 left-1/3 h-36 w-36 rounded-full bg-sky-200/15 blur-lg" />
        <div className="nirmaan-float-slow absolute right-24 top-4 hidden h-12 w-12 rounded-full border border-white/20 bg-white/10 sm:block" />
      </div>
    );
  }

  // Default: 'banner' for welcome headers, analytics header bar, and empty states
  return (
    <div
      aria-hidden="true"
      className="pointer-events-none absolute inset-0 z-0 overflow-hidden select-none"
    >
      <div className="nirmaan-float-slow absolute -left-8 -top-8 h-28 w-28 rounded-full bg-gradient-to-br from-sky-300/25 via-indigo-300/20 to-transparent blur-xl" />
      <div className="nirmaan-float-reverse absolute -bottom-10 -right-8 h-32 w-32 rounded-full bg-gradient-to-br from-fuchsia-300/20 via-violet-300/25 to-transparent blur-xl" />
      <div className="nirmaan-float-slow absolute right-10 top-3 hidden h-8 w-8 rounded-full bg-gradient-to-br from-sky-300/25 to-indigo-300/25 ring-1 ring-indigo-200/30 sm:block" />
    </div>
  );
}
