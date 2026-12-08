import { useEffect, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { Loader2, ShieldAlert, UserPlus, CheckCircle2 } from 'lucide-react';
import { AuthShell } from '../../components/auth/AuthShell';
import { PasswordField } from '../../components/auth/PasswordField';
import { AlertBanner } from '../../components/common/AlertBanner';
import { useAuth } from '../../hooks/useAuth';
import { getRegistrationMode } from '../../services/authService';
import { getDashboardPathForRole, ROLE_METADATA } from '../../utils/rolePermissions';
import { extractInvitationParams, normalizeInvitationCode } from '../../utils/invitationLinks';
import { staffRegisterSchema } from '../../utils/validationSchemas';

export function RegisterPage() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const initialInviteParams = extractInvitationParams(searchParams);
  const { register: registerAccount, isAuthenticated, role, loading: authLoading } = useAuth();

  const [policyLoading, setPolicyLoading] = useState(true);
  const [registrationMode, setRegistrationMode] = useState('invitation_only');
  const [policyError, setPolicyError] = useState(null);
  const [submitError, setSubmitError] = useState(null);
  const [registrationSuccess, setRegistrationSuccess] = useState(null);

  const {
    register,
    handleSubmit,
    setValue,
    formState: { errors, isSubmitting },
  } = useForm({
    resolver: zodResolver(staffRegisterSchema),
    defaultValues: {
      fullName: '',
      email: initialInviteParams.email,
      phone: '',
      invitationCode: initialInviteParams.code,
      password: '',
      confirmPassword: '',
    },
  });

  useEffect(() => {
    const { email: paramEmail, code: paramCode } = extractInvitationParams(searchParams);
    if (paramEmail) {
      setValue('email', paramEmail);
    }
    if (paramCode) {
      setValue('invitationCode', paramCode);
    }
  }, [searchParams, setValue]);

  useEffect(() => {
    if (!authLoading && isAuthenticated && role) {
      navigate(getDashboardPathForRole(role), { replace: true });
    }
  }, [authLoading, isAuthenticated, role, navigate]);

  useEffect(() => {
    let active = true;
    getRegistrationMode()
      .then((config) => {
        if (!active) return;
        setRegistrationMode(config?.mode || 'admin_only');
      })
      .catch(() => {
        if (!active) return;
        setPolicyError('Unable to confirm registration policy. Invitation code is required.');
      })
      .finally(() => {
        if (active) setPolicyLoading(false);
      });

    return () => {
      active = false;
    };
  }, []);

  const onSubmit = async (values) => {
    setSubmitError(null);
    try {
      const result = await registerAccount({
        fullName: values.fullName,
        email: values.email,
        phone: values.phone,
        password: values.password,
        invitationCode: normalizeInvitationCode(values.invitationCode),
        flow: 'staff',
      });

      const assignedLabel = ROLE_METADATA[result.assignedRole]?.label || result.assignedRole;

      if (result.requiresEmailConfirmation) {
        setRegistrationSuccess({
          roleLabel: assignedLabel,
          needsVerification: true,
        });
      } else {
        navigate(getDashboardPathForRole(result.assignedRole), { replace: true });
      }
    } catch (err) {
      setSubmitError(err.message || 'Could not complete staff registration.');
    }
  };

  return (
    <AuthShell
      title="Staff Registration"
      subtitle="Controlled onboarding for invited Nirmaan One personnel."
      footer={
        <div className="space-y-2">
          <p>
            Already have an account?{' '}
            <Link to="/login" className="font-semibold text-indigo-700 hover:text-indigo-800">
              Sign in
            </Link>
          </p>
          <p>
            Activating a beneficiary profile?{' '}
            <Link to="/activate" className="font-semibold text-teal-700 hover:text-teal-800">
              Go to Beneficiary Activation
            </Link>
          </p>
        </div>
      }
    >
      {policyLoading ? (
        <div className="flex items-center justify-center gap-2.5 py-10 text-sm text-slate-600">
          <Loader2 className="h-4 w-4 animate-spin text-indigo-700" aria-hidden="true" />
          <span>Checking organization registration policy...</span>
        </div>
      ) : registrationSuccess ? (
        <div className="space-y-4">
          <AlertBanner variant="success" title="Account Created">
            Your staff account has been provisioned with the{' '}
            <strong>{registrationSuccess.roleLabel}</strong> role. Please check your email inbox to
            confirm your address before signing in.
          </AlertBanner>
          <Link
            to="/login"
            className="flex w-full items-center justify-center gap-2 rounded-lg bg-slate-900 px-4 py-2.5 text-sm font-semibold text-white hover:bg-slate-800"
          >
            <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
            Return to Sign in
          </Link>
        </div>
      ) : registrationMode === 'admin_only' ? (
        <div className="space-y-5">
          <AlertBanner variant="warning" title="Administrator-Provisioned Accounts Only">
            Self-service staff registration is currently disabled. Staff accounts are provisioned
            directly by a Nirmaan One Super Administrator.
          </AlertBanner>
          <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 text-xs leading-relaxed text-slate-600">
            <div className="flex items-center gap-2 font-semibold text-slate-800">
              <ShieldAlert className="h-4 w-4 text-slate-700" aria-hidden="true" />
              Need platform access?
            </div>
            <p className="mt-1.5">
              Contact your Super Admin or Program Manager to receive credentials or switch
              onboarding to invitation-based registration.
            </p>
          </div>
          <Link
            to="/login"
            className="flex w-full items-center justify-center rounded-lg bg-slate-900 px-4 py-2.5 text-sm font-semibold text-white hover:bg-slate-800"
          >
            Go to Sign in
          </Link>
        </div>
      ) : (
        <>
          <AlertBanner variant="info" className="mb-5">
            Public registration is disabled. Enter the email and invitation code issued by your
            administrator. Roles are assigned strictly by your invitation.
          </AlertBanner>

          {policyError && (
            <AlertBanner variant="warning" className="mb-4">
              {policyError}
            </AlertBanner>
          )}

          {submitError && (
            <AlertBanner variant="error" title="Registration Error" className="mb-5">
              {submitError}
            </AlertBanner>
          )}

          <form onSubmit={handleSubmit(onSubmit)} noValidate className="space-y-4">
            <div>
              <label htmlFor="fullName" className="block text-sm font-medium text-slate-700">
                Full name
              </label>
              <input
                id="fullName"
                type="text"
                autoComplete="name"
                placeholder="Aarav Sharma"
                className={`mt-1.5 block w-full rounded-lg border bg-white px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 ${
                  errors.fullName
                    ? 'border-rose-300 focus:border-rose-500 focus:ring-rose-500/20'
                    : 'border-slate-300 focus:border-indigo-700 focus:ring-indigo-700/20'
                }`}
                {...register('fullName')}
              />
              {errors.fullName && (
                <p className="mt-1.5 text-xs font-medium text-rose-600">
                  {errors.fullName.message}
                </p>
              )}
            </div>

            <div>
              <label htmlFor="email" className="block text-sm font-medium text-slate-700">
                Work email
              </label>
              <input
                id="email"
                type="email"
                autoComplete="email"
                placeholder="name@nirmaan.org"
                className={`mt-1.5 block w-full rounded-lg border bg-white px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 ${
                  errors.email
                    ? 'border-rose-300 focus:border-rose-500 focus:ring-rose-500/20'
                    : 'border-slate-300 focus:border-indigo-700 focus:ring-indigo-700/20'
                }`}
                {...register('email')}
              />
              {errors.email && (
                <p className="mt-1.5 text-xs font-medium text-rose-600">{errors.email.message}</p>
              )}
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label htmlFor="phone" className="block text-sm font-medium text-slate-700">
                  Phone number <span className="text-slate-400">(optional)</span>
                </label>
                <input
                  id="phone"
                  type="tel"
                  autoComplete="tel"
                  placeholder="+91 98765 43210"
                  className={`mt-1.5 block w-full rounded-lg border bg-white px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 ${
                    errors.phone
                      ? 'border-rose-300 focus:border-rose-500 focus:ring-rose-500/20'
                      : 'border-slate-300 focus:border-indigo-700 focus:ring-indigo-700/20'
                  }`}
                  {...register('phone')}
                />
                {errors.phone && (
                  <p className="mt-1.5 text-xs font-medium text-rose-600">{errors.phone.message}</p>
                )}
              </div>

              <div>
                <label
                  htmlFor="invitationCode"
                  className="block text-sm font-medium text-slate-700"
                >
                  Invitation code
                </label>
                <input
                  id="invitationCode"
                  type="text"
                  placeholder="NRM-XXXX-XXXX-XXXX"
                  className={`mt-1.5 block w-full rounded-lg border bg-white px-3.5 py-2.5 font-mono text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 ${
                    errors.invitationCode
                      ? 'border-rose-300 focus:border-rose-500 focus:ring-rose-500/20'
                      : 'border-slate-300 focus:border-indigo-700 focus:ring-indigo-700/20'
                  }`}
                  {...register('invitationCode')}
                />
                {errors.invitationCode && (
                  <p className="mt-1.5 text-xs font-medium text-rose-600">
                    {errors.invitationCode.message}
                  </p>
                )}
              </div>
            </div>

            <PasswordField
              id="password"
              label="Password"
              autoComplete="new-password"
              hint="Minimum 8 characters with uppercase, lowercase, and a number."
              registration={register('password')}
              error={errors.password}
            />

            <PasswordField
              id="confirmPassword"
              label="Confirm password"
              autoComplete="new-password"
              registration={register('confirmPassword')}
              error={errors.confirmPassword}
            />

            <button
              type="submit"
              disabled={isSubmitting}
              className="mt-2 flex w-full items-center justify-center gap-2 rounded-lg bg-slate-900 px-4 py-2.5 text-sm font-semibold text-white shadow-sm transition-colors hover:bg-slate-800 focus:outline-none focus:ring-2 focus:ring-indigo-700 focus:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-60"
            >
              {isSubmitting ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                  Validating & creating account...
                </>
              ) : (
                <>
                  <UserPlus className="h-4 w-4" aria-hidden="true" />
                  Register staff account
                </>
              )}
            </button>
          </form>
        </>
      )}
    </AuthShell>
  );
}

