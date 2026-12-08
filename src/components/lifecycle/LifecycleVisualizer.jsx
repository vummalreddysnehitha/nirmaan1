import { ArrowRight, CheckCircle2, Clock, GitBranch } from 'lucide-react';
import { LifecycleStatusBadge, ProgramCategoryBadge } from '../common/LifecycleBadges';
import { EmptyState } from '../common/EmptyState';

/**
 * Renders a beneficiary's actual cross-program progression across enrollments
 * and referrals without assuming every beneficiary follows the same linear sequence.
 */
export function LifecycleVisualizer({ enrollments = [], referrals = [] }) {
  if (enrollments.length === 0 && referrals.length === 0) {
    return (
      <EmptyState
        icon={GitBranch}
        title="No Lifecycle Journey Recorded Yet"
        description="Once this beneficiary is enrolled in a program or referred to an intervention, their progression path will appear here."
      />
    );
  }

  // Group enrollments by chronological order (oldest -> newest)
  const orderedEnrollments = [...enrollments].sort(
    (a, b) => new Date(a.enrolled_at) - new Date(b.enrolled_at)
  );

  const referralBySourceEnrollment = new Map();
  const standaloneReferrals = [];
  referrals.forEach((ref) => {
    if (ref.source_enrollment_id) {
      const list = referralBySourceEnrollment.get(ref.source_enrollment_id) || [];
      list.push(ref);
      referralBySourceEnrollment.set(ref.source_enrollment_id, list);
    } else {
      standaloneReferrals.push(ref);
    }
  });

  const previousEnrollments = orderedEnrollments.filter((e) =>
    ['completed', 'exited', 'dropped_out', 'deferred'].includes(e.status)
  );
  const currentEnrollments = orderedEnrollments.filter((e) =>
    ['enrolled', 'in_progress'].includes(e.status)
  );

  return (
    <div className="space-y-5">
      {/* Stage Summary Strip */}
      <div className="grid gap-3 sm:grid-cols-3">
        <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
            Previous Programs
          </p>
          <p className="mt-1 text-lg font-semibold text-slate-900">{previousEnrollments.length}</p>
          <p className="mt-0.5 text-xs text-slate-500">
            {previousEnrollments.length > 0
              ? previousEnrollments.map((e) => e.program?.name).filter(Boolean).join(', ')
              : 'None completed/exited yet'}
          </p>
        </div>

        <div className="rounded-xl border border-indigo-200 bg-indigo-50/60 p-3.5">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-indigo-700">
            Current Active Programs
          </p>
          <p className="mt-1 text-lg font-semibold text-slate-900">{currentEnrollments.length}</p>
          <p className="mt-0.5 text-xs text-slate-600">
            {currentEnrollments.length > 0
              ? currentEnrollments.map((e) => e.program?.name).filter(Boolean).join(', ')
              : 'No active enrollment'}
          </p>
        </div>

        <div className="rounded-xl border border-teal-200 bg-teal-50/60 p-3.5">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-teal-800">
            Transition Referrals
          </p>
          <p className="mt-1 text-lg font-semibold text-slate-900">{referrals.length}</p>
          <p className="mt-0.5 text-xs text-slate-600">
            {referrals.filter((r) => ['pending', 'under_review', 'approved'].includes(r.status)).length}{' '}
            open / in transition
          </p>
        </div>
      </div>

      {/* Connected Node Flow */}
      <div className="space-y-3">
        {orderedEnrollments.map((enr, index) => {
          const linkedRefs = referralBySourceEnrollment.get(enr.id) || [];
          const isCompleted = enr.status === 'completed';
          const isActive = ['enrolled', 'in_progress'].includes(enr.status);

          return (
            <div key={enr.id} className="space-y-2">
              <div
                className={`rounded-xl border p-4 transition-colors ${
                  isActive
                    ? 'border-indigo-200 bg-white ring-1 ring-indigo-100'
                    : 'border-slate-200 bg-white'
                }`}
              >
                <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
                  <div className="flex items-start gap-3">
                    <div
                      className={`mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-xs font-bold ${
                        isCompleted
                          ? 'bg-emerald-100 text-emerald-800'
                          : isActive
                          ? 'bg-indigo-100 text-indigo-800'
                          : 'bg-slate-100 text-slate-700'
                      }`}
                    >
                      {isCompleted ? <CheckCircle2 className="h-4 w-4" /> : index + 1}
                    </div>
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-sm font-semibold text-slate-900">
                          {enr.program?.name || 'Program'}
                        </span>
                        <ProgramCategoryBadge category={enr.program?.category} />
                        <LifecycleStatusBadge status={enr.status} />
                      </div>
                      <p className="mt-1 text-xs text-slate-500">
                        Enrolled {new Date(enr.enrolled_at).toLocaleDateString()}
                        {enr.cohort_name ? ` • Cohort: ${enr.cohort_name}` : ''}
                        {enr.exited_at
                          ? ` • Exited: ${new Date(enr.exited_at).toLocaleDateString()}`
                          : ''}
                      </p>
                    </div>
                  </div>

                  <div className="w-full sm:w-44">
                    <div className="flex justify-between text-[11px] font-medium text-slate-600">
                      <span>Progress</span>
                      <span>{Number(enr.completion_percentage || 0).toFixed(0)}%</span>
                    </div>
                    <div className="mt-1 h-2 w-full overflow-hidden rounded-full bg-slate-100">
                      <div
                        className={`h-full rounded-full ${
                          isCompleted ? 'bg-emerald-600' : 'bg-indigo-700'
                        }`}
                        style={{
                          width: `${Math.min(100, Math.max(0, Number(enr.completion_percentage || 0)))}%`,
                        }}
                      />
                    </div>
                  </div>
                </div>
              </div>

              {/* Outgoing Transition Referrals from this Enrollment */}
              {linkedRefs.map((ref) => (
                <div
                  key={ref.id}
                  className="ml-4 flex flex-col justify-between gap-2 rounded-xl border border-dashed border-teal-300 bg-teal-50/40 px-4 py-3 sm:ml-8 sm:flex-row sm:items-center"
                >
                  <div className="flex items-center gap-2 text-xs text-slate-700">
                    <ArrowRight className="h-4 w-4 shrink-0 text-teal-700" aria-hidden="true" />
                    <span>
                      Referred to{' '}
                      <strong className="font-semibold text-slate-900">
                        {ref.target_program?.name || 'Next Program'}
                      </strong>
                    </span>
                    <ProgramCategoryBadge category={ref.target_program?.category} />
                  </div>
                  <div className="flex items-center gap-2">
                    <LifecycleStatusBadge status={ref.status} />
                    <span className="text-[11px] text-slate-500">
                      {new Date(ref.created_at).toLocaleDateString()}
                    </span>
                  </div>
                </div>
              ))}
            </div>
          );
        })}

        {/* Direct / Unlinked Referrals */}
        {standaloneReferrals.map((ref) => (
          <div
            key={ref.id}
            className="flex flex-col justify-between gap-2 rounded-xl border border-dashed border-slate-300 bg-slate-50 px-4 py-3 sm:flex-row sm:items-center"
          >
            <div className="flex items-center gap-2 text-xs text-slate-700">
              <Clock className="h-4 w-4 shrink-0 text-indigo-700" aria-hidden="true" />
              <span>
                {ref.source_program?.name ? `${ref.source_program.name} → ` : 'Direct Referral → '}
                <strong className="font-semibold text-slate-900">
                  {ref.target_program?.name || 'Target Program'}
                </strong>
              </span>
              <ProgramCategoryBadge category={ref.target_program?.category} />
            </div>
            <LifecycleStatusBadge status={ref.status} />
          </div>
        ))}
      </div>
    </div>
  );
}
