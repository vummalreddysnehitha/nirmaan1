import { isSupabaseConfigured, supabase } from '../lib/supabase';
import { normalizeInvitationCode } from '../utils/invitationLinks';

function requireSupabase() {
  if (!isSupabaseConfigured || !supabase) {
    throw new Error(
      'Authentication service is not configured. Please check environment variables.'
    );
  }
  return supabase;
}

function formatMappedAuthError(friendlyMessage, originalMessage, isDev) {
  if (
    isDev &&
    originalMessage &&
    !friendlyMessage.toLowerCase().includes(originalMessage.toLowerCase())
  ) {
    return `${friendlyMessage} (Details: ${originalMessage})`;
  }
  return friendlyMessage;
}

/**
 * Translates raw Supabase / PostgreSQL / network errors into safe, user-friendly messages.
 * Preserves original error details during development without leaking them in production builds.
 */
export function mapAuthError(
  error,
  fallback = 'An unexpected error occurred. Please try again.',
  options = {}
) {
  if (!error) return fallback;

  const originalMessage = (
    error.message ||
    error.error_description ||
    (typeof error === 'string' ? error : '')
  ).trim();
  const raw = (originalMessage || String(error)).toLowerCase();
  const isDev = options.isDev ?? Boolean(import.meta.env?.DEV);

  let mapped = fallback;

  if (raw.includes('failed to fetch') || raw.includes('network') || raw.includes('fetch')) {
    mapped =
      'Unable to reach the authentication server. Check your internet connection and try again.';
  } else if (raw.includes('invalid login credentials') || raw.includes('invalid_credentials')) {
    mapped = 'Invalid email address or password. Please verify your credentials and try again.';
  } else if (raw.includes('email not confirmed')) {
    mapped =
      'Please verify your email address from the confirmation link sent to your inbox before signing in.';
  } else if (
    raw.includes('user already registered') ||
    raw.includes('already exists') ||
    raw.includes('duplicate')
  ) {
    mapped =
      'An account with this email address already exists. Try signing in or resetting your password.';
  } else if (
    raw.includes('unable to validate email') ||
    raw.includes('invalid email') ||
    raw.includes('valid email address is required')
  ) {
    mapped = 'Please enter a valid email address.';
  } else if (raw.includes('signups not allowed') || raw.includes('signup_disabled')) {
    mapped =
      'Public signups are disabled in Supabase Auth settings. Enable email signup alongside invitation validation.';
  } else if (
    raw.includes('password') &&
    (raw.includes('weak') || raw.includes('least') || raw.includes('should be'))
  ) {
    mapped =
      'Password does not meet security requirements. Use at least 8 characters with uppercase, lowercase, and numbers.';
  } else if (raw.includes('same password') || raw.includes('different from the old password')) {
    mapped = 'Your new password must be different from your previous password.';
  } else if (raw.includes('only super admins and program managers')) {
    mapped = 'Only Super Admins and Program Managers are permitted to create invitations.';
  } else if (raw.includes('program managers can only invite')) {
    mapped =
      'Program Managers can only issue invitations for Field Coordinator or Beneficiary roles.';
  } else if (
    raw.includes('beneficiary record must be verified') ||
    raw.includes('verified before account activation')
  ) {
    mapped = 'The beneficiary profile must be verified before issuing an activation invitation.';
  } else if (
    raw.includes('referenced beneficiary record does not exist') ||
    raw.includes('beneficiary_id') ||
    raw.includes('missing a linked beneficiary record')
  ) {
    mapped = 'Beneficiary invitations must reference an existing, valid beneficiary record.';
  } else if (raw.includes('expired') && raw.includes('invitation')) {
    mapped =
      'This invitation or activation code has expired. Please request a new one from your administrator.';
  } else if (raw.includes('revoked')) {
    mapped = 'This invitation code has been revoked by an administrator.';
  } else if (raw.includes('already been used') || raw.includes('already used')) {
    mapped = 'This invitation or activation code has already been redeemed.';
  } else if (
    raw.includes('invitation role is not valid') ||
    raw.includes('beneficiary activation page') ||
    raw.includes('staff registration page')
  ) {
    mapped =
      'This invitation code belongs to a different onboarding flow. Please use the matching Staff Registration or Beneficiary Activation link.';
  } else if (
    raw.includes('invalid, expired') ||
    raw.includes('invalid invitation') ||
    raw.includes('not a valid beneficiary') ||
    raw.includes('valid invitation code is required') ||
    raw.includes('no matching invitation')
  ) {
    mapped = 'The invitation or activation code is invalid for this email address.';
  } else if (raw.includes('full name is required')) {
    mapped = 'Full name is required to complete account registration.';
  } else if (raw.includes('currently disabled')) {
    mapped = 'Self-service registration or activation is currently disabled by administrator policy.';
  } else if (raw.includes('database error saving new user')) {
    mapped =
      'Account registration failed during server-side invitation validation. Verify your email, full name, and invitation code match your invitation.';
  } else if (
    raw.includes('rate limit') ||
    raw.includes('too many requests') ||
    raw.includes('over_email_send_rate_limit')
  ) {
    mapped = 'Too many attempts detected. Please wait a few minutes before trying again.';
  } else if (raw.includes('session') && (raw.includes('expired') || raw.includes('missing'))) {
    mapped =
      'Your session has expired or is invalid. Please request a fresh recovery link or sign in again.';
  } else if (raw.includes('deactivated') || raw.includes('inactive')) {
    mapped = 'Your account is currently inactive. Please contact your Nirmaan One administrator.';
  } else if (raw.includes('profile') && raw.includes('not found')) {
    mapped = 'Your user profile is missing or incomplete. Please contact support.';
  }

  return formatMappedAuthError(mapped, originalMessage, isDev);
}

export async function logAuthEvent(action, metadata = {}) {
  try {
    const client = requireSupabase();
    await client.rpc('log_auth_event', {
      p_action: action,
      p_metadata: metadata,
    });
  } catch {
    // Audit logging must not block user authentication flows
  }
}

export async function getRegistrationMode() {
  const client = requireSupabase();
  const { data, error } = await client.rpc('get_registration_mode');
  if (error) {
    throw new Error(mapAuthError(error, 'Could not load registration policy.'));
  }
  return data || { mode: 'admin_only', allow_beneficiary_activation: true };
}

export async function verifyInvitationCode({ email, code, flow = 'staff' }) {
  const client = requireSupabase();
  const normalizedCode = normalizeInvitationCode(code);
  const { data, error } = await client.rpc('verify_invitation_code', {
    p_email: email.trim().toLowerCase(),
    p_code: normalizedCode,
    p_flow: flow,
  });

  if (error) {
    throw new Error(mapAuthError(error, 'Unable to verify invitation code.'));
  }

  return data;
}

export async function signInWithPassword({ email, password }) {
  const client = requireSupabase();
  const { data, error } = await client.auth.signInWithPassword({
    email: email.trim().toLowerCase(),
    password,
  });

  if (error) {
    throw new Error(mapAuthError(error, 'Sign in failed. Please check your credentials.'));
  }

  return data;
}

export async function registerWithInvitation({
  fullName,
  email,
  phone,
  password,
  invitationCode,
  flow = 'staff',
}) {
  const client = requireSupabase();
  const normalizedEmail = email.trim().toLowerCase();
  const normalizedCode = normalizeInvitationCode(invitationCode);

  // Pre-verify code via public-safe RPC for clear UX before auth signup
  const verification = await verifyInvitationCode({
    email: normalizedEmail,
    code: normalizedCode,
    flow,
  });

  if (!verification?.valid) {
    throw new Error(verification?.reason || 'Invalid or expired invitation code.');
  }

  const { data, error } = await client.auth.signUp({
    email: normalizedEmail,
    password,
    options: {
      emailRedirectTo: `${window.location.origin}/login`,
      data: {
        full_name: fullName.trim(),
        phone: phone ? phone.trim() : null,
        invitation_code: normalizedCode,
        registration_flow: flow,
      },
    },
  });

  if (error) {
    throw new Error(mapAuthError(error, 'Registration failed. Please verify your details and try again.'));
  }

  return {
    ...data,
    assignedRole: verification.role,
    requiresEmailConfirmation: !data.session,
  };
}

export async function sendPasswordResetEmail(email) {
  const client = requireSupabase();
  const { error } = await client.auth.resetPasswordForEmail(email.trim().toLowerCase(), {
    redirectTo: `${window.location.origin}/reset-password`,
  });

  if (error) {
    throw new Error(mapAuthError(error, 'Unable to send password recovery email.'));
  }
}

export async function updateUserPassword(newPassword) {
  const client = requireSupabase();
  const { data, error } = await client.auth.updateUser({
    password: newPassword,
  });

  if (error) {
    throw new Error(mapAuthError(error, 'Unable to update password. Your recovery link may have expired.'));
  }

  await logAuthEvent('PASSWORD_UPDATED');
  return data;
}

export async function signOutUser() {
  const client = requireSupabase();
  await logAuthEvent('USER_LOGOUT');
  const { error } = await client.auth.signOut();
  if (error) {
    throw new Error(mapAuthError(error, 'Unable to sign out cleanly.'));
  }
}

