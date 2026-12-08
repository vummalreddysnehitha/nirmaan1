-- ============================================================================
-- NIRMAAN ONE - Verification Script for Migration 007
-- File: supabase/verification/verify_beneficiary_discovery.sql
--
-- Verifies list_enrollable_beneficiaries(UUID, TEXT) inside a rolled-back
-- transaction without leaving test data in the database.
-- ============================================================================

BEGIN;

DO $$
DECLARE
  v_admin_id UUID := gen_random_uuid();
  v_pm1_id UUID := gen_random_uuid();
  v_pm2_id UUID := gen_random_uuid();
  v_coord_id UUID := gen_random_uuid();
  v_p1_id UUID;
  v_p2_id UUID;
  v_ben_verified_id UUID;
  v_ben_pending_id UUID;
  v_ben_inactive_id UUID;
  v_e1_id UUID;
  v_cnt INTEGER;
  v_cols TEXT[];
BEGIN
  -- Verify function grants exclude PUBLIC and anon
  IF has_function_privilege('anon', 'public.list_enrollable_beneficiaries(uuid, text)', 'EXECUTE') THEN
    RAISE EXCEPTION 'FAIL: anon has EXECUTE on list_enrollable_beneficiaries';
  END IF;
  IF has_function_privilege('public', 'public.list_enrollable_beneficiaries(uuid, text)', 'EXECUTE') THEN
    RAISE EXCEPTION 'FAIL: PUBLIC has EXECUTE on list_enrollable_beneficiaries';
  END IF;
  IF NOT has_function_privilege('authenticated', 'public.list_enrollable_beneficiaries(uuid, text)', 'EXECUTE') THEN
    RAISE EXCEPTION 'FAIL: authenticated missing EXECUTE on list_enrollable_beneficiaries';
  END IF;

  -- Verify return columns are strictly the 5 approved non-PII fields
  SELECT array_agg(parameter_name ORDER BY ordinal_position)
  INTO v_cols
  FROM information_schema.parameters
  WHERE specific_schema = 'public'
    AND specific_name LIKE 'list_enrollable_beneficiaries%'
    AND parameter_mode = 'OUT';

  IF v_cols IS DISTINCT FROM ARRAY['id', 'nirmaan_id', 'full_name', 'status', 'verification_status'] THEN
    RAISE EXCEPTION 'FAIL: Unexpected return columns %', v_cols;
  END IF;

  -- Seed temporary auth users + profiles
  INSERT INTO auth.users (id, email, raw_app_meta_data, raw_user_meta_data)
  VALUES
    (v_admin_id, 'v007_admin@test.local', '{"created_by_admin": true, "assigned_role": "super_admin"}', '{"full_name": "Admin 007"}'),
    (v_pm1_id,   'v007_pm1@test.local',   '{"created_by_admin": true, "assigned_role": "program_manager"}', '{"full_name": "PM1 007"}'),
    (v_pm2_id,   'v007_pm2@test.local',   '{"created_by_admin": true, "assigned_role": "program_manager"}', '{"full_name": "PM2 007"}'),
    (v_coord_id, 'v007_coord@test.local', '{"created_by_admin": true, "assigned_role": "coordinator"}', '{"full_name": "Coord 007"}');

  -- Programs
  INSERT INTO public.programs (code, name, category, program_manager_id, status)
  VALUES ('DST-2026-TEST', 'Digital Skills Track', 'skill_development', v_pm1_id, 'active')
  RETURNING id INTO v_p1_id;

  INSERT INTO public.programs (code, name, category, program_manager_id, status)
  VALUES ('IMP-2026-TEST', 'Impact Track', 'impact_hiring', v_pm2_id, 'active')
  RETURNING id INTO v_p2_id;

  -- Beneficiaries created by Super Admin (no coordinator, no prior enrollments)
  PERFORM set_config('request.jwt.claim.sub', v_admin_id::text, true);
  PERFORM set_config('request.jwt.claims', json_build_object('sub', v_admin_id::text, 'role', 'authenticated')::text, true);

  INSERT INTO public.beneficiaries (full_name, email, phone, status, verification_status)
  VALUES ('Verified Eligible', 'eligible@test.local', '+919000000001', 'active', 'verified')
  RETURNING id INTO v_ben_verified_id;

  INSERT INTO public.beneficiaries (full_name, status, verification_status)
  VALUES ('Pending Unverified', 'active', 'pending_verification')
  RETURNING id INTO v_ben_pending_id;

  INSERT INTO public.beneficiaries (full_name, status, verification_status)
  VALUES ('Inactive Verified', 'inactive', 'verified')
  RETURNING id INTO v_ben_inactive_id;

  -- Negative: NULL or non-existent program_id rejected for Super Admin
  SET LOCAL ROLE authenticated;
  BEGIN
    PERFORM * FROM public.list_enrollable_beneficiaries(NULL, NULL);
    RAISE EXCEPTION 'FAIL: Accepted NULL program_id';
  EXCEPTION WHEN OTHERS THEN
    IF SQLERRM LIKE 'FAIL:%' THEN RAISE; END IF;
  END;

  BEGIN
    PERFORM * FROM public.list_enrollable_beneficiaries(gen_random_uuid(), NULL);
    RAISE EXCEPTION 'FAIL: Accepted non-existent program_id';
  EXCEPTION WHEN OTHERS THEN
    IF SQLERRM LIKE 'FAIL:%' THEN RAISE; END IF;
  END;

  -- Positive: Super Admin sees active verified beneficiary for v_p1_id
  SELECT count(*) INTO v_cnt
  FROM public.list_enrollable_beneficiaries(v_p1_id, NULL)
  WHERE id = v_ben_verified_id;
  IF v_cnt <> 1 THEN
    RAISE EXCEPTION 'FAIL: Super Admin did not find verified beneficiary';
  END IF;
  RESET ROLE;

  -- PM1 checks
  PERFORM set_config('request.jwt.claim.sub', v_pm1_id::text, true);
  PERFORM set_config('request.jwt.claims', json_build_object('sub', v_pm1_id::text, 'role', 'authenticated')::text, true);
  SET LOCAL ROLE authenticated;

  -- Direct SELECT on public.beneficiaries remains blocked before first enrollment
  SELECT count(*) INTO v_cnt FROM public.beneficiaries WHERE id = v_ben_verified_id;
  IF v_cnt <> 0 THEN
    RAISE EXCEPTION 'FAIL: PM1 directly selected unenrolled beneficiary via RLS';
  END IF;

  -- Negative: PM1 cannot query PM2's program
  BEGIN
    PERFORM * FROM public.list_enrollable_beneficiaries(v_p2_id, NULL);
    RAISE EXCEPTION 'FAIL: PM1 queried unassigned program v_p2_id';
  EXCEPTION WHEN OTHERS THEN
    IF SQLERRM LIKE 'FAIL:%' THEN RAISE; END IF;
  END;

  -- Positive: PM1 discovers verified active beneficiary for assigned program v_p1_id
  SELECT count(*) INTO v_cnt
  FROM public.list_enrollable_beneficiaries(v_p1_id, NULL)
  WHERE id = v_ben_verified_id;
  IF v_cnt <> 1 THEN
    RAISE EXCEPTION 'FAIL: PM1 could not discover verified active beneficiary for v_p1_id';
  END IF;

  -- Negative: Pending and inactive beneficiaries excluded
  SELECT count(*) INTO v_cnt
  FROM public.list_enrollable_beneficiaries(v_p1_id, NULL)
  WHERE id IN (v_ben_pending_id, v_ben_inactive_id);
  IF v_cnt <> 0 THEN
    RAISE EXCEPTION 'FAIL: Pending or inactive beneficiary appeared in discovery results';
  END IF;

  -- Enroll beneficiary into v_p1_id ('enrolled'), then test all active vs non-active
  -- statuses against uq_enrollments_active_per_program (enrolled, in_progress)
  INSERT INTO public.enrollments (beneficiary_id, program_id, status)
  VALUES (v_ben_verified_id, v_p1_id, 'enrolled')
  RETURNING id INTO v_e1_id;

  SELECT count(*) INTO v_cnt
  FROM public.list_enrollable_beneficiaries(v_p1_id, NULL)
  WHERE id = v_ben_verified_id;
  IF v_cnt <> 0 THEN
    RAISE EXCEPTION 'FAIL: Enrolled beneficiary was not excluded from v_p1_id';
  END IF;

  UPDATE public.enrollments SET status = 'in_progress' WHERE id = v_e1_id;

  SELECT count(*) INTO v_cnt
  FROM public.list_enrollable_beneficiaries(v_p1_id, NULL)
  WHERE id = v_ben_verified_id;
  IF v_cnt <> 0 THEN
    RAISE EXCEPTION 'FAIL: In-progress beneficiary was not excluded from v_p1_id';
  END IF;

  UPDATE public.enrollments SET status = 'deferred' WHERE id = v_e1_id;

  SELECT count(*) INTO v_cnt
  FROM public.list_enrollable_beneficiaries(v_p1_id, NULL)
  WHERE id = v_ben_verified_id;
  IF v_cnt <> 1 THEN
    RAISE EXCEPTION 'FAIL: Deferred beneficiary should be discoverable per uq_enrollments_active_per_program';
  END IF;

  UPDATE public.enrollments SET status = 'completed' WHERE id = v_e1_id;

  SELECT count(*) INTO v_cnt
  FROM public.list_enrollable_beneficiaries(v_p1_id, NULL)
  WHERE id = v_ben_verified_id;
  IF v_cnt <> 1 THEN
    RAISE EXCEPTION 'FAIL: Completed beneficiary should be discoverable per uq_enrollments_active_per_program';
  END IF;
  RESET ROLE;

  -- Coordinator denied
  PERFORM set_config('request.jwt.claim.sub', v_coord_id::text, true);
  PERFORM set_config('request.jwt.claims', json_build_object('sub', v_coord_id::text, 'role', 'authenticated')::text, true);
  SET LOCAL ROLE authenticated;
  BEGIN
    PERFORM * FROM public.list_enrollable_beneficiaries(v_p1_id, NULL);
    RAISE EXCEPTION 'FAIL: Coordinator called list_enrollable_beneficiaries';
  EXCEPTION WHEN OTHERS THEN
    IF SQLERRM LIKE 'FAIL:%' THEN RAISE; END IF;
  END;
  RESET ROLE;

  RAISE NOTICE 'ALL BENEFICIARY DISCOVERY VERIFICATION CHECKS PASSED.';
END;
$$;

ROLLBACK;
