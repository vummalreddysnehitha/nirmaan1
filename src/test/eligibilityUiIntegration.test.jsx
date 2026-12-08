// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { RecommendationPanel } from '../components/lifecycle/RecommendationPanel';
import { ROLES } from '../utils/rolePermissions';

const {
  mockListReferrals,
  mockCreateReferral,
  mockListBeneficiariesBrief,
  mockGetBeneficiaryById,
  mockListPrograms,
  mockListEnrollments,
  mockListAssessments,
} = vi.hoisted(() => ({
  mockListReferrals: vi.fn(),
  mockCreateReferral: vi.fn(),
  mockListBeneficiariesBrief: vi.fn(),
  mockGetBeneficiaryById: vi.fn(),
  mockListPrograms: vi.fn(),
  mockListEnrollments: vi.fn(),
  mockListAssessments: vi.fn(),
}));

vi.mock('../services/referralsService', () => ({
  listReferrals: mockListReferrals,
  createReferral: mockCreateReferral,
  transitionReferralStatus: vi.fn(),
}));

vi.mock('../services/beneficiariesService', () => ({
  listAllAccessibleBeneficiariesBrief: mockListBeneficiariesBrief,
  getBeneficiaryById: mockGetBeneficiaryById,
}));

vi.mock('../services/programsService', () => ({
  listPrograms: mockListPrograms,
}));

vi.mock('../services/enrollmentsService', () => ({
  listEnrollments: mockListEnrollments,
  createEnrollment: vi.fn(),
}));

vi.mock('../services/assessmentsService', () => ({
  listAssessments: mockListAssessments,
}));

import { ReferralsSection } from '../pages/admin/ReferralsSection';

const BEN_ID = '22222222-2222-4222-8222-222222222222';
const PROG_COND_ID = '66666666-6666-4666-8666-666666666661';
const PROG_INELIG_ID = '77777777-7777-4777-8777-777777777771';

const conditionalBen = {
  id: BEN_ID,
  nirmaan_id: 'NIR-2026-000001',
  full_name: 'Asha Devi',
  date_of_birth: null,
  education_level: 'graduate',
  location_state: 'Telangana',
  location_district: 'Hyderabad',
  status: 'active',
  verification_status: 'verified',
  metadata: {
    employment_status: 'unemployed_seeking',
    skills: ['python', 'sql'],
    interests: ['it'],
    support_needs: ['placement'],
  },
};

beforeEach(() => {
  vi.clearAllMocks();
  mockListReferrals.mockResolvedValue({ data: [], count: 0 });
  mockListBeneficiariesBrief.mockResolvedValue([
    {
      id: BEN_ID,
      nirmaan_id: conditionalBen.nirmaan_id,
      full_name: conditionalBen.full_name,
      status: 'active',
      verification_status: 'verified',
    },
  ]);
  mockListEnrollments.mockResolvedValue({ data: [], count: 0 });
  mockListAssessments.mockResolvedValue({ data: [], count: 0 });
});

afterEach(() => {
  cleanup();
});

describe('RecommendationPanel and ReferralsSection eligibility integration', () => {
  it('hides Refer button on hard-ineligible programs and shows Review & Refer for conditional programs', () => {
    const onStartReferral = vi.fn();
    const programs = [
      {
        id: PROG_COND_ID,
        code: 'OK-1',
        name: 'Conditional Program',
        category: 'skill_development',
        status: 'active',
        eligibility_criteria: { min_age: 18 },
      },
      {
        id: PROG_INELIG_ID,
        code: 'NO-1',
        name: 'Wrong State Program',
        category: 'impact_hiring',
        status: 'active',
        eligibility_criteria: { allowed_states: ['Kerala'] },
      },
    ];

    render(
      <RecommendationPanel
        beneficiary={conditionalBen}
        programs={programs}
        enrollments={[]}
        assessments={[]}
        canCreateReferral
        onStartReferral={onStartReferral}
      />
    );

    expect(screen.getByText('Conditionally Eligible')).toBeInTheDocument();
    expect(screen.getByText('Ineligible')).toBeInTheDocument();
    expect(screen.getByText('Not eligible for referral')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Review & Refer/i })).toBeInTheDocument();
    expect(screen.getAllByRole('button', { name: /Refer/i })).toHaveLength(1);
  });

  it('blocks hard-ineligible referrals and requires staff override reason for conditional referrals with PII-free snapshot', async () => {
    mockListPrograms.mockResolvedValue([
      {
        id: PROG_COND_ID,
        code: 'COND-1',
        name: 'Conditional Track',
        category: 'skill_development',
        status: 'active',
        eligibility_criteria: { min_age: 18 },
      },
      {
        id: PROG_INELIG_ID,
        code: 'INELIG-1',
        name: 'Kerala Only Track',
        category: 'impact_hiring',
        status: 'active',
        eligibility_criteria: { allowed_states: ['Kerala'] },
      },
    ]);
    mockGetBeneficiaryById.mockResolvedValue(conditionalBen);
    mockCreateReferral.mockResolvedValue({
      id: '88888888-8888-4888-8888-888888888888',
      beneficiary: { full_name: conditionalBen.full_name },
    });

    render(<ReferralsSection user={{ id: 'coord-1' }} role={ROLES.COORDINATOR} />);

    await waitFor(() => {
      expect(screen.getByRole('button', { name: /Create Referral/i })).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole('button', { name: /Create Referral/i }));

    fireEvent.change(screen.getByLabelText(/Beneficiary \*/i), {
      target: { value: BEN_ID },
    });

    // Hard-ineligible program disables submit
    fireEvent.change(screen.getByLabelText(/Target Program \*/i), {
      target: { value: PROG_INELIG_ID },
    });

    await waitFor(() => {
      expect(screen.getByText(/Ineligible for Target Program/i)).toBeInTheDocument();
    });
    expect(screen.getByRole('button', { name: /Submit Pending Referral/i })).toBeDisabled();

    // Conditional program requires checkbox + override reason
    fireEvent.change(screen.getByLabelText(/Target Program \*/i), {
      target: { value: PROG_COND_ID },
    });

    await waitFor(() => {
      expect(screen.getByText(/Conditionally Eligible — Missing Profile Data/i)).toBeInTheDocument();
    });

    fireEvent.change(screen.getByLabelText(/Rationale \*/i), {
      target: { value: 'Strong fit for digital skills cohort.' },
    });

    fireEvent.click(screen.getByRole('button', { name: /Submit Pending Referral/i }));

    await waitFor(() => {
      expect(screen.getByText(/Referral Blocked/i)).toBeInTheDocument();
    });
    expect(mockCreateReferral).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole('checkbox'));
    fireEvent.change(screen.getByLabelText(/Staff Review \/ Override Reason \*/i), {
      target: { value: 'Birth certificate verification scheduled this week.' },
    });

    fireEvent.click(screen.getByRole('button', { name: /Submit Pending Referral/i }));

    await waitFor(() => {
      expect(mockCreateReferral).toHaveBeenCalledTimes(1);
    });

    const [, options] = mockCreateReferral.mock.calls[0];
    expect(options.eligibilitySnapshot.eligibility_status).toBe('conditionally_eligible');
    expect(options.eligibilitySnapshot.conditional_override).toEqual({
      confirmed: true,
      reason: 'Birth certificate verification scheduled this week.',
    });
    expect(JSON.stringify(options.eligibilitySnapshot)).not.toContain('Asha Devi');
  });
});
