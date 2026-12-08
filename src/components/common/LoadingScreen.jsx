import { Loader2 } from 'lucide-react';
import { BrandLogo } from './BrandLogo';
import { DecorativeBackdrop } from './DecorativeBackdrop';

export function LoadingScreen({ message = 'Verifying your Nirmaan One session...' }) {
  return (
    <div className="nirmaan-topo-bg relative flex min-h-screen flex-col items-center justify-center overflow-hidden px-4">
      <DecorativeBackdrop variant="auth" />
      <div className="nirmaan-card nirmaan-animate-enter relative z-10 flex flex-col items-center gap-5 px-8 py-10">
        <BrandLogo showTagline />
        <div className="flex items-center gap-2.5 text-sm font-medium text-slate-600">
          <Loader2 className="h-4 w-4 animate-spin text-indigo-600" aria-hidden="true" />
          <span>{message}</span>
        </div>
      </div>
    </div>
  );
}
