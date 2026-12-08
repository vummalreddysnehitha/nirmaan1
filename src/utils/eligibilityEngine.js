/**
 * NIRMAAN ONE — Deterministic Rule-Based Eligibility Engine (Phase 4)
 *
 * Evaluates a beneficiary against program eligibility criteria without ML,
 * hardcoded beneficiary data, or automatic profile/status mutation.
 *
 * Distinct evaluation outcomes:
 * - 'eligible': all configured mandatory criteria pass.
 * - 'conditionally_eligible': no mandatory criteria failed, but required
 *   beneficiary information is missing (missing data is NEVER treated as failure).
 * - 'ineligible': one or more mandatory criteria explicitly failed.
 * - 'unconfigured': program has no eligibility criteria configured yet.
 */

export const EDUCATION_LEVELS = Object.freeze([
  { value: 'no_formal_education', label: 'No Formal Education', rank: 0 },
  { value: 'primary', label: 'Primary (Up to Grade 5)', rank: 1 },
  { value: 'middle', label: 'Middle School (Grades 6–8)', rank: 2 },
  { value: 'grade_10', label: 'Secondary / Grade 10', rank: 3 },
  { value: 'grade_12', label: 'Higher Secondary / Grade 12', rank: 4 },
  { value: 'iti_diploma', label: 'ITI / Vocational Diploma', rank: 5 },
  { value: 'undergraduate', label: 'Undergraduate / Pursuing Degree', rank: 6 },
  { value: 'graduate', label: 'Graduate', rank: 7 },
  { value: 'postgraduate', label: 'Postgraduate & Above', rank: 8 },
]);

export const EMPLOYMENT_STATUSES = Object.freeze([
  { value: 'student', label: 'Student / In Education' },
  { value: 'unemployed_seeking', label: 'Unemployed (Seeking Work)' },
  { value: 'unemployed_not_seeking', label: 'Not Currently Seeking Work' },
  { value: 'part_time', label: 'Part-Time / Gig Employed' },
  { value: 'self_employed', label: 'Self-Employed / Informal' },
  { value: 'employed_full_time', label: 'Employed Full-Time' },
]);

const EDUCATION_SYNONYMS = {
  no_formal_education: ['no formal education', 'none', 'illiterate', 'uneducated'],
  primary: ['primary', 'grade 5', '5th', 'class 5'],
  middle: ['middle', 'middle school', 'grade 8', '8th', 'class 8'],
  grade_10: ['grade 10', '10th', 'ssc', 'matric', 'matriculation', 'secondary', 'class 10'],
  grade_12: ['grade 12', '12th', 'hsc', 'intermediate', 'higher secondary', 'plus two', '10+2', 'class 12'],
  iti_diploma: ['iti', 'diploma', 'iti / vocational diploma', 'vocational', 'polytechnic'],
  undergraduate: ['undergraduate', 'pursuing degree', 'ug', 'college'],
  graduate: ['graduate', 'bachelor', 'bachelors', 'b.tech', 'b.sc', 'b.a', 'b.com', 'degree'],
  postgraduate: ['postgraduate', 'post graduate', 'pg', 'master', 'masters', 'm.tech', 'mba', 'm.sc', 'phd'],
};

const EDUCATION_BY_VALUE = new Map(EDUCATION_LEVELS.map((item) => [item.value, item]));

export function normalizeTagList(arr) {
  if (!Array.isArray(arr)) return [];
  return Array.from(
    new Set(arr.map((item) => String(item).trim().toLowerCase()).filter(Boolean))
  );
}

export function normalizeEducationLevel(rawValue) {
  if (!rawValue || typeof rawValue !== 'string') return null;
  const trimmed = rawValue.trim();
  if (!trimmed) return null;

  const lower = trimmed.toLowerCase();
  const slug = lower.replace(/[\s-]+/g, '_');

  if (EDUCATION_BY_VALUE.has(slug)) {
    return EDUCATION_BY_VALUE.get(slug);
  }

  for (const [canonicalValue, aliases] of Object.entries(EDUCATION_SYNONYMS)) {
    if (aliases.some((alias) => lower === alias || lower.includes(alias))) {
      return EDUCATION_BY_VALUE.get(canonicalValue);
    }
  }

  return { value: slug, label: trimmed, rank: null };
}

export function getEducationLabel(rawValue) {
  const normalized = normalizeEducationLevel(rawValue);
  return normalized ? normalized.label : 'Not specified';
}

export function getEmploymentStatusLabel(rawValue) {
  if (!rawValue) return 'Not specified';
  const match = EMPLOYMENT_STATUSES.find(
    (s) => s.value === String(rawValue).trim().toLowerCase()
  );
  return match ? match.label : String(rawValue);
}

export function computeAgeYears(dateOfBirth, referenceDate = new Date()) {
  if (!dateOfBirth) return null;
  const dob = new Date(dateOfBirth);
  if (Number.isNaN(dob.getTime())) return null;
  let age = referenceDate.getFullYear() - dob.getFullYear();
  const m = referenceDate.getMonth() - dob.getMonth();
  if (m < 0 || (m === 0 && referenceDate.getDate() < dob.getDate())) {
    age -= 1;
  }
  return age >= 0 ? age : null;
}

export function hasConfiguredEligibilityCriteria(program) {
  const criteria = program?.eligibility_criteria || {};
  return Boolean(
    typeof criteria.min_age === 'number' ||
      typeof criteria.max_age === 'number' ||
      normalizeTagList(criteria.required_skills).length > 0 ||
      normalizeTagList(criteria.target_interests).length > 0 ||
      normalizeTagList(criteria.support_tags).length > 0 ||
      normalizeTagList(criteria.required_categories).length > 0 ||
      (typeof criteria.min_education_level === 'string' && criteria.min_education_level.trim()) ||
      normalizeTagList(criteria.allowed_education_levels).length > 0 ||
      normalizeTagList(criteria.allowed_states).length > 0 ||
      normalizeTagList(criteria.allowed_districts).length > 0 ||
      normalizeTagList(criteria.allowed_employment_statuses).length > 0 ||
      criteria.require_verified === true ||
      criteria.require_passed_assessment === true
  );
}

/**
 * Evaluates a single beneficiary against one program's eligibility_criteria.
 */
export function evaluateProgramEligibility({
  beneficiary,
  program,
  enrollments = [],
  assessments = [],
  referenceDate = new Date(),
}) {
  if (!beneficiary || !program) {
    return {
      status: 'ineligible',
      isEligible: false,
      awaitingConfiguration: false,
      checks: [],
      passedMandatoryChecks: [],
      failedMandatoryChecks: ['Beneficiary or program record unavailable'],
      missingInformationChecks: [],
      optionalPreferenceMatches: { matched: [], unmatched: [], missingProfileData: [] },
      summaryReason: 'Beneficiary or program data is missing.',
    };
  }

  const criteria = program.eligibility_criteria || {};
  const configured = hasConfiguredEligibilityCriteria(program);

  if (!configured) {
    return {
      status: 'unconfigured',
      isEligible: false,
      awaitingConfiguration: true,
      checks: [],
      passedMandatoryChecks: [],
      failedMandatoryChecks: [],
      missingInformationChecks: ['Program eligibility criteria not yet configured'],
      optionalPreferenceMatches: { matched: [], unmatched: [], missingProfileData: [] },
      summaryReason: 'Awaiting configuration of program eligibility criteria.',
    };
  }

  const meta = beneficiary.metadata || {};
  const checks = [];
  const passedMandatoryChecks = [];
  const failedMandatoryChecks = [];
  const missingInformationChecks = [];
  const optionalPreferenceMatches = {
    matched: [],
    unmatched: [],
    missingProfileData: [],
  };

  const recordCheck = (rule, label, outcome, detail, mandatory = true) => {
    checks.push({ rule, label, outcome, detail, mandatory });
    if (!mandatory) return;
    if (outcome === 'pass') passedMandatoryChecks.push(detail);
    else if (outcome === 'fail') failedMandatoryChecks.push(detail);
    else if (outcome === 'missing_data') missingInformationChecks.push(detail);
  };

  // 1. Lifecycle active status check
  if (beneficiary.status && beneficiary.status !== 'active') {
    recordCheck(
      'lifecycle_status',
      'Beneficiary Status',
      'fail',
      `Beneficiary lifecycle status is "${beneficiary.status}" (active required)`
    );
  }

  // 2. Verification requirement
  if (criteria.require_verified === true) {
    if (!beneficiary.verification_status) {
      recordCheck(
        'require_verified',
        'Identity Verification',
        'missing_data',
        'Beneficiary verification status is missing'
      );
    } else if (beneficiary.verification_status === 'verified') {
      recordCheck(
        'require_verified',
        'Identity Verification',
        'pass',
        'Beneficiary identity is verified'
      );
    } else {
      recordCheck(
        'require_verified',
        'Identity Verification',
        'fail',
        `Verification status is "${beneficiary.verification_status}" (verified identity required)`
      );
    }
  } else if (beneficiary.verification_status === 'rejected') {
    recordCheck(
      'verification_status',
      'Identity Verification',
      'fail',
      'Beneficiary profile verification was rejected'
    );
  }

  // 3. Age checks (min_age / max_age)
  const hasMinAge = typeof criteria.min_age === 'number';
  const hasMaxAge = typeof criteria.max_age === 'number';
  if (hasMinAge || hasMaxAge) {
    const age = computeAgeYears(beneficiary.date_of_birth, referenceDate);
    if (age === null) {
      recordCheck(
        'age',
        'Age Range',
        'missing_data',
        'Date of birth is missing to verify age eligibility'
      );
    } else {
      const okMin = !hasMinAge || age >= criteria.min_age;
      const okMax = !hasMaxAge || age <= criteria.max_age;
      const rangeLabel = `${hasMinAge ? criteria.min_age : 'any'}–${
        hasMaxAge ? criteria.max_age : 'any'
      }`;
      if (okMin && okMax) {
        recordCheck('age', 'Age Range', 'pass', `Age ${age} meets required range (${rangeLabel})`);
      } else {
        recordCheck('age', 'Age Range', 'fail', `Age ${age} is outside required range (${rangeLabel})`);
      }
    }
  }

  // 4. Education checks (min_education_level / allowed_education_levels)
  const minEduRaw =
    typeof criteria.min_education_level === 'string' ? criteria.min_education_level.trim() : '';
  const allowedEduList = normalizeTagList(criteria.allowed_education_levels);
  const benEdu = normalizeEducationLevel(beneficiary.education_level);

  if (minEduRaw) {
    const minEdu = normalizeEducationLevel(minEduRaw);
    if (!benEdu) {
      recordCheck(
        'min_education_level',
        'Minimum Education',
        'missing_data',
        `Education level is missing (minimum required: ${minEdu?.label || minEduRaw})`
      );
    } else if (benEdu.rank !== null && minEdu?.rank !== null) {
      if (benEdu.rank >= minEdu.rank) {
        recordCheck(
          'min_education_level',
          'Minimum Education',
          'pass',
          `Education (${benEdu.label}) meets minimum (${minEdu.label})`
        );
      } else {
        recordCheck(
          'min_education_level',
          'Minimum Education',
          'fail',
          `Education (${benEdu.label}) is below minimum required (${minEdu.label})`
        );
      }
    } else {
      recordCheck(
        'min_education_level',
        'Minimum Education',
        'missing_data',
        `Education level "${beneficiary.education_level}" could not be ranked against ${minEdu?.label || minEduRaw}`
      );
    }
  }

  if (allowedEduList.length > 0) {
    const allowedNormalized = allowedEduList.map(
      (item) => normalizeEducationLevel(item)?.value || item
    );
    if (!benEdu) {
      recordCheck(
        'allowed_education_levels',
        'Allowed Education Levels',
        'missing_data',
        'Education level is missing'
      );
    } else if (
      allowedNormalized.includes(benEdu.value) ||
      allowedEduList.includes(String(beneficiary.education_level).trim().toLowerCase())
    ) {
      recordCheck(
        'allowed_education_levels',
        'Allowed Education Levels',
        'pass',
        `Education (${benEdu.label}) is in allowed levels`
      );
    } else {
      recordCheck(
        'allowed_education_levels',
        'Allowed Education Levels',
        'fail',
        `Education (${benEdu.label}) does not match allowed levels (${allowedEduList
          .map((e) => getEducationLabel(e))
          .join(', ')})`
      );
    }
  }

  // 5. Location checks (allowed_states / allowed_districts)
  const allowedStates = normalizeTagList(criteria.allowed_states);
  if (allowedStates.length > 0) {
    const benState = beneficiary.location_state ? beneficiary.location_state.trim().toLowerCase() : '';
    if (!benState) {
      recordCheck(
        'allowed_states',
        'Allowed States',
        'missing_data',
        'Beneficiary state is missing for location check'
      );
    } else if (allowedStates.includes(benState)) {
      recordCheck(
        'allowed_states',
        'Allowed States',
        'pass',
        `State "${beneficiary.location_state.trim()}" is eligible`
      );
    } else {
      recordCheck(
        'allowed_states',
        'Allowed States',
        'fail',
        `State "${beneficiary.location_state.trim()}" is outside allowed states (${criteria.allowed_states.join(', ')})`
      );
    }
  }

  const allowedDistricts = normalizeTagList(criteria.allowed_districts);
  if (allowedDistricts.length > 0) {
    const benDistrict = beneficiary.location_district
      ? beneficiary.location_district.trim().toLowerCase()
      : '';
    if (!benDistrict) {
      recordCheck(
        'allowed_districts',
        'Allowed Districts',
        'missing_data',
        'Beneficiary district is missing for location check'
      );
    } else if (allowedDistricts.includes(benDistrict)) {
      recordCheck(
        'allowed_districts',
        'Allowed Districts',
        'pass',
        `District "${beneficiary.location_district.trim()}" is eligible`
      );
    } else {
      recordCheck(
        'allowed_districts',
        'Allowed Districts',
        'fail',
        `District "${beneficiary.location_district.trim()}" is outside allowed districts (${criteria.allowed_districts.join(', ')})`
      );
    }
  }

  // 6. Employment status check (metadata.employment_status)
  const allowedEmployment = normalizeTagList(criteria.allowed_employment_statuses);
  if (allowedEmployment.length > 0) {
    const rawEmp = meta.employment_status || beneficiary.employment_status || '';
    const benEmp = String(rawEmp).trim().toLowerCase();
    if (!benEmp) {
      recordCheck(
        'allowed_employment_statuses',
        'Employment Status',
        'missing_data',
        'Employment status is missing'
      );
    } else if (allowedEmployment.includes(benEmp)) {
      recordCheck(
        'allowed_employment_statuses',
        'Employment Status',
        'pass',
        `Employment status "${getEmploymentStatusLabel(benEmp)}" is eligible`
      );
    } else {
      recordCheck(
        'allowed_employment_statuses',
        'Employment Status',
        'fail',
        `Employment status "${getEmploymentStatusLabel(benEmp)}" is not eligible (allowed: ${allowedEmployment
          .map((s) => getEmploymentStatusLabel(s))
          .join(', ')})`
      );
    }
  }

  // 7. Prerequisite completed program categories
  const reqCategories = normalizeTagList(criteria.required_categories);
  if (reqCategories.length > 0) {
    const completedCategories = new Set(
      enrollments
        .filter((e) => e.status === 'completed' && e.program?.category)
        .map((e) => String(e.program.category).trim().toLowerCase())
    );
    const missingCats = reqCategories.filter((c) => !completedCategories.has(c));
    if (missingCats.length === 0) {
      recordCheck(
        'required_categories',
        'Prerequisite Track',
        'pass',
        `Completed prerequisite track(s): ${reqCategories.join(', ')}`
      );
    } else {
      recordCheck(
        'required_categories',
        'Prerequisite Track',
        'fail',
        `Prerequisite program category not completed: ${missingCats.join(', ')}`
      );
    }
  }

  // 8. Passed assessment requirement
  if (criteria.require_passed_assessment === true) {
    const passedCount = assessments.filter((a) => a.passed === true).length;
    if (passedCount > 0) {
      recordCheck(
        'require_passed_assessment',
        'Passed Assessment',
        'pass',
        `${passedCount} passed assessment(s) verified`
      );
    } else {
      recordCheck(
        'require_passed_assessment',
        'Passed Assessment',
        'fail',
        'At least one passed assessment is required'
      );
    }
  }

  // 9. Required skills check (mandatory when required_skills configured; missing skills array -> missing_data)
  const reqSkills = normalizeTagList(criteria.required_skills);
  if (reqSkills.length > 0) {
    const benSkills = normalizeTagList(meta.skills);
    if (benSkills.length === 0) {
      recordCheck(
        'required_skills',
        'Required Skills',
        'missing_data',
        `Beneficiary skills not recorded (program requires: ${reqSkills.join(', ')})`
      );
    } else {
      const benSet = new Set(benSkills);
      const matched = reqSkills.filter((s) => benSet.has(s));
      const missing = reqSkills.filter((s) => !benSet.has(s));
      if (missing.length === 0) {
        recordCheck(
          'required_skills',
          'Required Skills',
          'pass',
          `All required skills matched: ${matched.join(', ')}`
        );
      } else {
        recordCheck(
          'required_skills',
          'Required Skills',
          'fail',
          `Missing required skills: ${missing.join(', ')}`
        );
      }
    }
  }

  // 10. Optional preference checks (target_interests, support_tags)
  const targetInterests = normalizeTagList(criteria.target_interests);
  if (targetInterests.length > 0) {
    const benInterests = normalizeTagList(meta.interests);
    if (benInterests.length === 0) {
      optionalPreferenceMatches.missingProfileData.push('Beneficiary interests not recorded');
    } else {
      const benSet = new Set(benInterests);
      const matched = targetInterests.filter((t) => benSet.has(t));
      const unmatched = targetInterests.filter((t) => !benSet.has(t));
      if (matched.length > 0) {
        optionalPreferenceMatches.matched.push(`Matching interests: ${matched.join(', ')}`);
      }
      if (unmatched.length > 0) {
        optionalPreferenceMatches.unmatched.push(`Unmatched interests: ${unmatched.join(', ')}`);
      }
      checks.push({
        rule: 'target_interests',
        label: 'Target Interests (Preference)',
        outcome: matched.length > 0 ? 'pass' : 'info',
        detail:
          matched.length > 0
            ? `Matching interests: ${matched.join(', ')}`
            : `No overlap with target interests (${targetInterests.join(', ')})`,
        mandatory: false,
      });
    }
  }

  const supportTags = normalizeTagList(criteria.support_tags);
  if (supportTags.length > 0) {
    const benSupport = normalizeTagList(meta.support_needs);
    if (benSupport.length === 0) {
      optionalPreferenceMatches.missingProfileData.push('Beneficiary support needs not recorded');
    } else {
      const benSet = new Set(benSupport);
      const matched = supportTags.filter((t) => benSet.has(t));
      const unmatched = supportTags.filter((t) => !benSet.has(t));
      if (matched.length > 0) {
        optionalPreferenceMatches.matched.push(`Support alignment: ${matched.join(', ')}`);
      }
      if (unmatched.length > 0) {
        optionalPreferenceMatches.unmatched.push(
          `Additional support tags not matched: ${unmatched.join(', ')}`
        );
      }
      checks.push({
        rule: 'support_tags',
        label: 'Support Tags (Preference)',
        outcome: matched.length > 0 ? 'pass' : 'info',
        detail:
          matched.length > 0
            ? `Support alignment: ${matched.join(', ')}`
            : `No overlap with support tags (${supportTags.join(', ')})`,
        mandatory: false,
      });
    }
  }

  let status = 'eligible';
  if (failedMandatoryChecks.length > 0) {
    status = 'ineligible';
  } else if (missingInformationChecks.length > 0) {
    status = 'conditionally_eligible';
  }

  const summaryReason =
    status === 'eligible'
      ? 'Meets all configured mandatory eligibility criteria.'
      : status === 'conditionally_eligible'
      ? `Conditionally eligible — missing profile info: ${missingInformationChecks.join('; ')}.`
      : `Ineligible — ${failedMandatoryChecks.join('; ')}.`;

  return {
    status,
    isEligible: status === 'eligible',
    awaitingConfiguration: false,
    checks,
    passedMandatoryChecks,
    failedMandatoryChecks,
    missingInformationChecks,
    optionalPreferenceMatches,
    summaryReason,
  };
}

const STATUS_SORT_ORDER = {
  eligible: 0,
  conditionally_eligible: 1,
  unconfigured: 2,
  ineligible: 3,
};

/**
 * Evaluates a beneficiary across multiple programs, excluding currently active enrollments by default.
 */
export function evaluateAllProgramsEligibility({
  beneficiary,
  programs = [],
  enrollments = [],
  assessments = [],
  excludeActiveEnrollments = true,
  referenceDate = new Date(),
}) {
  if (!beneficiary) {
    return {
      status: 'no_beneficiary',
      summary: {
        eligibleCount: 0,
        conditionallyEligibleCount: 0,
        ineligibleCount: 0,
        unconfiguredCount: 0,
      },
      results: [],
    };
  }

  const activeProgramIds = new Set(
    enrollments
      .filter((e) => ['enrolled', 'in_progress'].includes(e.status))
      .map((e) => e.program_id)
  );

  const candidatePrograms = programs.filter(
    (p) => p.status === 'active' && (!excludeActiveEnrollments || !activeProgramIds.has(p.id))
  );

  const results = candidatePrograms.map((program) => ({
    program,
    ...evaluateProgramEligibility({
      beneficiary,
      program,
      enrollments,
      assessments,
      referenceDate,
    }),
  }));

  results.sort((a, b) => (STATUS_SORT_ORDER[a.status] ?? 9) - (STATUS_SORT_ORDER[b.status] ?? 9));

  return {
    status: results.length > 0 ? 'ready' : 'no_candidates',
    summary: {
      eligibleCount: results.filter((r) => r.status === 'eligible').length,
      conditionallyEligibleCount: results.filter((r) => r.status === 'conditionally_eligible').length,
      ineligibleCount: results.filter((r) => r.status === 'ineligible').length,
      unconfiguredCount: results.filter((r) => r.status === 'unconfigured').length,
    },
    results,
  };
}
