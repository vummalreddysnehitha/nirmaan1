import { useCallback, useEffect, useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { BookOpen, Edit3, Loader2, Plus, Search, X } from 'lucide-react';
import { AlertBanner } from '../../components/common/AlertBanner';
import { EmptyState } from '../../components/common/EmptyState';
import {
  LifecycleStatusBadge,
  ProgramCategoryBadge,
  formatEnumLabel,
} from '../../components/common/LifecycleBadges';
import {
  EDUCATION_LEVELS,
  EMPLOYMENT_STATUSES,
  getEducationLabel,
  getEmploymentStatusLabel,
} from '../../utils/eligibilityEngine';
import { TableSkeleton } from '../../components/common/TableSkeleton';
import { listActiveStaffByRole } from '../../services/beneficiariesService';
import { listEnrollments } from '../../services/enrollmentsService';
import { createProgram, listPrograms, updateProgram } from '../../services/programsService';
import { joinCsvTags } from '../../services/serviceUtils';
import { PERMISSIONS, ROLES, hasPermission } from '../../utils/rolePermissions';
import { programSchema } from '../../utils/validationSchemas';

export function ProgramsSection({ user, role }) {
  const isSuperAdmin = role === ROLES.SUPER_ADMIN;
  const canCreate = hasPermission(role, PERMISSIONS.CREATE_PROGRAMS);
  const canManageAssigned = hasPermission(role, PERMISSIONS.MANAGE_ASSIGNED_PROGRAMS);

  const [programs, setPrograms] = useState([]);
  const [programManagers, setProgramManagers] = useState([]);
  const [enrollmentStats, setEnrollmentStats] = useState({});
  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState('');

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [successMsg, setSuccessMsg] = useState(null);

  const [modalOpen, setModalOpen] = useState(false);
  const [editingProgram, setEditingProgram] = useState(null);
  const [detailProgram, setDetailProgram] = useState(null);

  const {
    register,
    handleSubmit,
    reset,
    formState: { errors, isSubmitting },
  } = useForm({
    resolver: zodResolver(programSchema),
    defaultValues: {
      code: '',
      name: '',
      category: 'school_adoption',
      description: '',
      program_manager_id: '',
      status: 'active',
      start_date: '',
      end_date: '',
      capacity: '',
      min_age: '',
      max_age: '',
      required_skills_csv: '',
      target_interests_csv: '',
      support_tags_csv: '',
    },
  });

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [progList, enrRes] = await Promise.all([
        listPrograms({ category: categoryFilter, status: statusFilter, search }),
        listEnrollments({ page: 1, pageSize: 500 }),
      ]);
      setPrograms(progList);

      const statsMap = {};
      (enrRes.data || []).forEach((e) => {
        if (!statsMap[e.program_id]) {
          statsMap[e.program_id] = { total: 0, active: 0, completed: 0 };
        }
        statsMap[e.program_id].total += 1;
        if (['enrolled', 'in_progress'].includes(e.status)) statsMap[e.program_id].active += 1;
        if (e.status === 'completed') statsMap[e.program_id].completed += 1;
      });
      setEnrollmentStats(statsMap);

      if (isSuperAdmin) {
        const pms = await listActiveStaffByRole(ROLES.PROGRAM_MANAGER).catch(() => []);
        setProgramManagers(pms);
      }
    } catch (err) {
      setError(err.message || 'Unable to load programs.');
    } finally {
      setLoading(false);
    }
  }, [categoryFilter, statusFilter, search, isSuperAdmin]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const canEditProgram = (prog) => {
    if (isSuperAdmin) return true;
    if (canManageAssigned && prog.program_manager_id === user?.id) return true;
    return false;
  };

  const openCreateModal = () => {
    setEditingProgram(null);
    reset({
      code: '',
      name: '',
      category: 'school_adoption',
      description: '',
      program_manager_id: '',
      status: 'active',
      start_date: '',
      end_date: '',
      capacity: '',
      min_age: '',
      max_age: '',
      required_skills_csv: '',
      target_interests_csv: '',
      support_tags_csv: '',
      required_categories: [],
      min_education_level: '',
      allowed_education_levels: [],
      allowed_states_csv: '',
      allowed_districts_csv: '',
      allowed_employment_statuses: [],
      require_verified: false,
      require_passed_assessment: false,
    });
    setModalOpen(true);
  };

  const openEditModal = (prog) => {
    const crit = prog.eligibility_criteria || {};
    setEditingProgram(prog);
    reset({
      code: prog.code || '',
      name: prog.name || '',
      category: prog.category || 'school_adoption',
      description: prog.description || '',
      program_manager_id: prog.program_manager_id || '',
      status: prog.status || 'active',
      start_date: prog.start_date || '',
      end_date: prog.end_date || '',
      capacity: prog.capacity ?? '',
      min_age: crit.min_age ?? '',
      max_age: crit.max_age ?? '',
      required_skills_csv: joinCsvTags(crit.required_skills),
      target_interests_csv: joinCsvTags(crit.target_interests),
      support_tags_csv: joinCsvTags(crit.support_tags),
      required_categories: Array.isArray(crit.required_categories) ? crit.required_categories : [],
      min_education_level: crit.min_education_level || '',
      allowed_education_levels: Array.isArray(crit.allowed_education_levels)
        ? crit.allowed_education_levels
        : [],
      allowed_states_csv: joinCsvTags(crit.allowed_states),
      allowed_districts_csv: joinCsvTags(crit.allowed_districts),
      allowed_employment_statuses: Array.isArray(crit.allowed_employment_statuses)
        ? crit.allowed_employment_statuses
        : [],
      require_verified: Boolean(crit.require_verified),
      require_passed_assessment: Boolean(crit.require_passed_assessment),
    });
    setModalOpen(true);
  };

  const onSubmit = async (values) => {
    setError(null);
    setSuccessMsg(null);
    try {
      if (editingProgram) {
        const updated = await updateProgram(editingProgram.id, values, { isSuperAdmin });
        setSuccessMsg(`Updated program ${updated.code} — ${updated.name}.`);
      } else {
        const created = await createProgram(values);
        setSuccessMsg(`Created program ${created.code} — ${created.name}.`);
      }
      setModalOpen(false);
      await loadData();
    } catch (err) {
      setError(err.message || 'Could not save program.');
    }
  };

  const getPmLabel = (pmId) => {
    if (!pmId) return 'Unassigned';
    if (pmId === user?.id) return 'You (Assigned PM)';
    const match = programManagers.find((pm) => pm.id === pmId);
    return match ? match.full_name : `${pmId.slice(0, 8)}...`;
  };

  return (
    <div className="space-y-5">
      {error && (
        <AlertBanner variant="error" title="Program Error">
          {error}
        </AlertBanner>
      )}
      {successMsg && (
        <AlertBanner variant="success" title="Saved">
          {successMsg}
        </AlertBanner>
      )}

      {/* Toolbar */}
      <div className="flex flex-col justify-between gap-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-xs lg:flex-row lg:items-center">
        <div className="flex flex-1 flex-wrap items-center gap-3">
          <div className="relative min-w-[200px] flex-1">
            <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search program name or code..."
              className="w-full rounded-lg border border-slate-300 py-2 pl-9 pr-3 text-sm focus:border-indigo-700 focus:outline-none"
            />
          </div>

          <select
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value)}
            aria-label="Filter by category"
            className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-700"
          >
            <option value="">All categories</option>
            <option value="school_adoption">School Adoption</option>
            <option value="skill_development">Skill Development</option>
            <option value="impact_hiring">Impact Hiring</option>
            <option value="other">Other</option>
          </select>

          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            aria-label="Filter by status"
            className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-700"
          >
            <option value="">All statuses</option>
            <option value="active">Active</option>
            <option value="draft">Draft</option>
            <option value="paused">Paused</option>
            <option value="completed">Completed</option>
            <option value="archived">Archived</option>
          </select>
        </div>

        {canCreate && (
          <button
            type="button"
            onClick={openCreateModal}
            className="nirmaan-btn-primary inline-flex items-center justify-center gap-1.5 px-4 py-2 text-sm"
          >
            <Plus className="h-4 w-4" />
            Create Program
          </button>
        )}
      </div>

      {loading ? (
        <TableSkeleton rows={5} cols={6} />
      ) : programs.length === 0 ? (
        <EmptyState
          icon={BookOpen}
          title="No Programs Found"
          description="No programs match the current filters or visibility scope."
        />
      ) : (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {programs.map((prog) => {
            const stats = enrollmentStats[prog.id] || { total: 0, active: 0, completed: 0 };
            return (
              <div
                key={prog.id}
                className="flex flex-col justify-between rounded-2xl border border-slate-200 bg-white p-5 shadow-xs"
              >
                <div>
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <span className="font-mono text-xs font-semibold text-indigo-700">
                        {prog.code}
                      </span>
                      <h3 className="mt-1 text-base font-semibold text-slate-900">{prog.name}</h3>
                    </div>
                    <LifecycleStatusBadge status={prog.status} />
                  </div>

                  <div className="mt-2.5 flex flex-wrap items-center gap-2">
                    <ProgramCategoryBadge category={prog.category} />
                    <span className="text-xs text-slate-500">PM: {getPmLabel(prog.program_manager_id)}</span>
                  </div>

                  {prog.description && (
                    <p className="mt-3 line-clamp-2 text-xs leading-relaxed text-slate-600">
                      {prog.description}
                    </p>
                  )}

                  <div className="mt-4 grid grid-cols-3 gap-2 rounded-xl border border-slate-100 bg-slate-50 p-3 text-center text-xs">
                    <div>
                      <p className="text-slate-500">Total</p>
                      <p className="mt-0.5 font-bold text-slate-900">{stats.total}</p>
                    </div>
                    <div>
                      <p className="text-slate-500">Active</p>
                      <p className="mt-0.5 font-bold text-indigo-700">{stats.active}</p>
                    </div>
                    <div>
                      <p className="text-slate-500">Completed</p>
                      <p className="mt-0.5 font-bold text-emerald-700">{stats.completed}</p>
                    </div>
                  </div>
                </div>

                <div className="mt-4 flex items-center justify-between border-t border-slate-100 pt-3">
                  <button
                    type="button"
                    onClick={() => setDetailProgram(prog)}
                    className="text-xs font-semibold text-slate-700 hover:text-slate-900"
                  >
                    View details
                  </button>
                  {canEditProgram(prog) && (
                    <button
                      type="button"
                      onClick={() => openEditModal(prog)}
                      className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1 text-xs font-medium text-indigo-700 hover:bg-indigo-50"
                    >
                      <Edit3 className="h-3.5 w-3.5" />
                      Edit
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Program Details Modal */}
      {detailProgram && (
        <div className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-slate-900/50 p-4">
          <div className="max-h-[90vh] w-full max-w-lg overflow-y-auto overscroll-contain rounded-2xl border border-slate-200 bg-white p-6 shadow-xl">
            <div className="flex items-start justify-between">
              <div>
                <span className="font-mono text-xs font-semibold text-indigo-700">
                  {detailProgram.code}
                </span>
                <h3 className="mt-1 text-lg font-semibold text-slate-900">{detailProgram.name}</h3>
              </div>
              <button
                type="button"
                onClick={() => setDetailProgram(null)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <div className="mt-4 space-y-3 text-xs text-slate-600">
              <div className="flex flex-wrap gap-2">
                <ProgramCategoryBadge category={detailProgram.category} />
                <LifecycleStatusBadge status={detailProgram.status} />
              </div>
              <p>{detailProgram.description || 'No description provided.'}</p>
              <div className="grid grid-cols-2 gap-3 rounded-xl border border-slate-200 bg-slate-50 p-3">
                <div>
                  <span className="text-slate-500">Capacity</span>
                  <p className="font-semibold text-slate-900">
                    {detailProgram.capacity || 'Unlimited'}
                  </p>
                </div>
                <div>
                  <span className="text-slate-500">Schedule</span>
                  <p className="font-semibold text-slate-900">
                    {detailProgram.start_date || '—'} to {detailProgram.end_date || '—'}
                  </p>
                </div>
              </div>
              <div>
                <p className="font-semibold text-slate-800">Configured Eligibility Criteria</p>
                {Object.keys(detailProgram.eligibility_criteria || {}).length === 0 ? (
                  <p className="mt-1 rounded-lg border border-dashed border-slate-200 bg-slate-50 p-3 text-slate-500">
                    No eligibility criteria configured yet.
                  </p>
                ) : (
                  <div className="mt-2 grid gap-2 rounded-xl border border-slate-200 bg-slate-50 p-3 sm:grid-cols-2">
                    {(detailProgram.eligibility_criteria.min_age !== undefined ||
                      detailProgram.eligibility_criteria.max_age !== undefined) && (
                      <div>
                        <span className="text-slate-500">Age Range:</span>{' '}
                        <strong className="text-slate-900">
                          {detailProgram.eligibility_criteria.min_age ?? 'Any'} –{' '}
                          {detailProgram.eligibility_criteria.max_age ?? 'Any'}
                        </strong>
                      </div>
                    )}
                    {detailProgram.eligibility_criteria.min_education_level && (
                      <div>
                        <span className="text-slate-500">Min Education:</span>{' '}
                        <strong className="text-slate-900">
                          {getEducationLabel(detailProgram.eligibility_criteria.min_education_level)}
                        </strong>
                      </div>
                    )}
                    {detailProgram.eligibility_criteria.allowed_education_levels?.length > 0 && (
                      <div className="sm:col-span-2">
                        <span className="text-slate-500">Allowed Education Levels:</span>{' '}
                        <strong className="text-slate-900">
                          {detailProgram.eligibility_criteria.allowed_education_levels
                            .map((e) => getEducationLabel(e))
                            .join(', ')}
                        </strong>
                      </div>
                    )}
                    {detailProgram.eligibility_criteria.allowed_states?.length > 0 && (
                      <div>
                        <span className="text-slate-500">Allowed States:</span>{' '}
                        <strong className="text-slate-900">
                          {detailProgram.eligibility_criteria.allowed_states.join(', ')}
                        </strong>
                      </div>
                    )}
                    {detailProgram.eligibility_criteria.allowed_districts?.length > 0 && (
                      <div>
                        <span className="text-slate-500">Allowed Districts:</span>{' '}
                        <strong className="text-slate-900">
                          {detailProgram.eligibility_criteria.allowed_districts.join(', ')}
                        </strong>
                      </div>
                    )}
                    {detailProgram.eligibility_criteria.allowed_employment_statuses?.length > 0 && (
                      <div className="sm:col-span-2">
                        <span className="text-slate-500">Allowed Employment Statuses:</span>{' '}
                        <strong className="text-slate-900">
                          {detailProgram.eligibility_criteria.allowed_employment_statuses
                            .map((s) => getEmploymentStatusLabel(s))
                            .join(', ')}
                        </strong>
                      </div>
                    )}
                    {detailProgram.eligibility_criteria.required_categories?.length > 0 && (
                      <div className="sm:col-span-2">
                        <span className="text-slate-500">Prerequisite Categories:</span>{' '}
                        <strong className="text-slate-900">
                          {detailProgram.eligibility_criteria.required_categories
                            .map((c) => formatEnumLabel(c))
                            .join(', ')}
                        </strong>
                      </div>
                    )}
                    {detailProgram.eligibility_criteria.required_skills?.length > 0 && (
                      <div className="sm:col-span-2">
                        <span className="text-slate-500">Required Skills:</span>{' '}
                        <strong className="text-slate-900">
                          {detailProgram.eligibility_criteria.required_skills.join(', ')}
                        </strong>
                      </div>
                    )}
                    {detailProgram.eligibility_criteria.target_interests?.length > 0 && (
                      <div>
                        <span className="text-slate-500">Target Interests:</span>{' '}
                        <strong className="text-slate-900">
                          {detailProgram.eligibility_criteria.target_interests.join(', ')}
                        </strong>
                      </div>
                    )}
                    {detailProgram.eligibility_criteria.support_tags?.length > 0 && (
                      <div>
                        <span className="text-slate-500">Support Tags:</span>{' '}
                        <strong className="text-slate-900">
                          {detailProgram.eligibility_criteria.support_tags.join(', ')}
                        </strong>
                      </div>
                    )}
                    {detailProgram.eligibility_criteria.require_verified && (
                      <div>
                        <strong className="text-teal-700">Verified Identity Required</strong>
                      </div>
                    )}
                    {detailProgram.eligibility_criteria.require_passed_assessment && (
                      <div>
                        <strong className="text-indigo-700">Passed Assessment Required</strong>
                      </div>
                    )}
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Create / Edit Program Modal */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-slate-900/50 p-4">
          <div className="max-h-[90vh] w-full max-w-2xl overflow-y-auto overscroll-contain rounded-2xl border border-slate-200 bg-white p-6 shadow-xl">
            <div className="flex items-center justify-between">
              <h3 className="text-lg font-semibold text-slate-900">
                {editingProgram ? `Edit Program (${editingProgram.code})` : 'Create Program'}
              </h3>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <form onSubmit={handleSubmit(onSubmit)} className="mt-5 space-y-4">
              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label className="block text-xs font-medium text-slate-700">Code *</label>
                  <input
                    type="text"
                    placeholder="SKL-TECH-01"
                    className="mt-1 block w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-sm uppercase"
                    {...register('code')}
                  />
                  {errors.code && (
                    <p className="mt-1 text-xs text-rose-600">{errors.code.message}</p>
                  )}
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-700">Program Name *</label>
                  <input
                    type="text"
                    className="mt-1 block w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                    {...register('name')}
                  />
                  {errors.name && (
                    <p className="mt-1 text-xs text-rose-600">{errors.name.message}</p>
                  )}
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-700">Category *</label>
                  <select
                    className="mt-1 block w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
                    {...register('category')}
                  >
                    <option value="school_adoption">School Adoption</option>
                    <option value="skill_development">Skill Development</option>
                    <option value="impact_hiring">Impact Hiring</option>
                    <option value="other">Other</option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-700">Status</label>
                  <select
                    className="mt-1 block w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
                    {...register('status')}
                  >
                    <option value="active">Active</option>
                    <option value="draft">Draft</option>
                    <option value="paused">Paused</option>
                    <option value="completed">Completed</option>
                    <option value="archived">Archived</option>
                  </select>
                </div>

                {isSuperAdmin && (
                  <div>
                    <label className="block text-xs font-medium text-slate-700">
                      Program Manager (Super Admin)
                    </label>
                    <select
                      className="mt-1 block w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
                      {...register('program_manager_id')}
                    >
                      <option value="">Unassigned</option>
                      {programManagers.map((pm) => (
                        <option key={pm.id} value={pm.id}>
                          {pm.full_name} ({pm.email})
                        </option>
                      ))}
                    </select>
                  </div>
                )}

                <div>
                  <label className="block text-xs font-medium text-slate-700">Capacity</label>
                  <input
                    type="number"
                    min={1}
                    className="mt-1 block w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                    {...register('capacity')}
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-700">Start Date</label>
                  <input
                    type="date"
                    className="mt-1 block w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                    {...register('start_date')}
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-700">End Date</label>
                  <input
                    type="date"
                    className="mt-1 block w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                    {...register('end_date')}
                  />
                  {errors.end_date && (
                    <p className="mt-1 text-xs text-rose-600">{errors.end_date.message}</p>
                  )}
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700">Description</label>
                <textarea
                  rows={2}
                  className="mt-1 block w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  {...register('description')}
                />
              </div>

              <div className="space-y-4 rounded-xl border border-slate-200 bg-slate-50 p-4">
                <div>
                  <p className="text-xs font-semibold text-slate-800">
                    Eligibility & Recommendation Criteria (Optional)
                  </p>
                  <p className="mt-0.5 text-[11px] text-slate-500">
                    Configure structured program rules without writing JSON. Missing beneficiary
                    fields trigger conditional review rather than automatic rejection.
                  </p>
                </div>

                <div className="grid gap-3 sm:grid-cols-2">
                  <div>
                    <label className="block text-xs font-medium text-slate-700">Min Age</label>
                    <input
                      type="number"
                      min={5}
                      max={100}
                      placeholder="e.g. 18"
                      className="mt-1 block w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm"
                      {...register('min_age')}
                    />
                    <p className="mt-0.5 text-[11px] text-slate-400">
                      Minimum beneficiary age in years.
                    </p>
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700">Max Age</label>
                    <input
                      type="number"
                      min={5}
                      max={100}
                      placeholder="e.g. 28"
                      className="mt-1 block w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm"
                      {...register('max_age')}
                    />
                    {errors.max_age && (
                      <p className="mt-0.5 text-xs text-rose-600">{errors.max_age.message}</p>
                    )}
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-700">
                    Minimum Education Level
                  </label>
                  <select
                    className="mt-1 block w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm"
                    {...register('min_education_level')}
                  >
                    <option value="">Any education level</option>
                    {EDUCATION_LEVELS.map((ed) => (
                      <option key={ed.value} value={ed.value}>
                        {ed.label}
                      </option>
                    ))}
                  </select>
                  <p className="mt-0.5 text-[11px] text-slate-400">
                    Requires beneficiaries to have at least this education tier.
                  </p>
                </div>

                <div>
                  <p className="block text-xs font-medium text-slate-700">
                    Allowed Education Levels (leave unchecked to allow all)
                  </p>
                  <div className="mt-1.5 grid grid-cols-2 gap-1.5 sm:grid-cols-3">
                    {EDUCATION_LEVELS.map((ed) => (
                      <label
                        key={ed.value}
                        className="flex items-center gap-1.5 text-[11px] text-slate-700"
                      >
                        <input
                          type="checkbox"
                          value={ed.value}
                          className="h-3.5 w-3.5 rounded border-slate-300"
                          {...register('allowed_education_levels')}
                        />
                        <span>{ed.label}</span>
                      </label>
                    ))}
                  </div>
                </div>

                <div className="grid gap-3 sm:grid-cols-2">
                  <div>
                    <label className="block text-xs font-medium text-slate-700">
                      Allowed States (comma-separated)
                    </label>
                    <input
                      type="text"
                      placeholder="telangana, maharashtra"
                      className="mt-1 block w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm"
                      {...register('allowed_states_csv')}
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700">
                      Allowed Districts (comma-separated)
                    </label>
                    <input
                      type="text"
                      placeholder="hyderabad, pune"
                      className="mt-1 block w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm"
                      {...register('allowed_districts_csv')}
                    />
                  </div>
                </div>

                <div>
                  <p className="block text-xs font-medium text-slate-700">
                    Allowed Employment Statuses (leave unchecked to allow all)
                  </p>
                  <div className="mt-1.5 grid grid-cols-2 gap-1.5 sm:grid-cols-3">
                    {EMPLOYMENT_STATUSES.map((emp) => (
                      <label
                        key={emp.value}
                        className="flex items-center gap-1.5 text-[11px] text-slate-700"
                      >
                        <input
                          type="checkbox"
                          value={emp.value}
                          className="h-3.5 w-3.5 rounded border-slate-300"
                          {...register('allowed_employment_statuses')}
                        />
                        <span>{emp.label}</span>
                      </label>
                    ))}
                  </div>
                </div>

                <div>
                  <p className="block text-xs font-medium text-slate-700">
                    Prerequisite Completed Program Tracks
                  </p>
                  <div className="mt-1.5 flex flex-wrap gap-3">
                    {['school_adoption', 'skill_development', 'impact_hiring', 'other'].map((cat) => (
                      <label
                        key={cat}
                        className="flex items-center gap-1.5 text-[11px] text-slate-700"
                      >
                        <input
                          type="checkbox"
                          value={cat}
                          className="h-3.5 w-3.5 rounded border-slate-300"
                          {...register('required_categories')}
                        />
                        <span>{formatEnumLabel(cat)}</span>
                      </label>
                    ))}
                  </div>
                </div>

                <div className="grid gap-3 sm:grid-cols-2">
                  <div>
                    <label className="block text-xs font-medium text-slate-700">
                      Required skills (comma-separated)
                    </label>
                    <input
                      type="text"
                      placeholder="excel, communication"
                      className="mt-1 block w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm"
                      {...register('required_skills_csv')}
                    />
                    <p className="mt-0.5 text-[11px] text-slate-400">
                      Mandatory skills for eligibility and 25% Skill Match.
                    </p>
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700">
                      Target interests (comma-separated, optional preference)
                    </label>
                    <input
                      type="text"
                      placeholder="it, retail"
                      className="mt-1 block w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm"
                      {...register('target_interests_csv')}
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-700">
                    Support tags (comma-separated, optional preference)
                  </label>
                  <input
                    type="text"
                    placeholder="mentoring, placement"
                    className="mt-1 block w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm"
                    {...register('support_tags_csv')}
                  />
                </div>

                <div className="flex flex-wrap gap-5 pt-1">
                  <label className="flex items-center gap-2 text-xs font-medium text-slate-700">
                    <input
                      type="checkbox"
                      className="h-4 w-4 rounded border-slate-300"
                      {...register('require_verified')}
                    />
                    <span>Require verified beneficiary identity</span>
                  </label>
                  <label className="flex items-center gap-2 text-xs font-medium text-slate-700">
                    <input
                      type="checkbox"
                      className="h-4 w-4 rounded border-slate-300"
                      {...register('require_passed_assessment')}
                    />
                    <span>Require at least one passed assessment</span>
                  </label>
                </div>
              </div>

              <div className="flex justify-end gap-2.5 border-t border-slate-200 pt-4">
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
                  className="nirmaan-btn-primary inline-flex items-center gap-2 px-4 py-2 text-sm disabled:opacity-60"
                >
                  {isSubmitting && <Loader2 className="h-4 w-4 animate-spin" />}
                  {editingProgram ? 'Save changes' : 'Create program'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
