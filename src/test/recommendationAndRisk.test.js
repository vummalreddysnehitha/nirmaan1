import { describe, expect, it } from 'vitest';
import { evaluateProgramRecommendations } from '../utils/recommendationEngine';
import { calculateEngagementRiskIndicator } from '../utils/riskIndicator';

describe('Next Best Intervention Recommendation Engine', () => {
  it('marks programs without configured eligibility_criteria as awaiting configuration', () => {
    const res = evaluateProgramRecommendations({
      beneficiary: { id: 'b1', verification_status: 'verified', metadata: {} },
      programs: [
        { id: 'p1', code: 'SKL-1', name: 'Unconfigured Skill Track', status: 'active', eligibility_criteria: {} },
      ],
      enrollments: [],
      assessments: [],
    });

    expect(res.recommendations).toHaveLength(1);
    expect(res.recommendations[0].awaitingConfiguration).toBe(true);
    expect(res.recommendations[0].score).toBeNull();
  });

  it('computes deterministic weighted priority score using real criteria and excludes active enrollments', () => {
    const res = evaluateProgramRecommendations({
      beneficiary: {
        id: 'b1',
        date_of_birth: '2004-01-01',
        verification_status: 'verified',
        metadata: {
          skills: ['excel', 'communication'],
          interests: ['it'],
          support_needs: ['placement'],
        },
      },
      programs: [
        {
          id: 'p-active',
          code: 'SCH-1',
          name: 'Already Active',
          category: 'school_adoption',
          status: 'active',
          eligibility_criteria: { min_age: 15, max_age: 25 },
        },
        {
          id: 'p-target',
          code: 'IMP-1',
          name: 'Impact Hiring Tech',
          category: 'impact_hiring',
          status: 'active',
          eligibility_criteria: {
            min_age: 18,
            max_age: 28,
            required_skills: ['excel', 'communication'],
            target_interests: ['it'],
            support_tags: ['placement'],
          },
        },
      ],
      enrollments: [
        { id: 'e1', program_id: 'p-active', status: 'in_progress', program: { category: 'school_adoption' } },
      ],
      assessments: [],
    });

    expect(res.recommendations).toHaveLength(1);
    expect(res.recommendations[0].program.id).toBe('p-target');
    expect(res.recommendations[0].awaitingConfiguration).toBe(false);
    expect(res.recommendations[0].eligibilityStatus).toBe('eligible');
    expect(res.recommendations[0].actionable).toBe(true);
    // 0.35*100 + 0.25*100 + 0.20*100 + 0.20*100 = 100
    expect(res.recommendations[0].score).toBe(100);
  });

  it('orders eligible ahead of conditionally_eligible and marks hard-ineligible programs non-actionable', () => {
    const res = evaluateProgramRecommendations({
      beneficiary: {
        id: 'b1',
        date_of_birth: null,
        location_state: 'Telangana',
        verification_status: 'verified',
        metadata: { skills: ['excel'], interests: ['it'], support_needs: ['placement'] },
      },
      programs: [
        {
          id: 'p-inelig',
          code: 'IN-1',
          name: 'Other State Track',
          category: 'impact_hiring',
          status: 'active',
          eligibility_criteria: { allowed_states: ['Gujarat'], target_interests: ['it'] },
        },
        {
          id: 'p-cond',
          code: 'CN-1',
          name: 'Age Checked Track',
          category: 'skill_development',
          status: 'active',
          eligibility_criteria: { min_age: 18 },
        },
        {
          id: 'p-elig',
          code: 'EL-1',
          name: 'Skill Track',
          category: 'skill_development',
          status: 'active',
          eligibility_criteria: { required_skills: ['excel'], allowed_states: ['Telangana'] },
        },
      ],
      enrollments: [],
      assessments: [],
    });

    expect(res.recommendations.map((r) => r.program.id)).toEqual(['p-elig', 'p-cond', 'p-inelig']);
    expect(res.recommendations[0].actionable).toBe(true);
    expect(res.recommendations[1].eligibilityStatus).toBe('conditionally_eligible');
    expect(res.recommendations[2].eligibilityStatus).toBe('ineligible');
    expect(res.recommendations[2].actionable).toBe(false);
  });
});

describe('Engagement-Risk Indicator', () => {
  it('returns insufficientData when attendance, engagement, or progress is missing', () => {
    const res = calculateEngagementRiskIndicator({
      beneficiary: { metadata: { attendance_pct: 80 } },
      enrollments: [],
    });
    expect(res.insufficientData).toBe(true);
    expect(res.score).toBeNull();
    expect(res.missingInputs).toEqual(['Engagement %', 'Enrollment Progress %']);
  });

  it('calculates exact weighted score and High/Medium/Low bands', () => {
    // Low: 0.4*(100-90) + 0.3*(100-80) + 0.3*(100-90) = 4 + 6 + 3 = 13
    const low = calculateEngagementRiskIndicator({
      beneficiary: { metadata: { attendance_pct: 90, engagement_pct: 80 } },
      enrollments: [{ status: 'in_progress', completion_percentage: 90 }],
    });
    expect(low.insufficientData).toBe(false);
    expect(low.score).toBe(13);
    expect(low.classification).toBe('low');

    // High: 0.4*(100-20) + 0.3*(100-20) + 0.3*(100-30) = 32 + 24 + 21 = 77
    const high = calculateEngagementRiskIndicator({
      beneficiary: { metadata: { attendance_pct: 20, engagement_pct: 20 } },
      enrollments: [{ status: 'in_progress', completion_percentage: 30 }],
    });
    expect(high.score).toBe(77);
    expect(high.classification).toBe('high');
  });
});
