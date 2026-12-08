-- ============================================================================
-- NIRMAAN ONE - Deferred Foreign Key Follow-up Migration
-- Migration: 003_beneficiaries_fk_followup.sql
--
-- IMPORTANT: Run this migration ONLY AFTER the Beneficiary Management module
-- creates the public.beneficiaries(id) table.
-- ============================================================================

DO $$
BEGIN
  IF EXISTS (
    SELECT 1
    FROM information_schema.tables
    WHERE table_schema = 'public'
      AND table_name = 'beneficiaries'
  ) THEN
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
  ELSE
    RAISE NOTICE 'public.beneficiaries does not exist yet; skipping FK creation until beneficiary module migration runs.';
  END IF;
END;
$$;

