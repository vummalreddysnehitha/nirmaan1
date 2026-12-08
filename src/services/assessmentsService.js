import { mapDatabaseError, requireSupabaseClient } from './serviceUtils';

const ASSESSMENT_SELECT =
  'id, beneficiary_id, enrollment_id, program_id, assessment_type, title, score, max_score, passed, assessed_at, assessed_by, notes, details, created_at, updated_at, beneficiary:beneficiaries(id, nirmaan_id, full_name), program:programs(id, code, name, category)';

export async function listAssessments({
  page = 1,
  pageSize = 10,
  assessmentType = '',
  beneficiaryId = '',
} = {}) {
  const client = requireSupabaseClient();
  const from = (page - 1) * pageSize;
  const to = from + pageSize - 1;

  let query = client
    .from('assessments')
    .select(ASSESSMENT_SELECT, { count: 'exact' })
    .order('assessed_at', { ascending: false })
    .range(from, to);

  if (assessmentType) query = query.eq('assessment_type', assessmentType);
  if (beneficiaryId) query = query.eq('beneficiary_id', beneficiaryId);

  const { data, count, error } = await query;
  if (error) {
    throw new Error(mapDatabaseError(error, 'Unable to load assessments.'));
  }
  return { data: data || [], count: count || 0 };
}

function formatAssessedAt(value) {
  if (!value || !String(value).trim()) return undefined;
  const trimmed = String(value).trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) {
    return `${trimmed}T00:00:00.000Z`;
  }
  const parsed = new Date(trimmed);
  return Number.isNaN(parsed.getTime()) ? undefined : parsed.toISOString();
}

export async function createAssessment(values) {
  const client = requireSupabaseClient();
  const assessedAtIso = formatAssessedAt(values.assessed_at);
  const payload = {
    beneficiary_id: values.beneficiary_id,
    enrollment_id: values.enrollment_id || null,
    program_id: values.program_id || null,
    assessment_type: values.assessment_type,
    title: values.title.trim(),
    score:
      values.score !== undefined && values.score !== null && values.score !== ''
        ? Number(values.score)
        : null,
    max_score:
      values.max_score !== undefined && values.max_score !== null && values.max_score !== ''
        ? Number(values.max_score)
        : null,
    passed:
      values.passed === 'true' ? true : values.passed === 'false' ? false : null,
    ...(assessedAtIso ? { assessed_at: assessedAtIso } : {}),
    notes: values.notes ? values.notes.trim() : null,
  };

  const { data, error } = await client
    .from('assessments')
    .insert(payload)
    .select(ASSESSMENT_SELECT)
    .single();

  if (error) {
    throw new Error(mapDatabaseError(error, 'Unable to record assessment.'));
  }
  return data;
}
