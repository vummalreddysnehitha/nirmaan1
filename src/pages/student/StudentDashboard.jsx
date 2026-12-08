import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  BookOpen,
  CalendarClock,
  ClipboardCheck,
  FileBadge,
  GitBranch,
  GitPullRequest,
  Home,
  Lock,
  RefreshCw,
} from 'lucide-react';
import { DashboardLayout } from '../../components/layout/DashboardLayout';
import { AlertBanner } from '../../components/common/AlertBanner';
import { DecorativeBackdrop } from '../../components/common/DecorativeBackdrop';
import { EmptyState } from '../../components/common/EmptyState';
import {
  AssessmentResultBadge,
  LifecycleStatusBadge,
  ProgramCategoryBadge,
  formatEnumLabel,
} from '../../components/common/LifecycleBadges';
import { TableSkeleton } from '../../components/common/TableSkeleton';
import { DigitalPassportView } from '../../components/lifecycle/DigitalPassportView';
import { LifecycleVisualizer } from '../../components/lifecycle/LifecycleVisualizer';
import { useAuth } from '../../hooks/useAuth';
import { fetchBeneficiaryPassportBundle } from '../../services/beneficiariesService';

export function StudentDashboard() {
  const { profile, beneficiaryLink } = useAuth();
  const [activeSection, setActiveSection] = useState('home');
  const [bundle, setBundle] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  const beneficiaryId = beneficiaryLink?.beneficiary_id || null;

  const loadOwnData = useCallback(async () => {
    if (!beneficiaryId) {
      setLoading(false);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      // Never request staff-only follow_ups table from Beneficiary role
      const data = await fetchBeneficiaryPassportBundle(beneficiaryId, { includeFollowUps: false });
      setBundle(data);
    } catch (err) {
      setError(err.message || 'Unable to load your beneficiary passport.');
    } finally {
      setLoading(false);
    }
  }, [beneficiaryId]);

  useEffect(() => {
    loadOwnData();
  }, [loadOwnData]);

  const navItems = useMemo(
    () => [
      { id: 'home', label: 'My Overview', icon: Home },
      { id: 'passport', label: 'Digital Passport', icon: FileBadge },
      { id: 'programs', label: 'Enrolled Programs', icon: BookOpen },
      { id: 'timeline', label: 'Lifecycle Journey', icon: GitBranch },
      { id: 'referrals', label: 'My Referrals', icon: GitPullRequest },
      { id: 'assessments', label: 'Assessment History', icon: ClipboardCheck },
      { id: 'followups', label: 'Advisor Follow-ups', icon: CalendarClock },
    ],
    []
  );

  const ben = bundle?.beneficiary;
  const enrollments = bundle?.enrollments || [];
  const assessments = bundle?.assessments || [];
  const referrals = bundle?.referrals || [];

  return (
    <DashboardLayout
      dashboardTitle="Student & Beneficiary Portal"
      dashboardSubtitle="One Identity. Every Opportunity. — Personal Lifecycle Space"
      navItems={navItems}
      activeSection={activeSection}
      onSelectSection={setActiveSection}
    >
      {error && (
        <AlertBanner variant="error" title="Unable to Load Portal Data" className="mb-5">
          {error}
        </AlertBanner>
      )}

      {!beneficiaryId ? (
        <AlertBanner variant="warning" title="Beneficiary Record Link Pending">
          Your login account ({profile?.email}) is active, but no verified beneficiary record is
          linked yet. Please contact your Nirmaan One coordinator to complete linkage.
        </AlertBanner>
      ) : loading ? (
        <TableSkeleton rows={5} cols={3} />
      ) : !ben ? (
        <EmptyState
          title="Beneficiary Record Unavailable"
          description="We could not locate your linked beneficiary profile. Contact your coordinator for verification."
        />
      ) : (
        <div className="nirmaan-fade-in space-y-6">
          {/* Welcome Header */}
          <div className="nirmaan-card nirmaan-topo-soft nirmaan-card-accent relative overflow-hidden p-6">
            <div className="nirmaan-gradient-bg absolute inset-x-0 top-0 z-10 h-1" />
            <DecorativeBackdrop variant="banner" />
            <div className="relative z-10 flex flex-col justify-between gap-4 md:flex-row md:items-center">
              <div>
                <span className="inline-flex items-center gap-1.5 rounded-full border border-indigo-200/80 bg-white/95 px-3 py-1 text-xs font-medium text-indigo-700 shadow-2xs">
                  <Lock className="h-3 w-3" aria-hidden="true" />
                  Read-Only Personal Record Isolation Active
                </span>
                <h2 className="mt-2.5 text-xl font-bold tracking-tight text-slate-900">
                  Welcome back, <span className="nirmaan-gradient-text">{ben.full_name}</span>
                </h2>
                <div className="mt-2 flex flex-wrap items-center gap-2">
                  <span className="rounded-md border border-indigo-200 bg-indigo-50 px-2.5 py-0.5 font-mono text-xs font-semibold text-indigo-800">
                    {ben.nirmaan_id}
                  </span>
                  <LifecycleStatusBadge status={ben.verification_status} />
                  <LifecycleStatusBadge status={ben.status} />
                </div>
              </div>

              <button
                type="button"
                onClick={loadOwnData}
                disabled={loading}
                className="inline-flex items-center gap-1.5 self-start rounded-lg border border-slate-200 bg-white/95 px-3 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
                Refresh
              </button>
            </div>
          </div>

          {activeSection === 'home' && (
            <div className="space-y-6">
              <div className="nirmaan-stagger grid gap-4 sm:grid-cols-3">
                <div className="nirmaan-card nirmaan-card-interactive p-5">
                  <p className="text-xs font-medium text-slate-500">Enrolled Programs</p>
                  <p className="mt-2 text-2xl font-bold text-slate-900">{enrollments.length}</p>
                  <p className="mt-1 text-xs text-slate-500">
                    {enrollments.filter((e) => ['enrolled', 'in_progress'].includes(e.status)).length}{' '}
                    currently active
                  </p>
                </div>
                <div className="nirmaan-card nirmaan-card-interactive p-5">
                  <p className="text-xs font-medium text-slate-500">Assessments Recorded</p>
                  <p className="mt-2 text-2xl font-bold text-slate-900">{assessments.length}</p>
                  <p className="mt-1 text-xs text-slate-500">
                    {assessments.filter((a) => a.passed === true).length} passed
                  </p>
                </div>
                <div className="nirmaan-card nirmaan-card-interactive p-5">
                  <p className="text-xs font-medium text-slate-500">Referrals</p>
                  <p className="mt-2 text-2xl font-bold text-slate-900">{referrals.length}</p>
                  <p className="mt-1 text-xs text-slate-500">
                    {referrals.filter((r) => r.status === 'approved').length} approved transitions
                  </p>
                </div>
              </div>

              <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs">
                <h3 className="mb-4 text-sm font-semibold text-slate-900">
                  My Lifecycle Journey
                </h3>
                <LifecycleVisualizer enrollments={enrollments} referrals={referrals} />
              </div>

              <div className="rounded-2xl border border-slate-200 bg-slate-50 p-4 text-xs text-slate-600">
                <strong className="text-slate-800">Follow-up Scheduling:</strong> Check-ins and
                post-placement follow-ups are coordinated by your assigned program advisor. Internal
                staff notes are kept private.
              </div>
            </div>
          )}

          {activeSection === 'passport' && (
            <DigitalPassportView
              beneficiary={ben}
              enrollments={enrollments}
              assessments={assessments}
              referrals={referrals}
              isStaff={false}
              canEdit={false}
              canCreateReferral={false}
            />
          )}

          {activeSection === 'programs' && (
            <div className="space-y-4">
              {enrollments.length === 0 ? (
                <EmptyState
                  icon={BookOpen}
                  title="No Enrolled Programs"
                  description="You have not been enrolled in any Nirmaan One programs yet."
                />
              ) : (
                enrollments.map((e) => (
                  <div
                    key={e.id}
                    className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs"
                  >
                    <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
                      <div>
                        <div className="flex flex-wrap items-center gap-2">
                          <h3 className="text-base font-semibold text-slate-900">
                            {e.program?.name}
                          </h3>
                          <ProgramCategoryBadge category={e.program?.category} />
                          <LifecycleStatusBadge status={e.status} />
                        </div>
                        <p className="mt-1 text-xs text-slate-500">
                          Enrolled {new Date(e.enrolled_at).toLocaleDateString()}
                          {e.cohort_name ? ` • Cohort: ${e.cohort_name}` : ''}
                        </p>
                      </div>
                      <div className="w-full sm:w-48">
                        <div className="flex justify-between text-xs font-medium text-slate-600">
                          <span>Progress</span>
                          <span>{Number(e.completion_percentage || 0).toFixed(0)}%</span>
                        </div>
                        <div className="mt-1 h-2.5 w-full overflow-hidden rounded-full bg-slate-100">
                          <div
                            className="nirmaan-gradient-bg h-full rounded-full"
                            style={{
                              width: `${Math.min(
                                100,
                                Math.max(0, Number(e.completion_percentage || 0))
                              )}%`,
                            }}
                          />
                        </div>
                      </div>
                    </div>
                  </div>
                ))
              )}
            </div>
          )}

          {activeSection === 'timeline' && (
            <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs">
              <h3 className="mb-4 text-sm font-semibold text-slate-900">
                Program Lifecycle Progression
              </h3>
              <LifecycleVisualizer enrollments={enrollments} referrals={referrals} />
            </div>
          )}

          {activeSection === 'referrals' && (
            <div className="space-y-3">
              {referrals.length === 0 ? (
                <EmptyState
                  icon={GitPullRequest}
                  title="No Referrals Yet"
                  description="When your coordinator or program manager refers you to a next program, its status will appear here."
                />
              ) : (
                referrals.map((r) => (
                  <div
                    key={r.id}
                    className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <p className="text-sm font-semibold text-slate-900">
                          {r.source_program?.name ? `${r.source_program.name} → ` : ''}
                          {r.target_program?.name}
                        </p>
                        <p className="mt-1 text-xs text-slate-500">
                          Submitted {new Date(r.created_at).toLocaleDateString()}
                        </p>
                      </div>
                      <LifecycleStatusBadge status={r.status} />
                    </div>
                    {r.rationale && <p className="mt-2 text-xs text-slate-600">{r.rationale}</p>}
                  </div>
                ))
              )}
            </div>
          )}

          {activeSection === 'assessments' && (
            <div className="space-y-3">
              {assessments.length === 0 ? (
                <EmptyState
                  icon={ClipboardCheck}
                  title="No Assessments Recorded"
                  description="Your baseline, skill, and readiness assessments will appear here."
                />
              ) : (
                assessments.map((a) => (
                  <div
                    key={a.id}
                    className="flex flex-col justify-between gap-2 rounded-2xl border border-slate-200 bg-white p-5 shadow-xs sm:flex-row sm:items-center"
                  >
                    <div>
                      <p className="text-sm font-semibold text-slate-900">{a.title}</p>
                      <p className="mt-0.5 text-xs text-slate-500">
                        {formatEnumLabel(a.assessment_type)}
                        {a.program?.name ? ` • ${a.program.name}` : ''} •{' '}
                        {new Date(a.assessed_at).toLocaleDateString()}
                      </p>
                    </div>
                    <div className="flex items-center gap-3">
                      {a.score !== null && a.max_score !== null && (
                        <span className="text-sm font-bold text-slate-900">
                          {a.score} / {a.max_score}
                        </span>
                      )}
                      <AssessmentResultBadge passed={a.passed} />
                    </div>
                  </div>
                ))
              )}
            </div>
          )}

          {activeSection === 'followups' && (
            <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs">
              <div className="flex items-center gap-2">
                <CalendarClock className="h-4 w-4 text-indigo-700" />
                <h3 className="text-sm font-semibold text-slate-900">
                  Upcoming Advisor Follow-ups
                </h3>
              </div>
              <p className="mt-2 text-sm leading-relaxed text-slate-600">
                Follow-up logs and engagement risk assessments are maintained privately by Nirmaan
                One staff under database Row Level Security (`follow_ups` is restricted to authorized
                staff). Your coordinator will reach out directly via phone or in person for
                scheduled check-ins.
              </p>
            </div>
          )}
        </div>
      )}
    </DashboardLayout>
  );
}
