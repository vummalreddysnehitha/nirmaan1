-- ============================================================================
-- NIRMAAN ONE - Phase 4: Scoped Program Manager Beneficiary Discovery
-- Migration: 007_program_manager_beneficiary_discovery.sql
--
-- Purpose:
--   Allows Super Admins and assigned Program Managers to discover verified,
--   active beneficiaries eligible for enrollment in a specific program without
--   relaxing public.beneficiaries SELECT RLS or exposing beneficiary PII.
--
-- Security guarantees:
--   - Requires authenticated caller (auth.uid() IS NOT NULL)
--   - Requires non-null, existing p_program_id
--   - Super Admin: any valid program; Program Manager: assigned programs only
--   - Exposes only 5 approved non-PII fields:
--     id, nirmaan_id, full_name, status, verification_status
--   - Filters strictly to active + verified beneficiaries not actively
--     enrolled ('enrolled', 'in_progress') in the target program
--   - Fixed search_path = public and fully qualified function/table references
--   - REVOKED from PUBLIC and anon; GRANTED ONLY to authenticated
--
-- Prerequisites: 001–006
-- ============================================================================

CREATE OR REPLACE FUNCTION public.list_enrollable_beneficiaries(
  p_program_id UUID,
  p_search TEXT DEFAULT NULL
)
RETURNS TABLE (
  id UUID,
  nirmaan_id TEXT,
  full_name TEXT,
  status TEXT,
  verification_status TEXT
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_caller_uid UUID := auth.uid();
  v_caller_role TEXT := public.current_user_role();
  v_search TEXT := NULLIF(trim(COALESCE(p_search, '')), '');
  v_escaped_search TEXT := NULL;
BEGIN
  IF v_caller_uid IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;

  IF p_program_id IS NULL THEN
    RAISE EXCEPTION 'Program ID is required';
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM public.programs pr
    WHERE pr.id = p_program_id
  ) THEN
    RAISE EXCEPTION 'Referenced program does not exist';
  END IF;

  IF v_caller_role = 'super_admin' THEN
    NULL;
  ELSIF v_caller_role = 'program_manager' THEN
    IF NOT public.is_program_manager_for_program(p_program_id) THEN
      RAISE EXCEPTION 'Only the assigned program manager can discover enrollable beneficiaries for this program';
    END IF;
  ELSE
    RAISE EXCEPTION 'Only super admins and program managers can discover enrollable beneficiaries';
  END IF;

  IF v_search IS NOT NULL THEN
    v_escaped_search := replace(replace(replace(v_search, '\', '\\'), '%', '\%'), '_', '\_');
  END IF;

  RETURN QUERY
  SELECT
    b.id,
    b.nirmaan_id,
    b.full_name,
    b.status,
    b.verification_status
  FROM public.beneficiaries b
  WHERE b.status = 'active'
    AND b.verification_status = 'verified'
    AND NOT EXISTS (
      SELECT 1
      FROM public.enrollments e
      WHERE e.program_id = p_program_id
        AND e.beneficiary_id = b.id
        AND e.status IN ('enrolled', 'in_progress')
    )
    AND (
      v_escaped_search IS NULL
      OR b.nirmaan_id ILIKE '%' || v_escaped_search || '%' ESCAPE '\'
      OR b.full_name ILIKE '%' || v_escaped_search || '%' ESCAPE '\'
    )
  ORDER BY b.full_name ASC, b.nirmaan_id ASC
  LIMIT 500;
END;
$$;

REVOKE ALL ON FUNCTION public.list_enrollable_beneficiaries(UUID, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.list_enrollable_beneficiaries(UUID, TEXT) TO authenticated;
