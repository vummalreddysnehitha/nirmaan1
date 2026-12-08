import { describe, expect, it } from 'vitest';
import {
  evaluateAllProgramsEligibility,
  evaluateProgramEligibility,
} from '../utils/eligibilityEngine';

const REF_DATE = new Date('2026-12-08T00:00:00Z');

const fullProgram = {
  id: '11111111-1111-4111-8111-111111111111',
  code: 'IMP-2026',
  name: 'Impact Tech Hiring',
  category: 'impact_hiring',
  status: 'active',
  eligibility_criteria: {
    min_age: 18,
    max_age: 28,
    min_education_level: 'grade_12',
    allowed_education_levels: ['grade_12', 'iti_diploma', 'graduate'],
    allowed_states: ['Telangana', 'Maharashtra'],
    allowed_districts: ['Hyderabad', 'Pune'],
    allowed_employment_statuses: ['unemployed_seeking', 'student'],
    required_categories: ['skill_development'],
    required_skills: ['python', 'sql'],
    target_interests: ['it'],
    support_tags: ['placement'],
    require_verified: true,
    require_passed_assessment: true,
  },
};

const fullBeneficiary = {
  id: '22222222-2222-4222-8222-222222222222',
  nirmaan_id: 'NIR-2026-000001',
  full_name: 'Asha Devi',
  date_of_birth: '2004-05-10', // age 22 on 2026-12-08
  education_level: 'graduate',
  location_state: 'Telangana',
  location_district: 'Hyderabad',
  status: 'active',
  verification_status: 'verified',
  metadata: {
    employment_status: 'unemployed_seeking',
    skills: ['python', 'sql', 'excel'],
    interests: ['it'],
    support_needs: ['placement'],
  },
};

const completedSkillEnrollment = {
  id: '33333333-3333-4333-8333-333333333333',
  program_id: '44444444-4444-4444-8444-444444444444',
  status: 'completed',
  program: { id: '44444444-4444-4444-8444-444444444444', category: 'skill_development' },
};

const passedAssessment = {
  id: '55555555-5555-4555-8555-555555555555',
  assessment_type: 'skill_evaluation',
  passed: true,
};

describe('Phase 4 Eligibility Engine', () => {
  it('marks a fully matching beneficiary as eligible with passed check explanations', () => {
    const res = evaluateProgramEligibility({
      beneficiary: fullBeneficiary,
      program: fullProgram,
      enrollments: [completedSkillEnrollment],
      assessments: [passedAssessment],
      referenceDate: REF_DATE,
    });

    expect(res.status).toBe('eligible');
    expect(res.isEligible).toBe(true);
    expect(res.failedMandatoryChecks).toEqual([]);
    expect(res.missingInformationChecks).toEqual([]);
    expect(res.passedMandatoryChecks.length).toBeGreaterThanOrEqual(8);
    expect(res.optionalPreferenceMatches.matched).toContain('Matching interests: it');
  });

  it('fails mandatory age criterion when beneficiary is outside min_age / max_age', () => {
    const underageBen = { ...fullBeneficiary, date_of_birth: '2012-01-01' }; // age 14
    const res = evaluateProgramEligibility({
      beneficiary: underageBen,
      program: {
        id: 'p-age',
        status: 'active',
        eligibility_criteria: { min_age: 18, max_age: 28 },
      },
      referenceDate: REF_DATE,
    });

    expect(res.status).toBe('ineligible');
    expect(res.isEligible).toBe(false);
    expect(res.failedMandatoryChecks.some((m) => /Age 14 is outside required range/i.test(m))).toBe(
      true
    );
  });

  it('treats missing date of birth as conditionally_eligible rather than failed', () => {
    const noDobBen = { ...fullBeneficiary, date_of_birth: null };
    const res = evaluateProgramEligibility({
      beneficiary: noDobBen,
      program: {
        id: 'p-age',
        status: 'active',
        eligibility_criteria: { min_age: 18, max_age: 28 },
      },
      referenceDate: REF_DATE,
    });

    expect(res.status).toBe('conditionally_eligible');
    expect(res.isEligible).toBe(false);
    expect(res.failedMandatoryChecks).toEqual([]);
    expect(res.missingInformationChecks).toContain(
      'Date of birth is missing to verify age eligibility'
    );
  });

  it('treats missing education information as conditionally_eligible rather than failed', () => {
    const noEduBen = { ...fullBeneficiary, education_level: '' };
    const res = evaluateProgramEligibility({
      beneficiary: noEduBen,
      program: {
        id: 'p-edu',
        status: 'active',
        eligibility_criteria: { min_education_level: 'grade_12' },
      },
      referenceDate: REF_DATE,
    });

    expect(res.status).toBe('conditionally_eligible');
    expect(res.failedMandatoryChecks).toEqual([]);
    expect(res.missingInformationChecks[0]).toMatch(/Education level is missing/i);
  });

  it('marks unverified beneficiary as ineligible when require_verified is enabled', () => {
    const unverifiedBen = { ...fullBeneficiary, verification_status: 'pending_verification' };
    const res = evaluateProgramEligibility({
      beneficiary: unverifiedBen,
      program: {
        id: 'p-ver',
        status: 'active',
        eligibility_criteria: { require_verified: true },
      },
      referenceDate: REF_DATE,
    });

    expect(res.status).toBe('ineligible');
    expect(res.failedMandatoryChecks[0]).toMatch(/pending_verification/i);
  });

  it('flags required skills mismatch as ineligible when skills are recorded without required skills', () => {
    const wrongSkillsBen = {
      ...fullBeneficiary,
      metadata: { ...fullBeneficiary.metadata, skills: ['tailoring'] },
    };
    const res = evaluateProgramEligibility({
      beneficiary: wrongSkillsBen,
      program: {
        id: 'p-skills',
        status: 'active',
        eligibility_criteria: { required_skills: ['python', 'sql'] },
      },
      referenceDate: REF_DATE,
    });

    expect(res.status).toBe('ineligible');
    expect(res.failedMandatoryChecks[0]).toMatch(/Missing required skills: python, sql/i);
  });

  it('flags location mismatch on allowed_states or allowed_districts', () => {
    const wrongLocationBen = {
      ...fullBeneficiary,
      location_state: 'Karnataka',
      location_district: 'Bengaluru',
    };
    const res = evaluateProgramEligibility({
      beneficiary: wrongLocationBen,
      program: {
        id: 'p-loc',
        status: 'active',
        eligibility_criteria: { allowed_states: ['Telangana'], allowed_districts: ['Hyderabad'] },
      },
      referenceDate: REF_DATE,
    });

    expect(res.status).toBe('ineligible');
    expect(res.failedMandatoryChecks).toHaveLength(2);
  });

  it('flags employment status mismatch on allowed_employment_statuses', () => {
    const employedBen = {
      ...fullBeneficiary,
      metadata: { ...fullBeneficiary.metadata, employment_status: 'employed_full_time' },
    };
    const res = evaluateProgramEligibility({
      beneficiary: employedBen,
      program: {
        id: 'p-emp',
        status: 'active',
        eligibility_criteria: { allowed_employment_statuses: ['unemployed_seeking', 'student'] },
      },
      referenceDate: REF_DATE,
    });

    expect(res.status).toBe('ineligible');
    expect(res.failedMandatoryChecks[0]).toMatch(/Employment status/i);
  });

  it('enforces require_passed_assessment cleanly', () => {
    const failAssessment = evaluateProgramEligibility({
      beneficiary: fullBeneficiary,
      program: {
        id: 'p-ass',
        status: 'active',
        eligibility_criteria: { require_passed_assessment: true },
      },
      assessments: [{ id: 'a1', passed: false }],
      referenceDate: REF_DATE,
    });
    expect(failAssessment.status).toBe('ineligible');
    expect(failAssessment.failedMandatoryChecks).toContain(
      'At least one passed assessment is required'
    );

    const passAssessment = evaluateProgramEligibility({
      beneficiary: fullBeneficiary,
      program: {
        id: 'p-ass',
        status: 'active',
        eligibility_criteria: { require_passed_assessment: true },
      },
      assessments: [passedAssessment],
      referenceDate: REF_DATE,
    });
    expect(passAssessment.status).toBe('eligible');
  });

  it('marks unconfigured programs as unconfigured', () => {
    const res = evaluateProgramEligibility({
      beneficiary: fullBeneficiary,
      program: { id: 'p-empty', status: 'active', eligibility_criteria: {} },
    });

    expect(res.status).toBe('unconfigured');
    expect(res.awaitingConfiguration).toBe(true);
    expect(res.isEligible).toBe(false);
  });

  it('evaluates multiple criteria together and ranks eligible -> conditionally_eligible -> unconfigured -> ineligible', () => {
    const benMissingDob = { ...fullBeneficiary, date_of_birth: null };
    const evalSummary = evaluateAllProgramsEligibility({
      beneficiary: benMissingDob,
      programs: [
        fullProgram,
        {
          id: 'p-inelig',
          code: 'IN-1',
          name: 'State Restricted',
          status: 'active',
          eligibility_criteria: { allowed_states: ['Gujarat'] },
        },
        {
          id: 'p-elig',
          code: 'EL-1',
          name: 'Verified & Python',
          status: 'active',
          eligibility_criteria: { require_verified: true, required_skills: ['python'] },
        },
        {
          id: 'p-unc',
          code: 'UN-1',
          name: 'Unconfigured',
          status: 'active',
          eligibility_criteria: {},
        },
      ],
      enrollments: [completedSkillEnrollment],
      assessments: [passedAssessment],
      referenceDate: REF_DATE,
    });

    expect(evalSummary.summary).toEqual({
      eligibleCount: 1,
      conditionallyEligibleCount: 1,
      ineligibleCount: 1,
      unconfiguredCount: 1,
    });
    expect(evalSummary.results.map((r) => r.status)).toEqual([
      'eligible',
      'conditionally_eligible',
      'unconfigured',
      'ineligible',
    ]);
  });

  it('prioritizes actual mandatory failure as ineligible even when other profile fields are missing, while keeping optional preference gaps non-blocking', () => {
    const mixedBen = {
      ...fullBeneficiary,
      date_of_birth: null,
      education_level: 'primary',
      metadata: {
        ...fullBeneficiary.metadata,
        interests: ['agriculture'],
      },
    };

    const res = evaluateProgramEligibility({
      beneficiary: mixedBen,
      program: {
        id: 'p-mix',
        status: 'active',
        eligibility_criteria: {
          min_age: 18,
          min_education_level: 'grade_12',
          target_interests: ['it'],
        },
      },
      referenceDate: REF_DATE,
    });

    expect(res.status).toBe('ineligible');
    expect(res.failedMandatoryChecks).toHaveLength(1);
    expect(res.missingInformationChecks).toHaveLength(1);
    expect(res.optionalPreferenceMatches.unmatched).toContain('Unmatched interests: it');

    const prefOnlyBen = {
      ...fullBeneficiary,
      metadata: { ...fullBeneficiary.metadata, interests: ['agriculture'] },
    };
    const prefRes = evaluateProgramEligibility({
      beneficiary: prefOnlyBen,
      program: {
        id: 'p-pref',
        status: 'active',
        eligibility_criteria: {
          min_education_level: 'grade_12',
          target_interests: ['it'],
        },
      },
      referenceDate: REF_DATE,
    });
    expect(prefRes.status).toBe('eligible');
  });
});
