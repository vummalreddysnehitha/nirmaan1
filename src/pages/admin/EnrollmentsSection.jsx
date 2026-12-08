import { useCallback, useEffect, useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { BookOpenCheck, Loader2, Plus, X } from 'lucide-react';
import { AlertBanner } from '../../components/common/AlertBanner';
import { EmptyState } from '../../components/common/EmptyState';
import { LifecycleStatusBadge, ProgramCategoryBadge } from '../../components/common/LifecycleBadges';
import { Pagination } from '../../components/common/Pagination';
import { TableSkeleton } from '../../components/common/TableSkeleton';
import { listEnrollableBeneficiaries } from '../../services/beneficiariesService';
import { createEnrollment, listEnrollments, updateEnrollment } from '../../services/enrollmentsService';
import { listPrograms } from '../../services/programsService';
import { PERMISSIONS, ROLES, hasPermission } from '../../utils/rolePermissions';
import { enrollmentSchema } from '../../utils/validationSchemas';

const PAGE_SIZE = 10;

export function EnrollmentsSection({ user, role }) {
  const canManage = hasPermission(role, PERMISSIONS.MANAGE_ENROLLMENTS_AND_EXITS);
  const isSuperAdmin = role === ROLES.SUPER_ADMIN;

  const [rows, setRows] = useState([]);
  const [totalCount, setTotalCount] = useState(0);
  const [page, setPage] = useState(1);
  const [statusFilter, setStatusFilter] = useState('');
  const [programFilter, setProgramFilter] = useState('');

  const [enrollableBeneficiaries, setEnrollableBeneficiaries] = useState([]);
  const [loadingBeneficiaries, setLoadingBeneficiaries] = useState(false);
  const [beneficiariesError, setBeneficiariesError] = useState(null);
  const [programs, setPrograms] = useState([]);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [successMsg, setSuccessMsg] = useState(null);

  const [createModalOpen, setCreateModalOpen] = useState(false);
  const [editingEnrollment, setEditingEnrollment] = useState(null);
  const [editStatus, setEditStatus] = useState('in_progress');
  const [editProgress, setEditProgress] = useState(0);
  const [editExitReason, setEditExitReason] = useState('');
  const [savingEdit, setSavingEdit] = useState(false);

  const {
    register,
    handleSubmit,
    reset,
    watch,
    setValue,
    getValues,
    formState: { errors, isSubmitting },
  } = useForm({
    resolver: zodResolver(enrollmentSchema),
    defaultValues: {
      beneficiary_id: '',
      program_id: '',
      cohort_name: '',
      status: 'enrolled',
      expected_completion_date: '',
      completion_percentage: 0,
    },
  });

  const selectedProgramId = watch('program_id');

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [enrRes, progList] = await Promise.all([
        listEnrollments({
          page,
          pageSize: PAGE_SIZE,
          status: statusFilter,
          programId: programFilter,
        }),
        listPrograms(),
      ]);
      setRows(enrRes.data);
      setTotalCount(enrRes.count);
      setPrograms(progList);
    } catch (err) {
      setError(err.message || 'Unable to load enrollments.');
    } finally {
      setLoading(false);
    }
  }, [page, statusFilter, programFilter]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  useEffect(() => {
    if (!createModalOpen || !selectedProgramId) {
      setEnrollableBeneficiaries([]);
      setBeneficiariesError(null);
      setLoadingBeneficiaries(false);
      return;
    }

    let active = true;
    setLoadingBeneficiaries(true);
    setBeneficiariesError(null);

    listEnrollableBeneficiaries({ programId: selectedProgramId })
      .then((list) => {
        if (!active) return;
        setEnrollableBeneficiaries(list);
        const currentBenId = getValues('beneficiary_id');
        if (currentBenId && !list.some((b) => b.id === currentBenId)) {
          setValue('beneficiary_id', '');
        }
      })
      .catch((err) => {
        if (!active) return;
        setEnrollableBeneficiaries([]);
        setValue('beneficiary_id', '');
        setBeneficiariesError(
          err.message || 'Unable to load eligible verified beneficiaries for this program.'
        );
      })
      .finally(() => {
        if (active) setLoadingBeneficiaries(false);
      });

    return () => {
      active = false;
    };
  }, [createModalOpen, selectedProgramId, getValues, setValue]);

  // Programs the current user is allowed to enroll into directly under RLS
  const manageablePrograms = programs.filter(
    (p) => p.status === 'active' && (isSuperAdmin || p.program_manager_id === user?.id)
  );

  const canModifyEnrollment = (enr) => {
    if (!canManage) return false;
    if (isSuperAdmin) return true;
    return enr.program?.program_manager_id === user?.id;
  };

  const onCreateSubmit = async (values) => {
    setError(null);
    setSuccessMsg(null);
    try {
      const selectedBen = enrollableBeneficiaries.find((b) => b.id === values.beneficiary_id);
      const created = await createEnrollment(values);
      setSuccessMsg(
        `Enrolled ${created.beneficiary?.full_name || selectedBen?.full_name || 'beneficiary'} in ${
          created.program?.name || 'program'
        }.`
      );
      setCreateModalOpen(false);
      reset();
      await loadData();
    } catch (err) {
      setError(err.message || 'Unable to create enrollment.');
    }
  };

  const onSaveEdit = async (e) => {
    e.preventDefault();
    if (!editingEnrollment) return;
    setSavingEdit(true);
    setError(null);
    setSuccessMsg(null);
    try {
      await updateEnrollment(editingEnrollment.id, {
        status: editStatus,
        completion_percentage: editProgress,
        exit_reason: editExitReason,
      });
      setSuccessMsg('Enrollment updated.');
      setEditingEnrollment(null);
      await loadData();
    } catch (err) {
      setError(err.message || 'Unable to update enrollment.');
    } finally {
      setSavingEdit(false);
    }
  };

  return (
    <div className="space-y-5">
      {error && (
        <AlertBanner variant="error" title="Enrollment Error">
          {error}
        </AlertBanner>
      )}
      {successMsg && (
        <AlertBanner variant="success" title="Saved">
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
            aria-label="Filter by enrollment status"
            className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-700"
          >
            <option value="">All statuses</option>
            <option value="enrolled">Enrolled</option>
            <option value="in_progress">In Progress</option>
            <option value="completed">Completed</option>
            <option value="exited">Exited</option>
            <option value="dropped_out">Dropped Out</option>
            <option value="deferred">Deferred</option>
          </select>

          <select
            value={programFilter}
            onChange={(e) => {
              setProgramFilter(e.target.value);
              setPage(1);
            }}
            aria-label="Filter by program"
            className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-700"
          >
            <option value="">All programs</option>
            {programs.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>
        </div>

        {canManage && manageablePrograms.length > 0 && (
          <button
            type="button"
            onClick={() => {
              reset({
                beneficiary_id: '',
                program_id: manageablePrograms[0]?.id || '',
                cohort_name: '',
                status: 'enrolled',
                expected_completion_date: '',
                completion_percentage: 0,
              });
              setCreateModalOpen(true);
            }}
            className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-slate-900 px-4 py-2 text-sm font-semibold text-white hover:bg-slate-800"
          >
            <Plus className="h-4 w-4" />
            New Enrollment
          </button>
        )}
      </div>

      {loading ? (
        <TableSkeleton rows={6} cols={6} />
      ) : rows.length === 0 ? (
        <EmptyState
          icon={BookOpenCheck}
          title="No Enrollments Found"
          description="No enrollments match your current permissions and filters."
        />
      ) : (
        <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xs">
          <div className="overflow-x-auto">
            <table className="min-w-full divide-y divide-slate-200 text-left text-sm">
              <thead className="bg-slate-50 text-xs font-semibold uppercase text-slate-500">
                <tr>
                  <th className="px-5 py-3">Beneficiary</th>
                  <th className="px-5 py-3">Program</th>
                  <th className="px-5 py-3">Status</th>
                  <th className="px-5 py-3">Progress</th>
                  <th className="px-5 py-3">Enrolled</th>
                  <th className="px-5 py-3 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {rows.map((row) => (
                  <tr key={row.id} className="hover:bg-slate-50/70">
                    <td className="px-5 py-3.5">
                      <p className="font-semibold text-slate-900">
                        {row.beneficiary?.full_name || '—'}
                      </p>
                      <p className="font-mono text-xs text-indigo-700">
                        {row.beneficiary?.nirmaan_id}
                      </p>
                    </td>
                    <td className="px-5 py-3.5">
                      <p className="font-medium text-slate-900">{row.program?.name}</p>
                      <div className="mt-1">
                        <ProgramCategoryBadge category={row.program?.category} />
                      </div>
                    </td>
                    <td className="px-5 py-3.5">
                      <LifecycleStatusBadge status={row.status} />
                    </td>
                    <td className="px-5 py-3.5 text-xs font-semibold text-slate-700">
                      {Number(row.completion_percentage || 0).toFixed(0)}%
                    </td>
                    <td className="px-5 py-3.5 text-xs text-slate-500">
                      {new Date(row.enrolled_at).toLocaleDateString()}
                    </td>
                    <td className="px-5 py-3.5 text-right">
                      {canModifyEnrollment(row) ? (
                        <button
                          type="button"
                          onClick={() => {
                            setEditingEnrollment(row);
                            setEditStatus(row.status);
                            setEditProgress(Number(row.completion_percentage || 0));
                            setEditExitReason(row.exit_reason || '');
                          }}
                          className="rounded-lg border border-slate-200 px-2.5 py-1 text-xs font-medium text-indigo-700 hover:bg-indigo-50"
                        >
                          Update / Exit
                        </button>
                      ) : (
                        <span className="text-xs text-slate-400">Read-only</span>
                      )}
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

      {/* New Enrollment Modal */}
      {createModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <div className="w-full max-w-lg rounded-2xl border border-slate-200 bg-white p-6 shadow-xl">
            <div className="flex items-center justify-between">
              <h3 className="text-lg font-semibold text-slate-900">Enroll Beneficiary</h3>
              <button
                type="button"
                onClick={() => setCreateModalOpen(false)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <p className="mt-1 text-xs text-slate-500">
              Duplicate active enrollments in the same program are blocked automatically at the
              database level.
            </p>

            <form onSubmit={handleSubmit(onCreateSubmit)} className="mt-5 space-y-4">
              {beneficiariesError && (
                <AlertBanner variant="error" title="Beneficiary Discovery Failed">
                  {beneficiariesError}
                </AlertBanner>
              )}

              <div>
                <label
                  htmlFor="enroll-program-id"
                  className="block text-xs font-medium text-slate-700"
                >
                  Program *
                </label>
                <select
                  id="enroll-program-id"
                  className="mt-1 block w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
                  {...register('program_id')}
                >
                  <option value="">Select program</option>
                  {manageablePrograms.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.code} — {p.name}
                    </option>
                  ))}
                </select>
                {errors.program_id && (
                  <p className="mt-1 text-xs text-rose-600">{errors.program_id.message}</p>
                )}
              </div>

              <div>
                <label
                  htmlFor="enroll-beneficiary-id"
                  className="block text-xs font-medium text-slate-700"
                >
                  Beneficiary *
                </label>
                <select
                  id="enroll-beneficiary-id"
                  disabled={!selectedProgramId || loadingBeneficiaries}
                  className="mt-1 block w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm disabled:bg-slate-50 disabled:text-slate-400"
                  {...register('beneficiary_id')}
                >
                  <option value="">
                    {!selectedProgramId
                      ? 'Select a program first'
                      : loadingBeneficiaries
                      ? 'Loading eligible verified beneficiaries...'
                      : enrollableBeneficiaries.length === 0
                      ? 'No eligible verified beneficiaries available'
                      : 'Select verified beneficiary'}
                  </option>
                  {enrollableBeneficiaries.map((b) => (
                    <option key={b.id} value={b.id}>
                      {b.nirmaan_id} — {b.full_name}
                    </option>
                  ))}
                </select>
                <p className="mt-1 text-[11px] text-slate-500">
                  Showing active, verified beneficiaries not already actively enrolled in the selected
                  program.
                </p>
                {errors.beneficiary_id && (
                  <p className="mt-1 text-xs text-rose-600">{errors.beneficiary_id.message}</p>
                )}
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label className="block text-xs font-medium text-slate-700">Cohort name</label>
                  <input
                    type="text"
                    placeholder="2026-Batch-A"
                    className="mt-1 block w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                    {...register('cohort_name')}
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700">
                    Expected completion
                  </label>
                  <input
                    type="date"
                    className="mt-1 block w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                    {...register('expected_completion_date')}
                  />
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-3">
                <button
                  type="button"
                  onClick={() => setCreateModalOpen(false)}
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
                  Create enrollment
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Update / Exit Enrollment Modal */}
      {editingEnrollment && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-xl">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-semibold text-slate-900">
                Update Enrollment — {editingEnrollment.beneficiary?.full_name}
              </h3>
              <button
                type="button"
                onClick={() => setEditingEnrollment(null)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <form onSubmit={onSaveEdit} className="mt-4 space-y-4">
              <div>
                <label className="block text-xs font-medium text-slate-700">Status</label>
                <select
                  value={editStatus}
                  onChange={(e) => setEditStatus(e.target.value)}
                  className="mt-1 block w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
                >
                  <option value="enrolled">Enrolled</option>
                  <option value="in_progress">In Progress</option>
                  <option value="completed">Completed</option>
                  <option value="exited">Exited</option>
                  <option value="dropped_out">Dropped Out</option>
                  <option value="deferred">Deferred</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700">
                  Completion Progress (%)
                </label>
                <input
                  type="number"
                  min={0}
                  max={100}
                  value={editProgress}
                  onChange={(e) => setEditProgress(e.target.value)}
                  className="mt-1 block w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700">
                  Exit / Outcome Reason (optional)
                </label>
                <input
                  type="text"
                  value={editExitReason}
                  onChange={(e) => setEditExitReason(e.target.value)}
                  className="mt-1 block w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setEditingEnrollment(null)}
                  className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-medium text-slate-700"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingEdit}
                  className="inline-flex items-center gap-2 rounded-lg bg-slate-900 px-4 py-2 text-sm font-semibold text-white hover:bg-slate-800"
                >
                  {savingEdit && <Loader2 className="h-4 w-4 animate-spin" />}
                  Save
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
