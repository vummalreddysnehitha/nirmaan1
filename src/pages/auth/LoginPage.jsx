import { useEffect, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { ArrowRight, Loader2, UserCheck, KeyRound } from 'lucide-react';
import { AuthShell } from '../../components/auth/AuthShell';
import { PasswordField } from '../../components/auth/PasswordField';
import { AlertBanner } from '../../components/common/AlertBanner';
import { useAuth } from '../../hooks/useAuth';
import { getDashboardPathForRole } from '../../utils/rolePermissions';
import { loginSchema } from '../../utils/validationSchemas';

export function LoginPage() {
  const navigate = useNavigate();
  const location = useLocation();
  const { login, isAuthenticated, role, loading: authLoading, authError, clearAuthError } = useAuth();
  const [submitError, setSubmitError] = useState(null);

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm({
    resolver: zodResolver(loginSchema),
    defaultValues: {
      email: '',
      password: '',
    },
  });

  useEffect(() => {
    if (!authLoading && isAuthenticated && role) {
      const target = getDashboardPathForRole(role);
      navigate(target, { replace: true });
    }
  }, [authLoading, isAuthenticated, role, navigate]);

  const onSubmit = async (values) => {
    setSubmitError(null);
    clearAuthError();
    try {
      const result = await login({
        email: values.email,
        password: values.password,
      });

      const fromPath = location.state?.from?.pathname;
      const roleHome = getDashboardPathForRole(result.role);
      // Only return to `fromPath` if it matches the user's authorized dashboard prefix
      const safeTarget =
        fromPath && fromPath.startsWith(roleHome) ? fromPath : roleHome;

      navigate(safeTarget, { replace: true });
    } catch (err) {
      setSubmitError(err.message || 'Sign in failed. Please check your credentials.');
    }
  };

  const displayedError = submitError || authError;

  return (
    <AuthShell
      title="Sign in to Nirmaan One"
      subtitle="Access your role-authorized dashboard using your registered email and password."
      footer={
        <div className="space-y-2">
          <p>
            Invited staff member?{' '}
            <Link to="/register" className="font-semibold text-indigo-700 hover:text-indigo-800">
              Complete staff registration
            </Link>
          </p>
          <p>
            Student or beneficiary?{' '}
            <Link
              to="/activate"
              className="inline-flex items-center gap-1 font-semibold text-teal-700 hover:text-teal-800"
            >
              <UserCheck className="h-3.5 w-3.5" aria-hidden="true" />
              Activate beneficiary account
            </Link>
          </p>
        </div>
      }
    >
      {displayedError && (
        <AlertBanner variant="error" title="Authentication Notice" className="mb-5">
          {displayedError}
        </AlertBanner>
      )}

      {location.state?.message && (
        <AlertBanner variant="success" className="mb-5">
          {location.state.message}
        </AlertBanner>
      )}

      <form onSubmit={handleSubmit(onSubmit)} noValidate className="space-y-4">
        <div>
          <label htmlFor="email" className="block text-sm font-medium text-slate-700">
            Email address
          </label>
          <input
            id="email"
            type="email"
            autoComplete="email"
            placeholder="name@nirmaan.org"
            aria-invalid={errors.email ? 'true' : 'false'}
            className={`mt-1.5 block w-full rounded-lg border bg-white px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 transition-colors focus:outline-none focus:ring-2 ${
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

        <PasswordField
          id="password"
          label="Password"
          autoComplete="current-password"
          registration={register('password')}
          error={errors.password}
        />

        <div className="flex items-center justify-between pt-1">
          <span className="text-xs text-slate-500">Persistent encrypted session</span>
          <Link
            to="/forgot-password"
            className="inline-flex items-center gap-1 text-xs font-medium text-indigo-700 hover:text-indigo-800"
          >
            <KeyRound className="h-3.5 w-3.5" aria-hidden="true" />
            Forgot password?
          </Link>
        </div>

        <button
          type="submit"
          disabled={isSubmitting}
          className="mt-2 flex w-full items-center justify-center gap-2 rounded-lg bg-slate-900 px-4 py-2.5 text-sm font-semibold text-white shadow-sm transition-colors hover:bg-slate-800 focus:outline-none focus:ring-2 focus:ring-indigo-700 focus:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-60"
        >
          {isSubmitting ? (
            <>
              <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
              Signing in...
            </>
          ) : (
            <>
              Sign in
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </>
          )}
        </button>
      </form>
    </AuthShell>
  );
}

