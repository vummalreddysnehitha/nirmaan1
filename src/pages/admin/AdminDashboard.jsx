import { useCallback, useEffect, useMemo, useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import {
  Activity,
  BookOpen,
  BookOpenCheck,
  CalendarClock,
  Check,
  ClipboardCheck,
  Copy,
  GitPullRequest,
  LayoutDashboard,
  Link2,
  Loader2,
  Plus,
  RefreshCw,
  Settings,
  Sliders,
  UserCheck,
  UserPlus,
  Users,
  XCircle,
} from 'lucide-react';
import { DashboardLayout } from '../../components/layout/DashboardLayout';
import { AlertBanner } from '../../components/common/AlertBanner';
import { RoleBadge } from '../../components/common/StatusBadge';
import { OverviewSection } from './OverviewSection';
import { BeneficiariesSection } from './BeneficiariesSection';
import { ProgramsSection } from './ProgramsSection';
import { EnrollmentsSection } from './EnrollmentsSection';
import { ReferralsSection } from './ReferralsSection';
import { AssessmentsSection } from './AssessmentsSection';
import { FollowUpsSection } from './FollowUpsSection';
import { useAuth } from '../../hooks/useAuth';
import {
  adminToggleUserStatus,
  adminUpdateUserRole,
  createInvitation,
  fetchPlatformSettings,
  listAllProfiles,
  listAuditLogs,
  listInvitations,
  revokeInvitation,
  updatePlatformRegistrationMode,
} from '../../services/profileService';
import {
  ALL_ROLES,
  PERMISSIONS,
  ROLE_METADATA,
  ROLES,
  getAllowedInvitationRoles,
  hasPermission,
} from '../../utils/rolePermissions';
import { createInvitationSchema } from '../../utils/validationSchemas';
import { buildInvitationUrl } from '../../utils/invitationLinks';

export function AdminDashboard() {
  const { user, profile, role } = useAuth();
  const [activeSection, setActiveSection] = useState('overview');
  const [prefillReferral, setPrefillReferral] = useState(null);

  // Live data states for real auth/RBAC sections
  const [users, setUsers] = useState([]);
  const [invitations, setInvitations] = useState([]);
  const [auditLogs, setAuditLogs] = useState([]);
  const [platformConfig, setPlatformConfig] = useState({
    mode: 'invitation_only',
    allow_beneficiary_activation: true,
  });

  const [dataLoading, setDataLoading] = useState(false);
  const [actionError, setActionError] = useState(null);
  const [actionSuccess, setActionSuccess] = useState(null);
  const [generatedInvite, setGeneratedInvite] = useState(null);
  const [copiedCode, setCopiedCode] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);
  const [savingSettings, setSavingSettings] = useState(false);

  const canManageUsers = hasPermission(role, PERMISSIONS.MANAGE_USERS_AND_ROLES);
  const canViewAudit = hasPermission(role, PERMISSIONS.VIEW_AUDIT_LOGS);
  const canManageSettings = hasPermission(role, PERMISSIONS.MANAGE_PLATFORM_SETTINGS);
  const canCreateInvites = hasPermission(role, PERMISSIONS.CREATE_INVITATIONS);
  const allowedInviteRoles = useMemo(() => getAllowedInvitationRoles(role), [role]);

  const {
    register,
    handleSubmit,
    watch,
    reset: resetInviteForm,
    formState: { errors: inviteErrors, isSubmitting: creatingInvite },
  } = useForm({
    resolver: zodResolver(createInvitationSchema),
    defaultValues: {
      email: '',
      role: allowedInviteRoles[0] || ROLES.BENEFICIARY,
      expiresInHours: 72,
      beneficiaryId: '',
    },
  });

  const selectedInviteRole = watch('role');

  useEffect(() => {
    resetInviteForm({
      email: '',
      role: allowedInviteRoles[0] || ROLES.BENEFICIARY,
      expiresInHours: 72,
      beneficiaryId: '',
    });
  }, [allowedInviteRoles, resetInviteForm]);

  const navItems = useMemo(() => {
    const items = [
      { id: 'overview', label: 'Overview', icon: LayoutDashboard },
      {
        id: 'beneficiaries',
        label: hasPermission(role, PERMISSIONS.REGISTER_BENEFICIARIES)
          ? 'Beneficiaries & Passports'
          : 'Beneficiaries',
        icon: Users,
      },
      {
        id: 'programs',
        label: hasPermission(role, PERMISSIONS.MANAGE_ALL_PROGRAMS)
          ? 'Programs'
          : 'Programs',
        icon: BookOpen,
      },
      {
        id: 'enrollments',
        label: 'Enrollments',
        icon: BookOpenCheck,
      },
      {
        id: 'referrals',
        label: hasPermission(role, PERMISSIONS.REVIEW_REFERRALS)
          ? 'Referrals'
          : 'Referrals',
        icon: GitPullRequest,
      },
      {
        id: 'assessments',
        label: 'Assessments',
        icon: ClipboardCheck,
      },
      {
        id: 'followups',
        label: 'Follow-ups',
        icon: CalendarClock,
      },
    ];

    if (canCreateInvites || canManageUsers) {
      items.push({
        id: 'staff',
        label: canManageUsers ? 'Users & Invitations' : 'Invitations & Activation',
        icon: UserPlus,
      });
    }

    if (canViewAudit) {
      items.push({ id: 'audit', label: 'Audit Logs', icon: Activity });
    }

    if (canManageSettings) {
      items.push({ id: 'settings', label: 'Platform Settings', icon: Settings });
    }

    return items;
  }, [role, canCreateInvites, canManageUsers, canViewAudit, canManageSettings]);

  const loadSectionData = useCallback(async () => {
    setActionError(null);
    setDataLoading(true);
    try {
      if (activeSection === 'staff') {
        const tasks = [listInvitations()];
        if (canManageUsers) {
          tasks.push(listAllProfiles());
        }
        const [invList, userList] = await Promise.all(tasks);
        setInvitations(invList);
        if (userList) setUsers(userList);
      } else if (activeSection === 'audit' && canViewAudit) {
        const logs = await listAuditLogs(30);
        setAuditLogs(logs);
      } else if (activeSection === 'settings' && canManageSettings) {
        const cfg = await fetchPlatformSettings();
        setPlatformConfig(cfg);
      }
    } catch (err) {
      setActionError(err.message || 'Unable to load section data.');
    } finally {
      setDataLoading(false);
    }
  }, [activeSection, canManageUsers, canViewAudit, canManageSettings]);

  useEffect(() => {
    if (['staff', 'audit', 'settings'].includes(activeSection)) {
      loadSectionData();
    }
  }, [activeSection, loadSectionData]);

  const handleCreateInvitation = async (values) => {
    setActionError(null);
    setActionSuccess(null);
    setGeneratedInvite(null);
    setCopiedCode(false);
    try {
      const created = await createInvitation({
        email: values.email,
        role: values.role,
        expiresInHours: values.expiresInHours,
        beneficiaryId: values.role === ROLES.BENEFICIARY ? values.beneficiaryId : null,
      });
      setGeneratedInvite(created);
      setCopiedLink(false);
      setActionSuccess(
        `One-time invitation created for ${created.email}. Invitation emails are not sent automatically — copy and share the invite link or code securely (it will not be shown again).`
      );
      resetInviteForm({
        email: '',
        role: values.role,
        expiresInHours: 72,
        beneficiaryId: '',
      });
      await loadSectionData();
    } catch (err) {
      setActionError(err.message || 'Failed to create invitation.');
    }
  };

  const handleRevokeInvitation = async (inviteId) => {
    setActionError(null);
    try {
      await revokeInvitation(inviteId);
      setActionSuccess('Invitation revoked.');
      await loadSectionData();
    } catch (err) {
      setActionError(err.message || 'Could not revoke invitation.');
    }
  };

  const handleRoleChange = async (userId, newRole) => {
    setActionError(null);
    setActionSuccess(null);
    try {
      await adminUpdateUserRole(userId, newRole);
      setActionSuccess('User role updated and recorded in audit logs.');
      await loadSectionData();
    } catch (err) {
      setActionError(err.message || 'Could not update role.');
    }
  };

  const handleToggleStatus = async (userId, nextActive) => {
    setActionError(null);
    setActionSuccess(null);
    try {
      await adminToggleUserStatus(userId, nextActive);
      setActionSuccess(`Account ${nextActive ? 'activated' : 'deactivated'}.`);
      await loadSectionData();
    } catch (err) {
      setActionError(err.message || 'Could not update account status.');
    }
  };

  const handleSaveSettings = async (e) => {
    e.preventDefault();
    setSavingSettings(true);
    setActionError(null);
    setActionSuccess(null);
    try {
      const updated = await updatePlatformRegistrationMode({
        mode: platformConfig.mode,
        allowBeneficiaryActivation: platformConfig.allow_beneficiary_activation,
      });
      setPlatformConfig(updated);
      setActionSuccess('Platform registration policy updated.');
    } catch (err) {
      setActionError(err.message || 'Could not update platform settings.');
    } finally {
      setSavingSettings(false);
    }
  };

  const generatedInviteLink = useMemo(() => {
    if (!generatedInvite?.invitation_code) return '';
    return buildInvitationUrl({
      email: generatedInvite.email,
      role: generatedInvite.role,
      invitationCode: generatedInvite.invitation_code,
    });
  }, [generatedInvite]);

  const handleCopyInviteLink = async () => {
    if (!generatedInviteLink) return;
    try {
      await navigator.clipboard?.writeText(generatedInviteLink);
      setCopiedLink(true);
      setTimeout(() => setCopiedLink(false), 2000);
    } catch {
      setActionError('Unable to copy invite link automatically. Please copy the link manually.');
    }
  };

  const handleCopyCode = async () => {
    if (!generatedInvite?.invitation_code) return;
    try {
      await navigator.clipboard?.writeText(generatedInvite.invitation_code);
      setCopiedCode(true);
      setTimeout(() => setCopiedCode(false), 2000);
    } catch {
      setActionError('Unable to copy invitation code automatically. Please copy the code manually.');
    }
  };

  return (
    <DashboardLayout
      dashboardTitle="Admin Operations Workspace"
      dashboardSubtitle={`Signed in as ${ROLE_METADATA[role]?.label || role} — Role-governed administration`}
      navItems={navItems}
      activeSection={activeSection}
      onSelectSection={setActiveSection}
    >
      {actionError && (
        <AlertBanner variant="error" title="Action Failed" className="mb-5">
          {actionError}
        </AlertBanner>
      )}

      {actionSuccess && (
        <AlertBanner variant="success" title="Updated" className="mb-5">
          {actionSuccess}
        </AlertBanner>
      )}

      {/* SECTION: OVERVIEW */}
      {activeSection === 'overview' && (
        <OverviewSection
          profile={profile}
          role={role}
          onNavigateSection={(sec) => setActiveSection(sec)}
        />
      )}

      {/* SECTION: BENEFICIARIES & DIGITAL PASSPORT */}
      {activeSection === 'beneficiaries' && (
        <BeneficiariesSection
          role={role}
          onInitiateReferralFromPassport={(payload) => {
            setPrefillReferral(payload);
            setActiveSection('referrals');
          }}
        />
      )}

      {/* SECTION: PROGRAMS */}
      {activeSection === 'programs' && <ProgramsSection user={user} role={role} />}

      {/* SECTION: ENROLLMENTS */}
      {activeSection === 'enrollments' && <EnrollmentsSection user={user} role={role} />}

      {/* SECTION: REFERRALS */}
      {activeSection === 'referrals' && (
        <ReferralsSection
          user={user}
          role={role}
          prefillReferral={prefillReferral}
          onClearPrefill={() => setPrefillReferral(null)}
        />
      )}

      {/* SECTION: ASSESSMENTS */}
      {activeSection === 'assessments' && <AssessmentsSection role={role} />}

      {/* SECTION: FOLLOW-UPS */}
      {activeSection === 'followups' && <FollowUpsSection role={role} />}

      {/* SECTION: LIVE STAFF & INVITATION MANAGEMENT */}
      {activeSection === 'staff' && (
        <div className="space-y-6">
          {/* Invitation Generator */}
          {canCreateInvites && (
            <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs">
              <div className="flex flex-col justify-between gap-2 sm:flex-row sm:items-center">
                <div>
                  <h2 className="text-base font-semibold text-slate-900">
                    Issue Controlled Invitation / Activation Code
                  </h2>
                  <p className="mt-0.5 text-xs text-slate-500">
                    Generates a hashed one-time invitation token. Invitation emails are not sent
                    automatically — share the generated invite link or code manually. Allowed
                    roles for your account:{' '}
                    {allowedInviteRoles.map((r) => ROLE_METADATA[r]?.label).join(', ')}.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={loadSectionData}
                  disabled={dataLoading}
                  className="inline-flex items-center gap-1.5 self-start rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                >
                  <RefreshCw className={`h-3.5 w-3.5 ${dataLoading ? 'animate-spin' : ''}`} />
                  Refresh
                </button>
              </div>

              {generatedInvite && (
                <div className="mt-4 space-y-3 rounded-xl border border-teal-200 bg-teal-50 p-4">
                  <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-start">
                    <div className="min-w-0 flex-1">
                      <p className="text-xs font-semibold text-teal-900">
                        One-Time Code for {generatedInvite.email} (
                        {ROLE_METADATA[generatedInvite.role]?.label})
                      </p>
                      <p className="mt-0.5 text-xs text-teal-800">
                        Invitation emails are not sent automatically. Share this invite link or
                        one-time code directly with the user — it cannot be retrieved later.
                      </p>
                      <p className="mt-2 font-mono text-base font-bold tracking-wide text-slate-900">
                        {generatedInvite.invitation_code}
                      </p>
                      {generatedInviteLink && (
                        <p className="mt-2 break-all rounded-lg border border-teal-200/80 bg-white/80 px-2.5 py-1.5 font-mono text-xs text-slate-700">
                          {generatedInviteLink}
                        </p>
                      )}
                    </div>
                    <div className="flex shrink-0 flex-wrap gap-2">
                      <button
                        type="button"
                        onClick={handleCopyInviteLink}
                        className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-3 py-2 text-xs font-semibold text-white hover:bg-slate-800"
                      >
                        {copiedLink ? (
                          <Check className="h-3.5 w-3.5" />
                        ) : (
                          <Link2 className="h-3.5 w-3.5" />
                        )}
                        {copiedLink ? 'Link copied' : 'Copy invite link'}
                      </button>
                      <button
                        type="button"
                        onClick={handleCopyCode}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-50"
                      >
                        {copiedCode ? (
                          <Check className="h-3.5 w-3.5" />
                        ) : (
                          <Copy className="h-3.5 w-3.5" />
                        )}
                        {copiedCode ? 'Code copied' : 'Copy code'}
                      </button>
                    </div>
                  </div>
                </div>
              )}

              <form
                onSubmit={handleSubmit(handleCreateInvitation)}
                className="mt-5 grid gap-4 sm:grid-cols-2 lg:grid-cols-4"
              >
                <div>
                  <label className="block text-xs font-medium text-slate-700">Email address</label>
                  <input
                    type="email"
                    placeholder="user@nirmaan.org"
                    className="mt-1.5 block w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-indigo-700 focus:outline-none"
                    {...register('email')}
                  />
                  {inviteErrors.email && (
                    <p className="mt-1 text-xs text-rose-600">{inviteErrors.email.message}</p>
                  )}
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-700">Assigned role</label>
                  <select
                    className="mt-1.5 block w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm focus:border-indigo-700 focus:outline-none"
                    {...register('role')}
                  >
                    {allowedInviteRoles.map((r) => (
                      <option key={r} value={r}>
                        {ROLE_METADATA[r]?.label || r}
                      </option>
                    ))}
                  </select>
                  {inviteErrors.role && (
                    <p className="mt-1 text-xs text-rose-600">{inviteErrors.role.message}</p>
                  )}
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-700">
                    Expires in (hours)
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={720}
                    className="mt-1.5 block w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-indigo-700 focus:outline-none"
                    {...register('expiresInHours')}
                  />
                  {inviteErrors.expiresInHours && (
                    <p className="mt-1 text-xs text-rose-600">
                      {inviteErrors.expiresInHours.message}
                    </p>
                  )}
                </div>

                {selectedInviteRole === ROLES.BENEFICIARY ? (
                  <div>
                    <label className="block text-xs font-medium text-slate-700">
                      Verified Beneficiary ID (UUID)
                    </label>
                    <input
                      type="text"
                      placeholder="e.g. 550e8400-e29b-41d4-..."
                      className="mt-1.5 block w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-xs focus:border-indigo-700 focus:outline-none"
                      {...register('beneficiaryId')}
                    />
                    {inviteErrors.beneficiaryId && (
                      <p className="mt-1 text-xs text-rose-600">
                        {inviteErrors.beneficiaryId.message}
                      </p>
                    )}
                  </div>
                ) : (
                  <div className="flex items-end">
                    <button
                      type="submit"
                      disabled={creatingInvite}
                      className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-slate-900 px-4 py-2 text-sm font-semibold text-white hover:bg-slate-800 disabled:opacity-60"
                    >
                      {creatingInvite ? (
                        <Loader2 className="h-4 w-4 animate-spin" />
                      ) : (
                        <Plus className="h-4 w-4" />
                      )}
                      Generate invite
                    </button>
                  </div>
                )}

                {selectedInviteRole === ROLES.BENEFICIARY && (
                  <div className="sm:col-span-2 lg:col-span-4 flex justify-end">
                    <button
                      type="submit"
                      disabled={creatingInvite}
                      className="inline-flex items-center justify-center gap-2 rounded-lg bg-teal-700 px-5 py-2 text-sm font-semibold text-white hover:bg-teal-800 disabled:opacity-60"
                    >
                      {creatingInvite ? (
                        <Loader2 className="h-4 w-4 animate-spin" />
                      ) : (
                        <UserCheck className="h-4 w-4" />
                      )}
                      Generate beneficiary activation code
                    </button>
                  </div>
                )}
              </form>
            </div>
          )}

          {/* Invitations Table */}
          <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xs">
            <div className="border-b border-slate-200 px-6 py-4">
              <h3 className="text-sm font-semibold text-slate-900">Issued Invitations</h3>
            </div>
            <div className="overflow-x-auto">
              <table className="min-w-full divide-y divide-slate-200 text-left text-sm">
                <thead className="bg-slate-50 text-xs font-semibold uppercase text-slate-500">
                  <tr>
                    <th className="px-6 py-3">Email</th>
                    <th className="px-6 py-3">Role</th>
                    <th className="px-6 py-3">Status</th>
                    <th className="px-6 py-3">Expires</th>
                    <th className="px-6 py-3 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {invitations.length === 0 ? (
                    <tr>
                      <td colSpan={5} className="px-6 py-8 text-center text-xs text-slate-500">
                        {dataLoading ? 'Loading invitations...' : 'No invitations issued yet.'}
                      </td>
                    </tr>
                  ) : (
                    invitations.map((inv) => {
                      const isAccepted = Boolean(inv.accepted_at);
                      const isRevoked = Boolean(inv.revoked_at);
                      const isExpired = new Date(inv.expires_at) <= new Date();
                      const statusLabel = isAccepted
                        ? 'Accepted'
                        : isRevoked
                        ? 'Revoked'
                        : isExpired
                        ? 'Expired'
                        : 'Pending';

                      return (
                        <tr key={inv.id} className="hover:bg-slate-50/70">
                          <td className="px-6 py-3.5 font-medium text-slate-900">{inv.email}</td>
                          <td className="px-6 py-3.5">
                            <RoleBadge role={inv.role} />
                          </td>
                          <td className="px-6 py-3.5 text-xs">
                            <span
                              className={`inline-flex rounded-full px-2 py-0.5 font-medium ${
                                statusLabel === 'Pending'
                                  ? 'bg-indigo-50 text-indigo-700'
                                  : statusLabel === 'Accepted'
                                  ? 'bg-emerald-50 text-emerald-700'
                                  : 'bg-slate-100 text-slate-600'
                              }`}
                            >
                              {statusLabel}
                            </span>
                          </td>
                          <td className="px-6 py-3.5 text-xs text-slate-500">
                            {new Date(inv.expires_at).toLocaleString()}
                          </td>
                          <td className="px-6 py-3.5 text-right">
                            {statusLabel === 'Pending' && (
                              <button
                                type="button"
                                onClick={() => handleRevokeInvitation(inv.id)}
                                className="inline-flex items-center gap-1 rounded-lg border border-rose-200 px-2.5 py-1 text-xs font-medium text-rose-700 hover:bg-rose-50"
                              >
                                <XCircle className="h-3.5 w-3.5" />
                                Revoke
                              </button>
                            )}
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </div>

          {/* Super Admin Only: User Directory */}
          {canManageUsers && (
            <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xs">
              <div className="border-b border-slate-200 px-6 py-4">
                <h3 className="text-sm font-semibold text-slate-900">
                  User Directory & Role Governance (Super Admin Only)
                </h3>
              </div>
              <div className="overflow-x-auto">
                <table className="min-w-full divide-y divide-slate-200 text-left text-sm">
                  <thead className="bg-slate-50 text-xs font-semibold uppercase text-slate-500">
                    <tr>
                      <th className="px-6 py-3">Name</th>
                      <th className="px-6 py-3">Email</th>
                      <th className="px-6 py-3">Role</th>
                      <th className="px-6 py-3">Status</th>
                      <th className="px-6 py-3 text-right">Account Control</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {users.map((u) => {
                      const isSelf = u.id === profile?.id;
                      return (
                        <tr key={u.id} className="hover:bg-slate-50/70">
                          <td className="px-6 py-3.5 font-medium text-slate-900">
                            {u.full_name}
                            {isSelf && (
                              <span className="ml-2 text-[11px] font-normal text-slate-400">
                                (You)
                              </span>
                            )}
                          </td>
                          <td className="px-6 py-3.5 text-xs text-slate-600">{u.email}</td>
                          <td className="px-6 py-3.5">
                            {isSelf ? (
                              <RoleBadge role={u.role} />
                            ) : (
                              <select
                                value={u.role}
                                aria-label={`Role for ${u.full_name}`}
                                onChange={(e) => handleRoleChange(u.id, e.target.value)}
                                className="rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-xs font-medium text-slate-800 focus:border-indigo-700 focus:outline-none"
                              >
                                {ALL_ROLES.map((r) => (
                                  <option key={r} value={r}>
                                    {ROLE_METADATA[r]?.label || r}
                                  </option>
                                ))}
                              </select>
                            )}
                          </td>
                          <td className="px-6 py-3.5 text-xs">
                            <span
                              className={`inline-flex rounded-full px-2 py-0.5 font-medium ${
                                u.is_active
                                  ? 'bg-emerald-50 text-emerald-700'
                                  : 'bg-rose-50 text-rose-700'
                              }`}
                            >
                              {u.is_active ? 'Active' : 'Inactive'}
                            </span>
                          </td>
                          <td className="px-6 py-3.5 text-right">
                            {!isSelf && (
                              <button
                                type="button"
                                onClick={() => handleToggleStatus(u.id, !u.is_active)}
                                className={`rounded-lg border px-3 py-1 text-xs font-medium ${
                                  u.is_active
                                    ? 'border-rose-200 text-rose-700 hover:bg-rose-50'
                                    : 'border-emerald-200 text-emerald-700 hover:bg-emerald-50'
                                }`}
                              >
                                {u.is_active ? 'Deactivate' : 'Activate'}
                              </button>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      )}

      {/* SECTION: SUPER ADMIN AUDIT LOGS */}
      {activeSection === 'audit' && canViewAudit && (
        <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xs">
          <div className="flex items-center justify-between border-b border-slate-200 px-6 py-4">
            <div>
              <h2 className="text-base font-semibold text-slate-900">Security & Admin Audit Logs</h2>
              <p className="text-xs text-slate-500">
                Append-only operational trail. Passwords and raw tokens are never logged.
              </p>
            </div>
            <button
              type="button"
              onClick={loadSectionData}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${dataLoading ? 'animate-spin' : ''}`} />
              Refresh
            </button>
          </div>
          <div className="overflow-x-auto">
            <table className="min-w-full divide-y divide-slate-200 text-left text-sm">
              <thead className="bg-slate-50 text-xs font-semibold uppercase text-slate-500">
                <tr>
                  <th className="px-6 py-3">Timestamp</th>
                  <th className="px-6 py-3">Action</th>
                  <th className="px-6 py-3">Entity</th>
                  <th className="px-6 py-3">Metadata</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {auditLogs.length === 0 ? (
                  <tr>
                    <td colSpan={4} className="px-6 py-8 text-center text-xs text-slate-500">
                      {dataLoading ? 'Loading audit trail...' : 'No audit events recorded yet.'}
                    </td>
                  </tr>
                ) : (
                  auditLogs.map((log) => (
                    <tr key={log.id} className="hover:bg-slate-50/70">
                      <td className="px-6 py-3 text-xs text-slate-500">
                        {new Date(log.created_at).toLocaleString()}
                      </td>
                      <td className="px-6 py-3 font-mono text-xs font-semibold text-slate-900">
                        {log.action}
                      </td>
                      <td className="px-6 py-3 text-xs text-slate-600">{log.entity_type}</td>
                      <td className="px-6 py-3 font-mono text-xs text-slate-500">
                        {JSON.stringify(log.metadata)}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* SECTION: SUPER ADMIN PLATFORM SETTINGS */}
      {activeSection === 'settings' && canManageSettings && (
        <div className="max-w-2xl rounded-2xl border border-slate-200 bg-white p-6 shadow-xs">
          <div className="flex items-center gap-2.5">
            <Sliders className="h-5 w-5 text-indigo-700" aria-hidden="true" />
            <h2 className="text-base font-semibold text-slate-900">
              Registration & Onboarding Policy
            </h2>
          </div>
          <p className="mt-1 text-xs text-slate-500">
            Control how staff and beneficiaries onboard onto Nirmaan One. Public unrestricted staff
            registration is permanently disabled at the database layer.
          </p>

          <form onSubmit={handleSaveSettings} className="mt-6 space-y-5">
            <div>
              <label className="block text-sm font-medium text-slate-700">
                Staff Onboarding Mode
              </label>
              <div className="mt-2 space-y-2.5">
                <label className="flex cursor-pointer items-start gap-3 rounded-xl border border-slate-200 p-3.5 hover:bg-slate-50">
                  <input
                    type="radio"
                    name="regMode"
                    value="invitation_only"
                    checked={platformConfig.mode === 'invitation_only'}
                    onChange={() =>
                      setPlatformConfig((prev) => ({ ...prev, mode: 'invitation_only' }))
                    }
                    className="mt-1"
                  />
                  <div>
                    <p className="text-sm font-semibold text-slate-900">
                      Invitation-Based Registration
                    </p>
                    <p className="text-xs text-slate-500">
                      Invited staff complete registration at /register using a valid, admin-issued
                      one-time code matched to their email.
                    </p>
                  </div>
                </label>

                <label className="flex cursor-pointer items-start gap-3 rounded-xl border border-slate-200 p-3.5 hover:bg-slate-50">
                  <input
                    type="radio"
                    name="regMode"
                    value="admin_only"
                    checked={platformConfig.mode === 'admin_only'}
                    onChange={() =>
                      setPlatformConfig((prev) => ({ ...prev, mode: 'admin_only' }))
                    }
                    className="mt-1"
                  />
                  <div>
                    <p className="text-sm font-semibold text-slate-900">
                      Admin-Created Accounts Only
                    </p>
                    <p className="text-xs text-slate-500">
                      Self-service registration on /register is disabled even with an invitation code.
                    </p>
                  </div>
                </label>
              </div>
            </div>

            <label className="flex items-center justify-between rounded-xl border border-slate-200 p-4">
              <div>
                <p className="text-sm font-medium text-slate-900">
                  Allow Beneficiary Account Activation (/activate)
                </p>
                <p className="text-xs text-slate-500">
                  Permits beneficiaries with verified activation codes to link to their record.
                </p>
              </div>
              <input
                type="checkbox"
                checked={Boolean(platformConfig.allow_beneficiary_activation)}
                onChange={(e) =>
                  setPlatformConfig((prev) => ({
                    ...prev,
                    allow_beneficiary_activation: e.target.checked,
                  }))
                }
                className="h-4 w-4 accent-indigo-700"
              />
            </label>

            <button
              type="submit"
              disabled={savingSettings}
              className="inline-flex items-center gap-2 rounded-lg bg-slate-900 px-5 py-2.5 text-sm font-semibold text-white hover:bg-slate-800 disabled:opacity-60"
            >
              {savingSettings && <Loader2 className="h-4 w-4 animate-spin" />}
              Save policy
            </button>
          </form>
        </div>
      )}
    </DashboardLayout>
  );
}

