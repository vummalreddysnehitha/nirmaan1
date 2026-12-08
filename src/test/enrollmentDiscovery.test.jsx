// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { ROLES } from '../utils/rolePermissions';

const {
  mockRpc,
  mockFrom,
  mockListEnrollments,
  mockCreateEnrollment,
  mockListPrograms,
} = vi.hoisted(() => ({
  mockRpc: vi.fn(),
  mockFrom: vi.fn(),
  mockListEnrollments: vi.fn(),
  mockCreateEnrollment: vi.fn(),
  mockListPrograms: vi.fn(),
}));

vi.mock('../lib/supabase', () => ({
  isSupabaseConfigured: true,
  supabase: {
    rpc: mockRpc,
    from: mockFrom,
  },
}));

vi.mock('../services/enrollmentsService', () => ({
  listEnrollments: mockListEnrollments,
  createEnrollment: mockCreateEnrollment,
  updateEnrollment: vi.fn(),
}));

vi.mock('../services/programsService', () => ({
  listPrograms: mockListPrograms,
}));

import {
  listAllAccessibleBeneficiariesBrief,
  listEnrollableBeneficiaries,
} from '../services/beneficiariesService';
import { EnrollmentsSection } from '../pages/admin/EnrollmentsSection';

const PM_ID = '11111111-1111-4111-8111-111111111111';
const OTHER_PM_ID = '22222222-2222-4222-8222-222222222222';
const ADMIN_ID = '33333333-3333-4333-8333-333333333333';
const COORD_ID = '44444444-4444-4444-8444-444444444444';

const PROG_DST_ID = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const PROG_IMP_ID = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';

const BEN_1_ID = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';
const BEN_2_ID = 'dddddddd-dddd-4ddd-8ddd-dddddddddddd';

beforeEach(() => {
  vi.clearAllMocks();
  mockListEnrollments.mockResolvedValue({ data: [], count: 0 });
  mockListPrograms.mockResolvedValue([]);
});

afterEach(() => {
  cleanup();
});

describe('beneficiariesService.listEnrollableBeneficiaries', () => {
  it('requires a non-null programId before calling the RPC', async () => {
    await expect(listEnrollableBeneficiaries({ programId: null })).rejects.toThrow(
      /Program ID is required/i
    );
    await expect(listEnrollableBeneficiaries({})).rejects.toThrow(/Program ID is required/i);
    expect(mockRpc).not.toHaveBeenCalled();
  });

  it('calls list_enrollable_beneficiaries RPC and returns strictly the 5 approved non-PII fields', async () => {
    mockRpc.mockResolvedValue({
      data: [
        {
          id: BEN_1_ID,
          nirmaan_id: 'NIR-2026-000001',
          full_name: 'Asha Devi',
          status: 'active',
          verification_status: 'verified',
          // Simulate unexpected extra columns to verify strict projection
          email: 'asha@example.com',
          phone: '+919999999999',
          guardian_name: 'Ramesh',
          metadata: { sensitive: true },
        },
      ],
      error: null,
    });

    const rows = await listEnrollableBeneficiaries({
      programId: PROG_DST_ID,
      search: ' NIR-2026 ',
    });

    expect(mockRpc).toHaveBeenCalledWith('list_enrollable_beneficiaries', {
      p_program_id: PROG_DST_ID,
      p_search: 'NIR-2026',
    });
    expect(rows).toEqual([
      {
        id: BEN_1_ID,
        nirmaan_id: 'NIR-2026-000001',
        full_name: 'Asha Devi',
        status: 'active',
        verification_status: 'verified',
      },
    ]);
    expect(Object.keys(rows[0])).toEqual([
      'id',
      'nirmaan_id',
      'full_name',
      'status',
      'verification_status',
    ]);
    expect(rows[0].email).toBeUndefined();
    expect(rows[0].phone).toBeUndefined();
    expect(rows[0].guardian_name).toBeUndefined();
    expect(rows[0].metadata).toBeUndefined();
  });

  it('surfaces clear authorization error for unassigned programs or non-privileged roles', async () => {
    mockRpc.mockResolvedValue({
      data: null,
      error: {
        message:
          'Only the assigned program manager can discover enrollable beneficiaries for this program',
      },
    });

    await expect(listEnrollableBeneficiaries({ programId: PROG_IMP_ID })).rejects.toThrow(
      /Only the assigned program manager can discover enrollable beneficiaries/i
    );

    mockRpc.mockResolvedValue({
      data: null,
      error: {
        message: 'Only super admins and program managers can discover enrollable beneficiaries',
      },
    });

    await expect(listEnrollableBeneficiaries({ programId: PROG_DST_ID })).rejects.toThrow(
      /Only super admins and program managers can discover enrollable beneficiaries/i
    );
  });

  it('preserves listAllAccessibleBeneficiariesBrief for existing Coordinator and Admin workflows', async () => {
    const limitMock = vi.fn().mockResolvedValue({
      data: [
        {
          id: BEN_1_ID,
          nirmaan_id: 'NIR-2026-000001',
          full_name: 'Asha Devi',
          status: 'active',
          verification_status: 'verified',
        },
      ],
      error: null,
    });
    const orderMock = vi.fn().mockReturnValue({ limit: limitMock });
    const selectMock = vi.fn().mockReturnValue({ order: orderMock });
    mockFrom.mockReturnValue({ select: selectMock });

    const rows = await listAllAccessibleBeneficiariesBrief();
    expect(mockFrom).toHaveBeenCalledWith('beneficiaries');
    expect(selectMock).toHaveBeenCalledWith(
      'id, nirmaan_id, full_name, status, verification_status'
    );
    expect(rows).toHaveLength(1);
  });
});

describe('EnrollmentsSection program-scoped beneficiary discovery', () => {
  it('allows Program Manager to discover verified beneficiary NIR-2026-000001 for DST-2026 before first enrollment and enroll them', async () => {
    mockListPrograms.mockResolvedValue([
      {
        id: PROG_DST_ID,
        code: 'DST-2026',
        name: 'Digital Skills Track',
        category: 'skill_development',
        status: 'active',
        program_manager_id: PM_ID,
      },
      {
        id: PROG_IMP_ID,
        code: 'IMP-2026',
        name: 'Other PM Track',
        category: 'impact_hiring',
        status: 'active',
        program_manager_id: OTHER_PM_ID,
      },
    ]);

    mockRpc.mockResolvedValue({
      data: [
        {
          id: BEN_1_ID,
          nirmaan_id: 'NIR-2026-000001',
          full_name: 'Asha Devi',
          status: 'active',
          verification_status: 'verified',
        },
      ],
      error: null,
    });

    mockCreateEnrollment.mockResolvedValue({
      id: 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee',
      beneficiary_id: BEN_1_ID,
      program_id: PROG_DST_ID,
      beneficiary: null, // Simulate CTE snapshot null on first-ever enrollment
      program: { id: PROG_DST_ID, name: 'Digital Skills Track' },
    });

    render(<EnrollmentsSection user={{ id: PM_ID }} role={ROLES.PROGRAM_MANAGER} />);

    await waitFor(() => {
      expect(screen.getByRole('button', { name: /New Enrollment/i })).toBeInTheDocument();
    });

    // Does not query public.beneficiaries directly on initial table load
    expect(mockFrom).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole('button', { name: /New Enrollment/i }));

    await waitFor(() => {
      expect(mockRpc).toHaveBeenCalledWith('list_enrollable_beneficiaries', {
        p_program_id: PROG_DST_ID,
        p_search: null,
      });
    });

    expect(screen.getByText('NIR-2026-000001 — Asha Devi')).toBeInTheDocument();
    // PM only sees their assigned program DST-2026 in the modal selector
    expect(screen.queryByText(/IMP-2026 — Other PM Track/i)).not.toBeInTheDocument();

    fireEvent.change(screen.getByLabelText(/Beneficiary \*/i), {
      target: { value: BEN_1_ID },
    });

    fireEvent.click(screen.getByRole('button', { name: /Create enrollment/i }));

    await waitFor(() => {
      expect(mockCreateEnrollment).toHaveBeenCalledWith(
        expect.objectContaining({
          program_id: PROG_DST_ID,
          beneficiary_id: BEN_1_ID,
        })
      );
    });

    expect(
      screen.getByText(/Enrolled Asha Devi in Digital Skills Track\./i)
    ).toBeInTheDocument();
  });

  it('reloads eligible beneficiaries when Super Admin switches programs and excludes already-enrolled beneficiaries', async () => {
    mockListPrograms.mockResolvedValue([
      {
        id: PROG_DST_ID,
        code: 'DST-2026',
        name: 'Digital Skills Track',
        category: 'skill_development',
        status: 'active',
        program_manager_id: PM_ID,
      },
      {
        id: PROG_IMP_ID,
        code: 'IMP-2026',
        name: 'Impact Track',
        category: 'impact_hiring',
        status: 'active',
        program_manager_id: OTHER_PM_ID,
      },
    ]);

    mockRpc.mockImplementation(async (_fn, args) => {
      if (args.p_program_id === PROG_DST_ID) {
        return {
          data: [
            {
              id: BEN_1_ID,
              nirmaan_id: 'NIR-2026-000001',
              full_name: 'Asha Devi',
              status: 'active',
              verification_status: 'verified',
            },
          ],
          error: null,
        };
      }
      // In IMP-2026, BEN_1 is already enrolled so RPC excludes BEN_1 and returns BEN_2
      return {
        data: [
          {
            id: BEN_2_ID,
            nirmaan_id: 'NIR-2026-000002',
            full_name: 'Ravi Kumar',
            status: 'active',
            verification_status: 'verified',
          },
        ],
        error: null,
      };
    });

    render(<EnrollmentsSection user={{ id: ADMIN_ID }} role={ROLES.SUPER_ADMIN} />);

    await waitFor(() => {
      expect(screen.getByRole('button', { name: /New Enrollment/i })).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole('button', { name: /New Enrollment/i }));

    await waitFor(() => {
      expect(screen.getByText('NIR-2026-000001 — Asha Devi')).toBeInTheDocument();
    });

    // Select BEN_1, then switch program to IMP-2026 where BEN_1 is already enrolled
    fireEvent.change(screen.getByLabelText(/Beneficiary \*/i), {
      target: { value: BEN_1_ID },
    });
    expect(screen.getByLabelText(/Beneficiary \*/i)).toHaveValue(BEN_1_ID);

    fireEvent.change(screen.getByLabelText(/Program \*/i), {
      target: { value: PROG_IMP_ID },
    });

    await waitFor(() => {
      expect(mockRpc).toHaveBeenCalledWith('list_enrollable_beneficiaries', {
        p_program_id: PROG_IMP_ID,
        p_search: null,
      });
    });

    await waitFor(() => {
      expect(screen.getByText('NIR-2026-000002 — Ravi Kumar')).toBeInTheDocument();
    });
    expect(screen.queryByText('NIR-2026-000001 — Asha Devi')).not.toBeInTheDocument();
    // Stale beneficiary_id selection was cleared because BEN_1 is not eligible in IMP-2026
    expect(screen.getByLabelText(/Beneficiary \*/i)).toHaveValue('');
  });

  it('displays authorization error cleanly if RPC denies program discovery', async () => {
    mockListPrograms.mockResolvedValue([
      {
        id: PROG_DST_ID,
        code: 'DST-2026',
        name: 'Digital Skills Track',
        category: 'skill_development',
        status: 'active',
        program_manager_id: PM_ID,
      },
    ]);

    mockRpc.mockResolvedValue({
      data: null,
      error: {
        message:
          'Only the assigned program manager can discover enrollable beneficiaries for this program',
      },
    });

    render(<EnrollmentsSection user={{ id: PM_ID }} role={ROLES.PROGRAM_MANAGER} />);

    await waitFor(() => {
      expect(screen.getByRole('button', { name: /New Enrollment/i })).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole('button', { name: /New Enrollment/i }));

    await waitFor(() => {
      expect(screen.getByText(/Beneficiary Discovery Failed/i)).toBeInTheDocument();
      expect(
        screen.getByText(/Only the assigned program manager can discover enrollable beneficiaries/i)
      ).toBeInTheDocument();
    });
  });

  it('keeps Coordinator enrollments view read-only without calling list_enrollable_beneficiaries', async () => {
    mockListPrograms.mockResolvedValue([
      {
        id: PROG_DST_ID,
        code: 'DST-2026',
        name: 'Digital Skills Track',
        category: 'skill_development',
        status: 'active',
        program_manager_id: PM_ID,
      },
    ]);

    render(<EnrollmentsSection user={{ id: COORD_ID }} role={ROLES.COORDINATOR} />);

    await waitFor(() => {
      expect(screen.getByText(/No Enrollments Found/i)).toBeInTheDocument();
    });

    expect(screen.queryByRole('button', { name: /New Enrollment/i })).not.toBeInTheDocument();
    expect(mockRpc).not.toHaveBeenCalled();
  });
});
