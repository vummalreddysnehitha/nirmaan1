const STATUS_STYLES = {
  // Beneficiary & general statuses
  active: 'border-emerald-200 bg-emerald-50 text-emerald-800',
  graduated: 'border-indigo-200 bg-indigo-50 text-indigo-800',
  inactive: 'border-slate-200 bg-slate-100 text-slate-700',
  archived: 'border-slate-200 bg-slate-100 text-slate-600',

  // Verification status
  verified: 'border-teal-200 bg-teal-50 text-teal-800',
  pending_verification: 'border-amber-200 bg-amber-50 text-amber-800',
  rejected: 'border-rose-200 bg-rose-50 text-rose-800',

  // Program status
  draft: 'border-slate-200 bg-slate-100 text-slate-700',
  paused: 'border-amber-200 bg-amber-50 text-amber-800',
  completed: 'border-emerald-200 bg-emerald-50 text-emerald-800',

  // Enrollment statuses
  enrolled: 'border-sky-200 bg-sky-50 text-sky-800',
  in_progress: 'border-indigo-200 bg-indigo-50 text-indigo-800',
  exited: 'border-teal-200 bg-teal-50 text-teal-800',
  dropped_out: 'border-rose-200 bg-rose-50 text-rose-800',
  deferred: 'border-amber-200 bg-amber-50 text-amber-800',

  // Referral statuses
  pending: 'border-amber-200 bg-amber-50 text-amber-800',
  under_review: 'border-indigo-200 bg-indigo-50 text-indigo-800',
  approved: 'border-emerald-200 bg-emerald-50 text-emerald-800',
  cancelled: 'border-slate-200 bg-slate-100 text-slate-600',

  // Follow-up statuses
  scheduled: 'border-sky-200 bg-sky-50 text-sky-800',
  missed: 'border-rose-200 bg-rose-50 text-rose-800',
  rescheduled: 'border-amber-200 bg-amber-50 text-amber-800',

  // Risk flags & levels
  low: 'border-emerald-200 bg-emerald-50 text-emerald-800',
  none: 'border-slate-200 bg-slate-100 text-slate-700',
  medium: 'border-amber-200 bg-amber-50 text-amber-800',
  watch: 'border-amber-200 bg-amber-50 text-amber-800',
  high: 'border-rose-200 bg-rose-50 text-rose-800',
  at_risk: 'border-rose-200 bg-rose-50 text-rose-800',
  critical: 'border-rose-300 bg-rose-100 text-rose-900',

  // Assessment outcomes
  assessment_passed: 'border-emerald-200 bg-emerald-50 text-emerald-800',
  assessment_failed: 'border-rose-200 bg-rose-50 text-rose-800',
  assessment_ungraded: 'border-slate-200 bg-slate-100 text-slate-700',
};

const LABELS = {
  pending_verification: 'Pending Verification',
  in_progress: 'In Progress',
  dropped_out: 'Dropped Out',
  under_review: 'Under Review',
  at_risk: 'At Risk',
  school_adoption: 'School Adoption',
  skill_development: 'Skill Development',
  impact_hiring: 'Impact Hiring',
  assessment_passed: 'Passed',
  assessment_failed: 'Needs Support / Failed',
  assessment_ungraded: 'Ungraded',
  other: 'Other',
};

export function formatEnumLabel(value) {
  if (!value) return '—';
  if (LABELS[value]) return LABELS[value];
  return value
    .split('_')
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
    .join(' ');
}

export function LifecycleStatusBadge({ status }) {
  const cls = STATUS_STYLES[status] || 'border-slate-200 bg-slate-100 text-slate-700';
  return (
    <span
      className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-[11px] font-medium whitespace-nowrap ${cls}`}
    >
      {formatEnumLabel(status)}
    </span>
  );
}

export function getAssessmentResultStatus(passed) {
  if (passed === true) return 'assessment_passed';
  if (passed === false) return 'assessment_failed';
  return 'assessment_ungraded';
}

export function AssessmentResultBadge({ passed }) {
  return <LifecycleStatusBadge status={getAssessmentResultStatus(passed)} />;
}

export function ProgramCategoryBadge({ category }) {
  const palette = {
    school_adoption: 'border-slate-200 bg-slate-100 text-slate-800',
    skill_development: 'border-indigo-200 bg-indigo-50 text-indigo-800',
    impact_hiring: 'border-teal-200 bg-teal-50 text-teal-800',
    other: 'border-slate-200 bg-slate-50 text-slate-700',
  };
  return (
    <span
      className={`inline-flex items-center rounded-md border px-2 py-0.5 text-[11px] font-medium whitespace-nowrap ${
        palette[category] || palette.other
      }`}
    >
      {formatEnumLabel(category)}
    </span>
  );
}
