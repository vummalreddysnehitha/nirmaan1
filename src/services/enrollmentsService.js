import { mapDatabaseError, requireSupabaseClient } from './serviceUtils';

const ENROLLMENT_SELECT =
  'id, beneficiary_id, program_id, cohort_name, status, enrolled_at, expected_completion_date, exited_at, exit_reason, completion_percentage, source_referral_id, enrolled_by, updated_by, created_at, updated_at, beneficiary:beneficiaries(id, nirmaan_id, full_name, status), program:programs(id, code, name, category, program_manager_id)';

export async function listEnrollments({
  page = 1,
  pageSize = 10,
  status = '',
  programId = '',
  beneficiaryId = '',
} = {}) {
  const client = requireSupabaseClient();
  const from = (page - 1) * pageSize;
  const to = from + pageSize - 1;

  let query = client
    .from('enrollments')
    .select(ENROLLMENT_SELECT, { count: 'exact' })
    .order('enrolled_at', { ascending: false })
    .range(from, to);

  if (status) query = query.eq('status', status);
  if (programId) query = query.eq('program_id', programId);
  if (beneficiaryId) query = query.eq('beneficiary_id', beneficiaryId);

  const { data, count, error } = await query;
  if (error) {
    throw new Error(mapDatabaseError(error, 'Unable to load enrollments.'));
  }
  return { data: data || [], count: count || 0 };
}

export async function createEnrollment(values) {
  const client = requireSupabaseClient();
  const payload = {
    beneficiary_id: values.beneficiary_id,
    program_id: values.program_id,
    cohort_name: values.cohort_name ? values.cohort_name.trim() : null,
    status: values.status || 'enrolled',
    expected_completion_date: values.expected_completion_date || null,
    completion_percentage: Number(values.completion_percentage || 0),
    source_referral_id: values.source_referral_id || null,
  };

  const { data, error } = await client
    .from('enrollments')
    .insert(payload)
    .select(ENROLLMENT_SELECT)
    .single();

  if (error) {
    throw new Error(mapDatabaseError(error, 'Unable to create enrollment.'));
  }
  return data;
}

export async function updateEnrollment(enrollmentId, updates) {
  const client = requireSupabaseClient();
  const payload = {
    status: updates.status,
    cohort_name: updates.cohort_name !== undefined ? updates.cohort_name || null : undefined,
    expected_completion_date:
      updates.expected_completion_date !== undefined ? updates.expected_completion_date || null : undefined,
    completion_percentage:
      updates.completion_percentage !== undefined ? Number(updates.completion_percentage) : undefined,
    exit_reason: updates.exit_reason !== undefined ? updates.exit_reason || null : undefined,
  };

  Object.keys(payload).forEach((k) => payload[k] === undefined && delete payload[k]);

  const { data, error } = await client
    .from('enrollments')
    .update(payload)
    .eq('id', enrollmentId)
    .select(ENROLLMENT_SELECT)
    .single();

  if (error) {
    throw new Error(mapDatabaseError(error, 'Unable to update enrollment.'));
  }
  return data;
}
