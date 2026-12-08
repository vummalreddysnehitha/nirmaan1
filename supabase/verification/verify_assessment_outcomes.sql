-- ============================================================================
-- NIRMAAN ONE - Verification Script for Migration 008
-- File: supabase/verification/verify_assessment_outcomes.sql
--
-- Verifies v_analytics_assessment_outcomes counts, average score denominator,
-- NULL avg_score_pct when unscored, and view grants inside a rolled-back tx.
-- ============================================================================

BEGIN;

DO $$
DECLARE
  v_analyst_id UUID := gen_random_uuid();
  v_pm1_id UUID := gen_random_uuid();
  v_coord_id UUID := gen_random_uuid();
  v_p1_id UUID;
  v_p_unscored_id UUID;
  v_ben_id UUID;
  v_row RECORD;
BEGIN
  -- Verify view privileges remain SELECT-only for authenticated
  IF has_table_privilege('anon', 'public.v_analytics_assessment_outcomes', 'SELECT') THEN
    RAISE EXCEPTION 'FAIL: anon has SELECT on v_analytics_assessment_outcomes';
  END IF;
  IF has_table_privilege('authenticated', 'public.v_analytics_assessment_outcomes', 'INSERT')
     OR has_table_privilege('authenticated', 'public.v_analytics_assessment_outcomes', 'UPDATE')
     OR has_table_privilege('authenticated', 'public.v_analytics_assessment_outcomes', 'DELETE') THEN
    RAISE EXCEPTION 'FAIL: authenticated has write privilege on v_analytics_assessment_outcomes';
  END IF;

  INSERT INTO auth.users (id, email, raw_app_meta_data, raw_user_meta_data)
  VALUES
    (v_analyst_id, 'v008_analyst@test.local', '{"created_by_admin": true, "assigned_role": "data_analyst"}', '{"full_name": "Analyst 008"}'),
    (v_pm1_id,     'v008_pm1@test.local',     '{"created_by_admin": true, "assigned_role": "program_manager"}', '{"full_name": "PM1 008"}'),
    (v_coord_id,   'v008_coord@test.local',   '{"created_by_admin": true, "assigned_role": "coordinator"}', '{"full_name": "Coord 008"}');

  INSERT INTO public.programs (code, name, category, program_manager_id, status)
  VALUES
    ('P2-008', 'program2_test', 'skill_development', v_pm1_id, 'active')
  RETURNING id INTO v_p1_id;

  INSERT INTO public.programs (code, name, category, program_manager_id, status)
  VALUES
    ('PU-008', 'unscored_test', 'skill_development', v_pm1_id, 'active')
  RETURNING id INTO v_p_unscored_id;

  INSERT INTO public.beneficiaries (full_name, status, verification_status)
  VALUES ('Student 008', 'active', 'verified')
  RETURNING id INTO v_ben_id;

  INSERT INTO public.assessments (beneficiary_id, program_id, assessment_type, title, score, max_score, passed)
  VALUES
    (v_ben_id, v_p1_id, 'skill_evaluation', 'Test 1', NULL, NULL, false),
    (v_ben_id, v_p1_id, 'skill_evaluation', 'Test 2', 80, 100, false),
    (v_ben_id, v_p1_id, 'skill_evaluation', 'Test 3', 95, 100, true),
    (v_ben_id, v_p1_id, 'skill_evaluation', 'Test 4', 90, 100, NULL),
    (v_ben_id, v_p_unscored_id, 'baseline', 'Unscored Only', NULL, NULL, NULL);

  PERFORM set_config('request.jwt.claim.sub', v_analyst_id::text, true);
  PERFORM set_config('request.jwt.claims', json_build_object('sub', v_analyst_id::text, 'role', 'authenticated')::text, true);
  SET LOCAL ROLE authenticated;

  SELECT * INTO v_row
  FROM public.v_analytics_assessment_outcomes
  WHERE program_id = v_p1_id AND assessment_type = 'skill_evaluation';

  IF v_row.total_assessments <> 4
     OR v_row.passed_count <> 1
     OR v_row.failed_count <> 2
     OR v_row.ungraded_count <> 1
     OR v_row.scored_count <> 3
     OR v_row.avg_score_pct <> 88.33 THEN
    RAISE EXCEPTION 'FAIL: Unexpected outcome row %', v_row;
  END IF;

  SELECT * INTO v_row
  FROM public.v_analytics_assessment_outcomes
  WHERE program_id = v_p_unscored_id AND assessment_type = 'baseline';

  IF v_row.scored_count <> 0 OR v_row.avg_score_pct IS NOT NULL THEN
    RAISE EXCEPTION 'FAIL: Unscored group should have scored_count=0 and avg_score_pct IS NULL (got %, %)', v_row.scored_count, v_row.avg_score_pct;
  END IF;
  RESET ROLE;

  -- Coordinator sees 0 rows
  PERFORM set_config('request.jwt.claim.sub', v_coord_id::text, true);
  PERFORM set_config('request.jwt.claims', json_build_object('sub', v_coord_id::text, 'role', 'authenticated')::text, true);
  SET LOCAL ROLE authenticated;

  SELECT count(*) INTO v_row FROM public.v_analytics_assessment_outcomes;
  IF v_row.count <> 0 THEN
    RAISE EXCEPTION 'FAIL: Coordinator saw assessment outcomes rows';
  END IF;
  RESET ROLE;

  RAISE NOTICE 'ALL ASSESSMENT OUTCOMES VIEW CHECKS PASSED.';
END;
$$;

ROLLBACK;
