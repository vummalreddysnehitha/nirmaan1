import { mapDatabaseError, requireSupabaseClient } from './serviceUtils';

const REFERRAL_SELECT =
  'id, beneficiary_id, source_enrollment_id, source_program_id, target_program_id, status, priority, eligibility_snapshot, rationale, referred_by, reviewed_by, reviewed_at, review_notes, created_at, updated_at, beneficiary:beneficiaries(id, nirmaan_id, full_name, status), source_program:programs!referrals_source_program_id_fkey(id, code, name, category, program_manager_id), target_program:programs!referrals_target_program_id_fkey(id, code, name, category, program_manager_id)';

export async function listReferrals({
  page = 1,
  pageSize = 10,
  status = '',
  beneficiaryId = '',
} = {}) {
  const client = requireSupabaseClient();
  const from = (page - 1) * pageSize;
  const to = from + pageSize - 1;

  let query = client
    .from('referrals')
    .select(REFERRAL_SELECT, { count: 'exact' })
    .order('created_at', { ascending: false })
    .range(from, to);

  if (status) query = query.eq('status', status);
  if (beneficiaryId) query = query.eq('beneficiary_id', beneficiaryId);

  const { data, count, error } = await query;
  if (error) {
    throw new Error(mapDatabaseError(error, 'Unable to load referrals.'));
  }
  return { data: data || [], count: count || 0 };
}

export async function createReferral(values, { eligibilitySnapshot = {} } = {}) {
  const client = requireSupabaseClient();
  // Always starts in 'pending'; DB trigger populates referred_by & source_program_id
  const payload = {
    beneficiary_id: values.beneficiary_id,
    source_enrollment_id: values.source_enrollment_id || null,
    target_program_id: values.target_program_id,
    status: 'pending',
    priority: values.priority || 'normal',
    rationale: values.rationale.trim(),
    eligibility_snapshot: eligibilitySnapshot,
  };

  const { data, error } = await client
    .from('referrals')
    .insert(payload)
    .select(REFERRAL_SELECT)
    .single();

  if (error) {
    throw new Error(mapDatabaseError(error, 'Unable to submit referral.'));
  }
  return data;
}

export async function transitionReferralStatus(referralId, { status, reviewNotes = '' }) {
  const client = requireSupabaseClient();
  // Never send reviewed_by or reviewed_at; enforce_referral_workflow() sets them server-side
  const payload = {
    status,
    review_notes: reviewNotes ? reviewNotes.trim() : null,
  };

  const { data, error } = await client
    .from('referrals')
    .update(payload)
    .eq('id', referralId)
    .select(REFERRAL_SELECT)
    .single();

  if (error) {
    throw new Error(mapDatabaseError(error, 'Unable to update referral status.'));
  }
  return data;
}
