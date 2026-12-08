import { mapDatabaseError, requireSupabaseClient, splitCsvTags } from './serviceUtils';

const BENEFICIARY_COLUMNS =
  'id, nirmaan_id, full_name, date_of_birth, gender, email, phone, guardian_name, guardian_phone, location_state, location_district, location_city, education_level, status, engagement_risk, verification_status, assigned_coordinator_id, created_by, metadata, created_at, updated_at';

export async function listBeneficiaries({
  page = 1,
  pageSize = 10,
  search = '',
  status = '',
  programId = '',
} = {}) {
  const client = requireSupabaseClient();
  const from = (page - 1) * pageSize;
  const to = from + pageSize - 1;

  // If filtering by programId, resolve matching beneficiary IDs from enrollments first
  let programBeneficiaryIds = null;
  if (programId) {
    const { data: enrRows, error: enrErr } = await client
      .from('enrollments')
      .select('beneficiary_id')
      .eq('program_id', programId);

    if (enrErr) {
      throw new Error(mapDatabaseError(enrErr, 'Unable to filter beneficiaries by program.'));
    }
    programBeneficiaryIds = Array.from(new Set((enrRows || []).map((r) => r.beneficiary_id)));
    if (programBeneficiaryIds.length === 0) {
      return { data: [], count: 0 };
    }
  }

  let query = client
    .from('beneficiaries')
    .select(BENEFICIARY_COLUMNS, { count: 'exact' })
    .order('created_at', { ascending: false })
    .range(from, to);

  if (status) {
    query = query.eq('status', status);
  }
  if (programBeneficiaryIds) {
    query = query.in('id', programBeneficiaryIds);
  }
  if (search && search.trim()) {
    const term = search.trim().replace(/[,%]/g, '');
    query = query.or(`full_name.ilike.%${term}%,nirmaan_id.ilike.%${term}%`);
  }

  const { data, count, error } = await query;
  if (error) {
    throw new Error(mapDatabaseError(error, 'Unable to load beneficiaries.'));
  }
  return { data: data || [], count: count || 0 };
}

export async function listAllAccessibleBeneficiariesBrief() {
  const client = requireSupabaseClient();
  const { data, error } = await client
    .from('beneficiaries')
    .select('id, nirmaan_id, full_name, status, verification_status')
    .order('full_name', { ascending: true })
    .limit(500);

  if (error) {
    throw new Error(mapDatabaseError(error, 'Unable to load beneficiary selector options.'));
  }
  return data || [];
}

function pickEnrollableDiscoveryFields(row) {
  return {
    id: row.id,
    nirmaan_id: row.nirmaan_id,
    full_name: row.full_name,
    status: row.status,
    verification_status: row.verification_status,
  };
}

export async function listEnrollableBeneficiaries({ programId, search = '' } = {}) {
  if (!programId) {
    throw new Error('Program ID is required to discover enrollable beneficiaries.');
  }

  const client = requireSupabaseClient();
  const { data, error } = await client.rpc('list_enrollable_beneficiaries', {
    p_program_id: programId,
    p_search: search && search.trim() ? search.trim() : null,
  });

  if (error) {
    throw new Error(
      mapDatabaseError(error, 'Unable to load eligible verified beneficiaries for this program.')
    );
  }
  return (data || []).map(pickEnrollableDiscoveryFields);
}

export async function getBeneficiaryById(beneficiaryId) {
  const client = requireSupabaseClient();
  const { data, error } = await client
    .from('beneficiaries')
    .select(BENEFICIARY_COLUMNS)
    .eq('id', beneficiaryId)
    .maybeSingle();

  if (error) {
    throw new Error(mapDatabaseError(error, 'Unable to load beneficiary profile.'));
  }
  return data;
}

export async function checkPotentialDuplicateBeneficiaries({ email, phone, fullName, dateOfBirth }) {
  const client = requireSupabaseClient();
  const matches = [];
  const seen = new Set();

  if (email && email.trim()) {
    const { data } = await client
      .from('beneficiaries')
      .select('id, nirmaan_id, full_name, email, phone, date_of_birth')
      .ilike('email', email.trim())
      .limit(5);
    (data || []).forEach((row) => {
      if (!seen.has(row.id)) {
        seen.add(row.id);
        matches.push({ ...row, matchReason: 'Same email' });
      }
    });
  }

  if (phone && phone.trim()) {
    const { data } = await client
      .from('beneficiaries')
      .select('id, nirmaan_id, full_name, email, phone, date_of_birth')
      .eq('phone', phone.trim())
      .limit(5);
    (data || []).forEach((row) => {
      if (!seen.has(row.id)) {
        seen.add(row.id);
        matches.push({ ...row, matchReason: 'Same phone number' });
      }
    });
  }

  if (fullName && fullName.trim() && dateOfBirth) {
    const { data } = await client
      .from('beneficiaries')
      .select('id, nirmaan_id, full_name, email, phone, date_of_birth')
      .ilike('full_name', fullName.trim())
      .eq('date_of_birth', dateOfBirth)
      .limit(5);
    (data || []).forEach((row) => {
      if (!seen.has(row.id)) {
        seen.add(row.id);
        matches.push({ ...row, matchReason: 'Same full name & date of birth' });
      }
    });
  }

  return matches;
}

function buildBeneficiaryPayload(values, existingMetadata = {}, { includeAdminFields = false, isCreate = false } = {}) {
  const nextMeta = { ...existingMetadata };

  if (values.attendance_pct !== undefined) {
    nextMeta.attendance_pct = values.attendance_pct;
  } else if (isCreate) {
    delete nextMeta.attendance_pct;
  }

  if (values.engagement_pct !== undefined) {
    nextMeta.engagement_pct = values.engagement_pct;
  } else if (isCreate) {
    delete nextMeta.engagement_pct;
  }

  const interests = splitCsvTags(values.interests_csv);
  const skills = splitCsvTags(values.skills_csv);
  const supportNeeds = splitCsvTags(values.support_needs_csv);

  if (interests.length > 0 || !isCreate) nextMeta.interests = interests;
  if (skills.length > 0 || !isCreate) nextMeta.skills = skills;
  if (supportNeeds.length > 0 || !isCreate) nextMeta.support_needs = supportNeeds;

  if (values.employment_status && values.employment_status.trim()) {
    nextMeta.employment_status = values.employment_status.trim();
  } else if (!isCreate) {
    delete nextMeta.employment_status;
  }

  const payload = {
    full_name: values.full_name.trim(),
    date_of_birth: values.date_of_birth || null,
    gender: values.gender || null,
    email: values.email ? values.email.trim().toLowerCase() : null,
    phone: values.phone ? values.phone.trim() : null,
    guardian_name: values.guardian_name ? values.guardian_name.trim() : null,
    guardian_phone: values.guardian_phone ? values.guardian_phone.trim() : null,
    location_state: values.location_state ? values.location_state.trim() : null,
    location_district: values.location_district ? values.location_district.trim() : null,
    location_city: values.location_city ? values.location_city.trim() : null,
    education_level: values.education_level ? values.education_level.trim() : null,
    status: values.status || 'active',
    engagement_risk: values.engagement_risk || 'low',
    metadata: nextMeta,
  };

  if (includeAdminFields) {
    if (values.verification_status) {
      payload.verification_status = values.verification_status;
    }
    payload.assigned_coordinator_id = values.assigned_coordinator_id || null;
  } else if (isCreate && values.assigned_coordinator_id) {
    payload.assigned_coordinator_id = values.assigned_coordinator_id;
  }

  return payload;
}

export async function createBeneficiary(values, { isSuperAdmin = false } = {}) {
  const client = requireSupabaseClient();
  // Never generate nirmaan_id in JS; DB trigger assign_beneficiary_nirmaan_id() sets it.
  const payload = buildBeneficiaryPayload(values, {}, { includeAdminFields: isSuperAdmin, isCreate: true });

  const { data, error } = await client
    .from('beneficiaries')
    .insert(payload)
    .select(BENEFICIARY_COLUMNS)
    .single();

  if (error) {
    throw new Error(mapDatabaseError(error, 'Unable to register beneficiary.'));
  }
  return data;
}

export async function updateBeneficiary(
  beneficiaryId,
  values,
  existingMetadata = {},
  { isSuperAdmin = false } = {}
) {
  const client = requireSupabaseClient();
  const payload = buildBeneficiaryPayload(values, existingMetadata, {
    includeAdminFields: isSuperAdmin,
    isCreate: false,
  });

  const { data, error } = await client
    .from('beneficiaries')
    .update(payload)
    .eq('id', beneficiaryId)
    .select(BENEFICIARY_COLUMNS)
    .single();

  if (error) {
    throw new Error(mapDatabaseError(error, 'Unable to update beneficiary details.'));
  }
  return data;
}

export async function listActiveStaffByRole(roleName) {
  const client = requireSupabaseClient();
  const { data, error } = await client
    .from('profiles')
    .select('id, full_name, email, role')
    .eq('role', roleName)
    .eq('is_active', true)
    .order('full_name', { ascending: true });

  if (error) {
    throw new Error(mapDatabaseError(error, 'Unable to load staff options.'));
  }
  return data || [];
}

export async function fetchBeneficiaryPassportBundle(beneficiaryId, { includeFollowUps = true } = {}) {
  const client = requireSupabaseClient();

  const tasks = [
    getBeneficiaryById(beneficiaryId),
    client
      .from('enrollments')
      .select(
        'id, beneficiary_id, program_id, cohort_name, status, enrolled_at, expected_completion_date, exited_at, exit_reason, completion_percentage, source_referral_id, created_at, program:programs(id, code, name, category, status)'
      )
      .eq('beneficiary_id', beneficiaryId)
      .order('enrolled_at', { ascending: false }),
    client
      .from('assessments')
      .select(
        'id, beneficiary_id, enrollment_id, program_id, assessment_type, title, score, max_score, passed, assessed_at, notes, details, program:programs(id, code, name, category)'
      )
      .eq('beneficiary_id', beneficiaryId)
      .order('assessed_at', { ascending: false }),
    client
      .from('referrals')
      .select(
        'id, beneficiary_id, source_enrollment_id, source_program_id, target_program_id, status, priority, eligibility_snapshot, rationale, reviewed_by, reviewed_at, review_notes, created_at, source_program:programs!referrals_source_program_id_fkey(id, code, name, category), target_program:programs!referrals_target_program_id_fkey(id, code, name, category)'
      )
      .eq('beneficiary_id', beneficiaryId)
      .order('created_at', { ascending: false }),
  ];

  if (includeFollowUps) {
    tasks.push(
      client
        .from('follow_ups')
        .select(
          'id, beneficiary_id, enrollment_id, referral_id, follow_up_type, channel, status, due_at, completed_at, risk_flag, notes, assigned_to, created_at'
        )
        .eq('beneficiary_id', beneficiaryId)
        .order('due_at', { ascending: false })
    );
  }

  const results = await Promise.all(tasks);
  const [beneficiary, enrRes, assessRes, refRes, fuRes] = results;

  if (enrRes.error) throw new Error(mapDatabaseError(enrRes.error, 'Failed to load enrollments.'));
  if (assessRes.error) throw new Error(mapDatabaseError(assessRes.error, 'Failed to load assessments.'));
  if (refRes.error) throw new Error(mapDatabaseError(refRes.error, 'Failed to load referrals.'));
  if (fuRes?.error) throw new Error(mapDatabaseError(fuRes.error, 'Failed to load follow-ups.'));

  return {
    beneficiary,
    enrollments: enrRes.data || [],
    assessments: assessRes.data || [],
    referrals: refRes.data || [],
    followUps: fuRes?.data || [],
  };
}
