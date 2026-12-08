import { ROLE_METADATA } from '../../utils/rolePermissions';

export function RoleBadge({ role }) {
  const meta = ROLE_METADATA[role];
  if (!meta) {
    return (
      <span className="inline-flex items-center rounded-full border border-slate-200 bg-slate-100 px-2.5 py-0.5 text-xs font-medium text-slate-700">
        {role || 'Unknown'}
      </span>
    );
  }

  return (
    <span
      className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-medium ${meta.badgeClass}`}
    >
      {meta.label}
    </span>
  );
}

export function PlaceholderBadge({ label = 'Coming Soon — Sample Layout' }) {
  return (
    <span className="inline-flex items-center rounded-md border border-amber-200 bg-amber-50 px-2 py-0.5 text-[11px] font-medium text-amber-800">
      {label}
    </span>
  );
}

