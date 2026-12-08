import { Loader2 } from 'lucide-react';
import { BrandLogo } from './BrandLogo';

export function LoadingScreen({ message = 'Verifying your Nirmaan One session...' }) {
  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-slate-50 px-4">
      <div className="flex flex-col items-center gap-5 rounded-2xl border border-slate-200/80 bg-white px-8 py-10 shadow-sm">
        <BrandLogo showTagline />
        <div className="flex items-center gap-2.5 text-sm font-medium text-slate-600">
          <Loader2 className="h-4 w-4 animate-spin text-indigo-700" aria-hidden="true" />
          <span>{message}</span>
        </div>
      </div>
    </div>
  );
}

