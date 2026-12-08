import {
  Award,
  BookOpen,
  CalendarClock,
  ClipboardCheck,
  Edit3,
  GitPullRequest,
  IdCard,
  MapPin,
  ShieldCheck,
} from 'lucide-react';
import {
  AssessmentResultBadge,
  LifecycleStatusBadge,
  ProgramCategoryBadge,
  formatEnumLabel,
  getAssessmentResultStatus,
} from '../common/LifecycleBadges';
import { DecorativeBackdrop } from '../common/DecorativeBackdrop';
import { getEducationLabel, getEmploymentStatusLabel } from '../../utils/eligibilityEngine';
import { LifecycleVisualizer } from './LifecycleVisualizer';
import { RecommendationPanel } from './RecommendationPanel';
import { RiskIndicatorCard } from './RiskIndicatorCard';

export function DigitalPassportView({
  beneficiary,
  enrollments = [],
  assessments = [],
  referrals = [],
  followUps = [],
  programs = [],
  isStaff = false,
  canEdit = false,
  canCreateReferral = false,
  onEditBeneficiary,
  onStartReferral,
}) {
  if (!beneficiary) return null;

  const locationParts = [
    beneficiary.location_city,
    beneficiary.location_district,
    beneficiary.location_state,
  ].filter(Boolean);

  const meta = beneficiary.metadata || {};

  // Unified chronological timeline (staff sees follow-ups too; beneficiaries never see staff follow_ups)
  const timelineEvents = [
    {
      id: `reg-${beneficiary.id}`,
      date: beneficiary.created_at,
      title: 'Beneficiary Identity Registered',
      detail: `Nirmaan ID ${beneficiary.nirmaan_id} created`,
      badge: beneficiary.verification_status,
      kind: 'identity',
    },
    ...enrollments.map((e) => ({
      id: `enr-${e.id}`,
      date: e.enrolled_at,
      title: `Enrolled: ${e.program?.name || 'Program'}`,
      detail: `${Number(e.completion_percentage || 0).toFixed(0)}% progress${
        e.cohort_name ? ` • Cohort ${e.cohort_name}` : ''
      }`,
      badge: e.status,
      kind: 'enrollment',
    })),
    ...assessments.map((a) => ({
      id: `ass-${a.id}`,
      date: a.assessed_at,
      title: `Assessment: ${a.title}`,
      detail: `${formatEnumLabel(a.assessment_type)}${
        a.score !== null && a.max_score !== null ? ` • Score ${a.score}/${a.max_score}` : ''
      }`,
      badge: getAssessmentResultStatus(a.passed),
      kind: 'assessment',
    })),
    ...referrals.map((r) => ({
      id: `ref-${r.id}`,
      date: r.created_at,
      title: `Referral → ${r.target_program?.name || 'Program'}`,
      detail: r.source_program?.name
        ? `Transition from ${r.source_program.name}`
        : 'Direct program referral',
      badge: r.status,
      kind: 'referral',
    })),
    ...(isStaff
      ? followUps.map((f) => ({
          id: `fu-${f.id}`,
          date: f.due_at,
          title: `Follow-up: ${formatEnumLabel(f.follow_up_type)}`,
          detail: `Channel: ${formatEnumLabel(f.channel)} • Risk: ${formatEnumLabel(f.risk_flag)}`,
          badge: f.status,
          kind: 'followup',
        }))
      : []),
  ].sort((a, b) => new Date(b.date) - new Date(a.date));

  return (
    <div className="nirmaan-fade-in space-y-6">
      {/* Digital Beneficiary Passport Header Card */}
      <div className="nirmaan-card overflow-hidden">
        <div className="nirmaan-gradient-bg relative overflow-hidden px-6 py-5 text-white">
          <DecorativeBackdrop variant="passport" />
          <div className="relative z-10 flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
            <div className="flex items-start gap-3.5">
              <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-white/20 text-white ring-1 ring-white/30">
                <IdCard className="h-5 w-5" aria-hidden="true" />
              </div>
              <div>
                <p className="text-[11px] font-semibold uppercase tracking-wider text-white/90">
                  Digital Beneficiary Passport
                </p>
                <h2 className="mt-0.5 text-xl font-bold tracking-tight text-white">
                  {beneficiary.full_name}
                </h2>
                <div className="mt-1.5 flex flex-wrap items-center gap-2">
                  <span className="rounded-md bg-white/20 px-2.5 py-0.5 font-mono text-xs font-semibold text-white ring-1 ring-white/30">
                    {beneficiary.nirmaan_id}
                  </span>
                  <LifecycleStatusBadge status={beneficiary.verification_status} />
                  <LifecycleStatusBadge status={beneficiary.status} />
                </div>
              </div>
            </div>

            {canEdit && onEditBeneficiary && (
              <button
                type="button"
                onClick={onEditBeneficiary}
                className="inline-flex items-center gap-1.5 self-start rounded-lg border border-white/30 bg-white/15 px-3.5 py-2 text-xs font-semibold text-white backdrop-blur-xs hover:bg-white/25"
              >
                <Edit3 className="h-3.5 w-3.5" />
                Edit Profile
              </button>
            )}
          </div>
        </div>

        <div className="grid gap-4 p-6 text-xs sm:grid-cols-2 lg:grid-cols-4">
          <div>
            <p className="font-medium text-slate-500">Contact</p>
            <p className="mt-1 font-medium text-slate-900">{beneficiary.email || 'No email'}</p>
            <p className="mt-0.5 text-slate-600">{beneficiary.phone || 'No phone'}</p>
          </div>
          <div>
            <p className="font-medium text-slate-500">Demographics & Education</p>
            <p className="mt-1 font-medium text-slate-900">
              {beneficiary.date_of_birth || 'DOB not set'} • {formatEnumLabel(beneficiary.gender)}
            </p>
            <p className="mt-0.5 text-slate-600">
              {getEducationLabel(beneficiary.education_level)}
              {meta.employment_status
                ? ` • ${getEmploymentStatusLabel(meta.employment_status)}`
                : ''}
            </p>
          </div>
          <div>
            <p className="font-medium text-slate-500">Location</p>
            <p className="mt-1 flex items-center gap-1 font-medium text-slate-900">
              <MapPin className="h-3.5 w-3.5 text-slate-400" aria-hidden="true" />
              {locationParts.length > 0 ? locationParts.join(', ') : 'Not specified'}
            </p>
            {beneficiary.guardian_name && (
              <p className="mt-0.5 text-slate-600">
                Guardian: {beneficiary.guardian_name}
                {beneficiary.guardian_phone ? ` (${beneficiary.guardian_phone})` : ''}
              </p>
            )}
          </div>
          <div>
            <p className="font-medium text-slate-500">Profile Tags</p>
            <p className="mt-1 text-slate-700">
              Skills:{' '}
              {Array.isArray(meta.skills) && meta.skills.length > 0 ? meta.skills.join(', ') : '—'}
            </p>
            <p className="mt-0.5 text-slate-700">
              Interests:{' '}
              {Array.isArray(meta.interests) && meta.interests.length > 0
                ? meta.interests.join(', ')
                : '—'}
            </p>
          </div>
        </div>
      </div>

      {/* Staff-Only Risk & Next Best Intervention */}
      {isStaff && (
        <div className="grid gap-6 xl:grid-cols-2">
          <RiskIndicatorCard beneficiary={beneficiary} enrollments={enrollments} />
          <RecommendationPanel
            beneficiary={beneficiary}
            programs={programs}
            enrollments={enrollments}
            assessments={assessments}
            canCreateReferral={canCreateReferral}
            onStartReferral={onStartReferral}
          />
        </div>
      )}

      {/* Lifecycle Transition Visualization */}
      <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs">
        <div className="mb-4 flex items-center gap-2">
          <ShieldCheck className="h-4 w-4 text-indigo-700" aria-hidden="true" />
          <h3 className="text-sm font-semibold text-slate-900">
            Program Lifecycle Progression
          </h3>
        </div>
        <LifecycleVisualizer enrollments={enrollments} referrals={referrals} />
      </div>

      {/* Detailed Tabs / Sections Grid: Enrollments, Assessments, Referrals, Timeline */}
      <div className="grid gap-6 lg:grid-cols-2">
        {/* Enrollments History */}
        <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs">
          <div className="mb-4 flex items-center gap-2">
            <BookOpen className="h-4 w-4 text-indigo-700" aria-hidden="true" />
            <h3 className="text-sm font-semibold text-slate-900">
              Enrollments ({enrollments.length})
            </h3>
          </div>
          {enrollments.length === 0 ? (
            <p className="text-xs text-slate-500">No program enrollments recorded.</p>
          ) : (
            <div className="space-y-3">
              {enrollments.map((e) => (
                <div key={e.id} className="rounded-xl border border-slate-200 p-3.5 text-xs">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span className="font-semibold text-slate-900">{e.program?.name}</span>
                      <ProgramCategoryBadge category={e.program?.category} />
                    </div>
                    <LifecycleStatusBadge status={e.status} />
                  </div>
                  <p className="mt-1 text-slate-500">
                    Progress: {Number(e.completion_percentage || 0).toFixed(0)}% • Enrolled{' '}
                    {new Date(e.enrolled_at).toLocaleDateString()}
                    {e.exit_reason ? ` • Exit: ${e.exit_reason}` : ''}
                  </p>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Assessments History */}
        <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs">
          <div className="mb-4 flex items-center gap-2">
            <ClipboardCheck className="h-4 w-4 text-teal-700" aria-hidden="true" />
            <h3 className="text-sm font-semibold text-slate-900">
              Assessments ({assessments.length})
            </h3>
          </div>
          {assessments.length === 0 ? (
            <p className="text-xs text-slate-500">No assessments recorded yet.</p>
          ) : (
            <div className="space-y-3">
              {assessments.map((a) => (
                <div key={a.id} className="rounded-xl border border-slate-200 p-3.5 text-xs">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold text-slate-900">{a.title}</span>
                    <AssessmentResultBadge passed={a.passed} />
                  </div>
                  <p className="mt-1 text-slate-500">
                    {formatEnumLabel(a.assessment_type)}
                    {a.program?.name ? ` • ${a.program.name}` : ''}
                    {a.score !== null && a.max_score !== null
                      ? ` • Score: ${a.score}/${a.max_score}`
                      : ''}
                  </p>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Referrals History */}
        <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs">
          <div className="mb-4 flex items-center gap-2">
            <GitPullRequest className="h-4 w-4 text-indigo-700" aria-hidden="true" />
            <h3 className="text-sm font-semibold text-slate-900">
              Referrals ({referrals.length})
            </h3>
          </div>
          {referrals.length === 0 ? (
            <p className="text-xs text-slate-500">No referrals recorded yet.</p>
          ) : (
            <div className="space-y-3">
              {referrals.map((r) => (
                <div key={r.id} className="rounded-xl border border-slate-200 p-3.5 text-xs">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold text-slate-900">
                      {r.source_program?.name ? `${r.source_program.name} → ` : ''}
                      {r.target_program?.name || 'Target Program'}
                    </span>
                    <LifecycleStatusBadge status={r.status} />
                  </div>
                  {r.rationale && <p className="mt-1 text-slate-600">{r.rationale}</p>}
                  {r.review_notes && (
                    <p className="mt-1 text-slate-500">Review note: {r.review_notes}</p>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Unified Chronological Timeline */}
        <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs">
          <div className="mb-4 flex items-center gap-2">
            <Award className="h-4 w-4 text-teal-700" aria-hidden="true" />
            <h3 className="text-sm font-semibold text-slate-900">Lifecycle Timeline</h3>
          </div>
          <div className="space-y-4 border-l-2 border-slate-200 pl-4">
            {timelineEvents.map((ev) => (
              <div key={ev.id} className="relative">
                <span className="absolute -left-[21px] top-1.5 h-2.5 w-2.5 rounded-full bg-indigo-600" />
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="text-xs font-semibold text-slate-900">{ev.title}</p>
                  <LifecycleStatusBadge status={ev.badge} />
                </div>
                <p className="mt-0.5 text-xs text-slate-600">{ev.detail}</p>
                <p className="mt-0.5 text-[11px] text-slate-400">
                  {new Date(ev.date).toLocaleString()}
                </p>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Staff-only Follow-ups table inside Passport */}
      {isStaff && (
        <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs">
          <div className="mb-4 flex items-center gap-2">
            <CalendarClock className="h-4 w-4 text-indigo-700" aria-hidden="true" />
            <h3 className="text-sm font-semibold text-slate-900">
              Staff Follow-ups ({followUps.length})
            </h3>
          </div>
          {followUps.length === 0 ? (
            <p className="text-xs text-slate-500">No follow-ups logged for this beneficiary.</p>
          ) : (
            <div className="space-y-2.5">
              {followUps.map((f) => (
                <div
                  key={f.id}
                  className="flex flex-col justify-between gap-2 rounded-xl border border-slate-200 p-3.5 text-xs sm:flex-row sm:items-center"
                >
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-semibold text-slate-900">
                        {formatEnumLabel(f.follow_up_type)}
                      </span>
                      <LifecycleStatusBadge status={f.status} />
                      <LifecycleStatusBadge status={f.risk_flag} />
                    </div>
                    {f.notes && <p className="mt-1 text-slate-600">{f.notes}</p>}
                  </div>
                  <span className="text-slate-500">
                    Due {new Date(f.due_at).toLocaleString()}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
