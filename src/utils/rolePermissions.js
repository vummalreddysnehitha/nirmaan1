/**
 * NIRMAAN ONE — Role-Based Access Control (RBAC) Configuration
 *
 * Exactly 6 roles mapped to exactly 3 dashboard experiences:
 * - Admin Dashboard (/admin): super_admin, program_manager, coordinator
 * - Student / Beneficiary Dashboard (/student): beneficiary
 * - Analytics Dashboard (/analytics): data_analyst, executive
 */

export const ROLES = Object.freeze({
  SUPER_ADMIN: 'super_admin',
  PROGRAM_MANAGER: 'program_manager',
  COORDINATOR: 'coordinator',
  BENEFICIARY: 'beneficiary',
  DATA_ANALYST: 'data_analyst',
  EXECUTIVE: 'executive',
});

export const ALL_ROLES = Object.freeze(Object.values(ROLES));

export const DASHBOARD_ROUTES = Object.freeze({
  ADMIN: '/admin',
  STUDENT: '/student',
  ANALYTICS: '/analytics',
});

export const ROLE_TO_DASHBOARD = Object.freeze({
  [ROLES.SUPER_ADMIN]: DASHBOARD_ROUTES.ADMIN,
  [ROLES.PROGRAM_MANAGER]: DASHBOARD_ROUTES.ADMIN,
  [ROLES.COORDINATOR]: DASHBOARD_ROUTES.ADMIN,
  [ROLES.BENEFICIARY]: DASHBOARD_ROUTES.STUDENT,
  [ROLES.DATA_ANALYST]: DASHBOARD_ROUTES.ANALYTICS,
  [ROLES.EXECUTIVE]: DASHBOARD_ROUTES.ANALYTICS,
});

export const ROLE_METADATA = Object.freeze({
  [ROLES.SUPER_ADMIN]: {
    label: 'Super Admin',
    shortLabel: 'Super Admin',
    dashboard: DASHBOARD_ROUTES.ADMIN,
    badgeClass: 'bg-indigo-50 text-indigo-800 border-indigo-200',
    description: 'Full platform governance, user/role administration, audit logs, and global settings.',
  },
  [ROLES.PROGRAM_MANAGER]: {
    label: 'Program Manager',
    shortLabel: 'Program Mgr',
    dashboard: DASHBOARD_ROUTES.ADMIN,
    badgeClass: 'bg-sky-50 text-sky-800 border-sky-200',
    description: 'Manage assigned programs, enrollments, exits, referrals, and coordinator invites.',
  },
  [ROLES.COORDINATOR]: {
    label: 'Field Coordinator',
    shortLabel: 'Coordinator',
    dashboard: DASHBOARD_ROUTES.ADMIN,
    badgeClass: 'bg-teal-50 text-teal-800 border-teal-200',
    description: 'Register beneficiaries, update assessments, track follow-ups, and activate beneficiary accounts.',
  },
  [ROLES.BENEFICIARY]: {
    label: 'Student / Beneficiary',
    shortLabel: 'Beneficiary',
    dashboard: DASHBOARD_ROUTES.STUDENT,
    badgeClass: 'bg-emerald-50 text-emerald-800 border-emerald-200',
    description: 'Access personal profile, Digital Beneficiary Passport, journey timeline, and opportunities.',
  },
  [ROLES.DATA_ANALYST]: {
    label: 'Data Analyst',
    shortLabel: 'Data Analyst',
    dashboard: DASHBOARD_ROUTES.ANALYTICS,
    badgeClass: 'bg-violet-50 text-violet-800 border-violet-200',
    description: 'Cohort transition analytics, drop-off diagnostics, program reports, and aggregated datasets.',
  },
  [ROLES.EXECUTIVE]: {
    label: 'Executive',
    shortLabel: 'Executive',
    dashboard: DASHBOARD_ROUTES.ANALYTICS,
    badgeClass: 'bg-slate-100 text-slate-800 border-slate-300',
    description: 'Organizational impact overview, cross-program KPIs, and strategic leadership reporting.',
  },
});

export const PERMISSIONS = Object.freeze({
  // Admin Dashboard granular permissions
  VIEW_ADMIN_OVERVIEW: 'view_admin_overview',
  MANAGE_USERS_AND_ROLES: 'manage_users_and_roles',
  VIEW_AUDIT_LOGS: 'view_audit_logs',
  MANAGE_PLATFORM_SETTINGS: 'manage_platform_settings',
  MANAGE_ALL_PROGRAMS: 'manage_all_programs',
  CREATE_PROGRAMS: 'create_programs',
  MANAGE_ASSIGNED_PROGRAMS: 'manage_assigned_programs',
  VIEW_ALL_BENEFICIARIES: 'view_all_beneficiaries',
  VIEW_PROGRAM_BENEFICIARIES: 'view_program_beneficiaries',
  REGISTER_BENEFICIARIES: 'register_beneficiaries',
  EDIT_BENEFICIARIES: 'edit_beneficiaries',
  VERIFY_BENEFICIARIES: 'verify_beneficiaries',
  MANAGE_ENROLLMENTS_AND_EXITS: 'manage_enrollments_and_exits',
  VIEW_ENROLLMENTS: 'view_enrollments',
  VIEW_ASSESSMENTS: 'view_assessments',
  UPDATE_ASSESSMENTS: 'update_assessments',
  VIEW_FOLLOWUPS: 'view_followups',
  TRACK_FOLLOWUPS: 'track_followups',
  REVIEW_REFERRALS: 'review_referrals',
  CREATE_REFERRALS: 'create_referrals',
  CREATE_INVITATIONS: 'create_invitations',

  // Student / Beneficiary Dashboard permissions
  VIEW_OWN_STUDENT_DASHBOARD: 'view_own_student_dashboard',

  // Analytics Dashboard granular permissions
  VIEW_ANALYTICS_OVERVIEW: 'view_analytics_overview',
  VIEW_TRANSITION_DROP_OFF_ANALYSIS: 'view_transition_drop_off_analysis',
  VIEW_PROGRAM_PERFORMANCE_REPORTS: 'view_program_performance_reports',
  VIEW_EXECUTIVE_STRATEGIC_REPORTS: 'view_executive_strategic_reports',
  EXPORT_AGGREGATED_REPORTS: 'export_aggregated_reports',
});

export const ROLE_PERMISSIONS = Object.freeze({
  [ROLES.SUPER_ADMIN]: new Set([
    PERMISSIONS.VIEW_ADMIN_OVERVIEW,
    PERMISSIONS.MANAGE_USERS_AND_ROLES,
    PERMISSIONS.VIEW_AUDIT_LOGS,
    PERMISSIONS.MANAGE_PLATFORM_SETTINGS,
    PERMISSIONS.MANAGE_ALL_PROGRAMS,
    PERMISSIONS.CREATE_PROGRAMS,
    PERMISSIONS.MANAGE_ASSIGNED_PROGRAMS,
    PERMISSIONS.VIEW_ALL_BENEFICIARIES,
    PERMISSIONS.VIEW_PROGRAM_BENEFICIARIES,
    PERMISSIONS.REGISTER_BENEFICIARIES,
    PERMISSIONS.EDIT_BENEFICIARIES,
    PERMISSIONS.VERIFY_BENEFICIARIES,
    PERMISSIONS.MANAGE_ENROLLMENTS_AND_EXITS,
    PERMISSIONS.VIEW_ENROLLMENTS,
    PERMISSIONS.VIEW_ASSESSMENTS,
    PERMISSIONS.UPDATE_ASSESSMENTS,
    PERMISSIONS.VIEW_FOLLOWUPS,
    PERMISSIONS.TRACK_FOLLOWUPS,
    PERMISSIONS.REVIEW_REFERRALS,
    PERMISSIONS.CREATE_REFERRALS,
    PERMISSIONS.CREATE_INVITATIONS,
  ]),
  [ROLES.PROGRAM_MANAGER]: new Set([
    PERMISSIONS.VIEW_ADMIN_OVERVIEW,
    PERMISSIONS.MANAGE_ASSIGNED_PROGRAMS,
    PERMISSIONS.VIEW_PROGRAM_BENEFICIARIES,
    PERMISSIONS.MANAGE_ENROLLMENTS_AND_EXITS,
    PERMISSIONS.VIEW_ENROLLMENTS,
    PERMISSIONS.VIEW_ASSESSMENTS,
    PERMISSIONS.VIEW_FOLLOWUPS,
    PERMISSIONS.REVIEW_REFERRALS,
    PERMISSIONS.CREATE_REFERRALS,
    PERMISSIONS.CREATE_INVITATIONS,
  ]),
  [ROLES.COORDINATOR]: new Set([
    PERMISSIONS.VIEW_ADMIN_OVERVIEW,
    PERMISSIONS.REGISTER_BENEFICIARIES,
    PERMISSIONS.EDIT_BENEFICIARIES,
    PERMISSIONS.VIEW_ENROLLMENTS,
    PERMISSIONS.VIEW_ASSESSMENTS,
    PERMISSIONS.UPDATE_ASSESSMENTS,
    PERMISSIONS.VIEW_FOLLOWUPS,
    PERMISSIONS.TRACK_FOLLOWUPS,
    PERMISSIONS.CREATE_REFERRALS,
    PERMISSIONS.CREATE_INVITATIONS,
  ]),
  [ROLES.BENEFICIARY]: new Set([
    PERMISSIONS.VIEW_OWN_STUDENT_DASHBOARD,
  ]),
  [ROLES.DATA_ANALYST]: new Set([
    PERMISSIONS.VIEW_ANALYTICS_OVERVIEW,
    PERMISSIONS.VIEW_TRANSITION_DROP_OFF_ANALYSIS,
    PERMISSIONS.VIEW_PROGRAM_PERFORMANCE_REPORTS,
    PERMISSIONS.EXPORT_AGGREGATED_REPORTS,
  ]),
  [ROLES.EXECUTIVE]: new Set([
    PERMISSIONS.VIEW_ANALYTICS_OVERVIEW,
    PERMISSIONS.VIEW_PROGRAM_PERFORMANCE_REPORTS,
    PERMISSIONS.VIEW_EXECUTIVE_STRATEGIC_REPORTS,
  ]),
});

export const INVITABLE_ROLES_BY_CALLER = Object.freeze({
  [ROLES.SUPER_ADMIN]: [
    ROLES.SUPER_ADMIN,
    ROLES.PROGRAM_MANAGER,
    ROLES.COORDINATOR,
    ROLES.DATA_ANALYST,
    ROLES.EXECUTIVE,
    ROLES.BENEFICIARY,
  ],
  [ROLES.PROGRAM_MANAGER]: [ROLES.COORDINATOR, ROLES.BENEFICIARY],
  [ROLES.COORDINATOR]: [ROLES.BENEFICIARY],
});

export function getDashboardPathForRole(role) {
  return ROLE_TO_DASHBOARD[role] || '/unauthorized';
}

export function hasPermission(role, permission) {
  if (!role || !ROLE_PERMISSIONS[role]) return false;
  return ROLE_PERMISSIONS[role].has(permission);
}

export function hasAnyRole(role, allowedRoles = []) {
  if (!role) return false;
  return allowedRoles.includes(role);
}

export function getAllowedInvitationRoles(callerRole) {
  return INVITABLE_ROLES_BY_CALLER[callerRole] || [];
}

