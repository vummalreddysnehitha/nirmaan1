import { evaluateProgramEligibility, normalizeTagList } from './eligibilityEngine';

/**
 * NIRMAAN ONE — Deterministic Next Best Intervention Recommendation Engine
 *
 * Formula:
 *   Recommendation Score =
 *     (0.35 * Eligibility Match)
 *   + (0.25 * Skill Match)
 *   + (0.20 * Interest Match)
 *   + (0.20 * Support Need Match)
 *
 * Each component is bounded [0, 100].
 * Hard-ineligible programs (eligibility.status === 'ineligible') are marked
 * non-actionable and ranked after eligible/conditional opportunities.
 * Never invents missing criteria or presents scores as probability of success.
 */

function computeTagOverlap(requiredTags, beneficiaryTags) {
  if (requiredTags.length === 0) {
    return { configured: false, score: null, matched: [], missing: [] };
  }
  const benSet = new Set(beneficiaryTags);
  const matched = requiredTags.filter((t) => benSet.has(t));
  const missing = requiredTags.filter((t) => !benSet.has(t));
  const score = Math.round((matched.length / requiredTags.length) * 100);
  return { configured: true, score, matched, missing };
}

function computeEligibilityMatchScore(eligibility, beneficiary) {
  const mandatoryChecks = eligibility.checks.filter((c) => c.mandatory);
  const scores = mandatoryChecks.map((check) => {
    if (check.outcome === 'pass') return 100;
    if (check.outcome === 'missing_data') return 50;
    return 0;
  });

  // Preserve verification weighting when require_verified was not explicitly configured
  const hasExplicitVerificationCheck = mandatoryChecks.some(
    (c) => c.rule === 'require_verified' || c.rule === 'verification_status'
  );
  if (!hasExplicitVerificationCheck) {
    scores.push(beneficiary.verification_status === 'verified' ? 100 : 50);
  }

  if (scores.length === 0) return 0;
  return Math.round(scores.reduce((acc, v) => acc + v, 0) / scores.length);
}

const RANK_PRIORITY = {
  eligible: 0,
  conditionally_eligible: 1,
  unconfigured: 2,
  ineligible: 3,
};

export function evaluateProgramRecommendations({
  beneficiary,
  programs = [],
  enrollments = [],
  assessments = [],
}) {
  if (!beneficiary) {
    return { status: 'no_beneficiary', recommendations: [] };
  }

  const activeProgramIds = new Set(
    enrollments
      .filter((e) => ['enrolled', 'in_progress'].includes(e.status))
      .map((e) => e.program_id)
  );

  const meta = beneficiary.metadata || {};
  const benSkills = normalizeTagList(meta.skills);
  const benInterests = normalizeTagList(meta.interests);
  const benSupportNeeds = normalizeTagList(meta.support_needs);
  const passedAssessments = assessments.filter((a) => a.passed === true).length;

  const candidatePrograms = programs.filter(
    (p) => p.status === 'active' && !activeProgramIds.has(p.id)
  );

  const recommendations = candidatePrograms.map((program) => {
    const eligibility = evaluateProgramEligibility({
      beneficiary,
      program,
      enrollments,
      assessments,
    });

    if (eligibility.status === 'unconfigured') {
      return {
        program,
        awaitingConfiguration: true,
        eligible: false,
        actionable: false,
        eligibilityStatus: 'unconfigured',
        eligibility,
        score: null,
        components: null,
        matchingCriteria: [],
        missingCriteria: ['Program eligibility criteria not yet configured'],
        failedMandatoryCriteria: [],
        missingInformationCriteria: ['Program eligibility criteria not yet configured'],
        optionalMatches: [],
        reasons: ['Awaiting configuration of program eligibility criteria.'],
      };
    }

    const criteria = program.eligibility_criteria || {};
    const reqSkills = normalizeTagList(criteria.required_skills);
    const targetInterests = normalizeTagList(criteria.target_interests);
    const supportTags = normalizeTagList(criteria.support_tags);

    const matchingCriteria = [...eligibility.passedMandatoryChecks];
    if (
      !eligibility.checks.some((c) => c.rule === 'require_verified') &&
      beneficiary.verification_status === 'verified'
    ) {
      matchingCriteria.push('Beneficiary identity verified');
    }

    const missingCriteria = [
      ...eligibility.failedMandatoryChecks,
      ...eligibility.missingInformationChecks,
    ];

    if (
      !eligibility.checks.some((c) => c.rule === 'require_verified' || c.rule === 'verification_status') &&
      beneficiary.verification_status !== 'verified'
    ) {
      missingCriteria.push(`Verification status is ${beneficiary.verification_status}`);
    }

    // 1. Eligibility Match (35%)
    const eligibilityMatch = computeEligibilityMatchScore(eligibility, beneficiary);

    // 2. Skill Match (25%)
    const skillEval = computeTagOverlap(reqSkills, benSkills);
    let skillMatch = 0;
    if (skillEval.configured) {
      skillMatch = skillEval.score;
      if (skillEval.matched.length > 0) {
        matchingCriteria.push(`Matching skills: ${skillEval.matched.join(', ')}`);
      }
      if (skillEval.missing.length > 0 && benSkills.length > 0) {
        // Already captured if mandatory, keep concise for score breakdown
      }
    } else {
      skillMatch = passedAssessments > 0 ? 100 : 0;
      if (passedAssessments > 0) {
        matchingCriteria.push(`${passedAssessments} passed assessment(s) recorded`);
      } else {
        missingCriteria.push('No required skills configured and no passed assessments yet');
      }
    }

    // 3. Interest Match (20%)
    const interestEval = computeTagOverlap(targetInterests, benInterests);
    const interestMatch = interestEval.configured ? interestEval.score : 0;
    if (interestEval.configured) {
      if (interestEval.matched.length > 0) {
        matchingCriteria.push(`Matching interests: ${interestEval.matched.join(', ')}`);
      }
      if (interestEval.missing.length > 0) {
        missingCriteria.push(`Unmatched interests (optional): ${interestEval.missing.join(', ')}`);
      }
    } else {
      missingCriteria.push('Program target interests not configured');
    }

    // 4. Support Need Match (20%)
    const supportEval = computeTagOverlap(supportTags, benSupportNeeds);
    const supportMatch = supportEval.configured ? supportEval.score : 0;
    if (supportEval.configured) {
      if (supportEval.matched.length > 0) {
        matchingCriteria.push(`Support alignment: ${supportEval.matched.join(', ')}`);
      }
      if (supportEval.missing.length > 0) {
        missingCriteria.push(
          `Additional support tags not matched (optional): ${supportEval.missing.join(', ')}`
        );
      }
    } else {
      missingCriteria.push('Program support tags not configured');
    }

    const totalScore = Number(
      (
        0.35 * eligibilityMatch +
        0.25 * skillMatch +
        0.2 * interestMatch +
        0.2 * supportMatch
      ).toFixed(1)
    );

    const uniqueMatching = Array.from(new Set(matchingCriteria));
    const uniqueMissing = Array.from(new Set(missingCriteria));
    const actionable = eligibility.status === 'eligible' || eligibility.status === 'conditionally_eligible';

    const reasons = [
      eligibility.status === 'ineligible'
        ? `Ineligible (${eligibility.failedMandatoryChecks.join('; ')}). Priority score ${totalScore}/100 shown for staff diagnostics only.`
        : eligibility.status === 'conditionally_eligible'
        ? `Conditionally eligible (missing info: ${eligibility.missingInformationChecks.join('; ')}). Weighted priority ${totalScore}/100 (Eligibility ${eligibilityMatch}%, Skill ${skillMatch}%, Interest ${interestMatch}%, Support ${supportMatch}%).`
        : `Weighted priority ${totalScore}/100 (Eligibility ${eligibilityMatch}%, Skill ${skillMatch}%, Interest ${interestMatch}%, Support ${supportMatch}%).`,
    ];

    return {
      program,
      awaitingConfiguration: false,
      eligible: eligibility.status === 'eligible',
      actionable,
      eligibilityStatus: eligibility.status,
      eligibility,
      score: totalScore,
      components: {
        eligibilityMatch,
        skillMatch,
        interestMatch,
        supportMatch,
      },
      matchingCriteria: uniqueMatching,
      missingCriteria: uniqueMissing,
      failedMandatoryCriteria: eligibility.failedMandatoryChecks,
      missingInformationCriteria: eligibility.missingInformationChecks,
      optionalMatches: eligibility.optionalPreferenceMatches.matched,
      reasons,
    };
  });

  recommendations.sort((a, b) => {
    const rankA = RANK_PRIORITY[a.eligibilityStatus] ?? 9;
    const rankB = RANK_PRIORITY[b.eligibilityStatus] ?? 9;
    if (rankA !== rankB) return rankA - rankB;
    return (b.score ?? -1) - (a.score ?? -1);
  });

  return {
    status: recommendations.length > 0 ? 'ready' : 'no_candidates',
    recommendations,
  };
}
