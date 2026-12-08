import { mapDatabaseError, requireSupabaseClient } from './serviceUtils';

/**
 * Queries the 4 privacy-minimized analytics views created in 006_lifecycle_analytics_views.sql.
 * Used by Analytics Dashboard (data_analyst, executive) and optionally Program Manager scoped metrics.
 */
export async function fetchAnalyticsBundle() {
  const client = requireSupabaseClient();

  const [summaryRes, programsRes, transitionsRes, assessmentsRes] = await Promise.all([
    client.from('v_analytics_beneficiary_summary').select('*').maybeSingle(),
    client.from('v_analytics_program_participation').select('*').order('program_name'),
    client.from('v_analytics_referral_transitions').select('*').order('total_referrals', { ascending: false }),
    client.from('v_analytics_assessment_outcomes').select('*').order('program_name'),
  ]);

  if (summaryRes.error) {
    throw new Error(mapDatabaseError(summaryRes.error, 'Unable to load beneficiary summary analytics.'));
  }
  if (programsRes.error) {
    throw new Error(mapDatabaseError(programsRes.error, 'Unable to load program participation analytics.'));
  }
  if (transitionsRes.error) {
    throw new Error(mapDatabaseError(transitionsRes.error, 'Unable to load referral transition analytics.'));
  }
  if (assessmentsRes.error) {
    throw new Error(mapDatabaseError(assessmentsRes.error, 'Unable to load assessment analytics.'));
  }

  return {
    beneficiarySummary: summaryRes.data || null,
    programParticipation: programsRes.data || [],
    referralTransitions: transitionsRes.data || [],
    assessmentOutcomes: assessmentsRes.data || [],
  };
}

/**
 * Live Admin Overview counts scoped strictly by the caller's RLS permissions.
 */
export async function fetchAdminOverviewMetrics() {
  const client = requireSupabaseClient();
  const nowIso = new Date().toISOString();

  const [
    totalBenRes,
    activeBenRes,
    highRiskBenRes,
    totalProgRes,
    activeEnrRes,
    pendingRefRes,
    approvedRefRes,
    dueFollowUpsRes,
  ] = await Promise.all([
    client.from('beneficiaries').select('id', { count: 'exact', head: true }),
    client.from('beneficiaries').select('id', { count: 'exact', head: true }).eq('status', 'active'),
    client
      .from('beneficiaries')
      .select('id', { count: 'exact', head: true })
      .eq('engagement_risk', 'high'),
    client.from('programs').select('id', { count: 'exact', head: true }),
    client
      .from('enrollments')
      .select('id', { count: 'exact', head: true })
      .in('status', ['enrolled', 'in_progress']),
    client.from('referrals').select('id', { count: 'exact', head: true }).eq('status', 'pending'),
    client.from('referrals').select('id', { count: 'exact', head: true }).eq('status', 'approved'),
    client
      .from('follow_ups')
      .select('id', { count: 'exact', head: true })
      .in('status', ['scheduled', 'rescheduled', 'missed'])
      .lte('due_at', nowIso),
  ]);

  const errors = [
    totalBenRes.error,
    activeBenRes.error,
    highRiskBenRes.error,
    totalProgRes.error,
    activeEnrRes.error,
    pendingRefRes.error,
    approvedRefRes.error,
    dueFollowUpsRes.error,
  ].filter(Boolean);

  if (errors.length > 0) {
    throw new Error(mapDatabaseError(errors[0], 'Unable to load dashboard overview metrics.'));
  }

  return {
    totalBeneficiaries: totalBenRes.count ?? 0,
    activeBeneficiaries: activeBenRes.count ?? 0,
    highRiskBeneficiaries: highRiskBenRes.count ?? 0,
    totalPrograms: totalProgRes.count ?? 0,
    activeEnrollments: activeEnrRes.count ?? 0,
    pendingReferrals: pendingRefRes.count ?? 0,
    approvedReferrals: approvedRefRes.count ?? 0,
    followUpsDue: dueFollowUpsRes.count ?? 0,
  };
}
