import { useCallback, useEffect, useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { ClipboardCheck, Loader2, Plus, X } from 'lucide-react';
import { AlertBanner } from '../../components/common/AlertBanner';
import { EmptyState } from '../../components/common/EmptyState';
import { AssessmentResultBadge, formatEnumLabel } from '../../components/common/LifecycleBadges';
import { Pagination } from '../../components/common/Pagination';
import { TableSkeleton } from '../../components/common/TableSkeleton';
import { createAssessment, listAssessments } from '../../services/assessmentsService';
import { listAllAccessibleBeneficiariesBrief } from '../../services/beneficiariesService';
import { listEnrollments } from '../../services/enrollmentsService';
import { listPrograms } from '../../services/programsService';
import { PERMISSIONS, hasPermission } from '../../utils/rolePermissions';
import { assessmentSchema } from '../../utils/validationSchemas';

const PAGE_SIZE = 10;

const getTodayDateInput = () => new Date().toISOString().slice(0, 10);

export function AssessmentsSection({ role }) {
  const canCreate = hasPermission(role, PERMISSIONS.UPDATE_ASSESSMENTS);

  const [rows, setRows] = useState([]);
  const [totalCount, setTotalCount] = useState(0);
  const [page, setPage] = useState(1);
  const [typeFilter, setTypeFilter] = useState('');

  const [beneficiaries, setBeneficiaries] = useState([]);
  const [programs, setPrograms] = useState([]);
  const [benEnrollments, setBenEnrollments] = useState([]);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [successMsg, setSuccessMsg] = useState(null);
  const [modalOpen, setModalOpen] = useState(false);

  const {
    register,
    handleSubmit,
    watch,
    setValue,
    reset,
    formState: { errors, isSubmitting },
  } = useForm({
    resolver: zodResolver(assessmentSchema),
    defaultValues: {
      beneficiary_id: '',
      enrollment_id: '',
      program_id: '',
      assessment_type: 'baseline',
      title: '',
      score: '',
      max_score: '',
      passed: '',
      assessed_at: getTodayDateInput(),
      notes: '',
    },
  });

  const watchedBenId = watch('beneficiary_id');
  const watchedEnrId = watch('enrollment_id');

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [assessRes, benList, progList] = await Promise.all([
        listAssessments({ page, pageSize: PAGE_SIZE, assessmentType: typeFilter }),
        listAllAccessibleBeneficiariesBrief(),
        listPrograms(),
      ]);
      setRows(assessRes.data);
      setTotalCount(assessRes.count);
      setBeneficiaries(benList);
      setPrograms(progList);
    } catch (err) {
      setError(err.message || 'Unable to load assessments.');
    } finally {
      setLoading(false);
    }
  }, [page, typeFilter]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  useEffect(() => {
    setValue('enrollment_id', '');
    setValue('program_id', '');
    if (!watchedBenId) {
      setBenEnrollments([]);
      return;
    }
    listEnrollments({ page: 1, pageSize: 50, beneficiaryId: watchedBenId })
      .then((res) => setBenEnrollments(res.data || []))
      .catch(() => setBenEnrollments([]));
  }, [watchedBenId, setValue]);

  useEffect(() => {
    if (!watchedEnrId) return;
    const match = benEnrollments.find((e) => e.id === watchedEnrId);
    if (match) {
      setValue('program_id', match.program_id);
    }
  }, [watchedEnrId, benEnrollments, setValue]);

  const openCreateModal = () => {
    reset({
      beneficiary_id: '',
      enrollment_id: '',
      program_id: '',
      assessment_type: 'baseline',
      title: '',
      score: '',
      max_score: '',
      passed: '',
      assessed_at: getTodayDateInput(),
      notes: '',
    });
    setModalOpen(true);
  };

  const onSubmit = async (values) => {
    setError(null);
    setSuccessMsg(null);
    try {
      const created = await createAssessment(values);
      setSuccessMsg(`Recorded assessment "${created.title}".`);
      setModalOpen(false);
      reset();
      await loadData();
    } catch (err) {
      setError(err.message || 'Unable to record assessment.');
    }
  };

  return (
    <div className="space-y-5">
      {error && (
        <AlertBanner variant="error" title="Assessment Error">
          {error}
        </AlertBanner>
      )}
      {successMsg && (
        <AlertBanner variant="success" title="Saved">
          {successMsg}
        </AlertBanner>
      )}

      <div className="flex flex-col justify-between gap-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-xs sm:flex-row sm:items-center">
        <select
          value={typeFilter}
          onChange={(e) => {
            setTypeFilter(e.target.value);
            setPage(1);
          }}
          aria-label="Filter by assessment type"
          className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-700"
        >
          <option value="">All assessment types</option>
          <option value="baseline">Baseline</option>
          <option value="midpoint">Midpoint</option>
          <option value="exit">Exit</option>
          <option value="skill_evaluation">Skill Evaluation</option>
          <option value="placement_readiness">Placement Readiness</option>
          <option value="other">Other</option>
        </select>

        {canCreate ? (
          <button
            type="button"
            onClick={openCreateModal}
            className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-slate-900 px-4 py-2 text-sm font-semibold text-white hover:bg-slate-800"
          >
            <Plus className="h-4 w-4" />
            Add Assessment
          </button>
        ) : (
          <span className="text-xs font-medium text-slate-500">
            Read-only view — assessments are recorded by Super Admins or assigned Coordinators.
          </span>
        )}
      </div>

      {loading ? (
        <TableSkeleton rows={6} cols={6} />
      ) : rows.length === 0 ? (
        <EmptyState
          icon={ClipboardCheck}
          title="No Assessments Recorded"
          description={
            canCreate
              ? 'Record baseline, skill, or exit assessments for accessible beneficiaries.'
              : 'Baseline, skill, and exit assessments recorded by Coordinators or Super Admins for your assigned programs will appear here.'
          }
          action={
            canCreate ? (
              <button
                type="button"
                onClick={openCreateModal}
                className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-slate-900 px-4 py-2 text-sm font-semibold text-white hover:bg-slate-800"
              >
                <Plus className="h-4 w-4" />
                Add Assessment
              </button>
            ) : null
          }
        />
      ) : (
        <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xs">
          <div className="overflow-x-auto">
            <table className="min-w-full divide-y divide-slate-200 text-left text-sm">
              <thead className="bg-slate-50 text-xs font-semibold uppercase text-slate-500">
                <tr>
                  <th className="px-5 py-3">Beneficiary</th>
                  <th className="px-5 py-3">Title & Type</th>
                  <th className="px-5 py-3">Program</th>
                  <th className="px-5 py-3">Score</th>
                  <th className="px-5 py-3">Result</th>
                  <th className="px-5 py-3">Assessed Date</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {rows.map((row) => (
                  <tr key={row.id} className="hover:bg-slate-50/70">
                    <td className="px-5 py-3.5">
                      <p className="font-semibold text-slate-900">{row.beneficiary?.full_name}</p>
                      <p className="font-mono text-xs text-indigo-700">
                        {row.beneficiary?.nirmaan_id}
                      </p>
                    </td>
                    <td className="px-5 py-3.5">
                      <p className="font-medium text-slate-900">{row.title}</p>
                      <p className="text-xs text-slate-500">
                        {formatEnumLabel(row.assessment_type)}
                      </p>
                    </td>
                    <td className="px-5 py-3.5 text-xs text-slate-700">
                      {row.program?.name || 'General'}
                    </td>
                    <td className="px-5 py-3.5 text-xs font-semibold text-slate-800">
                      {row.score !== null && row.max_score !== null
                        ? `${row.score} / ${row.max_score}`
                        : '—'}
                    </td>
                    <td className="px-5 py-3.5">
                      <AssessmentResultBadge passed={row.passed} />
                    </td>
                    <td className="px-5 py-3.5 text-xs text-slate-500">
                      {new Date(row.assessed_at).toLocaleDateString()}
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

      {/* Create Assessment Modal */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <div className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-2xl border border-slate-200 bg-white p-6 shadow-xl">
            <div className="flex items-center justify-between">
              <h3 className="text-lg font-semibold text-slate-900">Add Assessment</h3>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                aria-label="Close assessment form"
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <form onSubmit={handleSubmit(onSubmit)} className="mt-5 space-y-4">
              <div>
                <label
                  htmlFor="assess-beneficiary"
                  className="block text-xs font-medium text-slate-700"
                >
                  Beneficiary *
                </label>
                <select
                  id="assess-beneficiary"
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

              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label
                    htmlFor="assess-enrollment"
                    className="block text-xs font-medium text-slate-700"
                  >
                    Linked Enrollment (optional)
                  </label>
                  <select
                    id="assess-enrollment"
                    className="mt-1 block w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
                    {...register('enrollment_id')}
                  >
                    <option value="">None</option>
                    {benEnrollments.map((e) => (
                      <option key={e.id} value={e.id}>
                        {e.program?.name} ({e.status})
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label
                    htmlFor="assess-program"
                    className="block text-xs font-medium text-slate-700"
                  >
                    Program (auto-matched if enrolled)
                  </label>
                  <select
                    id="assess-program"
                    disabled={Boolean(watchedEnrId)}
                    className="mt-1 block w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm disabled:bg-slate-100"
                    {...register('program_id')}
                  >
                    <option value="">None / General</option>
                    {programs.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label
                    htmlFor="assess-type"
                    className="block text-xs font-medium text-slate-700"
                  >
                    Assessment Type *
                  </label>
                  <select
                    id="assess-type"
                    className="mt-1 block w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
                    {...register('assessment_type')}
                  >
                    <option value="baseline">Baseline</option>
                    <option value="midpoint">Midpoint</option>
                    <option value="exit">Exit</option>
                    <option value="skill_evaluation">Skill Evaluation</option>
                    <option value="placement_readiness">Placement Readiness</option>
                    <option value="other">Other</option>
                  </select>
                </div>

                <div>
                  <label
                    htmlFor="assess-date"
                    className="block text-xs font-medium text-slate-700"
                  >
                    Assessment Date
                  </label>
                  <input
                    id="assess-date"
                    type="date"
                    className="mt-1 block w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                    {...register('assessed_at')}
                  />
                  {errors.assessed_at && (
                    <p className="mt-1 text-xs text-rose-600">{errors.assessed_at.message}</p>
                  )}
                </div>
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label
                    htmlFor="assess-title"
                    className="block text-xs font-medium text-slate-700"
                  >
                    Title *
                  </label>
                  <input
                    id="assess-title"
                    type="text"
                    placeholder="e.g. Digital Literacy Exit Evaluation"
                    className="mt-1 block w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                    {...register('title')}
                  />
                  {errors.title && (
                    <p className="mt-1 text-xs text-rose-600">{errors.title.message}</p>
                  )}
                </div>

                <div>
                  <label
                    htmlFor="assess-passed"
                    className="block text-xs font-medium text-slate-700"
                  >
                    Result
                  </label>
                  <select
                    id="assess-passed"
                    className="mt-1 block w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
                    {...register('passed')}
                  >
                    <option value="">Ungraded</option>
                    <option value="true">Passed</option>
                    <option value="false">Needs Support / Failed</option>
                  </select>
                </div>
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label
                    htmlFor="assess-score"
                    className="block text-xs font-medium text-slate-700"
                  >
                    Score
                  </label>
                  <input
                    id="assess-score"
                    type="number"
                    step="0.01"
                    className="mt-1 block w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                    {...register('score')}
                  />
                  {errors.score && (
                    <p className="mt-1 text-xs text-rose-600">{errors.score.message}</p>
                  )}
                </div>

                <div>
                  <label
                    htmlFor="assess-max-score"
                    className="block text-xs font-medium text-slate-700"
                  >
                    Max Score
                  </label>
                  <input
                    id="assess-max-score"
                    type="number"
                    step="0.01"
                    className="mt-1 block w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                    {...register('max_score')}
                  />
                  {errors.max_score && (
                    <p className="mt-1 text-xs text-rose-600">{errors.max_score.message}</p>
                  )}
                </div>
              </div>

              <div>
                <label
                  htmlFor="assess-notes"
                  className="block text-xs font-medium text-slate-700"
                >
                  Notes (staff-only)
                </label>
                <textarea
                  id="assess-notes"
                  rows={2}
                  className="mt-1 block w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  {...register('notes')}
                />
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-medium text-slate-700"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isSubmitting}
                  className="inline-flex items-center gap-2 rounded-lg bg-slate-900 px-4 py-2 text-sm font-semibold text-white hover:bg-slate-800 disabled:opacity-60"
                >
                  {isSubmitting && <Loader2 className="h-4 w-4 animate-spin" />}
                  Save assessment
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
