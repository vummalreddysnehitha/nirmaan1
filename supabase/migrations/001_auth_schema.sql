-- ============================================================================
-- NIRMAAN ONE - Authentication & RBAC Schema
-- Migration: 001_auth_schema.sql
-- Description: Core tables for profiles, hashed user invitations, beneficiary
--              account links, audit logs, and platform registration settings.
-- ============================================================================

-- Enable required extensions in Supabase's extensions schema
CREATE EXTENSION IF NOT EXISTS pgcrypto WITH SCHEMA extensions;

-- ----------------------------------------------------------------------------
-- 1. Helper Trigger Function: updated_at timestamp
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.set_updated_at()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$;

-- ----------------------------------------------------------------------------
-- 2. profiles
--    Stores application identity, role, and activation status linked 1:1
--    with auth.users.
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.profiles (
  id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  full_name TEXT NOT NULL CHECK (char_length(trim(full_name)) >= 2),
  email TEXT NOT NULL UNIQUE,
  phone TEXT NULL,
  role TEXT NOT NULL CHECK (
    role IN (
      'super_admin',
      'program_manager',
      'coordinator',
      'beneficiary',
      'data_analyst',
      'executive'
    )
  ),
  is_active BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_profiles_role ON public.profiles(role);
CREATE INDEX IF NOT EXISTS idx_profiles_email_lower ON public.profiles(lower(email));
CREATE INDEX IF NOT EXISTS idx_profiles_is_active ON public.profiles(is_active);

DROP TRIGGER IF EXISTS trg_profiles_updated_at ON public.profiles;
CREATE TRIGGER trg_profiles_updated_at
  BEFORE UPDATE ON public.profiles
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

-- ----------------------------------------------------------------------------
-- 3. user_invitations
--    Controlled staff invitation & beneficiary activation tokens.
--    Raw tokens are NEVER stored; only SHA-256 hex hashes are persisted.
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.user_invitations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  email TEXT NOT NULL,
  role TEXT NOT NULL CHECK (
    role IN (
      'super_admin',
      'program_manager',
      'coordinator',
      'beneficiary',
      'data_analyst',
      'executive'
    )
  ),
  invitation_token_hash TEXT NOT NULL UNIQUE,
  -- Populated only for beneficiary account activation invitations.
  -- Links to the verified record in the upcoming public.beneficiaries table.
  beneficiary_id UUID NULL,
  invited_by UUID NULL REFERENCES public.profiles(id) ON DELETE SET NULL,
  expires_at TIMESTAMPTZ NOT NULL,
  accepted_at TIMESTAMPTZ NULL,
  revoked_at TIMESTAMPTZ NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT chk_beneficiary_invite_has_id CHECK (
    (role = 'beneficiary' AND beneficiary_id IS NOT NULL)
    OR (role <> 'beneficiary' AND beneficiary_id IS NULL)
  )
);

CREATE INDEX IF NOT EXISTS idx_user_invitations_email_lower ON public.user_invitations(lower(email));
CREATE INDEX IF NOT EXISTS idx_user_invitations_token_hash ON public.user_invitations(invitation_token_hash);
CREATE INDEX IF NOT EXISTS idx_user_invitations_invited_by ON public.user_invitations(invited_by);
CREATE INDEX IF NOT EXISTS idx_user_invitations_expires_at ON public.user_invitations(expires_at);

-- ----------------------------------------------------------------------------
-- 4. beneficiary_accounts
--    Maps an authenticated beneficiary user (profiles.id) to their verified
--    beneficiary entity ID (future public.beneficiaries(id)).
--    NOTE: Foreign key to public.beneficiaries(id) is deferred to
--    003_beneficiaries_fk_followup.sql until the beneficiaries module is added.
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.beneficiary_accounts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL UNIQUE REFERENCES public.profiles(id) ON DELETE CASCADE,
  beneficiary_id UUID NOT NULL UNIQUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_beneficiary_accounts_user_id ON public.beneficiary_accounts(user_id);
CREATE INDEX IF NOT EXISTS idx_beneficiary_accounts_beneficiary_id ON public.beneficiary_accounts(beneficiary_id);

-- Enforce that only profiles with role = 'beneficiary' can be linked
CREATE OR REPLACE FUNCTION public.enforce_beneficiary_account_role()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_role TEXT;
BEGIN
  SELECT role INTO v_role FROM public.profiles WHERE id = NEW.user_id;
  IF v_role IS DISTINCT FROM 'beneficiary' THEN
    RAISE EXCEPTION 'Only users with the beneficiary role can be linked in beneficiary_accounts';
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_enforce_beneficiary_account_role ON public.beneficiary_accounts;
CREATE TRIGGER trg_enforce_beneficiary_account_role
  BEFORE INSERT OR UPDATE ON public.beneficiary_accounts
  FOR EACH ROW
  EXECUTE FUNCTION public.enforce_beneficiary_account_role();

-- ----------------------------------------------------------------------------
-- 5. audit_logs
--    Append-only security & administrative audit trail.
--    Never store passwords, auth tokens, or sensitive secrets in metadata.
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.audit_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NULL REFERENCES public.profiles(id) ON DELETE SET NULL,
  action TEXT NOT NULL,
  entity_type TEXT NOT NULL,
  entity_id TEXT NULL,
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_audit_logs_user_id ON public.audit_logs(user_id);
CREATE INDEX IF NOT EXISTS idx_audit_logs_action ON public.audit_logs(action);
CREATE INDEX IF NOT EXISTS idx_audit_logs_created_at ON public.audit_logs(created_at DESC);

-- ----------------------------------------------------------------------------
-- 6. platform_settings
--    Stores configurable authentication policies (e.g. registration_mode).
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.platform_settings (
  key TEXT PRIMARY KEY,
  value JSONB NOT NULL,
  updated_by UUID NULL REFERENCES public.profiles(id) ON DELETE SET NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

INSERT INTO public.platform_settings (key, value)
VALUES (
  'registration_config',
  '{"mode": "invitation_only", "allow_beneficiary_activation": true}'::jsonb
)
ON CONFLICT (key) DO NOTHING;

