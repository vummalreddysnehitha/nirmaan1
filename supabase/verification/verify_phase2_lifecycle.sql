-- ============================================================================
-- NIRMAAN ONE - Phase 2 Non-Destructive Verification Script (Positive & Negative)
-- File: supabase/verification/verify_phase2_lifecycle.sql
--
-- Usage: Run in Supabase SQL Editor AFTER applying 004, 005, and 006.
--        Wrapped in BEGIN ... ROLLBACK so all test records & counter changes
--        are completely rolled back at the end.
-- ============================================================================

-- 1. Verify all Phase 2 tables exist with RLS enabled
SELECT tablename, rowsecurity AS rls_enabled
FROM pg_tables
WHERE schemaname = 'public'
  AND tablename IN (
    'nirmaan_id_counters',
    'beneficiaries',
    'programs',
    'enrollments',
    'assessments',
    'referrals',
    'follow_ups'
  )
ORDER BY tablename;

-- 2. Verify deferred FKs on beneficiary_accounts & user_invitations + lifecycle FKs
SELECT
  tc.table_name,
  tc.constraint_name,
  ccu.table_name AS references_table
FROM information_schema.table_constraints tc
JOIN information_schema.constraint_column_usage ccu
  ON ccu.constraint_name = tc.constraint_name
  AND ccu.table_schema = tc.table_schema
WHERE tc.table_schema = 'public'
  AND tc.constraint_type = 'FOREIGN KEY'
  AND tc.table_name IN (
    'beneficiary_accounts', 'user_invitations',
    'enrollments', 'assessments', 'referrals', 'follow_ups'
  )
ORDER BY tc.table_name, tc.constraint_name;

-- 3. Verify ZERO permissive USING(true) / WITH CHECK(true) policies exist
SELECT schemaname, tablename, policyname, qual, with_check
FROM pg_policies
WHERE schemaname = 'public'
  AND (qual = 'true' OR with_check = 'true');

-- 4. Verify analytics views & grants (no PUBLIC or anon SELECT)
SELECT table_name AS view_name
FROM information_schema.views
WHERE table_schema = 'public'
  AND table_name LIKE 'v_analytics_%'
ORDER BY table_name;

SELECT grantee, table_name, privilege_type
FROM information_schema.role_table_grants
WHERE table_schema = 'public'
  AND table_name LIKE 'v_analytics_%'
ORDER BY table_name, grantee;

-- 5. Full Positive + Negative Security & Integrity Test Suite (Rolled Back)
BEGIN;

DO $$
DECLARE
  v_admin_id UUID := gen_random_uuid();
  v_pm1_id UUID := gen_random_uuid();
  v_pm2_id UUID := gen_random_uuid();
  v_coord1_id UUID := gen_random_uuid();
  v_coord2_id UUID := gen_random_uuid();
  v_analyst_id UUID := gen_random_uuid();
  v_inactive_staff_id UUID := gen_random_uuid();
  v_exec_id UUID := gen_random_uuid();
  v_ben_user_id UUID := gen_random_uuid();

  v_b1_id UUID;
  v_b1_nirmaan_id TEXT;
  v_b1_verif TEXT;
  v_b2_id UUID;
  v_b2_coord UUID;
  v_b2_created_by UUID;
  v_high_seq_id UUID;
  v_high_nirmaan_id TEXT;
  v_p1_id UUID;
  v_p2_id UUID;
  v_e1_id UUID;
  v_e2_id UUID;
  v_e_b2_id UUID;
  v_ref_id UUID;
  v_ref_reviewed_by UUID;
  v_ref_reviewed_at TIMESTAMPTZ;
  v_assess_id UUID;
  v_fu_id UUID;

  v_cnt BIGINT;
  v_rows INTEGER;
  v_ref_status TEXT;
  v_audit_pii_leak BIGINT;
BEGIN
  -- ------------------------------------------------------------------------
  -- Setup test identities via Admin API metadata path (defined in 002)
  -- ------------------------------------------------------------------------
  INSERT INTO auth.users (id, email, raw_app_meta_data, raw_user_meta_data)
  VALUES
    (v_admin_id,   'v_admin@test.local',   '{"created_by_admin": true, "assigned_role": "super_admin"}',     '{"full_name": "Test Admin"}'),
    (v_pm1_id,     'v_pm1@test.local',     '{"created_by_admin": true, "assigned_role": "program_manager"}', '{"full_name": "Test PM1"}'),
    (v_pm2_id,     'v_pm2@test.local',     '{"created_by_admin": true, "assigned_role": "program_manager"}', '{"full_name": "Test PM2"}'),
    (v_coord1_id,  'v_c1@test.local',      '{"created_by_admin": true, "assigned_role": "coordinator"}',     '{"full_name": "Test Coord1"}'),
    (v_coord2_id,  'v_c2@test.local',      '{"created_by_admin": true, "assigned_role": "coordinator"}',     '{"full_name": "Test Coord2"}'),
    (v_analyst_id,        'v_analyst@test.local',  '{"created_by_admin": true, "assigned_role": "data_analyst"}',    '{"full_name": "Test Analyst"}'),
    (v_inactive_staff_id, 'v_inactive@test.local', '{"created_by_admin": true, "assigned_role": "program_manager"}', '{"full_name": "Inactive PM"}'),
    (v_exec_id,           'v_exec@test.local',     '{"created_by_admin": true, "assigned_role": "executive"}',       '{"full_name": "Test Exec"}'),
    (v_ben_user_id,       'v_ben@test.local',      '{"created_by_admin": true, "assigned_role": "beneficiary"}',     '{"full_name": "Test Ben"}');

  UPDATE public.profiles
  SET is_active = false
  WHERE id = v_inactive_staff_id;

  -- Sanity check: verify test profiles were provisioned by handle_new_user()
  SELECT count(*) INTO v_cnt
  FROM public.profiles
  WHERE id = v_coord1_id
    AND role = 'coordinator'
    AND is_active = true;

  IF v_cnt <> 1 THEN
    RAISE EXCEPTION 'FAIL: Test coordinator profile was not provisioned with role=coordinator and is_active=true';
  END IF;

  -- ------------------------------------------------------------------------
  -- TEST 1 (Positive): Nirmaan ID generation >= 1,000,000 does not truncate
  -- ------------------------------------------------------------------------
  INSERT INTO public.nirmaan_id_counters (year, last_seq)
  VALUES (EXTRACT(YEAR FROM timezone('UTC', now()))::INTEGER, 999999)
  ON CONFLICT (year) DO UPDATE SET last_seq = 999999;

  INSERT INTO public.beneficiaries (nirmaan_id, full_name, status)
  VALUES ('NIR-9999-000000', 'Millionth Beneficiary', 'active')
  RETURNING id, nirmaan_id INTO v_high_seq_id, v_high_nirmaan_id;

  IF v_high_nirmaan_id NOT LIKE 'NIR-%-1000000' THEN
    RAISE EXCEPTION 'FAIL: Expected 7-digit sequence without truncation, got %', v_high_nirmaan_id;
  END IF;

  -- Reset counter back to 0 inside rolled-back txn for clean NIR-YYYY-000001 check
  UPDATE public.nirmaan_id_counters
  SET last_seq = 0
  WHERE year = EXTRACT(YEAR FROM timezone('UTC', now()))::INTEGER;

  -- ------------------------------------------------------------------------
  -- TEST 2 (Positive): Super Admin creates two programs with PM1 and PM2
  -- ------------------------------------------------------------------------
  PERFORM set_config('request.jwt.claim.sub', v_admin_id::text, true);
  PERFORM set_config('request.jwt.claims', json_build_object('sub', v_admin_id::text, 'role', 'authenticated')::text, true);
  SET LOCAL ROLE authenticated;

  INSERT INTO public.programs (code, name, category, program_manager_id, status)
  VALUES ('SCH-TEST-01', 'School Adoption Test', 'school_adoption', v_pm1_id, 'active')
  RETURNING id INTO v_p1_id;

  INSERT INTO public.programs (code, name, category, program_manager_id, status)
  VALUES ('SKL-TEST-01', 'Skill Dev Test', 'skill_development', v_pm2_id, 'active')
  RETURNING id INTO v_p2_id;

  -- ------------------------------------------------------------------------
  -- TEST 3 (Negative): Role validation rejects invalid PM / coordinator / staff
  -- ------------------------------------------------------------------------
  BEGIN
    INSERT INTO public.programs (code, name, category, program_manager_id, status)
    VALUES ('BAD-PM', 'Invalid PM Program', 'other', v_coord1_id, 'active');
    RAISE EXCEPTION 'FAIL: Accepted coordinator as program_manager_id';
  EXCEPTION WHEN OTHERS THEN
    IF SQLERRM LIKE 'FAIL:%' THEN RAISE; END IF;
  END;

  BEGIN
    INSERT INTO public.beneficiaries (full_name, assigned_coordinator_id)
    VALUES ('Invalid Coord Ben', v_ben_user_id);
    RAISE EXCEPTION 'FAIL: Accepted beneficiary as assigned_coordinator_id';
  EXCEPTION WHEN OTHERS THEN
    IF SQLERRM LIKE 'FAIL:%' THEN RAISE; END IF;
  END;

  -- ------------------------------------------------------------------------
  -- TEST 4 (Positive): Coordinator 1 registers Beneficiary 1 (auto nirmaan_id)
  -- ------------------------------------------------------------------------
  RESET ROLE;
  PERFORM set_config('request.jwt.claim.sub', v_coord1_id::text, true);
  PERFORM set_config('request.jwt.claims', json_build_object('sub', v_coord1_id::text, 'role', 'authenticated')::text, true);
  SET LOCAL ROLE authenticated;

  IF auth.uid() IS DISTINCT FROM v_coord1_id OR public.current_user_role() IS DISTINCT FROM 'coordinator' THEN
    RAISE EXCEPTION 'FAIL: Coordinator JWT context did not resolve (auth.uid=%, role=%)', auth.uid(), public.current_user_role();
  END IF;

  INSERT INTO public.beneficiaries (full_name, email, phone, status)
  VALUES ('Asha Devi', 'asha@example.com', '+919999999999', 'active')
  RETURNING id, nirmaan_id, verification_status INTO v_b1_id, v_b1_nirmaan_id, v_b1_verif;

  IF v_b1_nirmaan_id NOT LIKE 'NIR-%-000001' THEN
    RAISE EXCEPTION 'FAIL: Expected NIR-YYYY-000001, got %', v_b1_nirmaan_id;
  END IF;

  IF v_b1_verif IS DISTINCT FROM 'pending_verification' THEN
    RAISE EXCEPTION 'FAIL: Expected default verification_status pending_verification, got %', v_b1_verif;
  END IF;

  -- Link ben_user_id to v_b1_id as super_admin/postgres
  RESET ROLE;
  INSERT INTO public.beneficiary_accounts (user_id, beneficiary_id)
  VALUES (v_ben_user_id, v_b1_id);

  -- Switch JWT claims to Super Admin before inserting Coordinator 2's beneficiary
  PERFORM set_config('request.jwt.claim.sub', v_admin_id::text, true);
  PERFORM set_config(
    'request.jwt.claims',
    json_build_object('sub', v_admin_id::text, 'role', 'authenticated')::text,
    true
  );

  INSERT INTO public.beneficiaries (
    full_name, assigned_coordinator_id
  )
  VALUES ('Other Beneficiary', v_coord2_id)
  RETURNING id, assigned_coordinator_id, created_by
  INTO v_b2_id, v_b2_coord, v_b2_created_by;

  IF v_b2_coord IS DISTINCT FROM v_coord2_id OR v_b2_created_by IS DISTINCT FROM v_admin_id THEN
    RAISE EXCEPTION 'FAIL: Fixture mismatch on v_b2_id (assigned_coordinator_id=%, created_by=%)', v_b2_coord, v_b2_created_by;
  END IF;

  -- Negative: Coordinator 1 cannot view Coordinator 2's unassigned beneficiary
  PERFORM set_config('request.jwt.claim.sub', v_coord1_id::text, true);
  PERFORM set_config(
    'request.jwt.claims',
    json_build_object('sub', v_coord1_id::text, 'role', 'authenticated')::text,
    true
  );

  SET LOCAL ROLE authenticated;

  SELECT count(*) INTO v_cnt
  FROM public.beneficiaries
  WHERE id = v_b2_id;

  IF v_cnt <> 0 THEN
    RAISE EXCEPTION 'FAIL: Coordinator 1 viewed Coordinator 2 beneficiary';
  END IF;
  RESET ROLE;

  -- ------------------------------------------------------------------------
  -- TEST 5 (Positive + Negative): Enrollment, Referral Workflow, Cross-Table Checks
  -- ------------------------------------------------------------------------
  -- PM1 enrolls Beneficiary 1 in Program 1
  PERFORM set_config('request.jwt.claim.sub', v_pm1_id::text, true);
  PERFORM set_config('request.jwt.claims', json_build_object('sub', v_pm1_id::text, 'role', 'authenticated')::text, true);
  SET LOCAL ROLE authenticated;

  INSERT INTO public.enrollments (beneficiary_id, program_id, status)
  VALUES (v_b1_id, v_p1_id, 'completed')
  RETURNING id INTO v_e1_id;

  INSERT INTO public.enrollments (beneficiary_id, program_id, status)
  VALUES (v_b2_id, v_p1_id, 'enrolled')
  RETURNING id INTO v_e_b2_id;

  -- Negative: Coordinator cannot create referral directly in 'approved' state
  RESET ROLE;
  PERFORM set_config('request.jwt.claim.sub', v_coord1_id::text, true);
  PERFORM set_config('request.jwt.claims', json_build_object('sub', v_coord1_id::text, 'role', 'authenticated')::text, true);
  SET LOCAL ROLE authenticated;

  BEGIN
    INSERT INTO public.referrals (
      beneficiary_id, source_enrollment_id, source_program_id, target_program_id, status
    ) VALUES (v_b1_id, v_e1_id, v_p1_id, v_p2_id, 'approved');
    RAISE EXCEPTION 'FAIL: Coordinator created pre-approved referral';
  EXCEPTION WHEN OTHERS THEN
    IF SQLERRM LIKE 'FAIL:%' THEN RAISE; END IF;
  END;

  -- Negative: Mismatched source_program_id vs source_enrollment_id rejected
  BEGIN
    INSERT INTO public.referrals (
      beneficiary_id, source_enrollment_id, source_program_id, target_program_id, status
    ) VALUES (v_b1_id, v_e1_id, v_p2_id, v_p1_id, 'pending');
    RAISE EXCEPTION 'FAIL: Accepted mismatched source_program_id';
  EXCEPTION WHEN OTHERS THEN
    IF SQLERRM LIKE 'FAIL:%' THEN RAISE; END IF;
  END;

  -- Positive: Coordinator creates valid pending referral
  INSERT INTO public.referrals (
    beneficiary_id, source_enrollment_id, source_program_id, target_program_id, status
  ) VALUES (v_b1_id, v_e1_id, v_p1_id, v_p2_id, 'pending')
  RETURNING id INTO v_ref_id;

  -- Negative: Coordinator cannot approve referral
  -- Note: Coordinator has no FOR UPDATE policy on referrals, so RLS filters out
  -- all rows (0 rows updated) instead of raising an exception.
  BEGIN
    UPDATE public.referrals SET status = 'approved' WHERE id = v_ref_id;
    GET DIAGNOSTICS v_rows = ROW_COUNT;
    IF v_rows <> 0 THEN
      RAISE EXCEPTION 'FAIL: Coordinator approved referral (updated % row(s))', v_rows;
    END IF;
  EXCEPTION WHEN OTHERS THEN
    IF SQLERRM LIKE 'FAIL:%' THEN RAISE; END IF;
  END;

  SELECT status INTO v_ref_status FROM public.referrals WHERE id = v_ref_id;
  IF v_ref_status IS DISTINCT FROM 'pending' THEN
    RAISE EXCEPTION 'FAIL: Referral status changed from pending to % after coordinator update attempt', v_ref_status;
  END IF;

  -- Negative: PM2 cannot create enrollment from unapproved ('pending') referral
  RESET ROLE;
  PERFORM set_config('request.jwt.claim.sub', v_pm2_id::text, true);
  PERFORM set_config('request.jwt.claims', json_build_object('sub', v_pm2_id::text, 'role', 'authenticated')::text, true);
  SET LOCAL ROLE authenticated;

  BEGIN
    INSERT INTO public.enrollments (beneficiary_id, program_id, source_referral_id, status)
    VALUES (v_b1_id, v_p2_id, v_ref_id, 'enrolled');
    RAISE EXCEPTION 'FAIL: Created enrollment from pending referral';
  EXCEPTION WHEN OTHERS THEN
    IF SQLERRM LIKE 'FAIL:%' THEN RAISE; END IF;
  END;

  -- Positive: PM1 (source PM) can move referral into under_review
  RESET ROLE;
  PERFORM set_config('request.jwt.claim.sub', v_pm1_id::text, true);
  PERFORM set_config('request.jwt.claims', json_build_object('sub', v_pm1_id::text, 'role', 'authenticated')::text, true);
  SET LOCAL ROLE authenticated;

  UPDATE public.referrals SET status = 'under_review' WHERE id = v_ref_id;

  -- Negative: PM1 (source PM) cannot approve or reject referral targeting PM2's program
  BEGIN
    UPDATE public.referrals SET status = 'approved' WHERE id = v_ref_id;
    RAISE EXCEPTION 'FAIL: Source PM approved target program referral';
  EXCEPTION WHEN OTHERS THEN
    IF SQLERRM LIKE 'FAIL:%' THEN RAISE; END IF;
  END;

  BEGIN
    UPDATE public.referrals SET status = 'rejected' WHERE id = v_ref_id;
    RAISE EXCEPTION 'FAIL: Source PM rejected target program referral';
  EXCEPTION WHEN OTHERS THEN
    IF SQLERRM LIKE 'FAIL:%' THEN RAISE; END IF;
  END;

  -- Negative: PM2 (target PM) cannot directly modify or forge reviewed_by or reviewed_at
  RESET ROLE;
  PERFORM set_config('request.jwt.claim.sub', v_pm2_id::text, true);
  PERFORM set_config('request.jwt.claims', json_build_object('sub', v_pm2_id::text, 'role', 'authenticated')::text, true);
  SET LOCAL ROLE authenticated;

  BEGIN
    UPDATE public.referrals SET reviewed_by = v_admin_id WHERE id = v_ref_id;
    RAISE EXCEPTION 'FAIL: PM2 directly modified reviewed_by';
  EXCEPTION WHEN OTHERS THEN
    IF SQLERRM LIKE 'FAIL:%' THEN RAISE; END IF;
  END;

  BEGIN
    UPDATE public.referrals SET reviewed_at = now() - interval '7 days' WHERE id = v_ref_id;
    RAISE EXCEPTION 'FAIL: PM2 directly modified reviewed_at';
  EXCEPTION WHEN OTHERS THEN
    IF SQLERRM LIKE 'FAIL:%' THEN RAISE; END IF;
  END;

  BEGIN
    UPDATE public.referrals
    SET status = 'approved', reviewed_by = v_admin_id
    WHERE id = v_ref_id;
    RAISE EXCEPTION 'FAIL: PM2 forged reviewed_by during approval';
  EXCEPTION WHEN OTHERS THEN
    IF SQLERRM LIKE 'FAIL:%' THEN RAISE; END IF;
  END;

  -- Positive: PM2 (target PM) approves referral; reviewed_by & reviewed_at populated by trigger
  UPDATE public.referrals SET status = 'approved' WHERE id = v_ref_id
  RETURNING reviewed_by, reviewed_at INTO v_ref_reviewed_by, v_ref_reviewed_at;

  IF v_ref_reviewed_by IS DISTINCT FROM v_pm2_id OR v_ref_reviewed_at IS NULL THEN
    RAISE EXCEPTION 'FAIL: Trigger did not assign reviewed_by=PM2 and reviewed_at';
  END IF;

  -- Negative: Cannot mutate target_program_id after referral creation
  BEGIN
    UPDATE public.referrals SET target_program_id = v_p1_id WHERE id = v_ref_id;
    RAISE EXCEPTION 'FAIL: Mutated target_program_id after creation';
  EXCEPTION WHEN OTHERS THEN
    IF SQLERRM LIKE 'FAIL:%' THEN RAISE; END IF;
  END;

  -- Negative: Cannot enroll into wrong program_id using referral
  BEGIN
    INSERT INTO public.enrollments (beneficiary_id, program_id, source_referral_id, status)
    VALUES (v_b1_id, v_p1_id, v_ref_id, 'enrolled');
    RAISE EXCEPTION 'FAIL: Enrolled into wrong program_id from referral';
  EXCEPTION WHEN OTHERS THEN
    IF SQLERRM LIKE 'FAIL:%' THEN RAISE; END IF;
  END;

  -- Positive: PM2 enrolls Beneficiary 1 into Program 2 from approved referral
  INSERT INTO public.enrollments (beneficiary_id, program_id, source_referral_id, status)
  VALUES (v_b1_id, v_p2_id, v_ref_id, 'enrolled')
  RETURNING id INTO v_e2_id;

  -- Negative: Assessment & Follow-up cross-table validation
  RESET ROLE;
  PERFORM set_config('request.jwt.claim.sub', v_coord1_id::text, true);
  PERFORM set_config('request.jwt.claims', json_build_object('sub', v_coord1_id::text, 'role', 'authenticated')::text, true);
  SET LOCAL ROLE authenticated;

  BEGIN
    INSERT INTO public.assessments (beneficiary_id, enrollment_id, program_id, assessment_type, title)
    VALUES (v_b1_id, v_e2_id, v_p1_id, 'baseline', 'Mismatched Program Assessment');
    RAISE EXCEPTION 'FAIL: Accepted mismatched assessment program_id';
  EXCEPTION WHEN OTHERS THEN
    IF SQLERRM LIKE 'FAIL:%' THEN RAISE; END IF;
  END;

  BEGIN
    INSERT INTO public.follow_ups (beneficiary_id, enrollment_id, follow_up_type, due_at)
    VALUES (v_b1_id, v_e_b2_id, 'onboarding', now() + interval '1 day');
    RAISE EXCEPTION 'FAIL: Accepted mismatched follow-up enrollment beneficiary_id';
  EXCEPTION WHEN OTHERS THEN
    IF SQLERRM LIKE 'FAIL:%' THEN RAISE; END IF;
  END;

  BEGIN
    INSERT INTO public.follow_ups (beneficiary_id, follow_up_type, due_at, assigned_to)
    VALUES (v_b1_id, 'onboarding', now() + interval '1 day', v_exec_id);
    RAISE EXCEPTION 'FAIL: Accepted executive as follow_ups.assigned_to';
  EXCEPTION WHEN OTHERS THEN
    IF SQLERRM LIKE 'FAIL:%' THEN RAISE; END IF;
  END;

  INSERT INTO public.assessments (beneficiary_id, enrollment_id, assessment_type, title, score, max_score, passed)
  VALUES (v_b1_id, v_e2_id, 'baseline', 'Valid Baseline', 85, 100, true)
  RETURNING id INTO v_assess_id;

  INSERT INTO public.follow_ups (beneficiary_id, enrollment_id, referral_id, follow_up_type, due_at, notes)
  VALUES (v_b1_id, v_e2_id, v_ref_id, 'onboarding', now() + interval '3 days', 'Sensitive coordinator note')
  RETURNING id INTO v_fu_id;

  -- ------------------------------------------------------------------------
  -- TEST 6 (Negative + Positive): Beneficiary isolation & Analytics access
  -- ------------------------------------------------------------------------
  -- Coordinator cannot query analytics views (must return 0 rows)
  SELECT count(*) INTO v_cnt FROM public.v_analytics_beneficiary_summary;
  IF v_cnt <> 0 THEN
    RAISE EXCEPTION 'FAIL: Coordinator accessed v_analytics_beneficiary_summary';
  END IF;

  -- Beneficiary sees ONLY own beneficiary row, 0 follow-ups, 0 analytics rows
  RESET ROLE;
  PERFORM set_config('request.jwt.claim.sub', v_ben_user_id::text, true);
  PERFORM set_config('request.jwt.claims', json_build_object('sub', v_ben_user_id::text, 'role', 'authenticated')::text, true);
  SET LOCAL ROLE authenticated;

  SELECT count(*) INTO v_cnt FROM public.beneficiaries;
  IF v_cnt <> 1 THEN
    RAISE EXCEPTION 'FAIL: Beneficiary saw % beneficiaries instead of 1', v_cnt;
  END IF;

  SELECT count(*) INTO v_cnt FROM public.follow_ups;
  IF v_cnt <> 0 THEN
    RAISE EXCEPTION 'FAIL: Beneficiary accessed follow_ups';
  END IF;

  SELECT count(*) INTO v_cnt FROM public.v_analytics_beneficiary_summary;
  IF v_cnt <> 0 THEN
    RAISE EXCEPTION 'FAIL: Beneficiary accessed analytics summary';
  END IF;

  -- Data analyst sees 0 raw beneficiaries PII rows, 1 analytics summary row
  RESET ROLE;
  PERFORM set_config('request.jwt.claim.sub', v_analyst_id::text, true);
  PERFORM set_config('request.jwt.claims', json_build_object('sub', v_analyst_id::text, 'role', 'authenticated')::text, true);
  SET LOCAL ROLE authenticated;

  SELECT count(*) INTO v_cnt FROM public.beneficiaries;
  IF v_cnt <> 0 THEN
    RAISE EXCEPTION 'FAIL: Data Analyst accessed raw beneficiaries PII';
  END IF;

  SELECT count(*) INTO v_cnt FROM public.v_analytics_beneficiary_summary;
  IF v_cnt <> 1 THEN
    RAISE EXCEPTION 'FAIL: Data Analyst could not access v_analytics_beneficiary_summary';
  END IF;

  -- PM1 sees ONLY 1 assigned program in v_analytics_program_participation
  RESET ROLE;
  PERFORM set_config('request.jwt.claim.sub', v_pm1_id::text, true);
  PERFORM set_config('request.jwt.claims', json_build_object('sub', v_pm1_id::text, 'role', 'authenticated')::text, true);
  SET LOCAL ROLE authenticated;

  SELECT count(*) INTO v_cnt FROM public.v_analytics_program_participation;
  IF v_cnt <> 1 THEN
    RAISE EXCEPTION 'FAIL: PM1 saw % programs in analytics instead of 1', v_cnt;
  END IF;

  -- Negative: Inactive staff account cannot access protected lifecycle records or analytics
  RESET ROLE;
  PERFORM set_config('request.jwt.claim.sub', v_inactive_staff_id::text, true);
  PERFORM set_config('request.jwt.claims', json_build_object('sub', v_inactive_staff_id::text, 'role', 'authenticated')::text, true);
  SET LOCAL ROLE authenticated;

  SELECT count(*) INTO v_cnt FROM public.beneficiaries;
  IF v_cnt <> 0 THEN
    RAISE EXCEPTION 'FAIL: Inactive staff accessed beneficiaries';
  END IF;

  SELECT count(*) INTO v_cnt FROM public.programs;
  IF v_cnt <> 0 THEN
    RAISE EXCEPTION 'FAIL: Inactive staff accessed programs';
  END IF;

  SELECT count(*) INTO v_cnt FROM public.enrollments;
  IF v_cnt <> 0 THEN
    RAISE EXCEPTION 'FAIL: Inactive staff accessed enrollments';
  END IF;

  SELECT count(*) INTO v_cnt FROM public.referrals;
  IF v_cnt <> 0 THEN
    RAISE EXCEPTION 'FAIL: Inactive staff accessed referrals';
  END IF;

  SELECT count(*) INTO v_cnt FROM public.v_analytics_beneficiary_summary;
  IF v_cnt <> 0 THEN
    RAISE EXCEPTION 'FAIL: Inactive staff accessed v_analytics_beneficiary_summary';
  END IF;

  SELECT count(*) INTO v_cnt FROM public.v_analytics_program_participation;
  IF v_cnt <> 0 THEN
    RAISE EXCEPTION 'FAIL: Inactive staff accessed v_analytics_program_participation';
  END IF;

  BEGIN
    INSERT INTO public.enrollments (beneficiary_id, program_id, status)
    VALUES (v_b1_id, v_p1_id, 'enrolled');
    RAISE EXCEPTION 'FAIL: Inactive staff inserted enrollment';
  EXCEPTION WHEN OTHERS THEN
    IF SQLERRM LIKE 'FAIL:%' THEN RAISE; END IF;
  END;

  -- ------------------------------------------------------------------------
  -- TEST 7: Audit log PII check (must not contain Asha Devi, email, phone, or notes)
  -- ------------------------------------------------------------------------
  RESET ROLE;
  PERFORM set_config('request.jwt.claim.sub', '', true);
  PERFORM set_config('request.jwt.claims', '', true);
  SELECT count(*) INTO v_audit_pii_leak
  FROM public.audit_logs
  WHERE metadata::text ILIKE '%Asha Devi%'
     OR metadata::text ILIKE '%asha@example.com%'
     OR metadata::text ILIKE '%9999999999%'
     OR metadata::text ILIKE '%Sensitive coordinator note%';

  IF v_audit_pii_leak <> 0 THEN
    RAISE EXCEPTION 'FAIL: PII leaked into audit_logs';
  END IF;

  RAISE NOTICE 'ALL PHASE 2 POSITIVE AND NEGATIVE VERIFICATION TESTS PASSED';
END;
$$;

ROLLBACK;
