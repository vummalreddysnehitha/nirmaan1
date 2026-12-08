// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { PERMISSIONS, ROLES, hasPermission } from '../utils/rolePermissions';
import { assessmentSchema } from '../utils/validationSchemas';

const {
  mockFrom,
  mockListAssessments,
  mockCreateAssessment,
  mockListBeneficiariesBrief,
  mockListEnrollments,
  mockListPrograms,
} = vi.hoisted(() => ({
  mockFrom: vi.fn(),
  mockListAssessments: vi.fn(),
  mockCreateAssessment: vi.fn(),
  mockListBeneficiariesBrief: vi.fn(),
  mockListEnrollments: vi.fn(),
  mockListPrograms: vi.fn(),
}));

vi.mock('../lib/supabase', () => ({
  isSupabaseConfigured: true,
  supabase: {
    from: mockFrom,
  },
}));

vi.mock('../services/beneficiariesService', () => ({
  listAllAccessibleBeneficiariesBrief: mockListBeneficiariesBrief,
}));

vi.mock('../services/enrollmentsService', () => ({
  listEnrollments: mockListEnrollments,
}));

vi.mock('../services/programsService', () => ({
  listPrograms: mockListPrograms,
}));

import { createAssessment as realCreateAssessment } from '../services/assessmentsService';
import { AssessmentsSection } from '../pages/admin/AssessmentsSection';

const BEN_ID = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';
const ENR_ID = 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee';
const PROG_ID = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';

describe('Assessment role permissions (aligned with 005 RLS)', () => {
  it('grants UPDATE_ASSESSMENTS only to Super Admin and Coordinator', () => {
    expect(hasPermission(ROLES.SUPER_ADMIN, PERMISSIONS.UPDATE_ASSESSMENTS)).toBe(true);
    expect(hasPermission(ROLES.COORDINATOR, PERMISSIONS.UPDATE_ASSESSMENTS)).toBe(true);
    expect(hasPermission(ROLES.PROGRAM_MANAGER, PERMISSIONS.UPDATE_ASSESSMENTS)).toBe(false);
    expect(hasPermission(ROLES.PROGRAM_MANAGER, PERMISSIONS.VIEW_ASSESSMENTS)).toBe(true);
    expect(hasPermission(ROLES.BENEFICIARY, PERMISSIONS.UPDATE_ASSESSMENTS)).toBe(false);
    expect(hasPermission(ROLES.DATA_ANALYST, PERMISSIONS.UPDATE_ASSESSMENTS)).toBe(false);
    expect(hasPermission(ROLES.EXECUTIVE, PERMISSIONS.UPDATE_ASSESSMENTS)).toBe(false);
  });

  it('validates assessment date and score bounds in assessmentSchema', () => {
    const valid = assessmentSchema.safeParse({
      beneficiary_id: BEN_ID,
      enrollment_id: ENR_ID,
      program_id: PROG_ID,
      assessment_type: 'skill_evaluation',
      title: 'SQL Readiness Check',
      score: '85',
      max_score: '100',
      passed: 'true',
      assessed_at: '2026-12-08',
      notes: 'Strong query fundamentals',
    });
    expect(valid.success).toBe(true);

    const badScore = assessmentSchema.safeParse({
      beneficiary_id: BEN_ID,
      assessment_type: 'baseline',
      title: 'Baseline',
      score: '120',
      max_score: '100',
    });
    expect(badScore.success).toBe(false);

    const badDate = assessmentSchema.safeParse({
      beneficiary_id: BEN_ID,
      assessment_type: 'exit',
      title: 'Exit Test',
      assessed_at: 'not-a-date',
    });
    expect(badDate.success).toBe(false);
  });
});

describe('assessmentsService.createAssessment', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('inserts assessment payload including assessed_at, scores, enrollment/program, and notes', async () => {
    const singleMock = vi.fn().mockResolvedValue({
      data: { id: 'assess-1', title: 'Skill Evaluation' },
      error: null,
    });
    const selectMock = vi.fn().mockReturnValue({ single: singleMock });
    const insertMock = vi.fn().mockReturnValue({ select: selectMock });
    mockFrom.mockReturnValue({ insert: insertMock });

    const result = await realCreateAssessment({
      beneficiary_id: BEN_ID,
      enrollment_id: ENR_ID,
      program_id: PROG_ID,
      assessment_type: 'skill_evaluation',
      title: '  Digital Skills Midline  ',
      score: '82.5',
      max_score: '100',
      passed: 'true',
      assessed_at: '2026-12-08',
      notes: '  Completed all modules  ',
    });

    expect(mockFrom).toHaveBeenCalledWith('assessments');
    expect(insertMock).toHaveBeenCalledWith({
      beneficiary_id: BEN_ID,
      enrollment_id: ENR_ID,
      program_id: PROG_ID,
      assessment_type: 'skill_evaluation',
      title: 'Digital Skills Midline',
      score: 82.5,
      max_score: 100,
      passed: true,
      assessed_at: '2026-12-08T00:00:00.000Z',
      notes: 'Completed all modules',
    });
    expect(result.id).toBe('assess-1');
  });
});

describe('AssessmentsSection UI role enforcement and creation flow', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockListBeneficiariesBrief.mockResolvedValue([
      {
        id: BEN_ID,
        nirmaan_id: 'NIR-2026-000001',
        full_name: 'Asha Devi',
        status: 'active',
        verification_status: 'verified',
      },
    ]);
    mockListPrograms.mockResolvedValue([
      { id: PROG_ID, code: 'DST-2026', name: 'Digital Skills Track' },
    ]);
    mockListEnrollments.mockResolvedValue({
      data: [
        {
          id: ENR_ID,
          beneficiary_id: BEN_ID,
          program_id: PROG_ID,
          status: 'in_progress',
          program: { id: PROG_ID, name: 'Digital Skills Track' },
        },
      ],
      count: 1,
    });
  });

  afterEach(() => {
    cleanup();
  });

  function setupMockAssessmentQueries(onInsert) {
    mockFrom.mockImplementation((table) => {
      if (table === 'assessments') {
        return {
          select: () => ({
            order: () => ({
              range: async () => ({ data: [], count: 0, error: null }),
            }),
          }),
          insert: (payload) => {
            onInsert?.(payload);
            return {
              select: () => ({
                single: async () => ({
                  data: {
                    id: 'assess-new',
                    ...payload,
                    beneficiary: { id: BEN_ID, nirmaan_id: 'NIR-2026-000001', full_name: 'Asha Devi' },
                    program: { id: PROG_ID, name: 'Digital Skills Track' },
                  },
                  error: null,
                }),
              }),
            };
          },
        };
      }
      return {};
    });
  }

  it('keeps Program Manager Assessments view read-only without Add Assessment button', async () => {
    setupMockAssessmentQueries();
    render(<AssessmentsSection role={ROLES.PROGRAM_MANAGER} />);

    await waitFor(() => {
      expect(screen.getByText(/No Assessments Recorded/i)).toBeInTheDocument();
    });

    expect(screen.queryByRole('button', { name: /Add Assessment/i })).not.toBeInTheDocument();
    expect(
      screen.getByText(/assessments are recorded by Super Admins or assigned Coordinators/i)
    ).toBeInTheDocument();
  });

  it.each([ROLES.SUPER_ADMIN, ROLES.COORDINATOR])(
    'shows Add Assessment button and submits valid assessment for %s',
    async (authorizedRole) => {
      const insertedPayloads = [];
      setupMockAssessmentQueries((payload) => insertedPayloads.push(payload));

      render(<AssessmentsSection role={authorizedRole} />);

      await waitFor(() => {
        expect(screen.getAllByRole('button', { name: /Add Assessment/i }).length).toBeGreaterThan(0);
      });

      fireEvent.click(screen.getAllByRole('button', { name: /Add Assessment/i })[0]);

      await waitFor(() => {
        expect(screen.getByLabelText(/Beneficiary \*/i)).toBeInTheDocument();
      });

      fireEvent.change(screen.getByLabelText(/Beneficiary \*/i), {
        target: { value: BEN_ID },
      });

      await waitFor(() => {
        expect(screen.getByText(/Digital Skills Track \(in_progress\)/i)).toBeInTheDocument();
      });

      fireEvent.change(screen.getByLabelText(/Linked Enrollment/i), {
        target: { value: ENR_ID },
      });
      fireEvent.change(screen.getByLabelText(/Assessment Type \*/i), {
        target: { value: 'skill_evaluation' },
      });
      fireEvent.change(screen.getByLabelText(/Assessment Date/i), {
        target: { value: '2026-12-08' },
      });
      fireEvent.change(screen.getByLabelText(/Title \*/i), {
        target: { value: 'Python Readiness Evaluation' },
      });
      fireEvent.change(screen.getByLabelText(/^Score$/i), {
        target: { value: '88' },
      });
      fireEvent.change(screen.getByLabelText(/Max Score/i), {
        target: { value: '100' },
      });
      fireEvent.change(screen.getByLabelText(/Result/i), {
        target: { value: 'true' },
      });
      fireEvent.change(screen.getByLabelText(/Notes/i), {
        target: { value: 'Strong practical evaluation.' },
      });

      fireEvent.click(screen.getByRole('button', { name: /Save assessment/i }));

      await waitFor(() => {
        expect(insertedPayloads).toHaveLength(1);
      });

      expect(insertedPayloads[0]).toEqual({
        beneficiary_id: BEN_ID,
        enrollment_id: ENR_ID,
        program_id: PROG_ID,
        assessment_type: 'skill_evaluation',
        title: 'Python Readiness Evaluation',
        score: 88,
        max_score: 100,
        passed: true,
        assessed_at: '2026-12-08T00:00:00.000Z',
        notes: 'Strong practical evaluation.',
      });

      expect(
        screen.getByText(/Recorded assessment "Python Readiness Evaluation"\./i)
      ).toBeInTheDocument();
    }
  );
});
