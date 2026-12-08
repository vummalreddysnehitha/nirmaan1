-- ============================================================================
-- NIRMAAN ONE - Phase 2: Core Beneficiary Lifecycle Schema
-- Migration: 004_lifecycle_schema.sql
--
-- Tables created:
--   1. public.nirmaan_id_counters  (atomic yearly counter for NIR-YYYY-NNNNNN+)
--   2. public.beneficiaries        (unified beneficiary identity)
--   3. public.programs             (configurable intervention catalog)
--   4. public.enrollments          (many-to-many beneficiary <-> program history)
--   5. public.assessments          (baseline/midpoint/exit/readiness evaluations)
--   6. public.referrals            (configurable cross-program transitions)
--   7. public.follow_ups           (coordinator check-ins & risk tracking)
--
-- Prerequisites: 001_auth_schema.sql and 002_rls_and_functions.sql
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. Atomic Nirmaan ID Counter & Generator (NIR-YYYY-NNNNNN, scales > 999999)
--    Guarantees concurrency-safe, database-generated human-readable IDs
--    without truncation or duplicate IDs when annual volume exceeds 999,999.
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.nirmaan_id_counters (
  year INTEGER PRIMARY KEY,
  last_seq BIGINT NOT NULL DEFAULT 0 CHECK (last_seq >= 0)
);

CREATE OR REPLACE FUNCTION public.next_nirmaan_id()
RETURNS TEXT
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_year INTEGER := EXTRACT(YEAR FROM timezone('UTC', now()))::INTEGER;
  v_seq BIGINT;
BEGIN
  INSERT INTO public.nirmaan_id_counters (year, last_seq)
  VALUES (v_year, 1)
  ON CONFLICT (year) DO UPDATE
    SET last_seq = public.nirmaan_id_counters.last_seq + 1
  RETURNING last_seq INTO v_seq;

  RETURN 'NIR-' || v_year::TEXT || '-' || CASE
    WHEN v_seq < 1000000 THEN lpad(v_seq::TEXT, 6, '0')
    ELSE v_seq::TEXT
  END;
END;
$$;

-- ----------------------------------------------------------------------------
-- 2. public.beneficiaries
--    Single source of truth for a beneficiary's lifecycle identity.
--    Does NOT assume email is unique/required or equal to beneficiary identity.
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.beneficiaries (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  nirmaan_id TEXT NOT NULL UNIQUE CHECK (nirmaan_id ~ '^NIR-[0-9]{4}-[0-9]{6,}$'),
  full_name TEXT NOT NULL CHECK (char_length(trim(full_name)) >= 2),
  date_of_birth DATE NULL CHECK (date_of_birth IS NULL OR date_of_birth <= CURRENT_DATE),
  gender TEXT NULL CHECK (
    gender IS NULL OR gender IN ('female', 'male', 'non_binary', 'prefer_not_to_say', 'other')
  ),
  email TEXT NULL,
  phone TEXT NULL,
  guardian_name TEXT NULL,
  guardian_phone TEXT NULL,
  location_state TEXT NULL,
  location_district TEXT NULL,
  location_city TEXT NULL,
  education_level TEXT NULL,
  status TEXT NOT NULL DEFAULT 'active' CHECK (
    status IN ('active', 'inactive', 'graduated', 'archived')
  ),
  engagement_risk TEXT NOT NULL DEFAULT 'low' CHECK (
    engagement_risk IN ('low', 'medium', 'high')
  ),
  verification_status TEXT NOT NULL DEFAULT 'pending_verification' CHECK (
    verification_status IN ('pending_verification', 'verified', 'rejected')
  ),
  assigned_coordinator_id UUID NULL REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_by UUID NULL REFERENCES public.profiles(id) ON DELETE SET NULL,
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_beneficiaries_nirmaan_id ON public.beneficiaries(nirmaan_id);
CREATE INDEX IF NOT EXISTS idx_beneficiaries_status ON public.beneficiaries(status);
CREATE INDEX IF NOT EXISTS idx_beneficiaries_engagement_risk ON public.beneficiaries(engagement_risk);
CREATE INDEX IF NOT EXISTS idx_beneficiaries_coordinator ON public.beneficiaries(assigned_coordinator_id);
CREATE INDEX IF NOT EXISTS idx_beneficiaries_created_by ON public.beneficiaries(created_by);
CREATE INDEX IF NOT EXISTS idx_beneficiaries_email_lower ON public.beneficiaries(lower(email))
  WHERE email IS NOT NULL;

-- Always assign nirmaan_id and actor metadata at database level on INSERT
CREATE OR REPLACE FUNCTION public.assign_beneficiary_nirmaan_id()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  NEW.nirmaan_id := public.next_nirmaan_id();

  IF NEW.email IS NOT NULL THEN
    NEW.email := NULLIF(lower(trim(NEW.email)), '');
  END IF;

  IF auth.uid() IS NOT NULL THEN
    NEW.created_by := auth.uid();
    IF public.current_user_role() = 'coordinator' AND NEW.assigned_coordinator_id IS NULL THEN
      NEW.assigned_coordinator_id := auth.uid();
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_beneficiaries_assign_nirmaan_id ON public.beneficiaries;
CREATE TRIGGER trg_beneficiaries_assign_nirmaan_id
  BEFORE INSERT ON public.beneficiaries
  FOR EACH ROW
  EXECUTE FUNCTION public.assign_beneficiary_nirmaan_id();

DROP TRIGGER IF EXISTS trg_beneficiaries_updated_at ON public.beneficiaries;
CREATE TRIGGER trg_beneficiaries_updated_at
  BEFORE UPDATE ON public.beneficiaries
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

-- ----------------------------------------------------------------------------
-- 3. public.programs
--    Configurable program catalog supporting School Adoption, Skill Development,
--    Impact Hiring, and custom future interventions with flexible eligibility.
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.programs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  code TEXT NOT NULL UNIQUE CHECK (char_length(trim(code)) >= 2),
  name TEXT NOT NULL CHECK (char_length(trim(name)) >= 2),
  category TEXT NOT NULL CHECK (
    category IN ('school_adoption', 'skill_development', 'impact_hiring', 'other')
  ),
  description TEXT NULL,
  program_manager_id UUID NULL REFERENCES public.profiles(id) ON DELETE SET NULL,
  eligibility_criteria JSONB NOT NULL DEFAULT '{}'::jsonb,
  recommended_next_program_ids UUID[] NOT NULL DEFAULT '{}'::uuid[],
  status TEXT NOT NULL DEFAULT 'active' CHECK (
    status IN ('draft', 'active', 'paused', 'completed', 'archived')
  ),
  start_date DATE NULL,
  end_date DATE NULL,
  capacity INTEGER NULL CHECK (capacity IS NULL OR capacity > 0),
  created_by UUID NULL REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT chk_programs_dates CHECK (
    end_date IS NULL OR start_date IS NULL OR end_date >= start_date
  )
);

CREATE INDEX IF NOT EXISTS idx_programs_category ON public.programs(category);
CREATE INDEX IF NOT EXISTS idx_programs_status ON public.programs(status);
CREATE INDEX IF NOT EXISTS idx_programs_manager ON public.programs(program_manager_id);

DROP TRIGGER IF EXISTS trg_programs_updated_at ON public.programs;
CREATE TRIGGER trg_programs_updated_at
  BEFORE UPDATE ON public.programs
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

-- ----------------------------------------------------------------------------
-- 4. public.enrollments
--    Supports multiple enrollments per beneficiary across time and programs,
--    while preventing duplicate active enrollments in the exact same program.
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.enrollments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  beneficiary_id UUID NOT NULL REFERENCES public.beneficiaries(id) ON DELETE RESTRICT,
  program_id UUID NOT NULL REFERENCES public.programs(id) ON DELETE RESTRICT,
  cohort_name TEXT NULL,
  status TEXT NOT NULL DEFAULT 'enrolled' CHECK (
    status IN ('enrolled', 'in_progress', 'completed', 'exited', 'dropped_out', 'deferred')
  ),
  enrolled_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  expected_completion_date DATE NULL,
  exited_at TIMESTAMPTZ NULL,
  exit_reason TEXT NULL,
  completion_percentage NUMERIC(5,2) NOT NULL DEFAULT 0 CHECK (
    completion_percentage >= 0 AND completion_percentage <= 100
  ),
  source_referral_id UUID NULL, -- FK to public.referrals(id) attached below
  enrolled_by UUID NULL REFERENCES public.profiles(id) ON DELETE SET NULL,
  updated_by UUID NULL REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_enrollments_beneficiary ON public.enrollments(beneficiary_id);
CREATE INDEX IF NOT EXISTS idx_enrollments_program ON public.enrollments(program_id);
CREATE INDEX IF NOT EXISTS idx_enrollments_status ON public.enrollments(status);
CREATE INDEX IF NOT EXISTS idx_enrollments_source_referral ON public.enrollments(source_referral_id)
  WHERE source_referral_id IS NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS uq_enrollments_active_per_program
  ON public.enrollments(beneficiary_id, program_id)
  WHERE status IN ('enrolled', 'in_progress');

DROP TRIGGER IF EXISTS trg_enrollments_updated_at ON public.enrollments;
CREATE TRIGGER trg_enrollments_updated_at
  BEFORE UPDATE ON public.enrollments
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

-- ----------------------------------------------------------------------------
-- 5. public.assessments
--    Evaluations and readiness checks across a beneficiary's journey.
--    Uses ON DELETE RESTRICT to preserve historical lifecycle records.
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.assessments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  beneficiary_id UUID NOT NULL REFERENCES public.beneficiaries(id) ON DELETE RESTRICT,
  enrollment_id UUID NULL REFERENCES public.enrollments(id) ON DELETE RESTRICT,
  program_id UUID NULL REFERENCES public.programs(id) ON DELETE RESTRICT,
  assessment_type TEXT NOT NULL CHECK (
    assessment_type IN (
      'baseline',
      'midpoint',
      'exit',
      'skill_evaluation',
      'placement_readiness',
      'other'
    )
  ),
  title TEXT NOT NULL CHECK (char_length(trim(title)) >= 2),
  score NUMERIC(6,2) NULL CHECK (score IS NULL OR score >= 0),
  max_score NUMERIC(6,2) NULL CHECK (max_score IS NULL OR max_score > 0),
  passed BOOLEAN NULL,
  assessed_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  assessed_by UUID NULL REFERENCES public.profiles(id) ON DELETE SET NULL,
  notes TEXT NULL,
  details JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT chk_assessments_score_bounds CHECK (
    score IS NULL OR max_score IS NULL OR score <= max_score
  )
);

CREATE INDEX IF NOT EXISTS idx_assessments_beneficiary ON public.assessments(beneficiary_id);
CREATE INDEX IF NOT EXISTS idx_assessments_enrollment ON public.assessments(enrollment_id);
CREATE INDEX IF NOT EXISTS idx_assessments_program ON public.assessments(program_id);
CREATE INDEX IF NOT EXISTS idx_assessments_type ON public.assessments(assessment_type);

DROP TRIGGER IF EXISTS trg_assessments_updated_at ON public.assessments;
CREATE TRIGGER trg_assessments_updated_at
  BEFORE UPDATE ON public.assessments
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

-- ----------------------------------------------------------------------------
-- 6. public.referrals
--    Configurable lifecycle transitions between programs (not hardcoded to a
--    single linear path; supports any eligible source -> target transition).
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.referrals (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  beneficiary_id UUID NOT NULL REFERENCES public.beneficiaries(id) ON DELETE RESTRICT,
  source_enrollment_id UUID NULL REFERENCES public.enrollments(id) ON DELETE RESTRICT,
  source_program_id UUID NULL REFERENCES public.programs(id) ON DELETE RESTRICT,
  target_program_id UUID NOT NULL REFERENCES public.programs(id) ON DELETE RESTRICT,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (
    status IN ('pending', 'under_review', 'approved', 'rejected', 'enrolled', 'cancelled')
  ),
  priority TEXT NOT NULL DEFAULT 'normal' CHECK (
    priority IN ('low', 'normal', 'high', 'urgent')
  ),
  eligibility_snapshot JSONB NOT NULL DEFAULT '{}'::jsonb,
  rationale TEXT NULL,
  referred_by UUID NULL REFERENCES public.profiles(id) ON DELETE SET NULL,
  reviewed_by UUID NULL REFERENCES public.profiles(id) ON DELETE SET NULL,
  reviewed_at TIMESTAMPTZ NULL,
  review_notes TEXT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT chk_referrals_distinct_programs CHECK (
    source_program_id IS NULL OR source_program_id <> target_program_id
  )
);

CREATE INDEX IF NOT EXISTS idx_referrals_beneficiary ON public.referrals(beneficiary_id);
CREATE INDEX IF NOT EXISTS idx_referrals_source_enrollment ON public.referrals(source_enrollment_id);
CREATE INDEX IF NOT EXISTS idx_referrals_source_program ON public.referrals(source_program_id);
CREATE INDEX IF NOT EXISTS idx_referrals_target_program ON public.referrals(target_program_id);
CREATE INDEX IF NOT EXISTS idx_referrals_status ON public.referrals(status);

DROP TRIGGER IF EXISTS trg_referrals_updated_at ON public.referrals;
CREATE TRIGGER trg_referrals_updated_at
  BEFORE UPDATE ON public.referrals
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

-- Attach source_referral_id FK on enrollments idempotently
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM information_schema.table_constraints
    WHERE constraint_schema = 'public'
      AND table_name = 'enrollments'
      AND constraint_name = 'fk_enrollments_source_referral'
  ) THEN
    ALTER TABLE public.enrollments
      ADD CONSTRAINT fk_enrollments_source_referral
      FOREIGN KEY (source_referral_id)
      REFERENCES public.referrals(id)
      ON DELETE RESTRICT;
  END IF;
END;
$$;

-- ----------------------------------------------------------------------------
-- 7. public.follow_ups
--    Scheduled check-ins, post-placement tracking, and engagement risk flags.
--    Uses ON DELETE RESTRICT to preserve historical lifecycle records.
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.follow_ups (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  beneficiary_id UUID NOT NULL REFERENCES public.beneficiaries(id) ON DELETE RESTRICT,
  enrollment_id UUID NULL REFERENCES public.enrollments(id) ON DELETE RESTRICT,
  referral_id UUID NULL REFERENCES public.referrals(id) ON DELETE RESTRICT,
  follow_up_type TEXT NOT NULL CHECK (
    follow_up_type IN (
      'onboarding',
      'attendance_check',
      'assessment_review',
      'exit_transition',
      'post_placement',
      'risk_intervention',
      'other'
    )
  ),
  channel TEXT NOT NULL DEFAULT 'in_person' CHECK (
    channel IN ('in_person', 'phone', 'video', 'sms_whatsapp', 'email', 'other')
  ),
  status TEXT NOT NULL DEFAULT 'scheduled' CHECK (
    status IN ('scheduled', 'completed', 'missed', 'rescheduled', 'cancelled')
  ),
  due_at TIMESTAMPTZ NOT NULL,
  completed_at TIMESTAMPTZ NULL,
  risk_flag TEXT NOT NULL DEFAULT 'none' CHECK (
    risk_flag IN ('none', 'watch', 'at_risk', 'critical')
  ),
  notes TEXT NULL,
  assigned_to UUID NULL REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_by UUID NULL REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_follow_ups_beneficiary ON public.follow_ups(beneficiary_id);
CREATE INDEX IF NOT EXISTS idx_follow_ups_enrollment ON public.follow_ups(enrollment_id);
CREATE INDEX IF NOT EXISTS idx_follow_ups_referral ON public.follow_ups(referral_id);
CREATE INDEX IF NOT EXISTS idx_follow_ups_assigned_to ON public.follow_ups(assigned_to);
CREATE INDEX IF NOT EXISTS idx_follow_ups_status_due ON public.follow_ups(status, due_at);
CREATE INDEX IF NOT EXISTS idx_follow_ups_risk_flag ON public.follow_ups(risk_flag);

DROP TRIGGER IF EXISTS trg_follow_ups_updated_at ON public.follow_ups;
CREATE TRIGGER trg_follow_ups_updated_at
  BEFORE UPDATE ON public.follow_ups
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();
