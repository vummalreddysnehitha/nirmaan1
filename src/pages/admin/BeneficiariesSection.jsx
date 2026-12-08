import { useCallback, useEffect, useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import {
  AlertTriangle,
  ArrowLeft,
  Eye,
  Loader2,
  Plus,
  Search,
  Users,
  X,
} from 'lucide-react';
import { AlertBanner } from '../../components/common/AlertBanner';
import { EmptyState } from '../../components/common/EmptyState';
import { LifecycleStatusBadge } from '../../components/common/LifecycleBadges';
import { Pagination } from '../../components/common/Pagination';
import { TableSkeleton } from '../../components/common/TableSkeleton';
import { DigitalPassportView } from '../../components/lifecycle/DigitalPassportView';
import {
  checkPotentialDuplicateBeneficiaries,
  createBeneficiary,
  fetchBeneficiaryPassportBundle,
  listActiveStaffByRole,
  listBeneficiaries,
  updateBeneficiary,
} from '../../services/beneficiariesService';
import { listPrograms } from '../../services/programsService';
import { joinCsvTags } from '../../services/serviceUtils';
import { PERMISSIONS, ROLES, hasPermission } from '../../utils/rolePermissions';
import { EDUCATION_LEVELS, EMPLOYMENT_STATUSES } from '../../utils/eligibilityEngine';
import { beneficiarySchema } from '../../utils/validationSchemas';

const PAGE_SIZE = 10;

export function BeneficiariesSection({ role, onInitiateReferralFromPassport }) {
  const canRegister = hasPermission(role, PERMISSIONS.REGISTER_BENEFICIARIES);
  const canEdit = hasPermission(role, PERMISSIONS.EDIT_BENEFICIARIES);
  const isSuperAdmin = role === ROLES.SUPER_ADMIN;
  const canCreateReferral = hasPermission(role, PERMISSIONS.CREATE_REFERRALS);

  const [rows, setRows] = useState([]);
  const [totalCount, setTotalCount] = useState(0);
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [programFilter, setProgramFilter] = useState('');
  const [programs, setPrograms] = useState([]);
  const [coordinators, setCoordinators] = useState([]);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [successMsg, setSuccessMsg] = useState(null);

  // Passport detail view state
  const [selectedBeneficiaryId, setSelectedBeneficiaryId] = useState(null);
  const [passportBundle, setPassportBundle] = useState(null);
  const [passportLoading, setPassportLoading] = useState(false);

  // Create / Edit modal state
  const [modalOpen, setModalOpen] = useState(false);
  const [editingRow, setEditingRow] = useState(null);
  const [duplicateWarnings, setDuplicateWarnings] = useState([]);

  const {
    register,
    handleSubmit,
    watch,
    reset,
    formState: { errors, isSubmitting },
  } = useForm({
    resolver: zodResolver(beneficiarySchema),
    defaultValues: {
      full_name: '',
      date_of_birth: '',
      gender: '',
      email: '',
      phone: '',
      guardian_name: '',
      guardian_phone: '',
      location_state: '',
      location_district: '',
      location_city: '',
      education_level: '',
      employment_status: '',
      status: 'active',
      engagement_risk: 'low',
      verification_status: 'pending_verification',
      assigned_coordinator_id: '',
      attendance_pct: '',
      engagement_pct: '',
      skills_csv: '',
      interests_csv: '',
      support_needs_csv: '',
    },
  });

  const watchedEmail = watch('email');
  const watchedPhone = watch('phone');
  const watchedName = watch('full_name');
  const watchedDob = watch('date_of_birth');

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [benRes, progList] = await Promise.all([
        listBeneficiaries({
          page,
          pageSize: PAGE_SIZE,
          search,
          status: statusFilter,
          programId: programFilter,
        }),
        listPrograms(),
      ]);
      setRows(benRes.data);
      setTotalCount(benRes.count);
      setPrograms(progList);

      if (isSuperAdmin) {
        const coords = await listActiveStaffByRole(ROLES.COORDINATOR).catch(() => []);
        setCoordinators(coords);
      }
    } catch (err) {
      setError(err.message || 'Unable to load beneficiaries.');
    } finally {
      setLoading(false);
    }
  }, [page, search, statusFilter, programFilter, isSuperAdmin]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  // Non-blocking duplicate detection while registering a new beneficiary
  useEffect(() => {
    if (!modalOpen || editingRow) {
      setDuplicateWarnings([]);
      return;
    }
    const timer = setTimeout(async () => {
      if (!watchedEmail && !watchedPhone && !(watchedName && watchedDob)) {
        setDuplicateWarnings([]);
        return;
      }
      try {
        const matches = await checkPotentialDuplicateBeneficiaries({
          email: watchedEmail,
          phone: watchedPhone,
          fullName: watchedName,
          dateOfBirth: watchedDob,
        });
        setDuplicateWarnings(matches);
      } catch {
        setDuplicateWarnings([]);
      }
    }, 350);
    return () => clearTimeout(timer);
  }, [modalOpen, editingRow, watchedEmail, watchedPhone, watchedName, watchedDob]);

  const openPassport = useCallback(async (beneficiaryId) => {
    setSelectedBeneficiaryId(beneficiaryId);
    setPassportLoading(true);
    setError(null);
    try {
      const bundle = await fetchBeneficiaryPassportBundle(beneficiaryId, { includeFollowUps: true });
      setPassportBundle(bundle);
    } catch (err) {
      setError(err.message || 'Unable to load Digital Beneficiary Passport.');
    } finally {
      setPassportLoading(false);
    }
  }, []);

  const openCreateModal = () => {
    setEditingRow(null);
    setDuplicateWarnings([]);
    reset({
      full_name: '',
      date_of_birth: '',
      gender: '',
      email: '',
      phone: '',
      guardian_name: '',
      guardian_phone: '',
      location_state: '',
      location_district: '',
      location_city: '',
      education_level: '',
      employment_status: '',
      status: 'active',
      engagement_risk: 'low',
      verification_status: 'pending_verification',
      assigned_coordinator_id: '',
      attendance_pct: '',
      engagement_pct: '',
      skills_csv: '',
      interests_csv: '',
      support_needs_csv: '',
    });
    setModalOpen(true);
  };

  const openEditModal = (row) => {
    const meta = row.metadata || {};
    setEditingRow(row);
    setDuplicateWarnings([]);
    reset({
      full_name: row.full_name || '',
      date_of_birth: row.date_of_birth || '',
      gender: row.gender || '',
      email: row.email || '',
      phone: row.phone || '',
      guardian_name: row.guardian_name || '',
      guardian_phone: row.guardian_phone || '',
      location_state: row.location_state || '',
      location_district: row.location_district || '',
      location_city: row.location_city || '',
      education_level: row.education_level || '',
      employment_status: meta.employment_status || '',
      status: row.status || 'active',
      engagement_risk: row.engagement_risk || 'low',
      verification_status: row.verification_status || 'pending_verification',
      assigned_coordinator_id: row.assigned_coordinator_id || '',
      attendance_pct: meta.attendance_pct ?? '',
      engagement_pct: meta.engagement_pct ?? '',
      skills_csv: joinCsvTags(meta.skills),
      interests_csv: joinCsvTags(meta.interests),
      support_needs_csv: joinCsvTags(meta.support_needs),
    });
    setModalOpen(true);
  };

  const onSubmitForm = async (values) => {
    setError(null);
    setSuccessMsg(null);
    try {
      if (editingRow) {
        const updated = await updateBeneficiary(
          editingRow.id,
          values,
          editingRow.metadata || {},
          { isSuperAdmin }
        );
        setSuccessMsg(`Updated beneficiary ${updated.nirmaan_id} (${updated.full_name}).`);
        if (selectedBeneficiaryId === updated.id) {
          await openPassport(updated.id);
        }
      } else {
        const created = await createBeneficiary(values, { isSuperAdmin });
        setSuccessMsg(
          `Registered ${created.full_name} with database-generated ID ${created.nirmaan_id}.`
        );
      }
      setModalOpen(false);
      await loadData();
    } catch (err) {
      setError(err.message || 'Unable to save beneficiary.');
    }
  };

  return (
    <div className="space-y-5">
      {error && (
        <AlertBanner variant="error" title="Beneficiary Error">
          {error}
        </AlertBanner>
      )}
      {successMsg && (
        <AlertBanner variant="success" title="Saved">
          {successMsg}
        </AlertBanner>
      )}

      {/* Digital Beneficiary Passport View */}
      {selectedBeneficiaryId ? (
        <div className="space-y-4">
          <button
            type="button"
            onClick={() => {
              setSelectedBeneficiaryId(null);
              setPassportBundle(null);
            }}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Back to Beneficiaries
          </button>

          {passportLoading || !passportBundle?.beneficiary ? (
            <TableSkeleton rows={4} cols={3} />
          ) : (
            <DigitalPassportView
              beneficiary={passportBundle.beneficiary}
              enrollments={passportBundle.enrollments}
              assessments={passportBundle.assessments}
              referrals={passportBundle.referrals}
              followUps={passportBundle.followUps}
              programs={programs}
              isStaff
              canEdit={canEdit}
              canCreateReferral={canCreateReferral}
              onEditBeneficiary={() => openEditModal(passportBundle.beneficiary)}
              onStartReferral={(rec) =>
                onInitiateReferralFromPassport?.({
                  beneficiaryId: passportBundle.beneficiary.id,
                  targetProgramId: rec.program.id,
                  enrollments: passportBundle.enrollments,
                  recommendation: rec,
                })
              }
            />
          )}
        </div>
      ) : (
        <>
          {/* Filter & Action Toolbar */}
          <div className="flex flex-col justify-between gap-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-xs lg:flex-row lg:items-center">
            <div className="flex flex-1 flex-wrap items-center gap-3">
              <div className="relative min-w-[220px] flex-1">
                <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
                <input
                  type="text"
                  value={search}
                  onChange={(e) => {
                    setSearch(e.target.value);
                    setPage(1);
                  }}
                  placeholder="Search by name or Nirmaan ID (NIR-...)"
                  className="w-full rounded-lg border border-slate-300 py-2 pl-9 pr-3 text-sm focus:border-indigo-700 focus:outline-none"
                />
              </div>

              <select
                value={statusFilter}
                onChange={(e) => {
                  setStatusFilter(e.target.value);
                  setPage(1);
                }}
                aria-label="Filter by status"
                className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-700 focus:border-indigo-700 focus:outline-none"
              >
                <option value="">All statuses</option>
                <option value="active">Active</option>
                <option value="graduated">Graduated</option>
                <option value="inactive">Inactive</option>
                <option value="archived">Archived</option>
              </select>

              <select
                value={programFilter}
                onChange={(e) => {
                  setProgramFilter(e.target.value);
                  setPage(1);
                }}
                aria-label="Filter by program"
                className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-700 focus:border-indigo-700 focus:outline-none"
              >
                <option value="">All programs</option>
                {programs.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </select>
            </div>

            {canRegister && (
              <button
                type="button"
                onClick={openCreateModal}
                className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-slate-900 px-4 py-2 text-sm font-semibold text-white hover:bg-slate-800"
              >
                <Plus className="h-4 w-4" />
                Register Beneficiary
              </button>
            )}
          </div>

          {/* Beneficiaries Table */}
          {loading ? (
            <TableSkeleton rows={6} cols={6} />
          ) : rows.length === 0 ? (
            <EmptyState
              icon={Users}
              title="No Beneficiaries Found"
              description="No beneficiary records match your current role scope and search filters."
              action={
                canRegister && (
                  <button
                    type="button"
                    onClick={openCreateModal}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    Register First Beneficiary
                  </button>
                )
              }
            />
          ) : (
            <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xs">
              <div className="overflow-x-auto">
                <table className="min-w-full divide-y divide-slate-200 text-left text-sm">
                  <thead className="bg-slate-50 text-xs font-semibold uppercase text-slate-500">
                    <tr>
                      <th className="px-5 py-3">Nirmaan ID</th>
                      <th className="px-5 py-3">Full Name</th>
                      <th className="px-5 py-3">Verification</th>
                      <th className="px-5 py-3">Status</th>
                      <th className="px-5 py-3">Risk</th>
                      <th className="px-5 py-3 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {rows.map((row) => (
                      <tr key={row.id} className="hover:bg-slate-50/70">
                        <td className="px-5 py-3.5 font-mono text-xs font-semibold text-indigo-800">
                          {row.nirmaan_id}
                        </td>
                        <td className="px-5 py-3.5">
                          <p className="font-semibold text-slate-900">{row.full_name}</p>
                          <p className="text-xs text-slate-500">
                            {row.email || row.phone || row.location_city || '—'}
                          </p>
                        </td>
                        <td className="px-5 py-3.5">
                          <LifecycleStatusBadge status={row.verification_status} />
                        </td>
                        <td className="px-5 py-3.5">
                          <LifecycleStatusBadge status={row.status} />
                        </td>
                        <td className="px-5 py-3.5">
                          <LifecycleStatusBadge status={row.engagement_risk} />
                        </td>
                        <td className="px-5 py-3.5 text-right">
                          <div className="inline-flex items-center gap-2">
                            <button
                              type="button"
                              onClick={() => openPassport(row.id)}
                              className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50"
                            >
                              <Eye className="h-3.5 w-3.5" />
                              Passport
                            </button>
                            {canEdit && (
                              <button
                                type="button"
                                onClick={() => openEditModal(row)}
                                className="rounded-lg border border-slate-200 px-2.5 py-1 text-xs font-medium text-indigo-700 hover:bg-indigo-50"
                              >
                                Edit
                              </button>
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
        </>
      )}

      {/* Register / Edit Beneficiary Modal */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <div className="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-2xl border border-slate-200 bg-white p-6 shadow-xl">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-lg font-semibold text-slate-900">
                  {editingRow
                    ? `Edit Beneficiary (${editingRow.nirmaan_id})`
                    : 'Register New Beneficiary'}
                </h3>
                <p className="text-xs text-slate-500">
                  {editingRow
                    ? 'Nirmaan ID is immutable and preserved.'
                    : 'A unique Nirmaan ID (NIR-YYYY-NNNNNN) will be generated automatically by PostgreSQL.'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                aria-label="Close modal"
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {duplicateWarnings.length > 0 && (
              <div className="mt-4 rounded-xl border border-amber-300 bg-amber-50 p-3.5 text-xs text-amber-900">
                <div className="flex items-center gap-2 font-semibold">
                  <AlertTriangle className="h-4 w-4 text-amber-700" />
                  Possible Duplicate Beneficiary Detected (Manual Review Advised)
                </div>
                <ul className="mt-1.5 space-y-1 pl-6 list-disc">
                  {duplicateWarnings.map((dup) => (
                    <li key={dup.id}>
                      <span className="font-mono font-semibold">{dup.nirmaan_id}</span> —{' '}
                      {dup.full_name} ({dup.matchReason})
                    </li>
                  ))}
                </ul>
              </div>
            )}

            <form onSubmit={handleSubmit(onSubmitForm)} className="mt-5 space-y-4">
              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label className="block text-xs font-medium text-slate-700">Full name *</label>
                  <input
                    type="text"
                    className="mt-1 block w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                    {...register('full_name')}
                  />
                  {errors.full_name && (
                    <p className="mt-1 text-xs text-rose-600">{errors.full_name.message}</p>
                  )}
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-700">Date of birth</label>
                  <input
                    type="date"
                    className="mt-1 block w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                    {...register('date_of_birth')}
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-700">Gender</label>
                  <select
                    className="mt-1 block w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
                    {...register('gender')}
                  >
                    <option value="">Select</option>
                    <option value="female">Female</option>
                    <option value="male">Male</option>
                    <option value="non_binary">Non-binary</option>
                    <option value="prefer_not_to_say">Prefer not to say</option>
                    <option value="other">Other</option>
                  </select>
                </div>

                <div>
                  <label
                    htmlFor="ben-education-level"
                    className="block text-xs font-medium text-slate-700"
                  >
                    Education level
                  </label>
                  <select
                    id="ben-education-level"
                    className="mt-1 block w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
                    {...register('education_level')}
                  >
                    <option value="">Not specified</option>
                    {EDUCATION_LEVELS.map((ed) => (
                      <option key={ed.value} value={ed.value}>
                        {ed.label}
                      </option>
                    ))}
                    {editingRow?.education_level &&
                      !EDUCATION_LEVELS.some((ed) => ed.value === editingRow.education_level) && (
                        <option value={editingRow.education_level}>
                          {editingRow.education_level}
                        </option>
                      )}
                  </select>
                </div>

                <div>
                  <label
                    htmlFor="ben-employment-status"
                    className="block text-xs font-medium text-slate-700"
                  >
                    Employment status
                  </label>
                  <select
                    id="ben-employment-status"
                    className="mt-1 block w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
                    {...register('employment_status')}
                  >
                    <option value="">Not specified</option>
                    {EMPLOYMENT_STATUSES.map((emp) => (
                      <option key={emp.value} value={emp.value}>
                        {emp.label}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-700">Email</label>
                  <input
                    type="email"
                    className="mt-1 block w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                    {...register('email')}
                  />
                  {errors.email && (
                    <p className="mt-1 text-xs text-rose-600">{errors.email.message}</p>
                  )}
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-700">Phone</label>
                  <input
                    type="tel"
                    className="mt-1 block w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                    {...register('phone')}
                  />
                  {errors.phone && (
                    <p className="mt-1 text-xs text-rose-600">{errors.phone.message}</p>
                  )}
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-700">Guardian name</label>
                  <input
                    type="text"
                    className="mt-1 block w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                    {...register('guardian_name')}
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-700">Guardian phone</label>
                  <input
                    type="tel"
                    className="mt-1 block w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                    {...register('guardian_phone')}
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-700">City</label>
                  <input
                    type="text"
                    className="mt-1 block w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                    {...register('location_city')}
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-700">District / State</label>
                  <div className="mt-1 grid grid-cols-2 gap-2">
                    <input
                      type="text"
                      placeholder="District"
                      className="block w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                      {...register('location_district')}
                    />
                    <input
                      type="text"
                      placeholder="State"
                      className="block w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                      {...register('location_state')}
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-700">Lifecycle status</label>
                  <select
                    className="mt-1 block w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
                    {...register('status')}
                  >
                    <option value="active">Active</option>
                    <option value="graduated">Graduated</option>
                    <option value="inactive">Inactive</option>
                    <option value="archived">Archived</option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-700">Engagement risk</label>
                  <select
                    className="mt-1 block w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
                    {...register('engagement_risk')}
                  >
                    <option value="low">Low</option>
                    <option value="medium">Medium</option>
                    <option value="high">High</option>
                  </select>
                </div>

                {isSuperAdmin && (
                  <>
                    <div>
                      <label className="block text-xs font-medium text-slate-700">
                        Verification status (Super Admin)
                      </label>
                      <select
                        className="mt-1 block w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
                        {...register('verification_status')}
                      >
                        <option value="pending_verification">Pending Verification</option>
                        <option value="verified">Verified</option>
                        <option value="rejected">Rejected</option>
                      </select>
                    </div>

                    <div>
                      <label className="block text-xs font-medium text-slate-700">
                        Assigned Coordinator (Super Admin)
                      </label>
                      <select
                        className="mt-1 block w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
                        {...register('assigned_coordinator_id')}
                      >
                        <option value="">Unassigned</option>
                        {coordinators.map((c) => (
                          <option key={c.id} value={c.id}>
                            {c.full_name} ({c.email})
                          </option>
                        ))}
                      </select>
                    </div>
                  </>
                )}

                <div>
                  <label className="block text-xs font-medium text-slate-700">
                    Attendance % (optional, for Risk Indicator)
                  </label>
                  <input
                    type="number"
                    min={0}
                    max={100}
                    placeholder="0-100"
                    className="mt-1 block w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                    {...register('attendance_pct')}
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-700">
                    Engagement % (optional, for Risk Indicator)
                  </label>
                  <input
                    type="number"
                    min={0}
                    max={100}
                    placeholder="0-100"
                    className="mt-1 block w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                    {...register('engagement_pct')}
                  />
                </div>
              </div>

              <div className="grid gap-4 sm:grid-cols-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700">
                    Skills (comma-separated)
                  </label>
                  <input
                    type="text"
                    placeholder="python, excel"
                    className="mt-1 block w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                    {...register('skills_csv')}
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700">
                    Interests (comma-separated)
                  </label>
                  <input
                    type="text"
                    placeholder="it, retail"
                    className="mt-1 block w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                    {...register('interests_csv')}
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700">
                    Support needs (comma-separated)
                  </label>
                  <input
                    type="text"
                    placeholder="mentoring, scholarship"
                    className="mt-1 block w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                    {...register('support_needs_csv')}
                  />
                </div>
              </div>

              <div className="flex justify-end gap-2.5 border-t border-slate-200 pt-4">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isSubmitting}
                  className="inline-flex items-center gap-2 rounded-lg bg-slate-900 px-4 py-2 text-sm font-semibold text-white hover:bg-slate-800 disabled:opacity-60"
                >
                  {isSubmitting && <Loader2 className="h-4 w-4 animate-spin" />}
                  {editingRow ? 'Save changes' : 'Register beneficiary'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
