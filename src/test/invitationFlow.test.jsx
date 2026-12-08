// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { AuthContext } from '../contexts/AuthContext';
import { ROLES } from '../utils/rolePermissions';
import {
  buildInvitationPath,
  buildInvitationUrl,
  extractInvitationParams,
  normalizeInvitationCode,
} from '../utils/invitationLinks';

const {
  mockRpc,
  mockSignUp,
  mockCreateInvitation,
  mockListInvitations,
  mockListAllProfiles,
  mockGetRegistrationMode,
} = vi.hoisted(() => ({
  mockRpc: vi.fn(),
  mockSignUp: vi.fn(),
  mockCreateInvitation: vi.fn(),
  mockListInvitations: vi.fn(),
  mockListAllProfiles: vi.fn(),
  mockGetRegistrationMode: vi.fn(),
}));

vi.mock('../lib/supabase', () => ({
  isSupabaseConfigured: true,
  supabase: {
    rpc: mockRpc,
    auth: {
      signUp: mockSignUp,
    },
  },
}));

vi.mock('../services/profileService', () => ({
  adminToggleUserStatus: vi.fn(),
  adminUpdateUserRole: vi.fn(),
  createInvitation: mockCreateInvitation,
  fetchPlatformSettings: vi.fn(),
  listAllProfiles: mockListAllProfiles,
  listAuditLogs: vi.fn(),
  listInvitations: mockListInvitations,
  revokeInvitation: vi.fn(),
  updatePlatformRegistrationMode: vi.fn(),
}));

import * as authService from '../services/authService';
import { AdminDashboard } from '../pages/admin/AdminDashboard';
import { RegisterPage } from '../pages/auth/RegisterPage';
import { ActivateBeneficiaryPage } from '../pages/auth/ActivateBeneficiaryPage';

beforeEach(() => {
  vi.clearAllMocks();
  mockListInvitations.mockResolvedValue([]);
  mockListAllProfiles.mockResolvedValue([]);
  mockGetRegistrationMode.mockResolvedValue({
    mode: 'invitation_only',
    allow_beneficiary_activation: true,
  });
  mockRpc.mockImplementation(async (fnName) => {
    if (fnName === 'get_registration_mode') {
      return { data: { mode: 'invitation_only', allow_beneficiary_activation: true }, error: null };
    }
    return { data: null, error: null };
  });
});

afterEach(() => {
  cleanup();
});

describe('invitationLinks utilities', () => {
  it('normalizes invitation codes with trim and uppercase', () => {
    expect(normalizeInvitationCode('  nrm-ab12-cd34-ef56  ')).toBe('NRM-AB12-CD34-EF56');
    expect(normalizeInvitationCode('NRM-1111-2222-3333')).toBe('NRM-1111-2222-3333');
    expect(normalizeInvitationCode(null)).toBe('');
  });

  it('builds /register links for staff roles and /activate links for beneficiaries', () => {
    expect(
      buildInvitationPath({
        email: ' PM@Nirmaan.org ',
        role: ROLES.PROGRAM_MANAGER,
        invitationCode: 'nrm-12ab-34cd-56ef',
      })
    ).toBe('/register?email=pm%40nirmaan.org&code=NRM-12AB-34CD-56EF');

    expect(
      buildInvitationUrl({
        email: 'student@example.com',
        role: ROLES.BENEFICIARY,
        invitationCode: 'NRM-99AA-88BB-77CC',
        origin: 'https://nirmaan.example.org/',
      })
    ).toBe(
      'https://nirmaan.example.org/activate?email=student%40example.com&code=NRM-99AA-88BB-77CC'
    );
  });

  it('extracts and normalizes email and code from query strings', () => {
    expect(extractInvitationParams('?email=%20user%40nirmaan.org%20&code=nrm-aa11-bb22-cc33')).toEqual(
      {
        email: 'user@nirmaan.org',
        code: 'NRM-AA11-BB22-CC33',
      }
    );
  });
});

describe('AdminDashboard invitation link generation', () => {
  it('generates /register invite link for Program Manager, states no email is sent, and supports Copy Invite Link and Copy Code', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'clipboard', {
      value: { writeText },
      configurable: true,
    });

    mockCreateInvitation.mockResolvedValue({
      id: 'inv-1',
      email: 'pm@nirmaan.org',
      role: ROLES.PROGRAM_MANAGER,
      invitation_code: 'NRM-12AB-34CD-56EF',
      expires_at: '2026-12-11T10:00:00.000Z',
    });

    render(
      <AuthContext.Provider
        value={{
          user: { id: 'admin-1', email: 'super@nirmaan.org' },
          profile: { id: 'admin-1', full_name: 'Super Admin', role: ROLES.SUPER_ADMIN, is_active: true },
          role: ROLES.SUPER_ADMIN,
          loading: false,
          isAuthenticated: true,
          logout: vi.fn(),
        }}
      >
        <MemoryRouter>
          <AdminDashboard />
        </MemoryRouter>
      </AuthContext.Provider>
    );

    fireEvent.click(screen.getByRole('button', { name: /Users & Invitations/i }));

    await waitFor(() => {
      expect(screen.getByPlaceholderText('user@nirmaan.org')).toBeInTheDocument();
    });

    fireEvent.change(screen.getByPlaceholderText('user@nirmaan.org'), {
      target: { value: 'pm@nirmaan.org' },
    });

    const roleSelect = screen.getByRole('combobox');
    fireEvent.change(roleSelect, { target: { value: ROLES.PROGRAM_MANAGER } });

    fireEvent.click(screen.getByRole('button', { name: /Generate invite/i }));

    await waitFor(() => {
      expect(mockCreateInvitation).toHaveBeenCalledWith({
        email: 'pm@nirmaan.org',
        role: ROLES.PROGRAM_MANAGER,
        expiresInHours: 72,
        beneficiaryId: null,
      });
    });

    const expectedLink = `${window.location.origin}/register?email=pm%40nirmaan.org&code=NRM-12AB-34CD-56EF`;

    expect(
      screen.getByText(/Invitation emails are not sent automatically\./i)
    ).toBeInTheDocument();
    expect(screen.getByText('NRM-12AB-34CD-56EF')).toBeInTheDocument();
    expect(screen.getByText(expectedLink)).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Copy invite link/i }));
    await waitFor(() => {
      expect(writeText).toHaveBeenCalledWith(expectedLink);
    });

    fireEvent.click(screen.getByRole('button', { name: /Copy code/i }));
    await waitFor(() => {
      expect(writeText).toHaveBeenCalledWith('NRM-12AB-34CD-56EF');
    });
  });
});

describe('authService invitation verification, normalization, and error mapping', () => {
  it('normalizes lowercase/whitespace invitation codes before RPC verification and auth.signUp', async () => {
    mockRpc.mockResolvedValue({
      data: { valid: true, role: ROLES.PROGRAM_MANAGER, expires_at: '2026-12-11T10:00:00Z' },
      error: null,
    });
    mockSignUp.mockResolvedValue({
      data: { user: { id: 'u-pm-1', email: 'pm@nirmaan.org' }, session: null },
      error: null,
    });

    const result = await authService.registerWithInvitation({
      fullName: 'Priya Menon',
      email: ' PM@Nirmaan.org ',
      phone: '+91 98765 43210',
      password: 'Password123',
      invitationCode: '  nrm-12ab-34cd-56ef  ',
      flow: 'staff',
    });

    expect(mockRpc).toHaveBeenCalledWith('verify_invitation_code', {
      p_email: 'pm@nirmaan.org',
      p_code: 'NRM-12AB-34CD-56EF',
      p_flow: 'staff',
    });
    expect(mockSignUp).toHaveBeenCalledWith(
      expect.objectContaining({
        email: 'pm@nirmaan.org',
        options: expect.objectContaining({
          data: expect.objectContaining({
            invitation_code: 'NRM-12AB-34CD-56EF',
            registration_flow: 'staff',
          }),
        }),
      })
    );
    expect(result.assignedRole).toBe(ROLES.PROGRAM_MANAGER);
    expect(result.requiresEmailConfirmation).toBe(true);
  });

  it.each([
    [
      'expired',
      'This invitation has expired. Please request a new invitation.',
    ],
    [
      'revoked',
      'This invitation has been revoked by an administrator.',
    ],
    [
      'invalid',
      'No matching invitation was found for this email and code.',
    ],
    [
      'already-used',
      'This invitation has already been used.',
    ],
  ])('rejects %s invitations before creating an auth user', async (_label, reason) => {
    mockRpc.mockResolvedValue({
      data: { valid: false, reason },
      error: null,
    });

    await expect(
      authService.registerWithInvitation({
        fullName: 'Priya Menon',
        email: 'pm@nirmaan.org',
        phone: '',
        password: 'Password123',
        invitationCode: 'NRM-12AB-34CD-56EF',
        flow: 'staff',
      })
    ).rejects.toThrow(reason);

    expect(mockSignUp).not.toHaveBeenCalled();
  });

  it('maps invitation/registration errors cleanly and preserves original details only in dev mode', () => {
    const triggerErr = new Error('Database error saving new user');
    const devMessage = authService.mapAuthError(triggerErr, 'Registration failed.', { isDev: true });
    const prodMessage = authService.mapAuthError(triggerErr, 'Registration failed.', { isDev: false });

    expect(devMessage).toContain('Account registration failed during server-side invitation validation');
    expect(devMessage).toContain('Details: Database error saving new user');
    expect(prodMessage).toContain('Account registration failed during server-side invitation validation');
    expect(prodMessage).not.toContain('Details:');

    const pmErr = new Error('Program managers can only invite coordinators or beneficiaries');
    expect(authService.mapAuthError(pmErr, 'Failed', { isDev: false })).toBe(
      'Program Managers can only issue invitations for Field Coordinator or Beneficiary roles.'
    );
  });
});

describe('RegisterPage and ActivateBeneficiaryPage URL pre-fill and submission', () => {
  it('pre-fills email and normalized invitation code on /register and completes Program Manager registration', async () => {
    const registerMock = vi.fn().mockResolvedValue({
      assignedRole: ROLES.PROGRAM_MANAGER,
      requiresEmailConfirmation: true,
    });

    render(
      <AuthContext.Provider
        value={{
          register: registerMock,
          isAuthenticated: false,
          role: null,
          loading: false,
        }}
      >
        <MemoryRouter initialEntries={['/register?email=pm%40nirmaan.org&code=nrm-12ab-34cd-56ef']}>
          <Routes>
            <Route path="/register" element={<RegisterPage />} />
            <Route path="/login" element={<div>Login Page</div>} />
          </Routes>
        </MemoryRouter>
      </AuthContext.Provider>
    );

    await waitFor(() => {
      expect(screen.getByLabelText(/Work email/i)).toHaveValue('pm@nirmaan.org');
    });
    expect(screen.getByLabelText(/Invitation code/i)).toHaveValue('NRM-12AB-34CD-56EF');

    fireEvent.change(screen.getByLabelText(/Full name/i), {
      target: { value: 'Priya Menon' },
    });
    fireEvent.change(screen.getByLabelText(/^Password$/i, { selector: 'input' }), {
      target: { value: 'StrongPass1' },
    });
    fireEvent.change(screen.getByLabelText(/Confirm password/i, { selector: 'input' }), {
      target: { value: 'StrongPass1' },
    });

    fireEvent.click(screen.getByRole('button', { name: /Register staff account/i }));

    await waitFor(() => {
      expect(registerMock).toHaveBeenCalledWith({
        fullName: 'Priya Menon',
        email: 'pm@nirmaan.org',
        phone: '',
        password: 'StrongPass1',
        invitationCode: 'NRM-12AB-34CD-56EF',
        flow: 'staff',
      });
    });

    await waitFor(() => {
      expect(screen.getByText(/Account Created/i)).toBeInTheDocument();
      expect(screen.getByText('Program Manager', { selector: 'strong' })).toBeInTheDocument();
    });
  });

  it('pre-fills email and normalized activation code on /activate and normalizes lowercase manual entry', async () => {
    const registerMock = vi.fn().mockResolvedValue({
      assignedRole: ROLES.BENEFICIARY,
      requiresEmailConfirmation: false,
    });

    render(
      <AuthContext.Provider
        value={{
          register: registerMock,
          isAuthenticated: false,
          role: null,
          loading: false,
        }}
      >
        <MemoryRouter
          initialEntries={['/activate?email=student%40example.com&code=nrm-aaaa-bbbb-cccc']}
        >
          <Routes>
            <Route path="/activate" element={<ActivateBeneficiaryPage />} />
            <Route path="/student" element={<div>Student Dashboard</div>} />
          </Routes>
        </MemoryRouter>
      </AuthContext.Provider>
    );

    await waitFor(() => {
      expect(screen.getByLabelText(/Registered email address/i)).toHaveValue(
        'student@example.com'
      );
    });
    expect(screen.getByLabelText(/Activation code/i)).toHaveValue('NRM-AAAA-BBBB-CCCC');

    fireEvent.change(screen.getByLabelText(/Activation code/i), {
      target: { value: '  nrm-dddd-eeee-ffff  ' },
    });
    fireEvent.change(screen.getByLabelText(/Full name/i), {
      target: { value: 'Asha Devi' },
    });
    fireEvent.change(screen.getByLabelText(/^Create password$/i, { selector: 'input' }), {
      target: { value: 'StrongPass1' },
    });
    fireEvent.change(screen.getByLabelText(/Confirm password/i, { selector: 'input' }), {
      target: { value: 'StrongPass1' },
    });

    fireEvent.click(screen.getByRole('button', { name: /Activate beneficiary account/i }));

    await waitFor(() => {
      expect(registerMock).toHaveBeenCalledWith({
        fullName: 'Asha Devi',
        email: 'student@example.com',
        phone: '',
        password: 'StrongPass1',
        invitationCode: 'NRM-DDDD-EEEE-FFFF',
        flow: 'beneficiary',
      });
    });

    await waitFor(() => {
      expect(screen.getByText('Student Dashboard')).toBeInTheDocument();
    });
  });
});
