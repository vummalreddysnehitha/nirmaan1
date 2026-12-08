import { AlertCircle, CheckCircle2, Info, AlertTriangle } from 'lucide-react';

const VARIANT_STYLES = {
  error: {
    container: 'border-rose-200 bg-rose-50 text-rose-900',
    icon: AlertCircle,
    iconColor: 'text-rose-600',
  },
  success: {
    container: 'border-emerald-200 bg-emerald-50 text-emerald-900',
    icon: CheckCircle2,
    iconColor: 'text-emerald-600',
  },
  warning: {
    container: 'border-amber-200 bg-[#FEF9E7] text-amber-900',
    icon: AlertTriangle,
    iconColor: 'text-amber-600',
  },
  info: {
    container: 'border-indigo-200/80 bg-gradient-to-r from-sky-50/70 to-indigo-50/70 text-slate-900',
    icon: Info,
    iconColor: 'text-indigo-600',
  },
};

export function AlertBanner({ variant = 'info', title, children, className = '' }) {
  const style = VARIANT_STYLES[variant] || VARIANT_STYLES.info;
  const Icon = style.icon;

  return (
    <div
      role={variant === 'error' ? 'alert' : 'status'}
      className={`flex items-start gap-3 rounded-xl border px-4 py-3 text-sm ${style.container} ${className}`}
    >
      <Icon className={`mt-0.5 h-4 w-4 shrink-0 ${style.iconColor}`} aria-hidden="true" />
      <div className="min-w-0 flex-1">
        {title && <p className="font-semibold">{title}</p>}
        {children && <div className={title ? 'mt-0.5 text-xs leading-relaxed opacity-90' : ''}>{children}</div>}
      </div>
    </div>
  );
}

