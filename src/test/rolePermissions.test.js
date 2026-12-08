import { describe, expect, it } from 'vitest';
import {
  ALL_ROLES,
  DASHBOARD_ROUTES,
  PERMISSIONS,
  ROLES,
  getAllowedInvitationRoles,
  getDashboardPathForRole,
  hasPermission,
} from '../utils/rolePermissions';

describe('RBAC Role Mapping & Permissions', () => {
  it('defines exactly 6 roles mapped to exactly 3 dashboards', () => {
    expect(ALL_ROLES).toHaveLength(6);
    expect(getDashboardPathForRole(ROLES.SUPER_ADMIN)).toBe(DASHBOARD_ROUTES.ADMIN);
    expect(getDashboardPathForRole(ROLES.PROGRAM_MANAGER)).toBe(DASHBOARD_ROUTES.ADMIN);
    expect(getDashboardPathForRole(ROLES.COORDINATOR)).toBe(DASHBOARD_ROUTES.ADMIN);
    expect(getDashboardPathForRole(ROLES.BENEFICIARY)).toBe(DASHBOARD_ROUTES.STUDENT);
    expect(getDashboardPathForRole(ROLES.DATA_ANALYST)).toBe(DASHBOARD_ROUTES.ANALYTICS);
    expect(getDashboardPathForRole(ROLES.EXECUTIVE)).toBe(DASHBOARD_ROUTES.ANALYTICS);
    expect(getDashboardPathForRole('unknown_role')).toBe('/unauthorized');
  });

  it('differentiates permissions among Admin Dashboard roles', () => {
    // Super Admin has full governance
    expect(hasPermission(ROLES.SUPER_ADMIN, PERMISSIONS.MANAGE_USERS_AND_ROLES)).toBe(true);
    expect(hasPermission(ROLES.SUPER_ADMIN, PERMISSIONS.VIEW_AUDIT_LOGS)).toBe(true);
    expect(hasPermission(ROLES.SUPER_ADMIN, PERMISSIONS.MANAGE_PLATFORM_SETTINGS)).toBe(true);

    // Program Manager cannot manage user roles, audit logs, or global settings
    expect(hasPermission(ROLES.PROGRAM_MANAGER, PERMISSIONS.MANAGE_USERS_AND_ROLES)).toBe(false);
    expect(hasPermission(ROLES.PROGRAM_MANAGER, PERMISSIONS.VIEW_AUDIT_LOGS)).toBe(false);
    expect(hasPermission(ROLES.PROGRAM_MANAGER, PERMISSIONS.MANAGE_ASSIGNED_PROGRAMS)).toBe(true);
    expect(hasPermission(ROLES.PROGRAM_MANAGER, PERMISSIONS.REVIEW_REFERRALS)).toBe(true);

    // Coordinator cannot manage programs, review referrals, or manage staff
    expect(hasPermission(ROLES.COORDINATOR, PERMISSIONS.MANAGE_USERS_AND_ROLES)).toBe(false);
    expect(hasPermission(ROLES.COORDINATOR, PERMISSIONS.MANAGE_ASSIGNED_PROGRAMS)).toBe(false);
    expect(hasPermission(ROLES.COORDINATOR, PERMISSIONS.REVIEW_REFERRALS)).toBe(false);
    expect(hasPermission(ROLES.COORDINATOR, PERMISSIONS.REGISTER_BENEFICIARIES)).toBe(true);
    expect(hasPermission(ROLES.COORDINATOR, PERMISSIONS.UPDATE_ASSESSMENTS)).toBe(true);
  });

  it('scopes invitation creation authority per role', () => {
    expect(getAllowedInvitationRoles(ROLES.SUPER_ADMIN)).toHaveLength(6);
    expect(getAllowedInvitationRoles(ROLES.PROGRAM_MANAGER)).toEqual([
      ROLES.COORDINATOR,
      ROLES.BENEFICIARY,
    ]);
    expect(getAllowedInvitationRoles(ROLES.COORDINATOR)).toEqual([ROLES.BENEFICIARY]);
    expect(getAllowedInvitationRoles(ROLES.BENEFICIARY)).toEqual([]);
    expect(getAllowedInvitationRoles(ROLES.DATA_ANALYST)).toEqual([]);
    expect(getAllowedInvitationRoles(ROLES.EXECUTIVE)).toEqual([]);
  });

  it('differentiates Data Analyst vs Executive permissions on Analytics Dashboard', () => {
    expect(
      hasPermission(ROLES.DATA_ANALYST, PERMISSIONS.VIEW_TRANSITION_DROP_OFF_ANALYSIS)
    ).toBe(true);
    expect(hasPermission(ROLES.DATA_ANALYST, PERMISSIONS.EXPORT_AGGREGATED_REPORTS)).toBe(true);
    expect(
      hasPermission(ROLES.DATA_ANALYST, PERMISSIONS.VIEW_EXECUTIVE_STRATEGIC_REPORTS)
    ).toBe(false);

    expect(hasPermission(ROLES.EXECUTIVE, PERMISSIONS.VIEW_EXECUTIVE_STRATEGIC_REPORTS)).toBe(
      true
    );
    expect(hasPermission(ROLES.EXECUTIVE, PERMISSIONS.VIEW_TRANSITION_DROP_OFF_ANALYSIS)).toBe(
      false
    );
  });
});

