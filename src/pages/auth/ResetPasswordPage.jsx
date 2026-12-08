import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { CheckCircle2, KeyRound, Loader2 } from 'lucide-react';
import { AuthShell } from '../../components/auth/AuthShell';
import { PasswordField } from '../../components/auth/PasswordField';
import { AlertBanner } from '../../components/common/AlertBanner';
import { useAuth } from '../../hooks/useAuth';
import { isSupabaseConfigured, supabase } from '../../lib/supabase';
import { resetPasswordSchema } from '../../utils/validationSchemas';

export function ResetPasswordPage() {
  const navigate = useNavigate();
  const { updatePassword } = useAuth();

  const [checkingSession, setCheckingSession] = useState(true);
  const [hasRecoverySession, setHasRecoverySession] = useState(false);
  const [submitError, setSubmitError] = useState(null);
  const [resetDone, setResetDone] = useState(false);

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm({
    resolver: zodResolver(resetPasswordSchema),
    defaultValues: { password: '', confirmPassword: '' },
  });

  useEffect(() => {
    if (!isSupabaseConfigured || !supabase) {
      setCheckingSession(false);
      return;
    }

    let active = true;

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((event, session) => {
      if (!active) return;
      if (event === 'PASSWORD_RECOVERY' || Boolean(session)) {
        setHasRecoverySession(true);
        setCheckingSession(false);
      }
    });

    supabase.auth.getSession().then(({ data: { session } }) => {
      if (!active) return;
      if (session) {
        setHasRecoverySession(true);
      }
      setCheckingSession(false);
    });

    return () => {
      active = false;
      subscription.unsubscribe();
    };
  }, []);

  const onSubmit = async (values) => {
    setSubmitError(null);
    try {
      await updatePassword(values.password);
      setResetDone(true);
    } catch (err) {
      setSubmitError(err.message || 'Unable to reset your password.');
    }
  };

  return (
    <AuthShell
      title="Set a new password"
      subtitle="Choose a strong password for your Nirmaan One account."
      footer={
        <Link to="/login" className="font-semibold text-indigo-700 hover:text-indigo-800">
          Return to Sign in
        </Link>
      }
    >
      {checkingSession ? (
        <div className="flex items-center justify-center gap-2.5 py-10 text-sm text-slate-600">
          <Loader2 className="h-4 w-4 animate-spin text-indigo-700" aria-hidden="true" />
          <span>Validating recovery session...</span>
        </div>
      ) : resetDone ? (
        <div className="space-y-4">
          <AlertBanner variant="success" title="Password Updated">
            Your password has been reset successfully. You can now continue to your dashboard or
            sign in with your new credentials.
          </AlertBanner>
          <button
            type="button"
            onClick={() => navigate('/', { replace: true })}
            className="flex w-full items-center justify-center gap-2 rounded-lg bg-slate-900 px-4 py-2.5 text-sm font-semibold text-white hover:bg-slate-800"
          >
            <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
            Continue to Dashboard
          </button>
        </div>
      ) : !hasRecoverySession ? (
        <div className="space-y-4">
          <AlertBanner variant="error" title="Recovery Session Unavailable">
            This password reset link is invalid or has expired. Request a fresh recovery email to
            continue.
          </AlertBanner>
          <Link
            to="/forgot-password"
            className="flex w-full items-center justify-center rounded-lg bg-slate-900 px-4 py-2.5 text-sm font-semibold text-white hover:bg-slate-800"
          >
            Request new recovery link
          </Link>
        </div>
      ) : (
        <>
          {submitError && (
            <AlertBanner variant="error" title="Password Reset Error" className="mb-5">
              {submitError}
            </AlertBanner>
          )}

          <form onSubmit={handleSubmit(onSubmit)} noValidate className="space-y-4">
            <PasswordField
              id="password"
              label="New password"
              autoComplete="new-password"
              hint="Minimum 8 characters with uppercase, lowercase, and a number."
              registration={register('password')}
              error={errors.password}
            />

            <PasswordField
              id="confirmPassword"
              label="Confirm new password"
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
                  Updating password...
                </>
              ) : (
                <>
                  <KeyRound className="h-4 w-4" aria-hidden="true" />
                  Update password
                </>
              )}
            </button>
          </form>
        </>
      )}
    </AuthShell>
  );
}

