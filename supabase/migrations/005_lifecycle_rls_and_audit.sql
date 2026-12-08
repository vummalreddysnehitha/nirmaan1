-- ============================================================================
-- NIRMAAN ONE - Phase 2: Lifecycle RLS, Integrity Triggers, FKs & Audit Logs
-- Migration: 005_lifecycle_rls_and_audit.sql
--
-- Prerequisites: 001_auth_schema.sql, 002_rls_and_functions.sql,
--                004_lifecycle_schema.sql
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. Deferred Foreign Key Integration (Completes 003_beneficiaries_fk_followup)
--    Safely attaches beneficiary_accounts & user_invitations FKs to beneficiaries.
-- ----------------------------------------------------------------------------
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM information_schema.table_constraints
    WHERE constraint_schema = 'public'
      AND table_name = 'beneficiary_accounts'
      AND constraint_name = 'fk_beneficiary_accounts_beneficiary'
  ) THEN
    ALTER TABLE public.beneficiary_accounts
      ADD CONSTRAINT fk_beneficiary_accounts_beneficiary
      FOREIGN KEY (beneficiary_id)
      REFERENCES public.beneficiaries(id)
      ON DELETE RESTRICT;
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM information_schema.table_constraints
    WHERE constraint_schema = 'public'
      AND table_name = 'user_invitations'
      AND constraint_name = 'fk_user_invitations_beneficiary'
  ) THEN
    ALTER TABLE public.user_invitations
      ADD CONSTRAINT fk_user_invitations_beneficiary
      FOREIGN KEY (beneficiary_id)
      REFERENCES public.beneficiaries(id)
      ON DELETE RESTRICT;
  END IF;
END;
$$;

-- ----------------------------------------------------------------------------
-- 2. Role-Scoped Authorization Helpers
-- ----------------------------------------------------------------------------

-- Returns the verified beneficiary_id linked to the current authenticated
-- and active beneficiary user. Returns NULL for all other roles/inactive users.
CREATE OR REPLACE FUNCTION public.current_user_beneficiary_id()
RETURNS UUID
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT ba.beneficiary_id
  FROM public.beneficiary_accounts ba
  WHERE ba.user_id = auth.uid()
    AND public.current_user_role() = 'beneficiary';
$$;

-- True if caller is an active coordinator assigned to (or creator of) beneficiary
CREATE OR REPLACE FUNCTION public.is_assigned_coordinator(p_beneficiary_id UUID)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.beneficiaries b
    WHERE b.id = p_beneficiary_id
      AND public.current_user_role() = 'coordinator'
      AND (b.assigned_coordinator_id = auth.uid() OR b.created_by = auth.uid())
  );
$$;

-- True if caller is an active program_manager assigned to the program
CREATE OR REPLACE FUNCTION public.is_program_manager_for_program(p_program_id UUID)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.programs p
    WHERE p.id = p_program_id
      AND public.current_user_role() = 'program_manager'
      AND p.program_manager_id = auth.uid()
  );
$$;

-- True if caller is a program_manager associated with the beneficiary via an
-- enrollment or referral involving one of their assigned programs
CREATE OR REPLACE FUNCTION public.is_program_manager_for_beneficiary(p_beneficiary_id UUID)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT public.current_user_role() = 'program_manager' AND (
    EXISTS (
      SELECT 1
      FROM public.enrollments e
      JOIN public.programs p ON p.id = e.program_id
      WHERE e.beneficiary_id = p_beneficiary_id
        AND p.program_manager_id = auth.uid()
    )
    OR EXISTS (
      SELECT 1
      FROM public.referrals r
      JOIN public.programs p ON p.id IN (r.source_program_id, r.target_program_id)
      WHERE r.beneficiary_id = p_beneficiary_id
        AND p.program_manager_id = auth.uid()
    )
  );
$$;

-- ----------------------------------------------------------------------------
-- 3. Role Validation, Cross-Table Integrity & Workflow Triggers
-- ----------------------------------------------------------------------------

-- A. Beneficiaries: validate coordinator role/status & protect immutable/ownership fields
CREATE OR REPLACE FUNCTION public.enforce_beneficiary_integrity()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_caller_role TEXT := public.current_user_role();
BEGIN
  -- Validate assigned_coordinator_id against an active coordinator profile
  IF NEW.assigned_coordinator_id IS NOT NULL AND (
    TG_OP = 'INSERT' OR NEW.assigned_coordinator_id IS DISTINCT FROM OLD.assigned_coordinator_id
  ) THEN
    IF NOT EXISTS (
      SELECT 1 FROM public.profiles p
      WHERE p.id = NEW.assigned_coordinator_id
        AND p.role = 'coordinator'
        AND p.is_active = true
    ) THEN
      RAISE EXCEPTION 'assigned_coordinator_id must reference an active coordinator profile';
    END IF;
  END IF;

  IF TG_OP = 'UPDATE' THEN
    IF NEW.id IS DISTINCT FROM OLD.id THEN
      RAISE EXCEPTION 'Beneficiary ID cannot be modified';
    END IF;

    IF NEW.nirmaan_id IS DISTINCT FROM OLD.nirmaan_id THEN
      RAISE EXCEPTION 'Nirmaan ID is system-generated and immutable';
    END IF;

    IF NEW.created_by IS DISTINCT FROM OLD.created_by THEN
      RAISE EXCEPTION 'Beneficiary created_by ownership cannot be modified';
    END IF;

    IF auth.uid() IS NOT NULL AND v_caller_role IS DISTINCT FROM 'super_admin' THEN
      IF NEW.assigned_coordinator_id IS DISTINCT FROM OLD.assigned_coordinator_id THEN
        RAISE EXCEPTION 'Only super administrators can reassign a beneficiary coordinator';
      END IF;
      IF NEW.verification_status IS DISTINCT FROM OLD.verification_status THEN
        RAISE EXCEPTION 'Only super administrators can modify verification status after creation';
      END IF;
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_enforce_beneficiary_integrity ON public.beneficiaries;
CREATE TRIGGER trg_enforce_beneficiary_integrity
  BEFORE INSERT OR UPDATE ON public.beneficiaries
  FOR EACH ROW
  EXECUTE FUNCTION public.enforce_beneficiary_integrity();

-- B. Programs: validate program_manager_id against an active program_manager profile
--    and protect ownership/assignment fields
CREATE OR REPLACE FUNCTION public.enforce_program_integrity()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_caller_role TEXT := public.current_user_role();
BEGIN
  IF NEW.program_manager_id IS NOT NULL AND (
    TG_OP = 'INSERT' OR NEW.program_manager_id IS DISTINCT FROM OLD.program_manager_id
  ) THEN
    IF NOT EXISTS (
      SELECT 1 FROM public.profiles p
      WHERE p.id = NEW.program_manager_id
        AND p.role = 'program_manager'
        AND p.is_active = true
    ) THEN
      RAISE EXCEPTION 'program_manager_id must reference an active program_manager profile';
    END IF;
  END IF;

  IF TG_OP = 'INSERT' AND auth.uid() IS NOT NULL THEN
    NEW.created_by := auth.uid();
  END IF;

  IF TG_OP = 'UPDATE' THEN
    IF NEW.id IS DISTINCT FROM OLD.id THEN
      RAISE EXCEPTION 'Program ID cannot be modified';
    END IF;

    IF NEW.created_by IS DISTINCT FROM OLD.created_by THEN
      RAISE EXCEPTION 'Program created_by ownership cannot be modified';
    END IF;

    IF auth.uid() IS NOT NULL AND v_caller_role IS DISTINCT FROM 'super_admin' THEN
      IF NEW.program_manager_id IS DISTINCT FROM OLD.program_manager_id THEN
        RAISE EXCEPTION 'Only super administrators can reassign program managers';
      END IF;
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_enforce_program_integrity ON public.programs;
CREATE TRIGGER trg_enforce_program_integrity
  BEFORE INSERT OR UPDATE ON public.programs
  FOR EACH ROW
  EXECUTE FUNCTION public.enforce_program_integrity();

-- C. Enrollments: referral validation (approved, matching beneficiary & target_program_id),
--    immutability, and completion timestamps
CREATE OR REPLACE FUNCTION public.enforce_enrollment_integrity()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_ref RECORD;
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF auth.uid() IS NOT NULL THEN
      NEW.enrolled_by := auth.uid();
      NEW.updated_by := auth.uid();
    END IF;

    IF NEW.source_referral_id IS NOT NULL THEN
      SELECT beneficiary_id, target_program_id, status
      INTO v_ref
      FROM public.referrals
      WHERE id = NEW.source_referral_id
      FOR UPDATE;

      IF NOT FOUND THEN
        RAISE EXCEPTION 'Referenced source referral does not exist';
      END IF;

      IF v_ref.status IS DISTINCT FROM 'approved' THEN
        RAISE EXCEPTION 'Enrollment from a referral requires an approved referral';
      END IF;

      IF v_ref.beneficiary_id IS DISTINCT FROM NEW.beneficiary_id THEN
        RAISE EXCEPTION 'Enrollment beneficiary_id must match source referral beneficiary_id';
      END IF;

      IF v_ref.target_program_id IS DISTINCT FROM NEW.program_id THEN
        RAISE EXCEPTION 'Enrollment program_id must match source referral target_program_id';
      END IF;
    END IF;
  END IF;

  IF TG_OP = 'UPDATE' THEN
    IF NEW.id IS DISTINCT FROM OLD.id THEN
      RAISE EXCEPTION 'Enrollment ID cannot be modified';
    END IF;

    IF NEW.beneficiary_id IS DISTINCT FROM OLD.beneficiary_id
       OR NEW.program_id IS DISTINCT FROM OLD.program_id
       OR NEW.source_referral_id IS DISTINCT FROM OLD.source_referral_id
       OR NEW.enrolled_by IS DISTINCT FROM OLD.enrolled_by THEN
      RAISE EXCEPTION 'Enrollment beneficiary, program, source referral, and enrolled_by cannot be modified';
    END IF;

    IF auth.uid() IS NOT NULL THEN
      NEW.updated_by := auth.uid();
    END IF;
  END IF;

  IF NEW.status IN ('completed', 'exited', 'dropped_out') AND NEW.exited_at IS NULL THEN
    NEW.exited_at := now();
  END IF;

  IF NEW.status = 'completed' AND NEW.completion_percentage < 100 THEN
    NEW.completion_percentage := 100;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_enforce_enrollment_integrity ON public.enrollments;
CREATE TRIGGER trg_enforce_enrollment_integrity
  BEFORE INSERT OR UPDATE ON public.enrollments
  FOR EACH ROW
  EXECUTE FUNCTION public.enforce_enrollment_integrity();

-- Advance approved referral to 'enrolled' once enrollment is committed
CREATE OR REPLACE FUNCTION public.sync_referral_on_enrollment_insert()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NEW.source_referral_id IS NOT NULL THEN
    UPDATE public.referrals
    SET status = 'enrolled'
    WHERE id = NEW.source_referral_id
      AND status = 'approved';
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_sync_referral_on_enrollment_insert ON public.enrollments;
CREATE TRIGGER trg_sync_referral_on_enrollment_insert
  AFTER INSERT ON public.enrollments
  FOR EACH ROW
  EXECUTE FUNCTION public.sync_referral_on_enrollment_insert();

-- D. Assessments: strict cross-table validation (beneficiary + program must match enrollment)
CREATE OR REPLACE FUNCTION public.enforce_assessment_integrity()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_enr RECORD;
BEGIN
  IF TG_OP = 'INSERT' AND auth.uid() IS NOT NULL THEN
    NEW.assessed_by := auth.uid();
  END IF;

  IF TG_OP = 'UPDATE' THEN
    IF NEW.id IS DISTINCT FROM OLD.id THEN
      RAISE EXCEPTION 'Assessment ID cannot be modified';
    END IF;
    IF NEW.beneficiary_id IS DISTINCT FROM OLD.beneficiary_id
       OR NEW.assessed_by IS DISTINCT FROM OLD.assessed_by THEN
      RAISE EXCEPTION 'Assessment beneficiary_id and assessed_by cannot be modified';
    END IF;
  END IF;

  IF NEW.enrollment_id IS NOT NULL THEN
    SELECT beneficiary_id, program_id
    INTO v_enr
    FROM public.enrollments
    WHERE id = NEW.enrollment_id;

    IF NOT FOUND THEN
      RAISE EXCEPTION 'Referenced enrollment does not exist';
    END IF;

    IF v_enr.beneficiary_id IS DISTINCT FROM NEW.beneficiary_id THEN
      RAISE EXCEPTION 'Assessment beneficiary_id does not match linked enrollment beneficiary_id';
    END IF;

    IF NEW.program_id IS NOT NULL AND NEW.program_id IS DISTINCT FROM v_enr.program_id THEN
      RAISE EXCEPTION 'Assessment program_id does not match linked enrollment program_id';
    END IF;

    IF NEW.program_id IS NULL THEN
      NEW.program_id := v_enr.program_id;
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_enforce_assessment_integrity ON public.assessments;
CREATE TRIGGER trg_enforce_assessment_integrity
  BEFORE INSERT OR UPDATE ON public.assessments
  FOR EACH ROW
  EXECUTE FUNCTION public.enforce_assessment_integrity();

-- E. Referrals: strict pending start, immutable references, authorized review,
--    and cross-table source_enrollment / source_program consistency
CREATE OR REPLACE FUNCTION public.enforce_referral_workflow()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_caller_role TEXT := public.current_user_role();
  v_enr RECORD;
  v_is_authorized_reviewer BOOLEAN := false;
BEGIN
  IF TG_OP = 'INSERT' THEN
    -- New referrals must always start in pending status without pre-set review fields
    IF NEW.status IS DISTINCT FROM 'pending' THEN
      RAISE EXCEPTION 'New referrals must start with pending status';
    END IF;

    IF NEW.reviewed_by IS NOT NULL OR NEW.reviewed_at IS NOT NULL THEN
      RAISE EXCEPTION 'Review fields cannot be populated when creating a referral';
    END IF;

    IF NEW.source_enrollment_id IS NOT NULL THEN
      SELECT beneficiary_id, program_id
      INTO v_enr
      FROM public.enrollments
      WHERE id = NEW.source_enrollment_id;

      IF NOT FOUND THEN
        RAISE EXCEPTION 'Referenced source_enrollment_id does not exist';
      END IF;

      IF v_enr.beneficiary_id IS DISTINCT FROM NEW.beneficiary_id THEN
        RAISE EXCEPTION 'Referral source_enrollment_id must belong to the same beneficiary';
      END IF;

      IF NEW.source_program_id IS NOT NULL AND NEW.source_program_id IS DISTINCT FROM v_enr.program_id THEN
        RAISE EXCEPTION 'Referral source_program_id must match source_enrollment_id program_id';
      END IF;

      IF NEW.source_program_id IS NULL THEN
        NEW.source_program_id := v_enr.program_id;
      END IF;
    END IF;

    IF auth.uid() IS NOT NULL THEN
      NEW.referred_by := auth.uid();
    END IF;

    RETURN NEW;
  END IF;

  -- TG_OP = 'UPDATE'
  IF NEW.id IS DISTINCT FROM OLD.id THEN
    RAISE EXCEPTION 'Referral ID cannot be modified';
  END IF;

  IF NEW.beneficiary_id IS DISTINCT FROM OLD.beneficiary_id
     OR NEW.source_enrollment_id IS DISTINCT FROM OLD.source_enrollment_id
     OR NEW.source_program_id IS DISTINCT FROM OLD.source_program_id
     OR NEW.target_program_id IS DISTINCT FROM OLD.target_program_id
     OR NEW.referred_by IS DISTINCT FROM OLD.referred_by THEN
    RAISE EXCEPTION 'Referral beneficiary, program, enrollment, and referred_by fields cannot be modified after creation';
  END IF;

  -- Prevent clients from directly setting, forging, or overwriting review metadata
  IF auth.uid() IS NOT NULL AND (
    NEW.reviewed_by IS DISTINCT FROM OLD.reviewed_by
    OR NEW.reviewed_at IS DISTINCT FROM OLD.reviewed_at
  ) THEN
    RAISE EXCEPTION 'reviewed_by and reviewed_at are system-managed and cannot be modified directly';
  END IF;

  -- Prevent transitions out of terminal states
  IF OLD.status IN ('rejected', 'cancelled', 'enrolled') AND NEW.status IS DISTINCT FROM OLD.status THEN
    RAISE EXCEPTION 'Terminal referral status (%) cannot be changed', OLD.status;
  END IF;

  IF OLD.status = 'approved' AND NEW.status = 'under_review' THEN
    RAISE EXCEPTION 'Approved referrals cannot be reverted to under_review';
  END IF;

  IF NEW.status IS DISTINCT FROM OLD.status THEN
    -- Note: enrollment insertion sync runs via SECURITY DEFINER trigger (may have caller role)
    IF NEW.status IN ('under_review', 'approved', 'rejected', 'enrolled') THEN
      IF auth.uid() IS NOT NULL THEN
        v_is_authorized_reviewer := (
          v_caller_role = 'super_admin'
          OR public.is_program_manager_for_program(NEW.target_program_id)
          OR (NEW.source_program_id IS NOT NULL AND public.is_program_manager_for_program(NEW.source_program_id))
        );

        IF NOT v_is_authorized_reviewer THEN
          RAISE EXCEPTION 'Only super administrators or authorized program managers may review referrals';
        END IF;

        -- Only target program manager or super_admin may approve/reject/mark enrolled
        IF NEW.status IN ('approved', 'rejected', 'enrolled')
           AND v_caller_role IS DISTINCT FROM 'super_admin'
           AND NOT public.is_program_manager_for_program(NEW.target_program_id) THEN
          RAISE EXCEPTION 'Only super administrators or the target program manager may approve, reject, or enroll referrals';
        END IF;

        IF NEW.status = 'enrolled' AND NOT EXISTS (
          SELECT 1 FROM public.enrollments e WHERE e.source_referral_id = NEW.id
        ) THEN
          RAISE EXCEPTION 'Referral cannot be marked enrolled without a linked enrollment record';
        END IF;

        IF NEW.status IN ('under_review', 'approved', 'rejected') THEN
          NEW.reviewed_by := auth.uid();
          NEW.reviewed_at := now();
        END IF;
      ELSE
        IF NEW.status IN ('under_review', 'approved', 'rejected') THEN
          NEW.reviewed_at := COALESCE(NEW.reviewed_at, now());
        END IF;
      END IF;
    ELSIF NEW.status = 'pending' AND OLD.status IS DISTINCT FROM 'pending' THEN
      RAISE EXCEPTION 'Referrals cannot be reverted to pending status';
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_enforce_referral_workflow ON public.referrals;
CREATE TRIGGER trg_enforce_referral_workflow
  BEFORE INSERT OR UPDATE ON public.referrals
  FOR EACH ROW
  EXECUTE FUNCTION public.enforce_referral_workflow();

-- F. Follow-ups: cross-table consistency, staff role validation, ownership protection
CREATE OR REPLACE FUNCTION public.enforce_followup_integrity()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_caller_role TEXT := public.current_user_role();
  v_enr_beneficiary UUID;
  v_ref_beneficiary UUID;
BEGIN
  -- Validate assigned_to against an active authorized staff profile
  IF NEW.assigned_to IS NOT NULL AND (
    TG_OP = 'INSERT' OR NEW.assigned_to IS DISTINCT FROM OLD.assigned_to
  ) THEN
    IF NOT EXISTS (
      SELECT 1 FROM public.profiles p
      WHERE p.id = NEW.assigned_to
        AND p.role IN ('super_admin', 'program_manager', 'coordinator')
        AND p.is_active = true
    ) THEN
      RAISE EXCEPTION 'follow_ups.assigned_to must reference an active authorized staff profile';
    END IF;
  END IF;

  -- Cross-table beneficiary consistency checks
  IF NEW.enrollment_id IS NOT NULL THEN
    SELECT beneficiary_id INTO v_enr_beneficiary
    FROM public.enrollments
    WHERE id = NEW.enrollment_id;

    IF NOT FOUND OR v_enr_beneficiary IS DISTINCT FROM NEW.beneficiary_id THEN
      RAISE EXCEPTION 'Follow-up beneficiary_id must match linked enrollment beneficiary_id';
    END IF;
  END IF;

  IF NEW.referral_id IS NOT NULL THEN
    SELECT beneficiary_id INTO v_ref_beneficiary
    FROM public.referrals
    WHERE id = NEW.referral_id;

    IF NOT FOUND OR v_ref_beneficiary IS DISTINCT FROM NEW.beneficiary_id THEN
      RAISE EXCEPTION 'Follow-up beneficiary_id must match linked referral beneficiary_id';
    END IF;
  END IF;

  IF TG_OP = 'INSERT' AND auth.uid() IS NOT NULL THEN
    NEW.created_by := auth.uid();
    IF v_caller_role = 'coordinator' AND NEW.assigned_to IS NULL THEN
      NEW.assigned_to := auth.uid();
    END IF;
  END IF;

  IF TG_OP = 'UPDATE' THEN
    IF NEW.id IS DISTINCT FROM OLD.id THEN
      RAISE EXCEPTION 'Follow-up ID cannot be modified';
    END IF;

    IF NEW.beneficiary_id IS DISTINCT FROM OLD.beneficiary_id
       OR NEW.created_by IS DISTINCT FROM OLD.created_by THEN
      RAISE EXCEPTION 'Follow-up beneficiary_id and created_by cannot be modified';
    END IF;

    IF auth.uid() IS NOT NULL AND v_caller_role IS DISTINCT FROM 'super_admin' THEN
      IF NEW.assigned_to IS DISTINCT FROM OLD.assigned_to THEN
        RAISE EXCEPTION 'Only super administrators can reassign follow_ups.assigned_to';
      END IF;
    END IF;
  END IF;

  IF NEW.status = 'completed' AND NEW.completed_at IS NULL THEN
    NEW.completed_at := now();
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_enforce_followup_integrity ON public.follow_ups;
CREATE TRIGGER trg_enforce_followup_integrity
  BEFORE INSERT OR UPDATE ON public.follow_ups
  FOR EACH ROW
  EXECUTE FUNCTION public.enforce_followup_integrity();

-- ----------------------------------------------------------------------------
-- 4. Automated Lifecycle Audit Triggers
--    Strictly logs entity IDs, Nirmaan ID, and status/type changes only.
--    NEVER logs names, emails, phones, DOB, or assessment/follow-up notes.
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.audit_lifecycle_changes()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_actor UUID := auth.uid();
BEGIN
  IF TG_TABLE_NAME = 'beneficiaries' THEN
    IF TG_OP = 'INSERT' THEN
      PERFORM public.write_audit_log(
        v_actor, 'BENEFICIARY_CREATED', 'beneficiary', NEW.id::text,
        jsonb_build_object('nirmaan_id', NEW.nirmaan_id, 'status', NEW.status)
      );
    ELSIF TG_OP = 'UPDATE' AND (
      NEW.status IS DISTINCT FROM OLD.status
      OR NEW.verification_status IS DISTINCT FROM OLD.verification_status
      OR NEW.engagement_risk IS DISTINCT FROM OLD.engagement_risk
      OR NEW.assigned_coordinator_id IS DISTINCT FROM OLD.assigned_coordinator_id
    ) THEN
      PERFORM public.write_audit_log(
        v_actor, 'BENEFICIARY_UPDATED', 'beneficiary', NEW.id::text,
        jsonb_build_object(
          'nirmaan_id', NEW.nirmaan_id,
          'old_status', OLD.status, 'new_status', NEW.status,
          'old_risk', OLD.engagement_risk, 'new_risk', NEW.engagement_risk,
          'verification_status', NEW.verification_status
        )
      );
    END IF;

  ELSIF TG_TABLE_NAME = 'programs' THEN
    IF TG_OP = 'INSERT' THEN
      PERFORM public.write_audit_log(
        v_actor, 'PROGRAM_CREATED', 'program', NEW.id::text,
        jsonb_build_object('code', NEW.code, 'category', NEW.category, 'status', NEW.status)
      );
    ELSIF TG_OP = 'UPDATE' AND (
      NEW.status IS DISTINCT FROM OLD.status
      OR NEW.program_manager_id IS DISTINCT FROM OLD.program_manager_id
    ) THEN
      PERFORM public.write_audit_log(
        v_actor, 'PROGRAM_UPDATED', 'program', NEW.id::text,
        jsonb_build_object('code', NEW.code, 'old_status', OLD.status, 'new_status', NEW.status)
      );
    END IF;

  ELSIF TG_TABLE_NAME = 'enrollments' THEN
    IF TG_OP = 'INSERT' THEN
      PERFORM public.write_audit_log(
        v_actor, 'ENROLLMENT_CREATED', 'enrollment', NEW.id::text,
        jsonb_build_object('beneficiary_id', NEW.beneficiary_id, 'program_id', NEW.program_id, 'status', NEW.status)
      );
    ELSIF TG_OP = 'UPDATE' AND NEW.status IS DISTINCT FROM OLD.status THEN
      PERFORM public.write_audit_log(
        v_actor, 'ENROLLMENT_STATUS_CHANGED', 'enrollment', NEW.id::text,
        jsonb_build_object('beneficiary_id', NEW.beneficiary_id, 'old_status', OLD.status, 'new_status', NEW.status)
      );
    END IF;

  ELSIF TG_TABLE_NAME = 'assessments' THEN
    IF TG_OP = 'INSERT' THEN
      PERFORM public.write_audit_log(
        v_actor, 'ASSESSMENT_RECORDED', 'assessment', NEW.id::text,
        jsonb_build_object('beneficiary_id', NEW.beneficiary_id, 'assessment_type', NEW.assessment_type, 'passed', NEW.passed)
      );
    ELSIF TG_OP = 'UPDATE' AND (NEW.score IS DISTINCT FROM OLD.score OR NEW.passed IS DISTINCT FROM OLD.passed) THEN
      PERFORM public.write_audit_log(
        v_actor, 'ASSESSMENT_UPDATED', 'assessment', NEW.id::text,
        jsonb_build_object('beneficiary_id', NEW.beneficiary_id, 'passed', NEW.passed)
      );
    END IF;

  ELSIF TG_TABLE_NAME = 'referrals' THEN
    IF TG_OP = 'INSERT' THEN
      PERFORM public.write_audit_log(
        v_actor, 'REFERRAL_CREATED', 'referral', NEW.id::text,
        jsonb_build_object('beneficiary_id', NEW.beneficiary_id, 'target_program_id', NEW.target_program_id, 'status', NEW.status)
      );
    ELSIF TG_OP = 'UPDATE' AND NEW.status IS DISTINCT FROM OLD.status THEN
      PERFORM public.write_audit_log(
        v_actor, 'REFERRAL_STATUS_CHANGED', 'referral', NEW.id::text,
        jsonb_build_object('beneficiary_id', NEW.beneficiary_id, 'old_status', OLD.status, 'new_status', NEW.status)
      );
    END IF;

  ELSIF TG_TABLE_NAME = 'follow_ups' THEN
    IF TG_OP = 'INSERT' THEN
      PERFORM public.write_audit_log(
        v_actor, 'FOLLOW_UP_CREATED', 'follow_up', NEW.id::text,
        jsonb_build_object('beneficiary_id', NEW.beneficiary_id, 'follow_up_type', NEW.follow_up_type, 'status', NEW.status, 'risk_flag', NEW.risk_flag)
      );
    ELSIF TG_OP = 'UPDATE' AND (NEW.status IS DISTINCT FROM OLD.status OR NEW.risk_flag IS DISTINCT FROM OLD.risk_flag) THEN
      PERFORM public.write_audit_log(
        v_actor, 'FOLLOW_UP_UPDATED', 'follow_up', NEW.id::text,
        jsonb_build_object('beneficiary_id', NEW.beneficiary_id, 'old_status', OLD.status, 'new_status', NEW.status, 'risk_flag', NEW.risk_flag)
      );
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_audit_beneficiaries ON public.beneficiaries;
CREATE TRIGGER trg_audit_beneficiaries
  AFTER INSERT OR UPDATE ON public.beneficiaries
  FOR EACH ROW EXECUTE FUNCTION public.audit_lifecycle_changes();

DROP TRIGGER IF EXISTS trg_audit_programs ON public.programs;
CREATE TRIGGER trg_audit_programs
  AFTER INSERT OR UPDATE ON public.programs
  FOR EACH ROW EXECUTE FUNCTION public.audit_lifecycle_changes();

DROP TRIGGER IF EXISTS trg_audit_enrollments ON public.enrollments;
CREATE TRIGGER trg_audit_enrollments
  AFTER INSERT OR UPDATE ON public.enrollments
  FOR EACH ROW EXECUTE FUNCTION public.audit_lifecycle_changes();

DROP TRIGGER IF EXISTS trg_audit_assessments ON public.assessments;
CREATE TRIGGER trg_audit_assessments
  AFTER INSERT OR UPDATE ON public.assessments
  FOR EACH ROW EXECUTE FUNCTION public.audit_lifecycle_changes();

DROP TRIGGER IF EXISTS trg_audit_referrals ON public.referrals;
CREATE TRIGGER trg_audit_referrals
  AFTER INSERT OR UPDATE ON public.referrals
  FOR EACH ROW EXECUTE FUNCTION public.audit_lifecycle_changes();

DROP TRIGGER IF EXISTS trg_audit_follow_ups ON public.follow_ups;
CREATE TRIGGER trg_audit_follow_ups
  AFTER INSERT OR UPDATE ON public.follow_ups
  FOR EACH ROW EXECUTE FUNCTION public.audit_lifecycle_changes();

-- ----------------------------------------------------------------------------
-- 5. Enable Row Level Security & Least-Privilege Table Grants
--    DELETE is intentionally omitted/revoked to preserve historical records.
-- ----------------------------------------------------------------------------
ALTER TABLE public.nirmaan_id_counters ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.beneficiaries ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.programs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.enrollments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.assessments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.referrals ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.follow_ups ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON public.nirmaan_id_counters FROM PUBLIC, anon, authenticated;
REVOKE ALL ON public.beneficiaries FROM PUBLIC, anon, authenticated;
REVOKE ALL ON public.programs FROM PUBLIC, anon, authenticated;
REVOKE ALL ON public.enrollments FROM PUBLIC, anon, authenticated;
REVOKE ALL ON public.assessments FROM PUBLIC, anon, authenticated;
REVOKE ALL ON public.referrals FROM PUBLIC, anon, authenticated;
REVOKE ALL ON public.follow_ups FROM PUBLIC, anon, authenticated;

GRANT SELECT, INSERT, UPDATE ON public.beneficiaries TO authenticated;
GRANT SELECT, INSERT, UPDATE ON public.programs TO authenticated;
GRANT SELECT, INSERT, UPDATE ON public.enrollments TO authenticated;
GRANT SELECT, INSERT, UPDATE ON public.assessments TO authenticated;
GRANT SELECT, INSERT, UPDATE ON public.referrals TO authenticated;
GRANT SELECT, INSERT, UPDATE ON public.follow_ups TO authenticated;

-- ----------------------------------------------------------------------------
-- 6. RLS Policies: public.beneficiaries
--    data_analyst & executive read anonymized analytics views (006) only.
-- ----------------------------------------------------------------------------
DROP POLICY IF EXISTS "Super admins have full access to beneficiaries" ON public.beneficiaries;
CREATE POLICY "Super admins have full access to beneficiaries"
  ON public.beneficiaries
  FOR ALL
  TO authenticated
  USING (public.current_user_role() = 'super_admin')
  WITH CHECK (public.current_user_role() = 'super_admin');

DROP POLICY IF EXISTS "Program managers view beneficiaries in assigned programs" ON public.beneficiaries;
CREATE POLICY "Program managers view beneficiaries in assigned programs"
  ON public.beneficiaries
  FOR SELECT
  TO authenticated
  USING (public.is_program_manager_for_beneficiary(id));

DROP POLICY IF EXISTS "Coordinators view assigned beneficiaries" ON public.beneficiaries;
CREATE POLICY "Coordinators view assigned beneficiaries"
  ON public.beneficiaries
  FOR SELECT
  TO authenticated
  USING (
    public.current_user_role() = 'coordinator'
    AND (assigned_coordinator_id = auth.uid() OR created_by = auth.uid())
  );

DROP POLICY IF EXISTS "Coordinators register beneficiaries assigned to themselves" ON public.beneficiaries;
CREATE POLICY "Coordinators register beneficiaries assigned to themselves"
  ON public.beneficiaries
  FOR INSERT
  TO authenticated
  WITH CHECK (
    public.current_user_role() = 'coordinator'
    AND created_by = auth.uid()
    AND (assigned_coordinator_id IS NULL OR assigned_coordinator_id = auth.uid())
  );

DROP POLICY IF EXISTS "Coordinators update assigned beneficiaries" ON public.beneficiaries;
CREATE POLICY "Coordinators update assigned beneficiaries"
  ON public.beneficiaries
  FOR UPDATE
  TO authenticated
  USING (
    public.current_user_role() = 'coordinator'
    AND (assigned_coordinator_id = auth.uid() OR created_by = auth.uid())
  )
  WITH CHECK (
    public.current_user_role() = 'coordinator'
    AND (assigned_coordinator_id = auth.uid() OR created_by = auth.uid())
  );

DROP POLICY IF EXISTS "Beneficiaries view only own beneficiary record" ON public.beneficiaries;
CREATE POLICY "Beneficiaries view only own beneficiary record"
  ON public.beneficiaries
  FOR SELECT
  TO authenticated
  USING (id = public.current_user_beneficiary_id());

-- ----------------------------------------------------------------------------
-- 7. RLS Policies: public.programs
-- ----------------------------------------------------------------------------
DROP POLICY IF EXISTS "Super admins manage all programs" ON public.programs;
CREATE POLICY "Super admins manage all programs"
  ON public.programs
  FOR ALL
  TO authenticated
  USING (public.current_user_role() = 'super_admin')
  WITH CHECK (public.current_user_role() = 'super_admin');

DROP POLICY IF EXISTS "Staff and analysts view programs" ON public.programs;
CREATE POLICY "Staff and analysts view programs"
  ON public.programs
  FOR SELECT
  TO authenticated
  USING (
    public.current_user_role() IN ('program_manager', 'coordinator', 'data_analyst', 'executive')
    AND (status <> 'draft' OR program_manager_id = auth.uid())
  );

DROP POLICY IF EXISTS "Program managers update assigned programs" ON public.programs;
CREATE POLICY "Program managers update assigned programs"
  ON public.programs
  FOR UPDATE
  TO authenticated
  USING (public.is_program_manager_for_program(id))
  WITH CHECK (public.is_program_manager_for_program(id));

DROP POLICY IF EXISTS "Beneficiaries view programs they are enrolled or referred to" ON public.programs;
CREATE POLICY "Beneficiaries view programs they are enrolled or referred to"
  ON public.programs
  FOR SELECT
  TO authenticated
  USING (
    public.current_user_role() = 'beneficiary'
    AND (
      EXISTS (
        SELECT 1 FROM public.enrollments e
        WHERE e.program_id = programs.id
          AND e.beneficiary_id = public.current_user_beneficiary_id()
      )
      OR EXISTS (
        SELECT 1 FROM public.referrals r
        WHERE r.target_program_id = programs.id
          AND r.beneficiary_id = public.current_user_beneficiary_id()
      )
    )
  );

-- ----------------------------------------------------------------------------
-- 8. RLS Policies: public.enrollments
-- ----------------------------------------------------------------------------
DROP POLICY IF EXISTS "Super admins manage all enrollments" ON public.enrollments;
CREATE POLICY "Super admins manage all enrollments"
  ON public.enrollments
  FOR ALL
  TO authenticated
  USING (public.current_user_role() = 'super_admin')
  WITH CHECK (public.current_user_role() = 'super_admin');

DROP POLICY IF EXISTS "Program managers manage enrollments for assigned programs" ON public.enrollments;
CREATE POLICY "Program managers manage enrollments for assigned programs"
  ON public.enrollments
  FOR ALL
  TO authenticated
  USING (public.is_program_manager_for_program(program_id))
  WITH CHECK (public.is_program_manager_for_program(program_id));

DROP POLICY IF EXISTS "Coordinators view enrollments for assigned beneficiaries" ON public.enrollments;
CREATE POLICY "Coordinators view enrollments for assigned beneficiaries"
  ON public.enrollments
  FOR SELECT
  TO authenticated
  USING (public.is_assigned_coordinator(beneficiary_id));

DROP POLICY IF EXISTS "Beneficiaries view only own enrollments" ON public.enrollments;
CREATE POLICY "Beneficiaries view only own enrollments"
  ON public.enrollments
  FOR SELECT
  TO authenticated
  USING (beneficiary_id = public.current_user_beneficiary_id());

-- ----------------------------------------------------------------------------
-- 9. RLS Policies: public.assessments
-- ----------------------------------------------------------------------------
DROP POLICY IF EXISTS "Super admins manage all assessments" ON public.assessments;
CREATE POLICY "Super admins manage all assessments"
  ON public.assessments
  FOR ALL
  TO authenticated
  USING (public.current_user_role() = 'super_admin')
  WITH CHECK (public.current_user_role() = 'super_admin');

DROP POLICY IF EXISTS "Program managers view assessments for assigned programs" ON public.assessments;
CREATE POLICY "Program managers view assessments for assigned programs"
  ON public.assessments
  FOR SELECT
  TO authenticated
  USING (
    public.is_program_manager_for_program(program_id)
    OR public.is_program_manager_for_beneficiary(beneficiary_id)
  );

DROP POLICY IF EXISTS "Coordinators manage assessments for assigned beneficiaries" ON public.assessments;
CREATE POLICY "Coordinators manage assessments for assigned beneficiaries"
  ON public.assessments
  FOR ALL
  TO authenticated
  USING (public.is_assigned_coordinator(beneficiary_id))
  WITH CHECK (public.is_assigned_coordinator(beneficiary_id));

DROP POLICY IF EXISTS "Beneficiaries view only own assessments" ON public.assessments;
CREATE POLICY "Beneficiaries view only own assessments"
  ON public.assessments
  FOR SELECT
  TO authenticated
  USING (beneficiary_id = public.current_user_beneficiary_id());

-- ----------------------------------------------------------------------------
-- 10. RLS Policies: public.referrals
-- ----------------------------------------------------------------------------
DROP POLICY IF EXISTS "Super admins manage all referrals" ON public.referrals;
CREATE POLICY "Super admins manage all referrals"
  ON public.referrals
  FOR ALL
  TO authenticated
  USING (public.current_user_role() = 'super_admin')
  WITH CHECK (public.current_user_role() = 'super_admin');

DROP POLICY IF EXISTS "Program managers view and manage referrals for assigned programs" ON public.referrals;
DROP POLICY IF EXISTS "Program managers manage referrals for assigned programs" ON public.referrals;
CREATE POLICY "Program managers view referrals for assigned programs"
  ON public.referrals
  FOR SELECT
  TO authenticated
  USING (
    public.is_program_manager_for_program(target_program_id)
    OR public.is_program_manager_for_program(source_program_id)
  );

DROP POLICY IF EXISTS "Program managers create pending referrals from assigned programs" ON public.referrals;
CREATE POLICY "Program managers create pending referrals from assigned programs"
  ON public.referrals
  FOR INSERT
  TO authenticated
  WITH CHECK (
    public.current_user_role() = 'program_manager'
    AND status = 'pending'
    AND referred_by = auth.uid()
    AND (
      public.is_program_manager_for_program(source_program_id)
      OR public.is_program_manager_for_program(target_program_id)
    )
  );

DROP POLICY IF EXISTS "Program managers review referrals for assigned target programs" ON public.referrals;
CREATE POLICY "Program managers review referrals for assigned target programs"
  ON public.referrals
  FOR UPDATE
  TO authenticated
  USING (
    public.is_program_manager_for_program(target_program_id)
    OR public.is_program_manager_for_program(source_program_id)
  )
  WITH CHECK (
    public.is_program_manager_for_program(target_program_id)
    OR public.is_program_manager_for_program(source_program_id)
  );

DROP POLICY IF EXISTS "Coordinators view referrals for assigned beneficiaries" ON public.referrals;
CREATE POLICY "Coordinators view referrals for assigned beneficiaries"
  ON public.referrals
  FOR SELECT
  TO authenticated
  USING (public.is_assigned_coordinator(beneficiary_id));

DROP POLICY IF EXISTS "Coordinators create pending referrals for assigned beneficiaries" ON public.referrals;
CREATE POLICY "Coordinators create pending referrals for assigned beneficiaries"
  ON public.referrals
  FOR INSERT
  TO authenticated
  WITH CHECK (
    public.is_assigned_coordinator(beneficiary_id)
    AND status = 'pending'
    AND referred_by = auth.uid()
  );

DROP POLICY IF EXISTS "Beneficiaries view only own referrals" ON public.referrals;
CREATE POLICY "Beneficiaries view only own referrals"
  ON public.referrals
  FOR SELECT
  TO authenticated
  USING (beneficiary_id = public.current_user_beneficiary_id());

-- ----------------------------------------------------------------------------
-- 11. RLS Policies: public.follow_ups (Staff-only internal tracking)
-- ----------------------------------------------------------------------------
DROP POLICY IF EXISTS "Super admins manage all follow ups" ON public.follow_ups;
CREATE POLICY "Super admins manage all follow ups"
  ON public.follow_ups
  FOR ALL
  TO authenticated
  USING (public.current_user_role() = 'super_admin')
  WITH CHECK (public.current_user_role() = 'super_admin');

DROP POLICY IF EXISTS "Program managers view follow ups for assigned programs" ON public.follow_ups;
CREATE POLICY "Program managers view follow ups for assigned programs"
  ON public.follow_ups
  FOR SELECT
  TO authenticated
  USING (public.is_program_manager_for_beneficiary(beneficiary_id));

DROP POLICY IF EXISTS "Coordinators manage follow ups for assigned beneficiaries" ON public.follow_ups;
DROP POLICY IF EXISTS "Coordinators view follow ups for assigned beneficiaries" ON public.follow_ups;
CREATE POLICY "Coordinators view follow ups for assigned beneficiaries"
  ON public.follow_ups
  FOR SELECT
  TO authenticated
  USING (
    public.is_assigned_coordinator(beneficiary_id)
    OR (public.current_user_role() = 'coordinator' AND assigned_to = auth.uid())
  );

DROP POLICY IF EXISTS "Coordinators create follow ups for assigned beneficiaries" ON public.follow_ups;
CREATE POLICY "Coordinators create follow ups for assigned beneficiaries"
  ON public.follow_ups
  FOR INSERT
  TO authenticated
  WITH CHECK (
    public.is_assigned_coordinator(beneficiary_id)
    AND created_by = auth.uid()
    AND (assigned_to IS NULL OR assigned_to = auth.uid())
  );

DROP POLICY IF EXISTS "Coordinators update follow ups for assigned beneficiaries" ON public.follow_ups;
CREATE POLICY "Coordinators update follow ups for assigned beneficiaries"
  ON public.follow_ups
  FOR UPDATE
  TO authenticated
  USING (
    public.is_assigned_coordinator(beneficiary_id)
    OR (public.current_user_role() = 'coordinator' AND assigned_to = auth.uid())
  )
  WITH CHECK (
    public.is_assigned_coordinator(beneficiary_id)
    OR (public.current_user_role() = 'coordinator' AND assigned_to = auth.uid())
  );

-- ----------------------------------------------------------------------------
-- 12. Explicit Function Execute Permissions
-- ----------------------------------------------------------------------------
REVOKE ALL ON FUNCTION public.next_nirmaan_id() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.assign_beneficiary_nirmaan_id() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.enforce_beneficiary_integrity() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.enforce_program_integrity() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.enforce_enrollment_integrity() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.sync_referral_on_enrollment_insert() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.enforce_assessment_integrity() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.enforce_referral_workflow() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.enforce_followup_integrity() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.audit_lifecycle_changes() FROM PUBLIC, anon, authenticated;

REVOKE ALL ON FUNCTION public.current_user_beneficiary_id() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.current_user_beneficiary_id() TO authenticated;

REVOKE ALL ON FUNCTION public.is_assigned_coordinator(UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.is_assigned_coordinator(UUID) TO authenticated;

REVOKE ALL ON FUNCTION public.is_program_manager_for_program(UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.is_program_manager_for_program(UUID) TO authenticated;

REVOKE ALL ON FUNCTION public.is_program_manager_for_beneficiary(UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.is_program_manager_for_beneficiary(UUID) TO authenticated;
