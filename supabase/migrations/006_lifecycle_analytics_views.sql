-- ============================================================================
-- NIRMAAN ONE - Phase 2: Privacy-Minimized Analytics Aggregation Views
-- Migration: 006_lifecycle_analytics_views.sql
--
-- Security model:
--   1. Zero beneficiary PII (no names, emails, phones, DOB, guardian details,
--      or raw follow-up/assessment notes) is exposed in any view.
--   2. Explicitly sets security_invoker = false so views execute under owner
--      privileges (e.g. postgres) while data_analyst and executive roles remain
--      blocked from raw public.beneficiaries, enrollments, assessments, and referrals.
--   3. Does NOT rely on security_barrier alone:
--      - Explicit REVOKE ALL FROM PUBLIC, anon + GRANT SELECT TO authenticated.
--      - Explicit WHERE / HAVING public.current_user_role() checks inside every
--        view return ZERO rows to beneficiaries, coordinators, inactive users,
--        and anonymous callers (including ungrouped COUNT(*) queries via HAVING).
--      - Program managers only see aggregated metrics scoped to their assigned
--        programs (never org-wide beneficiary totals).
--
-- Prerequisites: 004_lifecycle_schema.sql, 005_lifecycle_rls_and_audit.sql
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. Organizational Beneficiary Summary (Aggregated Counts & Risk Profile)
--    Accessible strictly to super_admin, data_analyst, and executive.
--    HAVING guarantees 0 rows (not a zero-filled summary row) for other roles.
-- ----------------------------------------------------------------------------
CREATE OR REPLACE VIEW public.v_analytics_beneficiary_summary
WITH (security_barrier = true, security_invoker = false) AS
SELECT
  COUNT(*) AS total_beneficiaries,
  COUNT(*) FILTER (WHERE b.status = 'active') AS active_beneficiaries,
  COUNT(*) FILTER (WHERE b.status = 'graduated') AS graduated_beneficiaries,
  COUNT(*) FILTER (WHERE b.status = 'inactive') AS inactive_beneficiaries,
  COUNT(*) FILTER (WHERE b.status = 'archived') AS archived_beneficiaries,
  COUNT(*) FILTER (WHERE b.verification_status = 'verified') AS verified_beneficiaries,
  COUNT(*) FILTER (WHERE b.engagement_risk = 'low') AS low_risk_count,
  COUNT(*) FILTER (WHERE b.engagement_risk = 'medium') AS medium_risk_count,
  COUNT(*) FILTER (WHERE b.engagement_risk = 'high') AS high_risk_count
FROM public.beneficiaries b
WHERE public.current_user_role() IN ('super_admin', 'data_analyst', 'executive')
HAVING public.current_user_role() IN ('super_admin', 'data_analyst', 'executive');

-- ----------------------------------------------------------------------------
-- 2. Program Participation & Completion Rates
--    - super_admin, data_analyst, executive: all programs
--    - program_manager: strictly programs where program_manager_id = auth.uid()
--    - coordinator, beneficiary, anon: 0 rows
-- ----------------------------------------------------------------------------
CREATE OR REPLACE VIEW public.v_analytics_program_participation
WITH (security_barrier = true, security_invoker = false) AS
SELECT
  p.id AS program_id,
  p.code AS program_code,
  p.name AS program_name,
  p.category,
  p.status AS program_status,
  p.capacity,
  COUNT(e.id) AS total_enrollments,
  COUNT(e.id) FILTER (WHERE e.status IN ('enrolled', 'in_progress')) AS active_enrollments,
  COUNT(e.id) FILTER (WHERE e.status = 'completed') AS completed_enrollments,
  COUNT(e.id) FILTER (WHERE e.status = 'exited') AS exited_enrollments,
  COUNT(e.id) FILTER (WHERE e.status = 'dropped_out') AS dropped_out_enrollments,
  ROUND(
    COALESCE(
      (
        COUNT(e.id) FILTER (WHERE e.status = 'completed')::NUMERIC
        / NULLIF(
          COUNT(e.id) FILTER (WHERE e.status IN ('completed', 'exited', 'dropped_out')),
          0
        )
      ) * 100,
      0
    ),
    2
  ) AS completion_rate_pct,
  ROUND(COALESCE(AVG(e.completion_percentage), 0), 2) AS avg_progress_pct
FROM public.programs p
LEFT JOIN public.enrollments e ON e.program_id = p.id
WHERE (
  public.current_user_role() IN ('super_admin', 'data_analyst', 'executive')
  OR (
    public.current_user_role() = 'program_manager'
    AND p.program_manager_id = auth.uid()
  )
)
GROUP BY p.id, p.code, p.name, p.category, p.status, p.capacity;

-- ----------------------------------------------------------------------------
-- 3. Referral & Transition Funnel Analytics
--    - super_admin, data_analyst, executive: all transitions
--    - program_manager: transitions involving their assigned source/target programs
--    - coordinator, beneficiary, anon: 0 rows
-- ----------------------------------------------------------------------------
CREATE OR REPLACE VIEW public.v_analytics_referral_transitions
WITH (security_barrier = true, security_invoker = false) AS
SELECT
  COALESCE(sp.category, 'direct_entry') AS source_category,
  tp.category AS target_category,
  tp.id AS target_program_id,
  tp.name AS target_program_name,
  COUNT(r.id) AS total_referrals,
  COUNT(r.id) FILTER (WHERE r.status = 'pending') AS pending_referrals,
  COUNT(r.id) FILTER (WHERE r.status = 'under_review') AS under_review_referrals,
  COUNT(r.id) FILTER (WHERE r.status = 'approved') AS approved_referrals,
  COUNT(r.id) FILTER (WHERE r.status = 'enrolled') AS converted_enrollments,
  COUNT(r.id) FILTER (WHERE r.status = 'rejected') AS rejected_referrals,
  ROUND(
    COALESCE(
      (
        COUNT(r.id) FILTER (WHERE r.status IN ('approved', 'enrolled'))::NUMERIC
        / NULLIF(COUNT(r.id) FILTER (WHERE r.status <> 'cancelled'), 0)
      ) * 100,
      0
    ),
    2
  ) AS approval_rate_pct
FROM public.referrals r
JOIN public.programs tp ON tp.id = r.target_program_id
LEFT JOIN public.programs sp ON sp.id = r.source_program_id
WHERE (
  public.current_user_role() IN ('super_admin', 'data_analyst', 'executive')
  OR (
    public.current_user_role() = 'program_manager'
    AND (tp.program_manager_id = auth.uid() OR sp.program_manager_id = auth.uid())
  )
)
GROUP BY COALESCE(sp.category, 'direct_entry'), tp.category, tp.id, tp.name;

-- ----------------------------------------------------------------------------
-- 4. Assessment Readiness Summary (Aggregated Pass Rates by Program & Type)
--    - super_admin, data_analyst, executive: all programs
--    - program_manager: strictly their assigned programs
--    - coordinator, beneficiary, anon: 0 rows
-- ----------------------------------------------------------------------------
CREATE OR REPLACE VIEW public.v_analytics_assessment_outcomes
WITH (security_barrier = true, security_invoker = false) AS
SELECT
  p.id AS program_id,
  p.name AS program_name,
  p.category,
  a.assessment_type,
  COUNT(a.id) AS total_assessments,
  COUNT(a.id) FILTER (WHERE a.passed = true) AS passed_count,
  COUNT(a.id) FILTER (WHERE a.passed = false) AS failed_count,
  ROUND(
    COALESCE(
      AVG(
        CASE
          WHEN a.score IS NOT NULL AND a.max_score IS NOT NULL AND a.max_score > 0
          THEN (a.score / a.max_score) * 100
          ELSE NULL
        END
      ),
      0
    ),
    2
  ) AS avg_score_pct
FROM public.assessments a
LEFT JOIN public.programs p ON p.id = a.program_id
WHERE (
  public.current_user_role() IN ('super_admin', 'data_analyst', 'executive')
  OR (
    public.current_user_role() = 'program_manager'
    AND p.program_manager_id = auth.uid()
  )
)
GROUP BY p.id, p.name, p.category, a.assessment_type;

-- ----------------------------------------------------------------------------
-- 5. Least-Privilege View Grants
--    Revoke PUBLIC, anon, and authenticated first to clear Supabase's schema
--    default privileges (ALTER DEFAULT PRIVILEGES ... GRANT ALL ON TABLES),
--    then grant read-only SELECT to authenticated.
-- ----------------------------------------------------------------------------
REVOKE ALL ON public.v_analytics_beneficiary_summary FROM PUBLIC, anon, authenticated;
REVOKE ALL ON public.v_analytics_program_participation FROM PUBLIC, anon, authenticated;
REVOKE ALL ON public.v_analytics_referral_transitions FROM PUBLIC, anon, authenticated;
REVOKE ALL ON public.v_analytics_assessment_outcomes FROM PUBLIC, anon, authenticated;

GRANT SELECT ON public.v_analytics_beneficiary_summary TO authenticated;
GRANT SELECT ON public.v_analytics_program_participation TO authenticated;
GRANT SELECT ON public.v_analytics_referral_transitions TO authenticated;
GRANT SELECT ON public.v_analytics_assessment_outcomes TO authenticated;
