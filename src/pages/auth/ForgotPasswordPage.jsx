import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { ArrowLeft, Loader2, Mail } from 'lucide-react';
import { AuthShell } from '../../components/auth/AuthShell';
import { AlertBanner } from '../../components/common/AlertBanner';
import { useAuth } from '../../hooks/useAuth';
import { forgotPasswordSchema } from '../../utils/validationSchemas';

export function ForgotPasswordPage() {
  const { resetPassword } = useAuth();
  const [submitError, setSubmitError] = useState(null);
  const [emailSent, setEmailSent] = useState(false);
  const [submittedEmail, setSubmittedEmail] = useState('');

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm({
    resolver: zodResolver(forgotPasswordSchema),
    defaultValues: { email: '' },
  });

  const onSubmit = async (values) => {
    setSubmitError(null);
    try {
      await resetPassword(values.email);
      setSubmittedEmail(values.email.trim().toLowerCase());
      setEmailSent(true);
    } catch (err) {
      setSubmitError(err.message || 'Unable to process password recovery request.');
    }
  };

  return (
    <AuthShell
      title="Reset your password"
      subtitle="Enter your registered email address and we will send a secure recovery link."
      footer={
        <Link
          to="/login"
          className="inline-flex items-center gap-1.5 font-semibold text-indigo-700 hover:text-indigo-800"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          Back to Sign in
        </Link>
      }
    >
      {emailSent ? (
        <div className="space-y-4">
          <AlertBanner variant="success" title="Recovery Email Sent">
            If an account exists for <strong>{submittedEmail}</strong>, a password recovery link has
            been dispatched. Open the link in your email to set a new password.
          </AlertBanner>
          <button
            type="button"
            onClick={() => setEmailSent(false)}
            className="w-full rounded-lg border border-slate-300 bg-white px-4 py-2.5 text-sm font-medium text-slate-700 hover:bg-slate-50"
          >
            Try another email address
          </button>
        </div>
      ) : (
        <>
          {submitError && (
            <AlertBanner variant="error" title="Recovery Error" className="mb-5">
              {submitError}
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

            <button
              type="submit"
              disabled={isSubmitting}
              className="flex w-full items-center justify-center gap-2 rounded-lg bg-slate-900 px-4 py-2.5 text-sm font-semibold text-white shadow-sm transition-colors hover:bg-slate-800 focus:outline-none focus:ring-2 focus:ring-indigo-700 focus:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-60"
            >
              {isSubmitting ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                  Sending recovery link...
                </>
              ) : (
                <>
                  <Mail className="h-4 w-4" aria-hidden="true" />
                  Send recovery link
                </>
              )}
            </button>
          </form>
        </>
      )}
    </AuthShell>
  );
}

