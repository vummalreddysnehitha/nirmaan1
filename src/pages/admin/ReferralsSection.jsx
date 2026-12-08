import { useCallback, useEffect, useMemo, useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import {
  AlertCircle,
  ArrowRight,
  CheckCircle2,
  GitPullRequest,
  Loader2,
  Plus,
  ShieldAlert,
  X,
  XCircle,
} from 'lucide-react';
import { AlertBanner } from '../../components/common/AlertBanner';
import { ConfirmDialog } from '../../components/common/ConfirmDialog';
import { EmptyState } from '../../components/common/EmptyState';
import { LifecycleStatusBadge, ProgramCategoryBadge } from '../../components/common/LifecycleBadges';
import { Pagination } from '../../components/common/Pagination';
import { TableSkeleton } from '../../components/common/TableSkeleton';
import { listAssessments } from '../../services/assessmentsService';
import {
  getBeneficiaryById,
  listAllAccessibleBeneficiariesBrief,
} from '../../services/beneficiariesService';
import { createEnrollment, listEnrollments } from '../../services/enrollmentsService';
import { listPrograms } from '../../services/programsService';
import { createReferral, listReferrals, transitionReferralStatus } from '../../services/referralsService';
import { evaluateProgramEligibility } from '../../utils/eligibilityEngine';
import { evaluateProgramRecommendations } from '../../utils/recommendationEngine';
import { PERMISSIONS, ROLES, hasPermission } from '../../utils/rolePermissions';
import { referralSchema } from '../../utils/validationSchemas';

const PAGE_SIZE = 10;

export function ReferralsSection({ user, role, prefillReferral, onClearPrefill }) {
  const canCreate = hasPermission(role, PERMISSIONS.CREATE_REFERRALS);
  const canManageEnrollments = hasPermission(role, PERMISSIONS.MANAGE_ENROLLMENTS_AND_EXITS);
  const isSuperAdmin = role === ROLES.SUPER_ADMIN;
  const isPM = role === ROLES.PROGRAM_MANAGER;

  const [rows, setRows] = useState([]);
  const [totalCount, setTotalCount] = useState(0);
  const [page, setPage] = useState(1);
  const [statusFilter, setStatusFilter] = useState('');

  const [beneficiaries, setBeneficiaries] = useState([]);
  const [programs, setPrograms] = useState([]);
  const [beneficiaryEnrollments, setBeneficiaryEnrollments] = useState([]);
  const [selectedBeneficiaryProfile, setSelectedBeneficiaryProfile] = useState(null);
  const [beneficiaryAssessments, setBeneficiaryAssessments] = useState([]);
  const [eligibilityLoading, setEligibilityLoading] = useState(false);
  const [eligibilityRlsRestricted, setEligibilityRlsRestricted] = useState(false);
  const [conditionalOverrideConfirmed, setConditionalOverrideConfirmed] = useState(false);
  const [conditionalOverrideReason, setConditionalOverrideReason] = useState('');
  const [createError, setCreateError] = useState(null);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [successMsg, setSuccessMsg] = useState(null);

  const [createOpen, setCreateOpen] = useState(false);
  const [reviewAction, setReviewAction] = useState(null); // { referral, nextStatus }
  const [reviewNotes, setReviewNotes] = useState('');
  const [actionBusy, setActionBusy] = useState(false);

  const {
    register,
    handleSubmit,
    watch,
    reset,
    formState: { errors, isSubmitting },
  } = useForm({
    resolver: zodResolver(referralSchema),
    defaultValues: {
      beneficiary_id: '',
      source_enrollment_id: '',
      target_program_id: '',
      priority: 'normal',
      rationale: '',
    },
  });

  const watchedBeneficiaryId = watch('beneficiary_id');
  const watchedSourceEnrollmentId = watch('source_enrollment_id');
  const watchedTargetProgramId = watch('target_program_id');

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [refRes, benList, progList] = await Promise.all([
        listReferrals({ page, pageSize: PAGE_SIZE, status: statusFilter }),
        listAllAccessibleBeneficiariesBrief(),
        listPrograms({ status: 'active' }),
      ]);
      setRows(refRes.data);
      setTotalCount(refRes.count);
      setBeneficiaries(benList);
      setPrograms(progList);
    } catch (err) {
      setError(err.message || 'Unable to load referrals.');
    } finally {
      setLoading(false);
    }
  }, [page, statusFilter]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  // Pre-fill modal when launched from Passport's Next Best Intervention Engine
  useEffect(() => {
    if (prefillReferral) {
      const firstEnr = prefillReferral.enrollments?.[0]?.id || '';
      const recReason = prefillReferral.recommendation?.reasons?.[0] || '';
      reset({
        beneficiary_id: prefillReferral.beneficiaryId || '',
        source_enrollment_id: firstEnr,
        target_program_id: prefillReferral.targetProgramId || '',
        priority: 'normal',
        rationale: recReason,
      });
      setCreateOpen(true);
    }
  }, [prefillReferral, reset]);

  useEffect(() => {
    if (!createOpen || !watchedBeneficiaryId) {
      setBeneficiaryEnrollments([]);
      setSelectedBeneficiaryProfile(null);
      setBeneficiaryAssessments([]);
      setEligibilityRlsRestricted(false);
      return;
    }

    let active = true;
    setEligibilityLoading(true);
    setEligibilityRlsRestricted(false);

    Promise.all([
      listEnrollments({ page: 1, pageSize: 50, beneficiaryId: watchedBeneficiaryId }).catch(() => ({
        data: [],
      })),
      getBeneficiaryById(watchedBeneficiaryId).catch(() => null),
      listAssessments({ page: 1, pageSize: 50, beneficiaryId: watchedBeneficiaryId }).catch(() => ({
        data: [],
      })),
    ])
      .then(([enrRes, profileRow, assessRes]) => {
        if (!active) return;
        setBeneficiaryEnrollments(enrRes.data || []);
        setSelectedBeneficiaryProfile(profileRow || null);
        setBeneficiaryAssessments(assessRes.data || []);
        setEligibilityRlsRestricted(!profileRow);
      })
      .finally(() => {
        if (active) setEligibilityLoading(false);
      });

    return () => {
      active = false;
    };
  }, [createOpen, watchedBeneficiaryId]);

  useEffect(() => {
    setConditionalOverrideConfirmed(false);
    setConditionalOverrideReason('');
    setCreateError(null);
  }, [createOpen, watchedBeneficiaryId, watchedTargetProgramId]);

  const selectedTargetProgram = useMemo(
    () => programs.find((p) => p.id === watchedTargetProgramId) || null,
    [programs, watchedTargetProgramId]
  );

  const liveEligibility = useMemo(() => {
    if (!selectedBeneficiaryProfile || !selectedTargetProgram) return null;
    return evaluateProgramEligibility({
      beneficiary: selectedBeneficiaryProfile,
      program: selectedTargetProgram,
      enrollments: beneficiaryEnrollments,
      assessments: beneficiaryAssessments,
    });
  }, [selectedBeneficiaryProfile, selectedTargetProgram, beneficiaryEnrollments, beneficiaryAssessments]);

  const liveRecommendation = useMemo(() => {
    if (!selectedBeneficiaryProfile || !selectedTargetProgram) return null;
    const res = evaluateProgramRecommendations({
      beneficiary: selectedBeneficiaryProfile,
      programs: [selectedTargetProgram],
      enrollments: beneficiaryEnrollments,
      assessments: beneficiaryAssessments,
    });
    return res.recommendations[0] || null;
  }, [selectedBeneficiaryProfile, selectedTargetProgram, beneficiaryEnrollments, beneficiaryAssessments]);

  const selectedSourceEnrollment = beneficiaryEnrollments.find(
    (e) => e.id === watchedSourceEnrollmentId
  );

  // Target program options must exclude the source enrollment's program_id (DB constraint)
  const targetProgramOptions = programs.filter(
    (p) => !selectedSourceEnrollment || p.id !== selectedSourceEnrollment.program_id
  );

  const canMoveToUnderReview = (ref) => {
    if (!['pending'].includes(ref.status)) return false;
    if (isSuperAdmin) return true;
    if (!isPM) return false;
    return (
      ref.source_program?.program_manager_id === user?.id ||
      ref.target_program?.program_manager_id === user?.id
    );
  };

  const canApproveOrReject = (ref) => {
    if (!['pending', 'under_review'].includes(ref.status)) return false;
    if (isSuperAdmin) return true;
    if (!isPM) return false;
    return ref.target_program?.program_manager_id === user?.id;
  };

  const canEnrollFromReferral = (ref) => {
    if (ref.status !== 'approved' || !canManageEnrollments) return false;
    if (isSuperAdmin) return true;
    return ref.target_program?.program_manager_id === user?.id;
  };

  const onCreateSubmit = async (values) => {
    setError(null);
    setCreateError(null);
    setSuccessMsg(null);

    if (liveEligibility?.status === 'ineligible') {
      setCreateError(
        `Cannot create referral: beneficiary is ineligible (${liveEligibility.failedMandatoryChecks.join('; ')}).`
      );
      return;
    }

    if (liveEligibility?.status === 'conditionally_eligible') {
      if (!conditionalOverrideConfirmed || conditionalOverrideReason.trim().length < 5) {
        setCreateError(
          'This beneficiary is conditionally eligible due to missing profile data. Confirm staff review and enter an override reason (at least 5 characters) to proceed.'
        );
        return;
      }
    }

    try {
      const recSource = liveRecommendation || prefillReferral?.recommendation || null;
      // Store PII-free eligibility summary snapshot only
      const snapshot = {
        evaluated_at: new Date().toISOString(),
        eligibility_status:
          liveEligibility?.status ||
          (eligibilityRlsRestricted ? 'rls_restricted' : 'unconfigured'),
        passed_checks: liveEligibility?.passedMandatoryChecks || [],
        failed_checks: liveEligibility?.failedMandatoryChecks || [],
        missing_information: liveEligibility?.missingInformationChecks || [],
        optional_preference_matches: liveEligibility?.optionalPreferenceMatches?.matched || [],
        recommendation_score: recSource?.score ?? null,
        recommendation_components: recSource?.components ?? null,
        conditional_override:
          liveEligibility?.status === 'conditionally_eligible'
            ? {
                confirmed: true,
                reason: conditionalOverrideReason.trim(),
              }
            : null,
      };
      const created = await createReferral(values, { eligibilitySnapshot: snapshot });
      setSuccessMsg(
        `Referral created in pending status for ${created.beneficiary?.full_name || 'beneficiary'}.`
      );
      setCreateOpen(false);
      onClearPrefill?.();
      reset();
      await loadData();
    } catch (err) {
      setCreateError(err.message || 'Unable to create referral.');
    }
  };

  const handleConfirmReview = async () => {
    if (!reviewAction) return;
    setActionBusy(true);
    setError(null);
    setSuccessMsg(null);
    try {
      if (reviewAction.nextStatus === 'enroll_target') {
        await createEnrollment({
          beneficiary_id: reviewAction.referral.beneficiary_id,
          program_id: reviewAction.referral.target_program_id,
          source_referral_id: reviewAction.referral.id,
          status: 'enrolled',
          completion_percentage: 0,
        });
        setSuccessMsg(
          'Target enrollment created and referral automatically advanced to Enrolled.'
        );
      } else {
        const updated = await transitionReferralStatus(reviewAction.referral.id, {
          status: reviewAction.nextStatus,
          reviewNotes,
        });
        setSuccessMsg(`Referral updated to ${updated.status}.`);
      }
      setReviewAction(null);
      setReviewNotes('');
      await loadData();
    } catch (err) {
      setError(err.message || 'Could not complete referral workflow action.');
    } finally {
      setActionBusy(false);
    }
  };

  return (
    <div className="space-y-5">
      {error && (
        <AlertBanner variant="error" title="Referral Error">
          {error}
        </AlertBanner>
      )}
      {successMsg && (
        <AlertBanner variant="success" title="Workflow Updated">
          {successMsg}
        </AlertBanner>
      )}

      <div className="flex flex-col justify-between gap-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-xs sm:flex-row sm:items-center">
        <div className="flex flex-wrap items-center gap-3">
          <select
            value={statusFilter}
            onChange={(e) => {
              setStatusFilter(e.target.value);
              setPage(1);
            }}
            aria-label="Filter by referral status"
            className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-700"
          >
            <option value="">All statuses</option>
            <option value="pending">Pending</option>
            <option value="under_review">Under Review</option>
            <option value="approved">Approved</option>
            <option value="enrolled">Enrolled</option>
            <option value="rejected">Rejected</option>
            <option value="cancelled">Cancelled</option>
          </select>
          <span className="text-xs text-slate-500">
            Workflow enforced by PostgreSQL triggers: Pending → Under Review → Approved/Rejected →
            Enrolled
          </span>
        </div>

        {canCreate && (
          <button
            type="button"
            onClick={() => {
              onClearPrefill?.();
              reset({
                beneficiary_id: '',
                source_enrollment_id: '',
                target_program_id: '',
                priority: 'normal',
                rationale: '',
              });
              setCreateOpen(true);
            }}
            className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-slate-900 px-4 py-2 text-sm font-semibold text-white hover:bg-slate-800"
          >
            <Plus className="h-4 w-4" />
            Create Referral
          </button>
        )}
      </div>

      {loading ? (
        <TableSkeleton rows={6} cols={6} />
      ) : rows.length === 0 ? (
        <EmptyState
          icon={GitPullRequest}
          title="No Referrals Found"
          description="Referrals created by coordinators or scoped to your assigned programs will appear here."
        />
      ) : (
        <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xs">
          <div className="overflow-x-auto">
            <table className="min-w-full divide-y divide-slate-200 text-left text-sm">
              <thead className="bg-slate-50 text-xs font-semibold uppercase text-slate-500">
                <tr>
                  <th className="px-5 py-3">Beneficiary</th>
                  <th className="px-5 py-3">Transition Path</th>
                  <th className="px-5 py-3">Status & Priority</th>
                  <th className="px-5 py-3">Review Info</th>
                  <th className="px-5 py-3 text-right">Workflow Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {rows.map((ref) => (
                  <tr key={ref.id} className="hover:bg-slate-50/70">
                    <td className="px-5 py-3.5">
                      <p className="font-semibold text-slate-900">
                        {ref.beneficiary?.full_name || '—'}
                      </p>
                      <p className="font-mono text-xs text-indigo-700">
                        {ref.beneficiary?.nirmaan_id}
                      </p>
                    </td>
                    <td className="px-5 py-3.5 text-xs">
                      <div className="flex flex-wrap items-center gap-1.5 font-medium text-slate-900">
                        <span>{ref.source_program?.name || 'Direct Entry'}</span>
                        <ArrowRight className="h-3.5 w-3.5 text-teal-600" />
                        <span>{ref.target_program?.name}</span>
                      </div>
                      <div className="mt-1">
                        <ProgramCategoryBadge category={ref.target_program?.category} />
                      </div>
                      {ref.rationale && (
                        <p className="mt-1 max-w-md text-slate-500">{ref.rationale}</p>
                      )}
                    </td>
                    <td className="px-5 py-3.5">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <LifecycleStatusBadge status={ref.status} />
                        <span className="rounded border border-slate-200 px-1.5 py-0.5 text-[10px] font-medium uppercase text-slate-600">
                          {ref.priority}
                        </span>
                      </div>
                    </td>
                    <td className="px-5 py-3.5 text-xs text-slate-500">
                      {ref.reviewed_at ? (
                        <div>
                          <p>Reviewed {new Date(ref.reviewed_at).toLocaleDateString()}</p>
                          {ref.review_notes && (
                            <p className="mt-0.5 text-slate-700">“{ref.review_notes}”</p>
                          )}
                        </div>
                      ) : (
                        <span>Awaiting review</span>
                      )}
                    </td>
                    <td className="px-5 py-3.5 text-right">
                      <div className="inline-flex flex-wrap justify-end gap-1.5">
                        {canMoveToUnderReview(ref) && (
                          <button
                            type="button"
                            onClick={() => {
                              setReviewNotes('');
                              setReviewAction({ referral: ref, nextStatus: 'under_review' });
                            }}
                            className="rounded-lg border border-indigo-200 px-2.5 py-1 text-xs font-medium text-indigo-700 hover:bg-indigo-50"
                          >
                            Mark Under Review
                          </button>
                        )}
                        {canApproveOrReject(ref) && (
                          <>
                            <button
                              type="button"
                              onClick={() => {
                                setReviewNotes('');
                                setReviewAction({ referral: ref, nextStatus: 'approved' });
                              }}
                              className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-2.5 py-1 text-xs font-semibold text-white hover:bg-emerald-700"
                            >
                              <CheckCircle2 className="h-3.5 w-3.5" />
                              Approve
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setReviewNotes('');
                                setReviewAction({ referral: ref, nextStatus: 'rejected' });
                              }}
                              className="inline-flex items-center gap-1 rounded-lg border border-rose-200 px-2.5 py-1 text-xs font-medium text-rose-700 hover:bg-rose-50"
                            >
                              <XCircle className="h-3.5 w-3.5" />
                              Reject
                            </button>
                          </>
                        )}
                        {canEnrollFromReferral(ref) && (
                          <button
                            type="button"
                            onClick={() =>
                              setReviewAction({ referral: ref, nextStatus: 'enroll_target' })
                            }
                            className="inline-flex items-center gap-1 rounded-lg bg-slate-900 px-2.5 py-1 text-xs font-semibold text-white hover:bg-slate-800"
                          >
                            Enroll in Target
                          </button>
                        )}
                        {!canMoveToUnderReview(ref) &&
                          !canApproveOrReject(ref) &&
                          !canEnrollFromReferral(ref) && (
                            <span className="text-xs text-slate-400">
                              {ref.status === 'enrolled' ? 'Completed' : 'View only'}
                            </span>
                          )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <Pagination
            page={page}
            pageSize={PAGE_SIZE}
            totalCount={totalCount}
            onPageChange={setPage}
          />
        </div>
      )}

      {/* Create Pending Referral Modal */}
      {createOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <div className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-2xl border border-slate-200 bg-white p-6 shadow-xl">
            <div className="flex items-center justify-between">
              <h3 className="text-lg font-semibold text-slate-900">Create Program Referral</h3>
              <button
                type="button"
                onClick={() => {
                  setCreateOpen(false);
                  onClearPrefill?.();
                }}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <p className="mt-1 text-xs text-slate-500">
              All new referrals start in <strong>pending</strong> status and must be reviewed by the
              target program manager or Super Admin.
            </p>

            <form onSubmit={handleSubmit(onCreateSubmit)} className="mt-5 space-y-4">
              {createError && (
                <AlertBanner variant="error" title="Referral Blocked">
                  {createError}
                </AlertBanner>
              )}

              <div>
                <label
                  htmlFor="referral-beneficiary"
                  className="block text-xs font-medium text-slate-700"
                >
                  Beneficiary *
                </label>
                <select
                  id="referral-beneficiary"
                  className="mt-1 block w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
                  {...register('beneficiary_id')}
                >
                  <option value="">Select beneficiary</option>
                  {beneficiaries.map((b) => (
                    <option key={b.id} value={b.id}>
                      {b.nirmaan_id} — {b.full_name}
                    </option>
                  ))}
                </select>
                {errors.beneficiary_id && (
                  <p className="mt-1 text-xs text-rose-600">{errors.beneficiary_id.message}</p>
                )}
              </div>

              <div>
                <label
                  htmlFor="referral-source-enrollment"
                  className="block text-xs font-medium text-slate-700"
                >
                  Source Enrollment (optional)
                </label>
                <select
                  id="referral-source-enrollment"
                  className="mt-1 block w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
                  {...register('source_enrollment_id')}
                >
                  <option value="">Direct referral (no source enrollment)</option>
                  {beneficiaryEnrollments.map((e) => (
                    <option key={e.id} value={e.id}>
                      {e.program?.name} ({e.status})
                    </option>
                  ))}
                </select>
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label
                    htmlFor="referral-target-program"
                    className="block text-xs font-medium text-slate-700"
                  >
                    Target Program *
                  </label>
                  <select
                    id="referral-target-program"
                    className="mt-1 block w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
                    {...register('target_program_id')}
                  >
                    <option value="">Select target program</option>
                    {targetProgramOptions.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name}
                      </option>
                    ))}
                  </select>
                  {errors.target_program_id && (
                    <p className="mt-1 text-xs text-rose-600">
                      {errors.target_program_id.message}
                    </p>
                  )}
                </div>

                <div>
                  <label
                    htmlFor="referral-priority"
                    className="block text-xs font-medium text-slate-700"
                  >
                    Priority
                  </label>
                  <select
                    id="referral-priority"
                    className="mt-1 block w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
                    {...register('priority')}
                  >
                    <option value="low">Low</option>
                    <option value="normal">Normal</option>
                    <option value="high">High</option>
                    <option value="urgent">Urgent</option>
                  </select>
                </div>
              </div>

              {/* Live Eligibility Evaluation Card */}
              {watchedBeneficiaryId && watchedTargetProgramId && (
                <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5 text-xs">
                  {eligibilityLoading ? (
                    <div className="flex items-center gap-2 text-slate-600">
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      <span>Evaluating program eligibility...</span>
                    </div>
                  ) : eligibilityRlsRestricted ? (
                    <p className="text-slate-600">
                      Full beneficiary demographics are restricted under current RLS permissions.
                      Eligibility snapshot recorded as restricted.
                    </p>
                  ) : liveEligibility?.status === 'ineligible' ? (
                    <div className="space-y-1.5 text-rose-800">
                      <div className="flex items-center gap-1.5 font-semibold">
                        <ShieldAlert className="h-4 w-4 text-rose-600" />
                        <span>Ineligible for Target Program</span>
                      </div>
                      <ul className="list-disc pl-5 space-y-0.5">
                        {liveEligibility.failedMandatoryChecks.map((item) => (
                          <li key={item}>{item}</li>
                        ))}
                      </ul>
                      <p className="text-[11px] font-medium">
                        Referral submission is blocked for hard-ineligible beneficiaries.
                      </p>
                    </div>
                  ) : liveEligibility?.status === 'conditionally_eligible' ? (
                    <div className="space-y-2.5 text-amber-900">
                      <div className="flex items-center gap-1.5 font-semibold">
                        <AlertCircle className="h-4 w-4 text-amber-600" />
                        <span>Conditionally Eligible — Missing Profile Data</span>
                      </div>
                      <ul className="list-disc pl-5 space-y-0.5">
                        {liveEligibility.missingInformationChecks.map((item) => (
                          <li key={item}>{item}</li>
                        ))}
                      </ul>
                      <label className="flex items-start gap-2 rounded-lg border border-amber-200 bg-white p-2 text-slate-800">
                        <input
                          type="checkbox"
                          checked={conditionalOverrideConfirmed}
                          onChange={(e) => setConditionalOverrideConfirmed(e.target.checked)}
                          className="mt-0.5 h-3.5 w-3.5 rounded border-slate-300"
                        />
                        <span>
                          Confirm staff review: proceed with conditional referral while missing
                          information is verified.
                        </span>
                      </label>
                      {conditionalOverrideConfirmed && (
                        <div>
                          <label
                            htmlFor="referral-override-reason"
                            className="block text-[11px] font-medium text-slate-700"
                          >
                            Staff Review / Override Reason *
                          </label>
                          <input
                            id="referral-override-reason"
                            type="text"
                            placeholder="e.g. Coordinator collecting DOB certificate during onboarding"
                            value={conditionalOverrideReason}
                            onChange={(e) => setConditionalOverrideReason(e.target.value)}
                            className="mt-1 block w-full rounded-lg border border-amber-300 bg-white px-2.5 py-1.5 text-xs text-slate-900"
                          />
                        </div>
                      )}
                    </div>
                  ) : liveEligibility?.status === 'eligible' ? (
                    <div className="space-y-1 text-emerald-800">
                      <div className="flex items-center gap-1.5 font-semibold">
                        <CheckCircle2 className="h-4 w-4 text-emerald-600" />
                        <span>Eligible for Target Program</span>
                      </div>
                      <p className="text-[11px] text-emerald-700">
                        {liveEligibility.passedMandatoryChecks.join(' • ')}
                      </p>
                    </div>
                  ) : (
                    <p className="text-slate-600">
                      Target program has no mandatory eligibility rules configured yet.
                    </p>
                  )}
                </div>
              )}

              <div>
                <label
                  htmlFor="referral-rationale"
                  className="block text-xs font-medium text-slate-700"
                >
                  Rationale *
                </label>
                <textarea
                  id="referral-rationale"
                  rows={3}
                  placeholder="Why is this transition appropriate for the beneficiary?"
                  className="mt-1 block w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  {...register('rationale')}
                />
                {errors.rationale && (
                  <p className="mt-1 text-xs text-rose-600">{errors.rationale.message}</p>
                )}
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => {
                    setCreateOpen(false);
                    onClearPrefill?.();
                  }}
                  className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-medium text-slate-700"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isSubmitting || liveEligibility?.status === 'ineligible'}
                  className="inline-flex items-center gap-2 rounded-lg bg-slate-900 px-4 py-2 text-sm font-semibold text-white hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-60"
                >
                  {isSubmitting && <Loader2 className="h-4 w-4 animate-spin" />}
                  Submit Pending Referral
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Confirmation Dialog for Referral Transitions / Enrollment */}
      {reviewAction && reviewAction.nextStatus === 'enroll_target' ? (
        <ConfirmDialog
          open
          title="Enroll Beneficiary from Approved Referral"
          message={`Create an active enrollment for ${reviewAction.referral.beneficiary?.full_name} in ${reviewAction.referral.target_program?.name}? The referral will automatically transition to Enrolled.`}
          confirmLabel="Confirm Enrollment"
          loading={actionBusy}
          onConfirm={handleConfirmReview}
          onCancel={() => setReviewAction(null)}
        />
      ) : (
        reviewAction && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
            <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-xl">
              <h3 className="text-base font-semibold text-slate-900">
                Confirm Referral Status: {reviewAction.nextStatus.replace('_', ' ')}
              </h3>
              <p className="mt-1 text-xs text-slate-600">
                Beneficiary: <strong>{reviewAction.referral.beneficiary?.full_name}</strong> →{' '}
                <strong>{reviewAction.referral.target_program?.name}</strong>
              </p>
              <div className="mt-4">
                <label className="block text-xs font-medium text-slate-700">
                  Review notes (optional)
                </label>
                <textarea
                  rows={3}
                  value={reviewNotes}
                  onChange={(e) => setReviewNotes(e.target.value)}
                  placeholder="Decision rationale or onboarding instructions..."
                  className="mt-1 block w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
              <div className="mt-5 flex justify-end gap-2">
                <button
                  type="button"
                  disabled={actionBusy}
                  onClick={() => setReviewAction(null)}
                  className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-medium text-slate-700"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={actionBusy}
                  onClick={handleConfirmReview}
                  className={`rounded-lg px-4 py-2 text-sm font-semibold text-white disabled:opacity-60 ${
                    reviewAction.nextStatus === 'rejected'
                      ? 'bg-rose-600 hover:bg-rose-700'
                      : 'bg-slate-900 hover:bg-slate-800'
                  }`}
                >
                  {actionBusy ? 'Saving...' : 'Confirm'}
                </button>
              </div>
            </div>
          </div>
        )
      )}
    </div>
  );
}
