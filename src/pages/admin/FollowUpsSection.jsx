import { useCallback, useEffect, useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { AlertCircle, CalendarClock, Loader2, Plus, X } from 'lucide-react';
import { AlertBanner } from '../../components/common/AlertBanner';
import { EmptyState } from '../../components/common/EmptyState';
import { LifecycleStatusBadge, formatEnumLabel } from '../../components/common/LifecycleBadges';
import { Pagination } from '../../components/common/Pagination';
import { TableSkeleton } from '../../components/common/TableSkeleton';
import {
  listActiveStaffByRole,
  listAllAccessibleBeneficiariesBrief,
} from '../../services/beneficiariesService';
import { listEnrollments } from '../../services/enrollmentsService';
import { createFollowUp, listFollowUps, updateFollowUp } from '../../services/followUpsService';
import { PERMISSIONS, ROLES, hasPermission } from '../../utils/rolePermissions';
import {
  formatFollowUpDueDate,
  isFollowUpOverdue,
  toDateTimeLocalValue,
  toUtcIsoFromDateTimeLocal,
} from '../../utils/followUpDates';
import { followUpSchema } from '../../utils/validationSchemas';

const PAGE_SIZE = 10;

export function FollowUpsSection({ role }) {
  const canTrack = hasPermission(role, PERMISSIONS.TRACK_FOLLOWUPS);
  const isSuperAdmin = role === ROLES.SUPER_ADMIN;

  const [rows, setRows] = useState([]);
  const [totalCount, setTotalCount] = useState(0);
  const [page, setPage] = useState(1);
  const [filter, setFilter] = useState('all'); // 'all' | 'pending' | 'completed' | 'overdue'

  const [beneficiaries, setBeneficiaries] = useState([]);
  const [benEnrollments, setBenEnrollments] = useState([]);
  const [staffOptions, setStaffOptions] = useState([]);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [successMsg, setSuccessMsg] = useState(null);

  const [createOpen, setCreateOpen] = useState(false);
  const [editingRow, setEditingRow] = useState(null);
  const [editStatus, setEditStatus] = useState('completed');
  const [editRisk, setEditRisk] = useState('none');
  const [editDueAt, setEditDueAt] = useState('');
  const [editNotes, setEditNotes] = useState('');
  const [editError, setEditError] = useState(null);
  const [savingEdit, setSavingEdit] = useState(false);

  const {
    register,
    handleSubmit,
    watch,
    reset,
    formState: { errors, isSubmitting },
  } = useForm({
    resolver: zodResolver(followUpSchema),
    defaultValues: {
      beneficiary_id: '',
      enrollment_id: '',
      follow_up_type: 'attendance_check',
      channel: 'phone',
      status: 'scheduled',
      due_at: '',
      risk_flag: 'none',
      assigned_to: '',
      notes: '',
    },
  });

  const watchedBenId = watch('beneficiary_id');

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [fuRes, benList] = await Promise.all([
        listFollowUps({ page, pageSize: PAGE_SIZE, filter }),
        listAllAccessibleBeneficiariesBrief(),
      ]);
      setRows(fuRes.data);
      setTotalCount(fuRes.count);
      setBeneficiaries(benList);

      if (isSuperAdmin) {
        const [coords, pms] = await Promise.all([
          listActiveStaffByRole(ROLES.COORDINATOR).catch(() => []),
          listActiveStaffByRole(ROLES.PROGRAM_MANAGER).catch(() => []),
        ]);
        setStaffOptions([...coords, ...pms]);
      }
    } catch (err) {
      setError(err.message || 'Unable to load follow-ups.');
    } finally {
      setLoading(false);
    }
  }, [page, filter, isSuperAdmin]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  useEffect(() => {
    if (!watchedBenId) {
      setBenEnrollments([]);
      return;
    }
    listEnrollments({ page: 1, pageSize: 50, beneficiaryId: watchedBenId })
      .then((res) => setBenEnrollments(res.data || []))
      .catch(() => setBenEnrollments([]));
  }, [watchedBenId]);

  const onCreateSubmit = async (values) => {
    setError(null);
    setSuccessMsg(null);
    try {
      await createFollowUp(values);
      setSuccessMsg('Follow-up scheduled.');
      setCreateOpen(false);
      reset();
      await loadData();
    } catch (err) {
      setError(err.message || 'Unable to schedule follow-up.');
    }
  };

  const onSaveEdit = async (e) => {
    e.preventDefault();
    if (!editingRow) return;
    setEditError(null);

    const dueIso = toUtcIsoFromDateTimeLocal(editDueAt);
    if (!dueIso) {
      setEditError('Please enter a valid due date and time.');
      return;
    }

    setSavingEdit(true);
    setError(null);
    setSuccessMsg(null);
    try {
      const updated = await updateFollowUp(editingRow.id, {
        status: editStatus,
        risk_flag: editRisk,
        due_at: dueIso,
        notes: editNotes,
      });

      // Immediately reflect updated row & overdue status before background reload finishes
      setRows((prev) =>
        prev
          .map((item) => (item.id === updated.id ? updated : item))
          .filter((item) => {
            if (filter === 'overdue') return isFollowUpOverdue(item);
            if (filter === 'pending') return ['scheduled', 'rescheduled'].includes(item.status);
            if (filter === 'completed') return item.status === 'completed';
            return true;
          })
      );

      setSuccessMsg('Follow-up updated.');
      setEditingRow(null);
      await loadData();
    } catch (err) {
      setEditError(err.message || 'Unable to update follow-up.');
    } finally {
      setSavingEdit(false);
    }
  };

  return (
    <div className="space-y-5">
      {error && (
        <AlertBanner variant="error" title="Follow-up Error">
          {error}
        </AlertBanner>
      )}
      {successMsg && (
        <AlertBanner variant="success" title="Saved">
          {successMsg}
        </AlertBanner>
      )}

      <div className="flex flex-col justify-between gap-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-xs sm:flex-row sm:items-center">
        <div className="flex flex-wrap gap-2">
          {[
            { id: 'all', label: 'All' },
            { id: 'pending', label: 'Pending' },
            { id: 'overdue', label: 'Overdue' },
            { id: 'completed', label: 'Completed' },
          ].map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => {
                setFilter(tab.id);
                setPage(1);
              }}
              className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors ${
                filter === tab.id
                  ? 'nirmaan-gradient-bg text-white shadow-xs'
                  : 'border border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        {canTrack && (
          <button
            type="button"
            onClick={() => {
              reset({
                beneficiary_id: '',
                enrollment_id: '',
                follow_up_type: 'attendance_check',
                channel: 'phone',
                status: 'scheduled',
                due_at: '',
                risk_flag: 'none',
                assigned_to: '',
                notes: '',
              });
              setCreateOpen(true);
            }}
            className="nirmaan-btn-primary inline-flex items-center justify-center gap-1.5 px-4 py-2 text-sm"
          >
            <Plus className="h-4 w-4" />
            Schedule Follow-up
          </button>
        )}
      </div>

      {loading ? (
        <TableSkeleton rows={6} cols={6} />
      ) : rows.length === 0 ? (
        <EmptyState
          icon={CalendarClock}
          title="No Follow-ups Found"
          description="No follow-ups match the selected filter."
        />
      ) : (
        <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xs">
          <div className="overflow-x-auto">
            <table className="min-w-full divide-y divide-slate-200 text-left text-sm">
              <thead className="bg-slate-50 text-xs font-semibold uppercase text-slate-500">
                <tr>
                  <th className="px-5 py-3">Beneficiary</th>
                  <th className="px-5 py-3">Type & Channel</th>
                  <th className="px-5 py-3">Due Date</th>
                  <th className="px-5 py-3">Status</th>
                  <th className="px-5 py-3">Risk Flag</th>
                  <th className="px-5 py-3 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {rows.map((row) => {
                  const overdue = isFollowUpOverdue(row);
                  return (
                    <tr key={row.id} className={overdue ? 'bg-rose-50/40' : 'hover:bg-slate-50/70'}>
                      <td className="px-5 py-3.5">
                        <p className="font-semibold text-slate-900">{row.beneficiary?.full_name}</p>
                        <p className="font-mono text-xs text-indigo-700">
                          {row.beneficiary?.nirmaan_id}
                        </p>
                      </td>
                      <td className="px-5 py-3.5 text-xs">
                        <p className="font-medium text-slate-900">
                          {formatEnumLabel(row.follow_up_type)}
                        </p>
                        <p className="text-slate-500">{formatEnumLabel(row.channel)}</p>
                        {row.notes && <p className="mt-1 max-w-xs text-slate-600">{row.notes}</p>}
                      </td>
                      <td className="px-5 py-3.5 text-xs">
                        <span className={overdue ? 'font-semibold text-rose-700' : 'text-slate-600'}>
                          {formatFollowUpDueDate(row.due_at)}
                        </span>
                        {overdue && (
                          <span className="mt-0.5 flex items-center gap-1 text-[11px] font-semibold text-rose-700">
                            <AlertCircle className="h-3 w-3" />
                            Overdue
                          </span>
                        )}
                      </td>
                      <td className="px-5 py-3.5">
                        <LifecycleStatusBadge status={row.status} />
                      </td>
                      <td className="px-5 py-3.5">
                        <LifecycleStatusBadge status={row.risk_flag} />
                      </td>
                      <td className="px-5 py-3.5 text-right">
                        {canTrack ? (
                          <button
                            type="button"
                            onClick={() => {
                              setEditingRow(row);
                              setEditStatus(row.status);
                              setEditRisk(row.risk_flag);
                              setEditDueAt(toDateTimeLocalValue(row.due_at));
                              setEditNotes(row.notes || '');
                              setEditError(null);
                            }}
                            className="rounded-lg border border-slate-200 px-2.5 py-1 text-xs font-medium text-indigo-700 hover:bg-indigo-50"
                          >
                            Update
                          </button>
                        ) : (
                          <span className="text-xs text-slate-400">Read-only</span>
                        )}
                      </td>
                    </tr>
                  );
                })}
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

      {/* Create Follow-up Modal */}
      {createOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-slate-900/50 p-4">
          <div className="max-h-[90vh] w-full max-w-lg overflow-y-auto overscroll-contain rounded-2xl border border-slate-200 bg-white p-6 shadow-xl">
            <div className="flex items-center justify-between">
              <h3 className="text-lg font-semibold text-slate-900">Schedule Follow-up</h3>
              <button
                type="button"
                onClick={() => setCreateOpen(false)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <form onSubmit={handleSubmit(onCreateSubmit)} className="mt-5 space-y-4">
              <div>
                <label className="block text-xs font-medium text-slate-700">Beneficiary *</label>
                <select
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
                  <label className="block text-xs font-medium text-slate-700">
                    Enrollment (optional)
                  </label>
                  <select
                    className="mt-1 block w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
                    {...register('enrollment_id')}
                  >
                    <option value="">None</option>
                    {benEnrollments.map((e) => (
                      <option key={e.id} value={e.id}>
                        {e.program?.name}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-700">Type *</label>
                  <select
                    className="mt-1 block w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
                    {...register('follow_up_type')}
                  >
                    <option value="onboarding">Onboarding</option>
                    <option value="attendance_check">Attendance Check</option>
                    <option value="assessment_review">Assessment Review</option>
                    <option value="exit_transition">Exit Transition</option>
                    <option value="post_placement">Post Placement</option>
                    <option value="risk_intervention">Risk Intervention</option>
                    <option value="other">Other</option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-700">Channel</label>
                  <select
                    className="mt-1 block w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
                    {...register('channel')}
                  >
                    <option value="in_person">In Person</option>
                    <option value="phone">Phone</option>
                    <option value="video">Video</option>
                    <option value="sms_whatsapp">SMS / WhatsApp</option>
                    <option value="email">Email</option>
                    <option value="other">Other</option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-700">Due Date & Time *</label>
                  <input
                    type="datetime-local"
                    className="mt-1 block w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                    {...register('due_at')}
                  />
                  {errors.due_at && (
                    <p className="mt-1 text-xs text-rose-600">{errors.due_at.message}</p>
                  )}
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-700">Risk Flag</label>
                  <select
                    className="mt-1 block w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
                    {...register('risk_flag')}
                  >
                    <option value="none">None</option>
                    <option value="watch">Watch</option>
                    <option value="at_risk">At Risk</option>
                    <option value="critical">Critical</option>
                  </select>
                </div>

                {isSuperAdmin && (
                  <div>
                    <label className="block text-xs font-medium text-slate-700">
                      Assign Staff (Super Admin)
                    </label>
                    <select
                      className="mt-1 block w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
                      {...register('assigned_to')}
                    >
                      <option value="">Unassigned / Self</option>
                      {staffOptions.map((s) => (
                        <option key={s.id} value={s.id}>
                          {s.full_name} ({s.role})
                        </option>
                      ))}
                    </select>
                  </div>
                )}
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700">Notes (staff-only)</label>
                <textarea
                  rows={2}
                  className="mt-1 block w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  {...register('notes')}
                />
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setCreateOpen(false)}
                  className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-medium text-slate-700"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isSubmitting}
                  className="nirmaan-btn-primary inline-flex items-center gap-2 px-4 py-2 text-sm disabled:opacity-60"
                >
                  {isSubmitting && <Loader2 className="h-4 w-4 animate-spin" />}
                  Save follow-up
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Update Follow-up Modal */}
      {editingRow && (
        <div className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-slate-900/50 p-4">
          <div className="max-h-[90vh] w-full max-w-md overflow-y-auto overscroll-contain rounded-2xl border border-slate-200 bg-white p-6 shadow-xl">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-semibold text-slate-900">
                Update Follow-up — {editingRow.beneficiary?.full_name}
              </h3>
              <button
                type="button"
                onClick={() => setEditingRow(null)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <form onSubmit={onSaveEdit} className="mt-4 space-y-4">
              {editError && (
                <AlertBanner variant="error" title="Update Error">
                  {editError}
                </AlertBanner>
              )}
              <div>
                <label
                  htmlFor="edit-followup-due-at"
                  className="block text-xs font-medium text-slate-700"
                >
                  Due Date & Time *
                </label>
                <input
                  id="edit-followup-due-at"
                  type="datetime-local"
                  required
                  value={editDueAt}
                  onChange={(e) => setEditDueAt(e.target.value)}
                  className="mt-1 block w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label
                  htmlFor="edit-followup-status"
                  className="block text-xs font-medium text-slate-700"
                >
                  Status
                </label>
                <select
                  id="edit-followup-status"
                  value={editStatus}
                  onChange={(e) => setEditStatus(e.target.value)}
                  className="mt-1 block w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
                >
                  <option value="scheduled">Scheduled</option>
                  <option value="completed">Completed</option>
                  <option value="missed">Missed</option>
                  <option value="rescheduled">Rescheduled</option>
                  <option value="cancelled">Cancelled</option>
                </select>
              </div>
              <div>
                <label
                  htmlFor="edit-followup-risk"
                  className="block text-xs font-medium text-slate-700"
                >
                  Risk Flag
                </label>
                <select
                  id="edit-followup-risk"
                  value={editRisk}
                  onChange={(e) => setEditRisk(e.target.value)}
                  className="mt-1 block w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
                >
                  <option value="none">None</option>
                  <option value="watch">Watch</option>
                  <option value="at_risk">At Risk</option>
                  <option value="critical">Critical</option>
                </select>
              </div>
              <div>
                <label
                  htmlFor="edit-followup-notes"
                  className="block text-xs font-medium text-slate-700"
                >
                  Notes
                </label>
                <textarea
                  id="edit-followup-notes"
                  rows={3}
                  value={editNotes}
                  onChange={(e) => setEditNotes(e.target.value)}
                  className="mt-1 block w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setEditingRow(null)}
                  className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-medium text-slate-700"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingEdit}
                  className="nirmaan-btn-primary inline-flex items-center gap-2 px-4 py-2 text-sm"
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
