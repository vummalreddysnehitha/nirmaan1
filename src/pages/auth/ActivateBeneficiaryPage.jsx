import { useEffect, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { CheckCircle2, Loader2, UserCheck } from 'lucide-react';
import { AuthShell } from '../../components/auth/AuthShell';
import { PasswordField } from '../../components/auth/PasswordField';
import { AlertBanner } from '../../components/common/AlertBanner';
import { useAuth } from '../../hooks/useAuth';
import { getRegistrationMode } from '../../services/authService';
import { getDashboardPathForRole } from '../../utils/rolePermissions';
import { extractInvitationParams, normalizeInvitationCode } from '../../utils/invitationLinks';
import { beneficiaryActivateSchema } from '../../utils/validationSchemas';

export function ActivateBeneficiaryPage() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const initialInviteParams = extractInvitationParams(searchParams);
  const { register: registerAccount, isAuthenticated, role, loading: authLoading } = useAuth();

  const [policyLoading, setPolicyLoading] = useState(true);
  const [activationAllowed, setActivationAllowed] = useState(true);
  const [submitError, setSubmitError] = useState(null);
  const [activatedSuccess, setActivatedSuccess] = useState(false);

  const {
    register,
    handleSubmit,
    setValue,
    formState: { errors, isSubmitting },
  } = useForm({
    resolver: zodResolver(beneficiaryActivateSchema),
    defaultValues: {
      fullName: '',
      email: initialInviteParams.email,
      phone: '',
      activationCode: initialInviteParams.code,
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
      setValue('activationCode', paramCode);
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
        setActivationAllowed(config?.allow_beneficiary_activation !== false);
      })
      .catch(() => {
        // Default to showing the form; RPC/trigger enforces policy server-side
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
        invitationCode: normalizeInvitationCode(values.activationCode),
        flow: 'beneficiary',
      });

      if (result.requiresEmailConfirmation) {
        setActivatedSuccess(true);
      } else {
        navigate('/student', { replace: true });
      }
    } catch (err) {
      setSubmitError(err.message || 'Unable to activate beneficiary account.');
    }
  };

  return (
    <AuthShell
      title="Beneficiary Account Activation"
      subtitle="Link your login to your verified Nirmaan One beneficiary record."
      footer={
        <div className="space-y-2">
          <p>
            Already activated?{' '}
            <Link to="/login" className="font-semibold text-indigo-700 hover:text-indigo-800">
              Sign in
            </Link>
          </p>
          <p>
            Staff member?{' '}
            <Link to="/register" className="font-semibold text-slate-700 hover:text-slate-900">
              Staff registration
            </Link>
          </p>
        </div>
      }
    >
      {policyLoading ? (
        <div className="flex items-center justify-center gap-2.5 py-10 text-sm text-slate-600">
          <Loader2 className="h-4 w-4 animate-spin text-teal-700" aria-hidden="true" />
          <span>Checking activation availability...</span>
        </div>
      ) : activatedSuccess ? (
        <div className="space-y-4">
          <AlertBanner variant="success" title="Activation Link Confirmed">
            Your login account has been linked to your verified beneficiary record. Please confirm
            your email address from your inbox, then sign in to open your Student / Beneficiary
            Dashboard.
          </AlertBanner>
          <Link
            to="/login"
            className="flex w-full items-center justify-center gap-2 rounded-lg bg-slate-900 px-4 py-2.5 text-sm font-semibold text-white hover:bg-slate-800"
          >
            <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
            Continue to Sign in
          </Link>
        </div>
      ) : !activationAllowed ? (
        <div className="space-y-5">
          <AlertBanner variant="warning" title="Activation Currently Paused">
            Self-service beneficiary account activation is temporarily disabled by your
            administrator. Please contact your center coordinator for assistance.
          </AlertBanner>
          <Link
            to="/login"
            className="flex w-full items-center justify-center rounded-lg bg-slate-900 px-4 py-2.5 text-sm font-semibold text-white hover:bg-slate-800"
          >
            Back to Sign in
          </Link>
        </div>
      ) : (
        <>
          <AlertBanner variant="info" className="mb-5">
            Beneficiary accounts can only be activated using an activation code issued by an
            authorized Nirmaan coordinator or administrator for an existing verified profile.
          </AlertBanner>

          {submitError && (
            <AlertBanner variant="error" title="Activation Failed" className="mb-5">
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
                placeholder="Your full name"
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
                Registered email address
              </label>
              <input
                id="email"
                type="email"
                autoComplete="email"
                placeholder="student@example.com"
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
                  htmlFor="activationCode"
                  className="block text-sm font-medium text-slate-700"
                >
                  Activation code
                </label>
                <input
                  id="activationCode"
                  type="text"
                  placeholder="NRM-XXXX-XXXX-XXXX"
                  className={`mt-1.5 block w-full rounded-lg border bg-white px-3.5 py-2.5 font-mono text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 ${
                    errors.activationCode
                      ? 'border-rose-300 focus:border-rose-500 focus:ring-rose-500/20'
                      : 'border-slate-300 focus:border-indigo-700 focus:ring-indigo-700/20'
                  }`}
                  {...register('activationCode')}
                />
                {errors.activationCode && (
                  <p className="mt-1.5 text-xs font-medium text-rose-600">
                    {errors.activationCode.message}
                  </p>
                )}
              </div>
            </div>

            <PasswordField
              id="password"
              label="Create password"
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
              className="mt-2 flex w-full items-center justify-center gap-2 rounded-lg bg-teal-700 px-4 py-2.5 text-sm font-semibold text-white shadow-sm transition-colors hover:bg-teal-800 focus:outline-none focus:ring-2 focus:ring-teal-600 focus:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-60"
            >
              {isSubmitting ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                  Activating account...
                </>
              ) : (
                <>
                  <UserCheck className="h-4 w-4" aria-hidden="true" />
                  Activate beneficiary account
                </>
              )}
            </button>
          </form>
        </>
      )}
    </AuthShell>
  );
}

