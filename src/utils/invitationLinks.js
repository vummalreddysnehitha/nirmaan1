import { ROLES } from './rolePermissions';

/**
 * Normalizes a user-entered or URL-supplied invitation/activation code
 * before client-side or server-side SHA-256 verification.
 */
export function normalizeInvitationCode(code) {
  return typeof code === 'string' ? code.trim().toUpperCase() : '';
}

/**
 * Builds the relative activation or registration path for an invitation.
 * Never reads or exposes stored SHA-256 hashes; uses only the plaintext code
 * returned synchronously when the invitation is created.
 */
export function buildInvitationPath({ email, role, invitationCode }) {
  const basePath = role === ROLES.BENEFICIARY ? '/activate' : '/register';
  const params = new URLSearchParams();

  const normalizedEmail = typeof email === 'string' ? email.trim().toLowerCase() : '';
  const normalizedCode = normalizeInvitationCode(invitationCode);

  if (normalizedEmail) {
    params.set('email', normalizedEmail);
  }
  if (normalizedCode) {
    params.set('code', normalizedCode);
  }

  const query = params.toString();
  return query ? `${basePath}?${query}` : basePath;
}

/**
 * Builds an absolute shareable invitation URL using the current origin
 * (or an explicit origin in tests/non-browser environments).
 */
export function buildInvitationUrl({ email, role, invitationCode, origin }) {
  const path = buildInvitationPath({ email, role, invitationCode });
  const resolvedOrigin =
    typeof origin === 'string'
      ? origin
      : typeof window !== 'undefined' && window.location?.origin
      ? window.location.origin
      : '';

  return `${resolvedOrigin.replace(/\/$/, '')}${path}`;
}

/**
 * Extracts and normalizes email and code from URL search parameters.
 */
export function extractInvitationParams(searchParams) {
  const params =
    searchParams instanceof URLSearchParams
      ? searchParams
      : new URLSearchParams(typeof searchParams === 'string' ? searchParams : '');

  return {
    email: params.get('email')?.trim() || '',
    code: normalizeInvitationCode(params.get('code') || ''),
  };
}
