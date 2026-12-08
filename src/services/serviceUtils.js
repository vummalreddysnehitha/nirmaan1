import { isSupabaseConfigured, supabase } from '../lib/supabase';

export function requireSupabaseClient() {
  if (!isSupabaseConfigured || !supabase) {
    throw new Error('Database service is not configured. Check your .env settings.');
  }
  return supabase;
}

/**
 * Translates PostgreSQL / PostgREST / RLS errors into clear, safe user messages.
 */
export function mapDatabaseError(error, fallback = 'Operation could not be completed.') {
  if (!error) return fallback;
  const code = error.code || '';
  const msg = (error.message || '').toLowerCase();

  if (code === '42501' || msg.includes('row-level security') || msg.includes('permission denied')) {
    return 'You do not have permission to perform this action for the selected record.';
  }
  if (code === '23505') {
    if (msg.includes('uq_enrollments_active_per_program')) {
      return 'This beneficiary already has an active enrollment in the selected program.';
    }
    if (msg.includes('code')) {
      return 'A program with this code already exists.';
    }
    return 'A duplicate record already exists.';
  }
  if (code === '23503') {
    return 'Referenced record could not be found or cannot be deleted because linked history exists.';
  }
  if (msg.includes('approved referral')) {
    return 'An enrollment can only be created from an approved referral.';
  }
  if (
    msg.includes('only super administrators') ||
    msg.includes('target program manager') ||
    msg.includes('only the assigned program manager') ||
    msg.includes('only super admins and program managers') ||
    msg.includes('program id is required') ||
    msg.includes('referenced program does not exist') ||
    msg.includes('authentication required')
  ) {
    return error.message;
  }
  if (
    msg.includes('must match') ||
    msg.includes('does not match') ||
    msg.includes('must belong') ||
    msg.includes('must start with pending') ||
    msg.includes('cannot be modified') ||
    msg.includes('terminal referral status') ||
    msg.includes('reverted to') ||
    msg.includes('must reference an active') ||
    msg.includes('referenced enrollment does not exist') ||
    msg.includes('chk_assessments_score_bounds')
  ) {
    return error.message;
  }
  if (msg.includes('failed to fetch') || msg.includes('network')) {
    return 'Network error while communicating with Supabase. Please try again.';
  }

  return fallback;
}

export function splitCsvTags(csv) {
  if (!csv || !csv.trim()) return [];
  return Array.from(
    new Set(
      csv
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean)
    )
  );
}

export function joinCsvTags(arr) {
  if (!Array.isArray(arr) || arr.length === 0) return '';
  return arr.join(', ');
}
