// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { AuthContext } from '../contexts/AuthContext';
import { ROLES } from '../utils/rolePermissions';
import {
  AssessmentResultBadge,
  getAssessmentResultStatus,
} from '../components/common/LifecycleBadges';
import { DigitalPassportView } from '../components/lifecycle/DigitalPassportView';

const {
  mockFetchAnalyticsBundle,
  mockFetchPassportBundle,
  mockListAssessments,
  mockListBeneficiariesBrief,
  mockListPrograms,
} = vi.hoisted(() => ({
  mockFetchAnalyticsBundle: vi.fn(),
  mockFetchPassportBundle: vi.fn(),
  mockListAssessments: vi.fn(),
  mockListBeneficiariesBrief: vi.fn(),
  mockListPrograms: vi.fn(),
}));

vi.mock('recharts', () => {
  const MockBox = ({ children }) => <div>{children}</div>;
  return {
    ResponsiveContainer: MockBox,
    BarChart: MockBox,
    Bar: () => null,
    CartesianGrid: () => null,
    XAxis: () => null,
    YAxis: () => null,
    Tooltip: () => null,
    Legend: () => null,
    PieChart: MockBox,
    Pie: () => null,
    Cell: () => null,
  };
});

vi.mock('../services/analyticsService', () => ({
  fetchAnalyticsBundle: mockFetchAnalyticsBundle,
}));

vi.mock('../services/assessmentsService', () => ({
  listAssessments: mockListAssessments,
  createAssessment: vi.fn(),
}));

vi.mock('../services/beneficiariesService', () => ({
  listAllAccessibleBeneficiariesBrief: mockListBeneficiariesBrief,
  fetchBeneficiaryPassportBundle: mockFetchPassportBundle,
}));

vi.mock('../services/programsService', () => ({
  listPrograms: mockListPrograms,
}));

vi.mock('../services/enrollmentsService', () => ({
  listEnrollments: vi.fn().mockResolvedValue({ data: [], count: 0 }),
}));

import { AnalyticsDashboard } from '../pages/analytics/AnalyticsDashboard';
import { AssessmentsSection } from '../pages/admin/AssessmentsSection';
import { StudentDashboard } from '../pages/student/StudentDashboard';

/**
 * Mirrors v_analytics_assessment_outcomes aggregation semantics from migration 008
 * for local verification of mixed passed/failed/ungraded and unscored rows.
 */
function aggregateOutcomeGroup(rows) {
  const total_assessments = rows.length;
  const passed_count = rows.filter((r) => r.passed === true).length;
  const failed_count = rows.filter((r) => r.passed === false).length;
  const ungraded_count = rows.filter((r) => r.passed === null || r.passed === undefined).length;
  const scoredRows = rows.filter(
    (r) =>
      r.score !== null &&
      r.score !== undefined &&
      r.max_score !== null &&
      r.max_score !== undefined &&
      Number(r.max_score) > 0
  );
  const scored_count = scoredRows.length;
  const avg_score_pct =
    scored_count > 0
      ? Number(
          (
            scoredRows.reduce((acc, r) => acc + (Number(r.score) / Number(r.max_score)) * 100, 0) /
            scored_count
          ).toFixed(2)
        )
      : null;

  return {
    total_assessments,
    passed_count,
    failed_count,
    ungraded_count,
    scored_count,
    avg_score_pct,
  };
}

beforeEach(() => {
  vi.clearAllMocks();
  mockListBeneficiariesBrief.mockResolvedValue([]);
  mockListPrograms.mockResolvedValue([]);
});

afterEach(() => {
  cleanup();
});

describe('Assessment outcome aggregation & badge helpers', () => {
  it('reconciles program2 skill_evaluation counts (Passed + Failed + Ungraded = Total) and 3-row average 88.33%', () => {
    const program2Rows = [
      { title: 'testing skills', score: null, max_score: null, passed: false },
      { title: 'testing', score: 80, max_score: 100, passed: false },
      { title: 'testing', score: 95, max_score: 100, passed: true },
      { title: 'testing', score: 90, max_score: 100, passed: null },
    ];

    const summary = aggregateOutcomeGroup(program2Rows);
    expect(summary).toEqual({
      total_assessments: 4,
      passed_count: 1,
      failed_count: 2,
      ungraded_count: 1,
      scored_count: 3,
      avg_score_pct: 88.33,
    });
    expect(summary.passed_count + summary.failed_count + summary.ungraded_count).toBe(
      summary.total_assessments
    );
  });

  it('returns null avg_score_pct and scored_count=0 when no numeric scores exist', () => {
    const summary = aggregateOutcomeGroup([
      { score: null, max_score: null, passed: null },
      { score: null, max_score: 100, passed: false },
    ]);
    expect(summary.scored_count).toBe(0);
    expect(summary.avg_score_pct).toBeNull();
  });

  it('maps boolean/null passed results to explicit assessment labels without Completed/Rejected', () => {
    expect(getAssessmentResultStatus(true)).toBe('assessment_passed');
    expect(getAssessmentResultStatus(false)).toBe('assessment_failed');
    expect(getAssessmentResultStatus(null)).toBe('assessment_ungraded');

    render(
      <div>
        <AssessmentResultBadge passed={true} />
        <AssessmentResultBadge passed={false} />
        <AssessmentResultBadge passed={null} />
      </div>
    );

    expect(screen.getByText('Passed')).toBeInTheDocument();
    expect(screen.getByText('Needs Support / Failed')).toBeInTheDocument();
    expect(screen.getByText('Ungraded')).toBeInTheDocument();
    expect(screen.queryByText('Completed')).not.toBeInTheDocument();
    expect(screen.queryByText('Rejected')).not.toBeInTheDocument();
  });
});

describe('AnalyticsDashboard assessment outcomes table', () => {
  it('displays Passed, Failed, Ungraded counts, scored denominator, and em dash for unscored groups', async () => {
    mockFetchAnalyticsBundle.mockResolvedValue({
      beneficiarySummary: {
        total_beneficiaries: 5,
        active_beneficiaries: 5,
        graduated_beneficiaries: 0,
        verified_beneficiaries: 5,
        low_risk_count: 4,
        medium_risk_count: 1,
        high_risk_count: 0,
      },
      programParticipation: [],
      referralTransitions: [],
      assessmentOutcomes: [
        {
          program_id: 'prog-2',
          program_name: 'program2',
          category: 'skill_development',
          assessment_type: 'skill_evaluation',
          total_assessments: 4,
          passed_count: 1,
          failed_count: 2,
          ungraded_count: 1,
          scored_count: 3,
          avg_score_pct: 88.33,
        },
        {
          program_id: 'prog-3',
          program_name: 'program3',
          category: 'school_adoption',
          assessment_type: 'baseline',
          total_assessments: 2,
          passed_count: 0,
          failed_count: 0,
          ungraded_count: 2,
          scored_count: 0,
          avg_score_pct: null,
        },
      ],
    });

    render(
      <AuthContext.Provider
        value={{
          profile: { id: 'da-1', full_name: 'Data Analyst', role: ROLES.DATA_ANALYST, is_active: true },
          role: ROLES.DATA_ANALYST,
          logout: vi.fn(),
        }}
      >
        <MemoryRouter>
          <AnalyticsDashboard />
        </MemoryRouter>
      </AuthContext.Provider>
    );

    await waitFor(() => {
      expect(screen.getByText('program2')).toBeInTheDocument();
    });

    expect(screen.getByRole('columnheader', { name: 'Ungraded' })).toBeInTheDocument();
    const program2Row = screen.getByText('program2').closest('tr');
    expect(within(program2Row).getByText('4')).toBeInTheDocument();
    expect(within(program2Row).getByText('2')).toBeInTheDocument();
    expect(within(program2Row).getAllByText('1')).toHaveLength(2); // Passed=1, Ungraded=1
    expect(within(program2Row).getByText('88.33%')).toBeInTheDocument();
    expect(within(program2Row).getByText('(3/4 scored)')).toBeInTheDocument();

    const program3Row = screen.getByText('program3').closest('tr');
    expect(within(program3Row).getByText('—')).toBeInTheDocument();
    expect(within(program3Row).queryByText('0%')).not.toBeInTheDocument();
  });
});

describe('Assessment result badges across AssessmentsSection, DigitalPassportView, and StudentDashboard', () => {
  const sampleAssessments = [
    {
      id: 'a-1',
      title: 'Passed Skill Check',
      assessment_type: 'skill_evaluation',
      score: 95,
      max_score: 100,
      passed: true,
      assessed_at: '2026-12-08T00:00:00Z',
      program: { id: 'p-2', name: 'program2' },
      beneficiary: { id: 'b-1', nirmaan_id: 'NIR-2026-000001', full_name: 'Student One' },
    },
    {
      id: 'a-2',
      title: 'Failed Score Check',
      assessment_type: 'skill_evaluation',
      score: 80,
      max_score: 100,
      passed: false,
      assessed_at: '2026-12-07T00:00:00Z',
      program: { id: 'p-2', name: 'program2' },
      beneficiary: { id: 'b-1', nirmaan_id: 'NIR-2026-000001', full_name: 'Student One' },
    },
    {
      id: 'a-3',
      title: 'Ungraded Check',
      assessment_type: 'skill_evaluation',
      score: 90,
      max_score: 100,
      passed: null,
      assessed_at: '2026-12-06T00:00:00Z',
      program: { id: 'p-2', name: 'program2' },
      beneficiary: { id: 'b-1', nirmaan_id: 'NIR-2026-000001', full_name: 'Student One' },
    },
  ];

  it('renders Passed, Needs Support / Failed, and Ungraded in AssessmentsSection', async () => {
    mockListAssessments.mockResolvedValue({ data: sampleAssessments, count: 3 });

    render(<AssessmentsSection role={ROLES.PROGRAM_MANAGER} />);

    await waitFor(() => {
      expect(screen.getByText('Passed Skill Check')).toBeInTheDocument();
    });

    expect(screen.getByText('Passed')).toBeInTheDocument();
    expect(screen.getByText('Needs Support / Failed')).toBeInTheDocument();
    expect(screen.getByText('Ungraded')).toBeInTheDocument();
    expect(screen.queryByText('Completed')).not.toBeInTheDocument();
    expect(screen.queryByText('Rejected')).not.toBeInTheDocument();
  });

  it('renders Passed, Needs Support / Failed, and Ungraded in DigitalPassportView', () => {
    render(
      <DigitalPassportView
        beneficiary={{
          id: 'b-1',
          nirmaan_id: 'NIR-2026-000001',
          full_name: 'Student One',
          status: 'active',
          verification_status: 'verified',
          engagement_risk: 'low',
          metadata: {},
        }}
        enrollments={[]}
        assessments={sampleAssessments}
      />
    );

    expect(screen.getAllByText('Passed').length).toBeGreaterThanOrEqual(2);
    expect(screen.getAllByText('Needs Support / Failed').length).toBeGreaterThanOrEqual(2);
    expect(screen.getAllByText('Ungraded').length).toBeGreaterThanOrEqual(2);
    expect(screen.queryByText('Completed')).not.toBeInTheDocument();
    expect(screen.queryByText('Rejected')).not.toBeInTheDocument();
  });

  it('renders Passed, Needs Support / Failed, and Ungraded in StudentDashboard assessment history', async () => {
    mockFetchPassportBundle.mockResolvedValue({
      beneficiary: {
        id: 'b-1',
        nirmaan_id: 'NIR-2026-000001',
        full_name: 'Student One',
        status: 'active',
        verification_status: 'verified',
        engagement_risk: 'low',
        metadata: {},
      },
      enrollments: [],
      assessments: sampleAssessments,
      referrals: [],
      followUps: [],
      programs: [],
    });

    render(
      <AuthContext.Provider
        value={{
          profile: { id: 'stu-1', full_name: 'Student One', role: ROLES.BENEFICIARY, is_active: true },
          beneficiaryLink: { beneficiary_id: 'b-1' },
          role: ROLES.BENEFICIARY,
          logout: vi.fn(),
        }}
      >
        <MemoryRouter>
          <StudentDashboard />
        </MemoryRouter>
      </AuthContext.Provider>
    );

    await waitFor(() => {
      expect(screen.getByRole('button', { name: /Assessment History/i })).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole('button', { name: /Assessment History/i }));

    await waitFor(() => {
      expect(screen.getByText('Passed Skill Check')).toBeInTheDocument();
    });

    expect(screen.getByText('Passed')).toBeInTheDocument();
    expect(screen.getByText('Needs Support / Failed')).toBeInTheDocument();
    expect(screen.getByText('Ungraded')).toBeInTheDocument();
    expect(screen.queryByText('Completed')).not.toBeInTheDocument();
    expect(screen.queryByText('Rejected')).not.toBeInTheDocument();
  });
});
