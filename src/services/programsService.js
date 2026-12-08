import { mapDatabaseError, requireSupabaseClient, splitCsvTags } from './serviceUtils';

const PROGRAM_COLUMNS =
  'id, code, name, category, description, program_manager_id, eligibility_criteria, recommended_next_program_ids, status, start_date, end_date, capacity, created_by, created_at, updated_at';

export async function listPrograms({ category = '', status = '', search = '' } = {}) {
  const client = requireSupabaseClient();

  let query = client
    .from('programs')
    .select(PROGRAM_COLUMNS)
    .order('created_at', { ascending: false });

  if (category) query = query.eq('category', category);
  if (status) query = query.eq('status', status);
  if (search && search.trim()) {
    const term = search.trim().replace(/[,%]/g, '');
    query = query.or(`name.ilike.%${term}%,code.ilike.%${term}%`);
  }

  const { data, error } = await query;
  if (error) {
    throw new Error(mapDatabaseError(error, 'Unable to load programs.'));
  }
  return data || [];
}

function buildEligibilityCriteria(values) {
  const criteria = {};
  if (values.min_age !== undefined) criteria.min_age = values.min_age;
  if (values.max_age !== undefined) criteria.max_age = values.max_age;

  const reqSkills = splitCsvTags(values.required_skills_csv);
  const targetInterests = splitCsvTags(values.target_interests_csv);
  const supportTags = splitCsvTags(values.support_tags_csv);
  const allowedStates = splitCsvTags(values.allowed_states_csv);
  const allowedDistricts = splitCsvTags(values.allowed_districts_csv);

  if (reqSkills.length > 0) criteria.required_skills = reqSkills;
  if (targetInterests.length > 0) criteria.target_interests = targetInterests;
  if (supportTags.length > 0) criteria.support_tags = supportTags;

  if (Array.isArray(values.required_categories) && values.required_categories.length > 0) {
    criteria.required_categories = values.required_categories;
  }
  if (values.min_education_level && values.min_education_level.trim()) {
    criteria.min_education_level = values.min_education_level.trim();
  }
  if (
    Array.isArray(values.allowed_education_levels) &&
    values.allowed_education_levels.length > 0
  ) {
    criteria.allowed_education_levels = values.allowed_education_levels;
  }
  if (allowedStates.length > 0) criteria.allowed_states = allowedStates;
  if (allowedDistricts.length > 0) criteria.allowed_districts = allowedDistricts;
  if (
    Array.isArray(values.allowed_employment_statuses) &&
    values.allowed_employment_statuses.length > 0
  ) {
    criteria.allowed_employment_statuses = values.allowed_employment_statuses;
  }
  if (values.require_verified === true) criteria.require_verified = true;
  if (values.require_passed_assessment === true) criteria.require_passed_assessment = true;

  return criteria;
}

export async function createProgram(values) {
  const client = requireSupabaseClient();
  const payload = {
    code: values.code.trim().toUpperCase(),
    name: values.name.trim(),
    category: values.category,
    description: values.description ? values.description.trim() : null,
    program_manager_id: values.program_manager_id || null,
    status: values.status || 'active',
    start_date: values.start_date || null,
    end_date: values.end_date || null,
    capacity: values.capacity || null,
    eligibility_criteria: buildEligibilityCriteria(values),
  };

  const { data, error } = await client
    .from('programs')
    .insert(payload)
    .select(PROGRAM_COLUMNS)
    .single();

  if (error) {
    throw new Error(mapDatabaseError(error, 'Unable to create program.'));
  }
  return data;
}

export async function updateProgram(programId, values, { isSuperAdmin = false } = {}) {
  const client = requireSupabaseClient();
  const payload = {
    code: values.code.trim().toUpperCase(),
    name: values.name.trim(),
    category: values.category,
    description: values.description ? values.description.trim() : null,
    status: values.status || 'active',
    start_date: values.start_date || null,
    end_date: values.end_date || null,
    capacity: values.capacity || null,
    eligibility_criteria: buildEligibilityCriteria(values),
  };

  if (isSuperAdmin) {
    payload.program_manager_id = values.program_manager_id || null;
  }

  const { data, error } = await client
    .from('programs')
    .update(payload)
    .eq('id', programId)
    .select(PROGRAM_COLUMNS)
    .single();

  if (error) {
    throw new Error(mapDatabaseError(error, 'Unable to update program.'));
  }
  return data;
}
