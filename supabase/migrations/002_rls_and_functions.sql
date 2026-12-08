-- ============================================================================
-- NIRMAAN ONE - Row Level Security, Triggers & Secure RPC Functions
-- Migration: 002_rls_and_functions.sql
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. Core Security Helpers
-- ----------------------------------------------------------------------------

-- Returns the role of the currently authenticated & active user.
-- Returns NULL if unauthenticated, missing profile, or deactivated (is_active = false).
CREATE OR REPLACE FUNCTION public.current_user_role()
RETURNS TEXT
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = publicI have prepared the Phase 2: Core Beneficiary Lifecycle Database migration files and verification script without modifying your live Supabase database. Nothing has been executed against Supabase yet—please review the design below before applying them.

1. Generated Migration & Verification Files
004_lifecycle_schema.sql
 — Core lifecycle tables, constraints, indexes, updated_at triggers, and atomic database-level nirmaan_id generation (NIR-YYYY-NNNNNN).
005_lifecycle_rls_and_audit.sql
 — Deferred foreign key integration (completing 
003_beneficiaries_fk_followup.sql
), RBAC helper functions, row-level security policies across all 6 roles, workflow/immutability triggers, and audit triggers.
006_lifecycle_analytics_views.sql
 — Privacy-minimized analytics views (v_analytics_beneficiary_summary, v_analytics_program_participation, v_analytics_referral_transitions, v_analytics_assessment_outcomes).
verify_phase2_lifecycle.sql
 — Non-destructive verification checks and a BEGIN ... ROLLBACK transactional smoke test.
2. Tables & Relationships
Table	Purpose	Key Relationships & Integrity Rules
nirmaan_id_counters	Atomic per-year sequence table (year, last_seq)	Used by next_nirmaan_id() (INSERT ... ON CONFLICT DO UPDATE) for concurrency-safe NIR-YYYY-NNNNNN generation without sequence gaps on rollback.
beneficiaries	Unified beneficiary identity (id, nirmaan_id, demographics, status, engagement_risk, verification_status, assigned_coordinator_id)	BEFORE INSERT trigger assign_beneficiary_nirmaan_id() always generates nirmaan_id server-side and auto-sets created_by; BEFORE UPDATE makes nirmaan_id immutable. Email is nullable and never assumed to be the beneficiary ID.
programs	Program catalog (code, name, category, program_manager_id, eligibility_criteria JSONB, recommended_next_program_ids UUID[])	Categories cover school_adoption, skill_development, impact_hiring, and other. Transitions and eligibility rules are data-driven rather than hardcoded.
enrollments	Many-to-many beneficiary ↔ program participation (status, cohort_name, completion_percentage, exited_at, source_referral_id)	Supports multiple/sequential/concurrent enrollments per beneficiary; partial unique index uq_enrollments_active_per_program prevents duplicate active (enrolled/in_progress) enrollments in the same program. Auto-populates exited_at and 100% on completion.
assessments	Baseline, midpoint, exit, skill, and readiness assessments	Links to beneficiaries, and optionally enrollments and programs. Trigger enforces assessment.beneficiary_id = enrollment.beneficiary_id when linked.
referrals	Cross-program transition requests (source_enrollment_id, source_program_id, target_program_id, status, eligibility_snapshot)	Enforces source_program_id <> target_program_id. enrollments.source_referral_id references referrals(id) to trace exit-to-next-program conversions.
follow_ups	Coordinator check-ins, post-placement tracking, and risk_flag (none, watch, at_risk, critical)	Links to beneficiaries, and optionally enrollments and referrals; auto-sets completed_at when status becomes completed.
3. RLS Policies & Security Considerations
Consistent 6-Role Model: Reuses public.current_user_role() from 
002_rls_and_functions.sql
, so inactive (is_active = false) or unauthenticated users immediately receive NULL and are denied access.
Role Scoping:
super_admin: Full SELECT, INSERT, UPDATE across all 6 lifecycle tables (DELETE is intentionally revoked at table level in favor of status = 'archived' to preserve audit history).
program_manager: Read beneficiaries associated with their assigned programs; manage programs, enrollments, and referrals (including approving/rejecting referrals) for programs where program_manager_id = auth.uid().
coordinator: Register beneficiaries (auto-assigned to self if omitted), read/update only their assigned/created beneficiaries, manage assessments and follow_ups for assigned beneficiaries, view enrollments, and create pending referrals. Trigger enforce_referral_workflow() blocks coordinators from approving/rejecting referrals.
beneficiary: Uses public.current_user_beneficiary_id() (resolved via beneficiary_accounts) to SELECT only their own beneficiaries row, own enrollments, own assessments, own referrals, and programs they are enrolled in or referred to. Zero write access; follow_ups (which hold internal risk_flag and coordinator notes) remain staff-only.
data_analyst & executive: Denied direct SELECT on raw beneficiaries, enrollments, assessments, referrals, and follow_ups to enforce PII data minimization. They query the v_analytics_* views instead (with security_barrier = true and current_user_role() filtering inside every view).
Audit Logging: Triggers on all 6 tables call public.write_audit_log(...) on creation and key status/risk transitions, logging entity IDs and state changes without storing PII.
Function Privileges: Trigger/internal functions have EXECUTE revoked from PUBLIC, anon, and authenticated; RLS helper functions are revoked from PUBLIC and anon and granted only to authenticated.
4. Review of 003_beneficiaries_fk_followup.sql & Migration Execution Order
Review of 
003_beneficiaries_fk_followup.sql
: Because 003_beneficiaries_fk_followup.sql runs before 004 in numeric order, it safely skips if beneficiaries does not exist yet. 
005_lifecycle_rls_and_audit.sql
 integrates that exact idempotent constraint (fk_beneficiary_accounts_beneficiary) after 004_lifecycle_schema.sql creates beneficiaries, and also attaches fk_user_invitations_beneficiary on user_invitations(beneficiary_id).
Execution Order in Supabase SQL Editor:
(Already applied in Phase 1) 001_auth_schema.sql
(Already applied in Phase 1) 002_rls_and_functions.sql
(Optional / now superseded by step 5) 003_beneficiaries_fk_followup.sql
004_lifecycle_schema.sql
005_lifecycle_rls_and_audit.sql
006_lifecycle_analytics_views.sql
Run supabase/verification/verify_phase2_lifecycle.sql to verify tables, RLS, FKs, views, and rolled-back workflow smoke tests.
5. Assumptions & Unresolved Dependencies
Orphan Test beneficiary_id Rows from Phase 1: If you tested Phase 1 beneficiary invitations or beneficiary_accounts with placeholder/random UUIDs that do not exist in public.beneficiaries, attaching fk_beneficiary_accounts_beneficiary and fk_user_invitations_beneficiary in 005 will fail until those test rows are cleaned up or matching beneficiaries rows are inserted first.
Program Assignment Granularity: programs.program_manager_id assumes one primary Program Manager per program, and beneficiaries.assigned_coordinator_id assumes one primary Coordinator per beneficiary. If multiple PMs or coordinators need to co-manage the same program/beneficiary later, a small junction table (program_staff_assignments) can be added without altering existing tables.
Frontend Integration: Existing Phase 1 frontend routes, AuthContext, and tests were verified with npm test (18/18 passed) and npm run build (vite build succeeded) with zero regressions. Frontend UI updates to read/write these Phase 2 tables are intentionally deferred until your schema approval.
Please review the migration files and let me know if you approve them or would like any schema/policy adjustments before applying them to Supabase.



AS $$
  SELECT role
  FROM public.profiles
  WHERE id = auth.uid()
    AND is_active = true;
$$;

-- Central audit log writer that strips potentially sensitive keys.
CREATE OR REPLACE FUNCTION public.write_audit_log(
  p_user_id UUID,
  p_action TEXT,
  p_entity_type TEXT,
  p_entity_id TEXT DEFAULT NULL,
  p_metadata JSONB DEFAULT '{}'::jsonb
)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_safe_metadata JSONB;
BEGIN
  v_safe_metadata := COALESCE(p_metadata, '{}'::jsonb)
    - 'password'
    - 'new_password'
    - 'token'
    - 'access_token'
    - 'refresh_token'
    - 'invitation_code'
    - 'secret';

  INSERT INTO public.audit_logs (user_id, action, entity_type, entity_id, metadata)
  VALUES (p_user_id, p_action, p_entity_type, p_entity_id, v_safe_metadata);
END;
$$;

-- ----------------------------------------------------------------------------
-- 2. Column-Level & Trigger Protections on public.profiles
--    Users must NEVER be able to self-escalate role or alter is_active/email/id.
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.protect_profile_immutable_columns()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_caller_role TEXT;
BEGIN
  -- Allow trusted internal PostgreSQL/service_role operations (auth.uid() IS NULL)
  IF auth.uid() IS NULL THEN
    RETURN NEW;
  END IF;

  v_caller_role := public.current_user_role();

  IF NEW.id IS DISTINCT FROM OLD.id THEN
    RAISE EXCEPTION 'Profile ID cannot be modified';
  END IF;

  IF NEW.email IS DISTINCT FROM OLD.email THEN
    RAISE EXCEPTION 'Profile email cannot be modified directly';
  END IF;

  IF v_caller_role IS DISTINCT FROM 'super_admin' THEN
    IF NEW.role IS DISTINCT FROM OLD.role THEN
      RAISE EXCEPTION 'Insufficient permissions to change user role';
    END IF;
    IF NEW.is_active IS DISTINCT FROM OLD.is_active THEN
      RAISE EXCEPTION 'Insufficient permissions to change account status';
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_protect_profile_immutable_columns ON public.profiles;
CREATE TRIGGER trg_protect_profile_immutable_columns
  BEFORE UPDATE ON public.profiles
  FOR EACH ROW
  EXECUTE FUNCTION public.protect_profile_immutable_columns();

-- Revoke direct column updates on sensitive columns for authenticated/anon roles
REVOKE ALL ON public.profiles FROM anon, authenticated;
GRANT SELECT ON public.profiles TO authenticated;
GRANT UPDATE (full_name, phone) ON public.profiles TO authenticated;

-- ----------------------------------------------------------------------------
-- 3. Enable Row Level Security (RLS) on All Tables
-- ----------------------------------------------------------------------------
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.user_invitations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.beneficiary_accounts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.audit_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.platform_settings ENABLE ROW LEVEL SECURITY;

-- ----------------------------------------------------------------------------
-- 4. RLS Policies: public.profiles
-- ----------------------------------------------------------------------------
DROP POLICY IF EXISTS "Users can view own profile" ON public.profiles;
CREATE POLICY "Users can view own profile"
  ON public.profiles
  FOR SELECT
  TO authenticated
  USING (id = auth.uid());

DROP POLICY IF EXISTS "Super admins can view all profiles" ON public.profiles;
CREATE POLICY "Super admins can view all profiles"
  ON public.profiles
  FOR SELECT
  TO authenticated
  USING (public.current_user_role() = 'super_admin');

DROP POLICY IF EXISTS "Active users can update own basic profile" ON public.profiles;
CREATE POLICY "Active users can update own basic profile"
  ON public.profiles
  FOR UPDATE
  TO authenticated
  USING (id = auth.uid() AND is_active = true)
  WITH CHECK (id = auth.uid() AND is_active = true);

-- Note: Direct INSERT and DELETE are intentionally omitted (denied by default).
-- Profiles are created exclusively via handle_new_user() trigger or admin SQL.

-- ----------------------------------------------------------------------------
-- 5. RLS Policies: public.user_invitations
-- ----------------------------------------------------------------------------
REVOKE ALL ON public.user_invitations FROM anon, authenticated;
GRANT SELECT ON public.user_invitations TO authenticated;

DROP POLICY IF EXISTS "Super admins can view all invitations" ON public.user_invitations;
CREATE POLICY "Super admins can view all invitations"
  ON public.user_invitations
  FOR SELECT
  TO authenticated
  USING (public.current_user_role() = 'super_admin');

DROP POLICY IF EXISTS "Program managers can view own coordinator or beneficiary invites" ON public.user_invitations;
CREATE POLICY "Program managers can view own coordinator or beneficiary invites"
  ON public.user_invitations
  FOR SELECT
  TO authenticated
  USING (
    public.current_user_role() = 'program_manager'
    AND invited_by = auth.uid()
    AND role IN ('coordinator', 'beneficiary')
  );

DROP POLICY IF EXISTS "Coordinators can view own beneficiary invites" ON public.user_invitations;
CREATE POLICY "Coordinators can view own beneficiary invites"
  ON public.user_invitations
  FOR SELECT
  TO authenticated
  USING (
    public.current_user_role() = 'coordinator'
    AND invited_by = auth.uid()
    AND role = 'beneficiary'
  );

-- Direct INSERT/UPDATE/DELETE on user_invitations is denied; use RPCs below.

-- ----------------------------------------------------------------------------
-- 6. RLS Policies: public.beneficiary_accounts
-- ----------------------------------------------------------------------------
REVOKE ALL ON public.beneficiary_accounts FROM anon, authenticated;
GRANT SELECT ON public.beneficiary_accounts TO authenticated;

DROP POLICY IF EXISTS "Beneficiaries can view only own linked record" ON public.beneficiary_accounts;
CREATE POLICY "Beneficiaries can view only own linked record"
  ON public.beneficiary_accounts
  FOR SELECT
  TO authenticated
  USING (
    user_id = auth.uid()
    AND public.current_user_role() = 'beneficiary'
  );

DROP POLICY IF EXISTS "Super admins can view beneficiary account links" ON public.beneficiary_accounts;
CREATE POLICY "Super admins can view beneficiary account links"
  ON public.beneficiary_accounts
  FOR SELECT
  TO authenticated
  USING (public.current_user_role() = 'super_admin');

-- ----------------------------------------------------------------------------
-- 7. RLS Policies: public.audit_logs
-- ----------------------------------------------------------------------------
REVOKE ALL ON public.audit_logs FROM anon, authenticated;
GRANT SELECT ON public.audit_logs TO authenticated;

DROP POLICY IF EXISTS "Only super admins can view audit logs" ON public.audit_logs;
CREATE POLICY "Only super admins can view audit logs"
  ON public.audit_logs
  FOR SELECT
  TO authenticated
  USING (public.current_user_role() = 'super_admin');

-- ----------------------------------------------------------------------------
-- 8. RLS Policies: public.platform_settings
-- ----------------------------------------------------------------------------
REVOKE ALL ON public.platform_settings FROM anon, authenticated;
GRANT SELECT ON public.platform_settings TO authenticated;

DROP POLICY IF EXISTS "Super admins can view platform settings" ON public.platform_settings;
CREATE POLICY "Super admins can view platform settings"
  ON public.platform_settings
  FOR SELECT
  TO authenticated
  USING (public.current_user_role() = 'super_admin');

-- ----------------------------------------------------------------------------
-- 9. Auth User Provisioning Trigger: public.handle_new_user()
--    Enforces controlled registration:
--    - Public unrestricted signup is ALWAYS blocked.
--    - Staff registration requires a valid, unexpired, unrevoked invitation
--      code matching the exact email (when mode = 'invitation_only').
--    - Beneficiary activation requires a valid beneficiary activation invitation
--      containing a verified beneficiary_id.
--    - Admin-provisioned users (raw_app_meta_data->>'created_by_admin' = 'true')
--      receive their admin-assigned role safely.
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  v_config JSONB;
  v_mode TEXT;
  v_allow_beneficiary BOOLEAN;
  v_flow TEXT;
  v_raw_code TEXT;
  v_code_hash TEXT;
  v_invitation public.user_invitations%ROWTYPE;
  v_full_name TEXT;
  v_phone TEXT;
  v_admin_role TEXT;
BEGIN
  v_full_name := NULLIF(trim(COALESCE(NEW.raw_user_meta_data->>'full_name', '')), '');
  IF v_full_name IS NULL THEN
    v_full_name := split_part(COALESCE(NEW.email, 'User'), '@', 1);
  END IF;
  v_phone := NULLIF(trim(COALESCE(NEW.raw_user_meta_data->>'phone', '')), '');

  -- Path A: Explicitly provisioned via Admin API / service_role
  IF COALESCE((NEW.raw_app_meta_data->>'created_by_admin')::boolean, false) = true THEN
    v_admin_role := COALESCE(NEW.raw_app_meta_data->>'assigned_role', 'coordinator');
    IF v_admin_role NOT IN (
      'super_admin', 'program_manager', 'coordinator',
      'beneficiary', 'data_analyst', 'executive'
    ) THEN
      RAISE EXCEPTION 'Invalid assigned role';
    END IF;

    INSERT INTO public.profiles (id, full_name, email, phone, role, is_active)
    VALUES (NEW.id, v_full_name, lower(NEW.email), v_phone, v_admin_role, true);

    IF v_admin_role = 'beneficiary' AND NULLIF(NEW.raw_app_meta_data->>'beneficiary_id', '') IS NOT NULL THEN
      INSERT INTO public.beneficiary_accounts (user_id, beneficiary_id)
      VALUES (NEW.id, (NEW.raw_app_meta_data->>'beneficiary_id')::uuid);
    END IF;

    PERFORM public.write_audit_log(
      NEW.id,
      'ADMIN_CREATED_ACCOUNT',
      'profile',
      NEW.id::text,
      jsonb_build_object('role', v_admin_role)
    );

    RETURN NEW;
  END IF;

  -- Path B: Invitation-based staff registration or beneficiary activation
  SELECT value INTO v_config
  FROM public.platform_settings
  WHERE key = 'registration_config';

  v_mode := COALESCE(v_config->>'mode', 'admin_only');
  v_allow_beneficiary := COALESCE((v_config->>'allow_beneficiary_activation')::boolean, true);
  v_flow := COALESCE(NEW.raw_user_meta_data->>'registration_flow', 'staff');
  v_raw_code := NULLIF(trim(COALESCE(NEW.raw_user_meta_data->>'invitation_code', '')), '');

  IF v_raw_code IS NULL THEN
    RAISE EXCEPTION 'Registration requires a valid invitation or activation code';
  END IF;

  v_code_hash := encode(extensions.digest(v_raw_code, 'sha256'), 'hex');

  SELECT *
  INTO v_invitation
  FROM public.user_invitations
  WHERE invitation_token_hash = v_code_hash
    AND lower(email) = lower(NEW.email)
    AND accepted_at IS NULL
    AND revoked_at IS NULL
    AND expires_at > now()
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Invalid, expired, or already used invitation code';
  END IF;

  IF v_flow = 'beneficiary' THEN
    IF NOT v_allow_beneficiary THEN
      RAISE EXCEPTION 'Beneficiary account activation is currently disabled';
    END IF;
    IF v_invitation.role <> 'beneficiary' OR v_invitation.beneficiary_id IS NULL THEN
      RAISE EXCEPTION 'This invitation is not a valid beneficiary activation code';
    END IF;
  ELSE
    IF v_mode <> 'invitation_only' THEN
      RAISE EXCEPTION 'Self-service staff registration is currently disabled by administrator policy';
    END IF;
    IF v_invitation.role = 'beneficiary' THEN
      RAISE EXCEPTION 'Beneficiary activation codes must be redeemed through the beneficiary activation portal';
    END IF;
  END IF;

  -- Create profile using ONLY the server-verified invitation role
  INSERT INTO public.profiles (id, full_name, email, phone, role, is_active)
  VALUES (NEW.id, v_full_name, lower(NEW.email), v_phone, v_invitation.role, true);

  -- Link beneficiary account to the verified beneficiary record
  IF v_invitation.role = 'beneficiary' THEN
    INSERT INTO public.beneficiary_accounts (user_id, beneficiary_id)
    VALUES (NEW.id, v_invitation.beneficiary_id);
  END IF;

  -- Mark invitation as accepted
  UPDATE public.user_invitations
  SET accepted_at = now()
  WHERE id = v_invitation.id;

  PERFORM public.write_audit_log(
    NEW.id,
    CASE WHEN v_invitation.role = 'beneficiary' THEN 'BENEFICIARY_ACCOUNT_ACTIVATED' ELSE 'STAFF_INVITATION_ACCEPTED' END,
    'user_invitation',
    v_invitation.id::text,
    jsonb_build_object('role', v_invitation.role)
  );

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW
  EXECUTE FUNCTION public.handle_new_user();

-- ----------------------------------------------------------------------------
-- 10. Public-Safe & Authorized RPC Endpoints
-- ----------------------------------------------------------------------------

-- A. Read current registration policy (safe for unauthenticated /register page)
CREATE OR REPLACE FUNCTION public.get_registration_mode()
RETURNS JSONB
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT COALESCE(
    (SELECT value FROM public.platform_settings WHERE key = 'registration_config'),
    '{"mode": "admin_only", "allow_beneficiary_activation": true}'::jsonb
  );
$$;

GRANT EXECUTE ON FUNCTION public.get_registration_mode() TO anon, authenticated;

-- B. Pre-validate an invitation or beneficiary activation code before signUp
CREATE OR REPLACE FUNCTION public.verify_invitation_code(
  p_email TEXT,
  p_code TEXT,
  p_flow TEXT DEFAULT 'staff'
)
RETURNS JSONB
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  v_config JSONB;
  v_mode TEXT;
  v_allow_beneficiary BOOLEAN;
  v_hash TEXT;
  v_inv public.user_invitations%ROWTYPE;
BEGIN
  IF NULLIF(trim(COALESCE(p_email, '')), '') IS NULL OR NULLIF(trim(COALESCE(p_code, '')), '') IS NULL THEN
    RETURN jsonb_build_object('valid', false, 'reason', 'Email and invitation code are required.');
  END IF;

  v_config := public.get_registration_mode();
  v_mode := COALESCE(v_config->>'mode', 'admin_only');
  v_allow_beneficiary := COALESCE((v_config->>'allow_beneficiary_activation')::boolean, true);

  IF p_flow = 'beneficiary' AND NOT v_allow_beneficiary THEN
    RETURN jsonb_build_object('valid', false, 'reason', 'Beneficiary activation is currently disabled.');
  END IF;

  IF p_flow <> 'beneficiary' AND v_mode <> 'invitation_only' THEN
    RETURN jsonb_build_object('valid', false, 'reason', 'Staff self-registration is currently disabled. Contact your administrator.');
  END IF;

  v_hash := encode(extensions.digest(trim(p_code), 'sha256'), 'hex');

  SELECT *
  INTO v_inv
  FROM public.user_invitations
  WHERE invitation_token_hash = v_hash
    AND lower(email) = lower(trim(p_email));

  IF NOT FOUND THEN
    RETURN jsonb_build_object('valid', false, 'reason', 'Invalid invitation code or email address.');
  END IF;

  IF v_inv.revoked_at IS NOT NULL THEN
    RETURN jsonb_build_object('valid', false, 'reason', 'This invitation has been revoked.');
  END IF;

  IF v_inv.accepted_at IS NOT NULL THEN
    RETURN jsonb_build_object('valid', false, 'reason', 'This invitation has already been used.');
  END IF;

  IF v_inv.expires_at <= now() THEN
    RETURN jsonb_build_object('valid', false, 'reason', 'This invitation code has expired.');
  END IF;

  IF p_flow = 'beneficiary' AND (v_inv.role <> 'beneficiary' OR v_inv.beneficiary_id IS NULL) THEN
    RETURN jsonb_build_object('valid', false, 'reason', 'Code is not valid for beneficiary account activation.');
  END IF;

  IF p_flow <> 'beneficiary' AND v_inv.role = 'beneficiary' THEN
    RETURN jsonb_build_object('valid', false, 'reason', 'Please use the Beneficiary Activation page for this code.');
  END IF;

  RETURN jsonb_build_object(
    'valid', true,
    'role', v_inv.role,
    'expires_at', v_inv.expires_at
  );
END;
$$;

GRANT EXECUTE ON FUNCTION public.verify_invitation_code(TEXT, TEXT, TEXT) TO anon, authenticated;

-- C. Create an invitation (returns raw code ONCE; stores only SHA-256 hash)
CREATE OR REPLACE FUNCTION public.create_user_invitation(
  p_email TEXT,
  p_role TEXT,
  p_expires_in_hours INTEGER DEFAULT 72,
  p_beneficiary_id UUID DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  v_caller_id UUID := auth.uid();
  v_caller_role TEXT := public.current_user_role();
  v_raw_token TEXT;
  v_token_hash TEXT;
  v_invite_id UUID;
  v_expires_at TIMESTAMPTZ;
BEGIN
  IF v_caller_id IS NULL OR v_caller_role IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;

  -- Enforce role-based invitation authority
  IF v_caller_role = 'super_admin' THEN
    NULL; -- Allowed to invite any valid role
  ELSIF v_caller_role = 'program_manager' THEN
    IF p_role NOT IN ('coordinator', 'beneficiary') THEN
      RAISE EXCEPTION 'Program managers may only invite coordinators or beneficiaries';
    END IF;
  ELSIF v_caller_role = 'coordinator' THEN
    IF p_role <> 'beneficiary' THEN
      RAISE EXCEPTION 'Coordinators may only create beneficiary activation invitations';
    END IF;
  ELSE
    RAISE EXCEPTION 'Insufficient permissions to create invitations';
  END IF;

  IF p_role = 'beneficiary' AND p_beneficiary_id IS NULL THEN
    RAISE EXCEPTION 'Beneficiary activation invitations require a verified beneficiary_id';
  END IF;

  IF p_role <> 'beneficiary' AND p_beneficiary_id IS NOT NULL THEN
    RAISE EXCEPTION 'Non-beneficiary invitations must not specify a beneficiary_id';
  END IF;

  IF EXISTS (SELECT 1 FROM public.profiles WHERE lower(email) = lower(trim(p_email))) THEN
    RAISE EXCEPTION 'A user account with this email already exists';
  END IF;

  -- Generate high-entropy human-typeable code: NRM-XXXX-XXXX-XXXX
  v_raw_token := 'NRM-' || upper(encode(extensions.gen_random_bytes(2), 'hex'))
    || '-' || upper(encode(extensions.gen_random_bytes(2), 'hex'))
    || '-' || upper(encode(extensions.gen_random_bytes(2), 'hex'));
  v_token_hash := encode(extensions.digest(v_raw_token, 'sha256'), 'hex');
  v_expires_at := now() + make_interval(hours => GREATEST(1, LEAST(COALESCE(p_expires_in_hours, 72), 720)));

  INSERT INTO public.user_invitations (
    email, role, invitation_token_hash, beneficiary_id, invited_by, expires_at
  )
  VALUES (
    lower(trim(p_email)), p_role, v_token_hash, p_beneficiary_id, v_caller_id, v_expires_at
  )
  RETURNING id INTO v_invite_id;

  PERFORM public.write_audit_log(
    v_caller_id,
    'INVITATION_CREATED',
    'user_invitation',
    v_invite_id::text,
    jsonb_build_object('target_role', p_role, 'expires_at', v_expires_at)
  );

  RETURN jsonb_build_object(
    'id', v_invite_id,
    'email', lower(trim(p_email)),
    'role', p_role,
    'invitation_code', v_raw_token,
    'expires_at', v_expires_at
  );
END;
$$;

GRANT EXECUTE ON FUNCTION public.create_user_invitation(TEXT, TEXT, INTEGER, UUID) TO authenticated;

-- D. Revoke a pending invitation
CREATE OR REPLACE FUNCTION public.revoke_user_invitation(p_invitation_id UUID)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_caller_id UUID := auth.uid();
  v_caller_role TEXT := public.current_user_role();
  v_inv public.user_invitations%ROWTYPE;
BEGIN
  IF v_caller_role IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;

  SELECT * INTO v_inv FROM public.user_invitations WHERE id = p_invitation_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Invitation not found';
  END IF;

  IF v_caller_role IS DISTINCT FROM 'super_admin' AND v_inv.invited_by IS DISTINCT FROM v_caller_id THEN
    RAISE EXCEPTION 'Insufficient permissions to revoke this invitation';
  END IF;

  UPDATE public.user_invitations
  SET revoked_at = now()
  WHERE id = p_invitation_id
    AND accepted_at IS NULL
    AND revoked_at IS NULL;

  PERFORM public.write_audit_log(
    v_caller_id,
    'INVITATION_REVOKED',
    'user_invitation',
    p_invitation_id::text,
    jsonb_build_object('role', v_inv.role)
  );
END;
$$;

GRANT EXECUTE ON FUNCTION public.revoke_user_invitation(UUID) TO authenticated;

-- E. Super Admin: Update another user's role
CREATE OR REPLACE FUNCTION public.admin_update_user_role(
  p_target_user_id UUID,
  p_new_role TEXT
)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_caller_id UUID := auth.uid();
  v_caller_role TEXT := public.current_user_role();
  v_old_role TEXT;
BEGIN
  IF v_caller_role IS DISTINCT FROM 'super_admin' THEN
    RAISE EXCEPTION 'Only super administrators can update user roles';
  END IF;

  IF p_target_user_id = v_caller_id THEN
    RAISE EXCEPTION 'Administrators cannot change their own role';
  END IF;

  IF p_new_role NOT IN (
    'super_admin', 'program_manager', 'coordinator',
    'beneficiary', 'data_analyst', 'executive'
  ) THEN
    RAISE EXCEPTION 'Invalid role specified';
  END IF;

  SELECT role INTO v_old_role FROM public.profiles WHERE id = p_target_user_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Target user profile not found';
  END IF;

  UPDATE public.profiles
  SET role = p_new_role
  WHERE id = p_target_user_id;

  PERFORM public.write_audit_log(
    v_caller_id,
    'USER_ROLE_UPDATED',
    'profile',
    p_target_user_id::text,
    jsonb_build_object('old_role', v_old_role, 'new_role', p_new_role)
  );
END;
$$;

GRANT EXECUTE ON FUNCTION public.admin_update_user_role(UUID, TEXT) TO authenticated;

-- F. Super Admin: Activate or deactivate a user account
CREATE OR REPLACE FUNCTION public.admin_toggle_user_status(
  p_target_user_id UUID,
  p_is_active BOOLEAN
)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_caller_id UUID := auth.uid();
  v_caller_role TEXT := public.current_user_role();
BEGIN
  IF v_caller_role IS DISTINCT FROM 'super_admin' THEN
    RAISE EXCEPTION 'Only super administrators can change account status';
  END IF;

  IF p_target_user_id = v_caller_id AND p_is_active = false THEN
    RAISE EXCEPTION 'Administrators cannot deactivate their own account';
  END IF;

  UPDATE public.profiles
  SET is_active = p_is_active
  WHERE id = p_target_user_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Target user profile not found';
  END IF;

  PERFORM public.write_audit_log(
    v_caller_id,
    CASE WHEN p_is_active THEN 'USER_ACTIVATED' ELSE 'USER_DEACTIVATED' END,
    'profile',
    p_target_user_id::text,
    jsonb_build_object('is_active', p_is_active)
  );
END;
$$;

GRANT EXECUTE ON FUNCTION public.admin_toggle_user_status(UUID, BOOLEAN) TO authenticated;

-- G. Super Admin: Update registration policy mode
CREATE OR REPLACE FUNCTION public.admin_update_registration_mode(
  p_mode TEXT,
  p_allow_beneficiary_activation BOOLEAN
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_caller_id UUID := auth.uid();
  v_caller_role TEXT := public.current_user_role();
  v_new_val JSONB;
BEGIN
  IF v_caller_role IS DISTINCT FROM 'super_admin' THEN
    RAISE EXCEPTION 'Only super administrators can update platform settings';
  END IF;

  IF p_mode NOT IN ('admin_only', 'invitation_only') THEN
    RAISE EXCEPTION 'Invalid registration mode. Allowed: admin_only, invitation_only';
  END IF;

  v_new_val := jsonb_build_object(
    'mode', p_mode,
    'allow_beneficiary_activation', COALESCE(p_allow_beneficiary_activation, true)
  );

  INSERT INTO public.platform_settings (key, value, updated_by)
  VALUES ('registration_config', v_new_val, v_caller_id)
  ON CONFLICT (key) DO UPDATE
    SET value = EXCLUDED.value,
        updated_by = EXCLUDED.updated_by,
        updated_at = now();

  PERFORM public.write_audit_log(
    v_caller_id,
    'PLATFORM_SETTINGS_UPDATED',
    'platform_settings',
    'registration_config',
    v_new_val
  );

  RETURN v_new_val;
END;
$$;

GRANT EXECUTE ON FUNCTION public.admin_update_registration_mode(TEXT, BOOLEAN) TO authenticated;

-- H. Authenticated safe event logger (e.g. login, logout, password update)
CREATE OR REPLACE FUNCTION public.log_auth_event(
  p_action TEXT,
  p_metadata JSONB DEFAULT '{}'::jsonb
)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_caller_id UUID := auth.uid();
BEGIN
  IF v_caller_id IS NULL THEN
    RETURN;
  END IF;

  IF p_action NOT IN ('USER_LOGIN', 'USER_LOGOUT', 'PASSWORD_UPDATED', 'PROFILE_UPDATED') THEN
    RAISE EXCEPTION 'Unsupported audit action';
  END IF;

  PERFORM public.write_audit_log(
    v_caller_id,
    p_action,
    'auth',
    v_caller_id::text,
    p_metadata
  );
END;
$$;

GRANT EXECUTE ON FUNCTION public.log_auth_event(TEXT, JSONB) TO authenticated;

-- I. One-time initial Super Admin bootstrap helper (SQL Editor ONLY)
--    Creates a one-time invitation code for the first super_admin if none exist.
--    Cannot be called by anon or authenticated API clients.
CREATE OR REPLACE FUNCTION public.bootstrap_super_admin_invitation(p_email TEXT)
RETURNS TEXT
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  v_raw_token TEXT;
  v_token_hash TEXT;
BEGIN
  IF EXISTS (SELECT 1 FROM public.profiles WHERE role = 'super_admin') THEN
    RAISE EXCEPTION 'Bootstrap refused: a super_admin already exists';
  END IF;

  v_raw_token := 'NRM-' || upper(encode(extensions.gen_random_bytes(2), 'hex'))
    || '-' || upper(encode(extensions.gen_random_bytes(2), 'hex'))
    || '-' || upper(encode(extensions.gen_random_bytes(2), 'hex'));
  v_token_hash := encode(extensions.digest(v_raw_token, 'sha256'), 'hex');

  INSERT INTO public.user_invitations (
    email, role, invitation_token_hash, beneficiary_id, invited_by, expires_at
  )
  VALUES (
    lower(trim(p_email)), 'super_admin', v_token_hash, NULL, NULL, now() + interval '24 hours'
  );

  RETURN v_raw_token;
END;
$$;

REVOKE ALL ON FUNCTION public.bootstrap_super_admin_invitation(TEXT) FROM PUBLIC, anon, authenticated;

-- ----------------------------------------------------------------------------
-- 11. Explicit Function Execute Permissions
--     PostgreSQL grants EXECUTE to PUBLIC by default on new functions.
--     Explicitly revoke PUBLIC/anon from privileged functions.
-- ----------------------------------------------------------------------------
REVOKE ALL ON FUNCTION public.write_audit_log(
  UUID, TEXT, TEXT, TEXT, JSONB
) FROM PUBLIC, anon, authenticated;

REVOKE ALL ON FUNCTION public.current_user_role()
FROM PUBLIC, anon;

GRANT EXECUTE ON FUNCTION public.current_user_role()
TO authenticated;

REVOKE ALL ON FUNCTION public.create_user_invitation(
  TEXT, TEXT, INTEGER, UUID
) FROM PUBLIC, anon;

REVOKE ALL ON FUNCTION public.revoke_user_invitation(UUID)
FROM PUBLIC, anon;

REVOKE ALL ON FUNCTION public.admin_update_user_role(UUID, TEXT)
FROM PUBLIC, anon;

REVOKE ALL ON FUNCTION public.admin_toggle_user_status(UUID, BOOLEAN)
FROM PUBLIC, anon;

REVOKE ALL ON FUNCTION public.admin_update_registration_mode(
  TEXT, BOOLEAN
) FROM PUBLIC, anon;

REVOKE ALL ON FUNCTION public.log_auth_event(TEXT, JSONB)
FROM PUBLIC, anon;

-- Allow authenticated staff/users to invoke authorized RPCs (internal role checks still apply)
GRANT EXECUTE ON FUNCTION public.create_user_invitation(
  TEXT, TEXT, INTEGER, UUID
) TO authenticated;

GRANT EXECUTE ON FUNCTION public.revoke_user_invitation(UUID)
TO authenticated;

GRANT EXECUTE ON FUNCTION public.admin_update_user_role(UUID, TEXT)
TO authenticated;

GRANT EXECUTE ON FUNCTION public.admin_toggle_user_status(UUID, BOOLEAN)
TO authenticated;

GRANT EXECUTE ON FUNCTION public.admin_update_registration_mode(
  TEXT, BOOLEAN
) TO authenticated;

GRANT EXECUTE ON FUNCTION public.log_auth_event(TEXT, JSONB)
TO authenticated;

