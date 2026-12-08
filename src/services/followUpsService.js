import { mapDatabaseError, requireSupabaseClient } from './serviceUtils';
import { toUtcIsoFromDateTimeLocal } from '../utils/followUpDates';

const FOLLOW_UP_SELECT =
  'id, beneficiary_id, enrollment_id, referral_id, follow_up_type, channel, status, due_at, completed_at, risk_flag, notes, assigned_to, created_by, created_at, updated_at, beneficiary:beneficiaries(id, nirmaan_id, full_name, engagement_risk)';

export async function listFollowUps({
  page = 1,
  pageSize = 10,
  filter = 'all', // 'all' | 'pending' | 'completed' | 'overdue'
  beneficiaryId = '',
} = {}) {
  const client = requireSupabaseClient();
  const from = (page - 1) * pageSize;
  const to = from + pageSize - 1;
  const nowIso = new Date().toISOString();

  let query = client
    .from('follow_ups')
    .select(FOLLOW_UP_SELECT, { count: 'exact' })
    .order('due_at', { ascending: true })
    .range(from, to);

  if (beneficiaryId) {
    query = query.eq('beneficiary_id', beneficiaryId);
  }

  if (filter === 'pending') {
    query = query.in('status', ['scheduled', 'rescheduled']);
  } else if (filter === 'completed') {
    query = query.eq('status', 'completed');
  } else if (filter === 'overdue') {
    query = query.in('status', ['scheduled', 'rescheduled', 'missed']).lt('due_at', nowIso);
  }

  const { data, count, error } = await query;
  if (error) {
    throw new Error(mapDatabaseError(error, 'Unable to load follow-ups.'));
  }
  return { data: data || [], count: count || 0 };
}

export async function createFollowUp(values) {
  const client = requireSupabaseClient();
  const dueAtIso = toUtcIsoFromDateTimeLocal(values.due_at);
  if (!dueAtIso) {
    throw new Error('Please provide a valid follow-up due date and time.');
  }

  const payload = {
    beneficiary_id: values.beneficiary_id,
    enrollment_id: values.enrollment_id || null,
    referral_id: values.referral_id || null,
    follow_up_type: values.follow_up_type,
    channel: values.channel || 'in_person',
    status: values.status || 'scheduled',
    due_at: dueAtIso,
    risk_flag: values.risk_flag || 'none',
    assigned_to: values.assigned_to || null,
    notes: values.notes ? values.notes.trim() : null,
  };

  const { data, error } = await client
    .from('follow_ups')
    .insert(payload)
    .select(FOLLOW_UP_SELECT)
    .single();

  if (error) {
    throw new Error(mapDatabaseError(error, 'Unable to schedule follow-up.'));
  }
  return data;
}

export async function updateFollowUp(followUpId, updates) {
  const client = requireSupabaseClient();
  let dueAtIso;
  if (updates.due_at !== undefined) {
    dueAtIso = toUtcIsoFromDateTimeLocal(updates.due_at);
    if (!dueAtIso) {
      throw new Error('Please provide a valid follow-up due date and time.');
    }
  }

  const payload = {
    status: updates.status,
    risk_flag: updates.risk_flag,
    notes: updates.notes !== undefined ? updates.notes || null : undefined,
    due_at: dueAtIso,
  };

  Object.keys(payload).forEach((k) => payload[k] === undefined && delete payload[k]);

  const { data, error } = await client
    .from('follow_ups')
    .update(payload)
    .eq('id', followUpId)
    .select(FOLLOW_UP_SELECT)
    .single();

  if (error) {
    throw new Error(mapDatabaseError(error, 'Unable to update follow-up.'));
  }
  return data;
}
