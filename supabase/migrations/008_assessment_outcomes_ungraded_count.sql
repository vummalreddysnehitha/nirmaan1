-- ============================================================================
-- NIRMAAN ONE - Phase 4: Assessment Outcomes Ungraded & Scored Denominator
-- Migration: 008_assessment_outcomes_ungraded_count.sql
--
-- Purpose:
--   Extends public.v_analytics_assessment_outcomes with:
--     1. ungraded_count (a.passed IS NULL) so passed_count + failed_count +
--        ungraded_count always equals total_assessments.
--     2. scored_count (rows contributing to avg_score_pct denominator).
--     3. NULL avg_score_pct when no numeric scores exist (instead of 0%).
--
-- Security preserved from 006_lifecycle_analytics_views.sql:
--   - security_barrier = true, security_invoker = false
--   - Role-scoped WHERE clause (super_admin, data_analyst, executive, and
--     assigned program_manager only; zero rows for coordinator/beneficiary/anon)
--   - REVOKED from PUBLIC, anon, authenticated; SELECT granted only to authenticated
--
-- Prerequisites: 004_lifecycle_schema.sql, 005_lifecycle_rls_and_audit.sql,
--                006_lifecycle_analytics_views.sql
-- ============================================================================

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
    AVG(
      CASE
        WHEN a.score IS NOT NULL AND a.max_score IS NOT NULL AND a.max_score > 0
        THEN (a.score / a.max_score) * 100
        ELSE NULL
      END
    ),
    2
  ) AS avg_score_pct,
  COUNT(a.id) FILTER (WHERE a.passed IS NULL) AS ungraded_count,
  COUNT(a.id) FILTER (
    WHERE a.score IS NOT NULL AND a.max_score IS NOT NULL AND a.max_score > 0
  ) AS scored_count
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

REVOKE ALL ON public.v_analytics_assessment_outcomes FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.v_analytics_assessment_outcomes TO authenticated;
