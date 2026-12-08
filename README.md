# NIRMAAN ONE — Authentication & Role-Based Dashboard Foundation

**Tagline:** *One Identity. Every Opportunity.*

Nirmaan One is a unified beneficiary lifecycle tracking platform connecting individuals across **School Adoption**, **Skill Development**, and **Impact Hiring**. This repository implements the production authentication, role-based access control (RBAC), database Row Level Security (RLS), and the three foundational dashboard experiences.

---

## Architecture & Role Mapping

Exactly **6 roles** map to **3 dashboard experiences**:

| Role | Dashboard Route | Access Scope |
|---|---|---|
| `super_admin` | `/admin` | Full user/role governance, all programs, audit logs, platform settings |
| `program_manager` | `/admin` | Assigned programs, enrollments/exits, referral review, coordinator/beneficiary invites |
| `coordinator` | `/admin` | Beneficiary onboarding, assessments, follow-ups, beneficiary activation invites |
| `beneficiary` | `/student` | Personal portal isolated to own linked beneficiary record only |
| `data_analyst` | `/analytics` | Program performance reports, lifecycle trends, transition & drop-off analysis |
| `executive` | `/analytics` | Organizational overview, overall impact KPIs, strategic reports |

---

## Prerequisites & Environment Configuration

1. Copy `.env.example` to `.env`:
   ```bash
   cp .env.example .env
   ```
2. Set your Supabase Project URL and Publishable Key (or legacy Anon Key):
   ```env
   VITE_SUPABASE_URL=https://your-project-ref.supabase.co
   VITE_SUPABASE_PUBLISHABLE_KEY=sb_publishable_your_key_here
   ```
   - Never expose your `service_role` or secret key in frontend `.env` files.
   - `.env` is excluded via `.gitignore`.

---

## Supabase Database Setup

Run the SQL migrations in your Supabase project's **SQL Editor** (or via Supabase CLI) in strict order:

1. [`supabase/migrations/001_auth_schema.sql`](supabase/migrations/001_auth_schema.sql)
   - Creates `profiles`, `user_invitations`, `beneficiary_accounts`, `audit_logs`, and `platform_settings`.
   - Configures SHA-256 hashing via `pgcrypto` so raw invitation codes are never persisted.
2. [`supabase/migrations/002_rls_and_functions.sql`](supabase/migrations/002_rls_and_functions.sql)
   - Enables Row Level Security on all tables with zero permissive `USING (true)` shortcuts.
   - Adds column-level and trigger protections preventing users from changing their own `role`, `is_active`, `email`, or `id`.
   - Installs `handle_new_user()` trigger on `auth.users` to block unrestricted public signups and enforce invitation/activation validation.
   - Installs `SECURITY DEFINER` RPCs for invitation issuance/revocation, role management, account activation/deactivation, registration policy configuration, and safe audit logging.
3. [`supabase/migrations/003_beneficiaries_fk_followup.sql`](supabase/migrations/003_beneficiaries_fk_followup.sql) *(Deferred)*
   - Run **only after** the future Beneficiary Management module creates `public.beneficiaries(id)`. Attaches the foreign key constraint from `beneficiary_accounts.beneficiary_id` to `public.beneficiaries(id)`.

---

## Supabase Dashboard Auth Configuration

In your Supabase Dashboard under **Authentication**:

1. **URL Configuration**:
   - **Site URL**: `http://localhost:5173` (or your production domain)
   - **Redirect URLs**: Add:
     - `http://localhost:5173/login`
     - `http://localhost:5173/reset-password`
2. **Email Provider**:
   - Keep email confirmation enabled in production.
   - Remember: Public unrestricted signup is blocked at the PostgreSQL trigger level (`handle_new_user`) unless a valid, unexpired invitation/activation code matches the email.
   - If you switch `platform_settings` to `admin_only`, you can also toggle off *Allow new users to sign up* in Supabase Auth settings if provisioning exclusively via Admin API.

---

## Bootstrapping the First Super Admin

Because public unrestricted signup is disabled by default, bootstrap the first `super_admin` safely using the SQL Editor **once**:

```sql
SELECT public.bootstrap_super_admin_invitation('admin@nirmaan.org');
```

1. Copy the one-time `NRM-XXXX-XXXX-XXXX` code returned by the SQL Editor.
2. Open `/register` in the app, enter your name, `admin@nirmaan.org`, that invitation code, and a strong password.
3. The database trigger automatically creates your `profiles` row with `role = 'super_admin'`.
4. Once one `super_admin` exists, `bootstrap_super_admin_invitation()` permanently refuses future calls.

---

## Running Locally

```bash
npm install
npm run dev
```

Run automated tests and production build verification:

```bash
npm test
npm run build
```

---

## Testing Checklist

### Verified via Local Automated Suite (`npm test`)
- [x] RBAC 6-role to 3-dashboard mapping (`super_admin`, `program_manager`, `coordinator` -> `/admin`; `beneficiary` -> `/student`; `data_analyst`, `executive` -> `/analytics`)
- [x] Differentiated permissions across `super_admin`, `program_manager`, and `coordinator`
- [x] Differentiated permissions across `data_analyst` and `executive`
- [x] Scoped invitation authority (`program_manager` -> `coordinator`/`beneficiary`; `coordinator` -> `beneficiary` only)
- [x] Zod form validation for login, staff registration, beneficiary activation, and invitation creation
- [x] `ProtectedRoute`, `RoleProtectedRoute`, `DashboardRedirect` (loading screen, unauthenticated redirect, inactive account block, unauthorized cross-dashboard redirect)

### End-to-End Verification Against Live Supabase (Run after applying SQL migrations)
- [ ] Staff login redirects to role-appropriate dashboard
- [ ] Beneficiary login redirects to `/student` and shows only own `beneficiary_accounts` record
- [ ] Staff registration at `/register` rejects missing/invalid/expired/mismatched-email invitation codes
- [ ] Switching policy to `admin_only` disables `/register` self-onboarding
- [ ] Beneficiary activation at `/activate` requires valid `beneficiary` invitation linked to an existing `beneficiary_id`
- [ ] Forgot password (`/forgot-password`) and Reset password (`/reset-password`) complete recovery flow
- [ ] Logout clears session and blocks back-navigation into protected routes
- [ ] Session persists cleanly across browser refresh without dashboard flickering
- [ ] Attempting to `UPDATE profiles SET role = 'super_admin'` as a non-admin client is rejected by RLS + column grants + trigger
- [ ] Deactivating a user (`is_active = false`) blocks login and API access immediately

