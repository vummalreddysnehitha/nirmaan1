import { Inbox } from 'lucide-react';
import { DecorativeBackdrop } from './DecorativeBackdrop';

export function EmptyState({ icon: Icon = Inbox, title, description, action }) {
  return (
    <div className="nirmaan-topo-soft nirmaan-animate-enter relative flex flex-col items-center justify-center overflow-hidden rounded-2xl border border-dashed border-indigo-200/80 px-6 py-12 text-center">
      <DecorativeBackdrop variant="banner" />
      <div className="relative z-10 flex flex-col items-center">
        <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-white text-indigo-600 shadow-xs ring-1 ring-indigo-100">
          <Icon className="h-5 w-5" aria-hidden="true" />
        </div>
        <span className="nirmaan-gradient-bg mt-3 h-0.5 w-10 rounded-full opacity-70" aria-hidden="true" />
        <h3 className="mt-3 text-sm font-semibold text-slate-900">{title}</h3>
        {description && <p className="mt-1 max-w-md text-xs leading-relaxed text-slate-500">{description}</p>}
        {action && <div className="mt-4">{action}</div>}
      </div>
    </div>
  );
}
