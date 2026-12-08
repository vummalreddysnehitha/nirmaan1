import { isSupabaseConfigured, supabase } from '../lib/supabase';
import { mapAuthError } from './authService';

function requireSupabase() {
  if (!isSupabaseConfigured || !supabase) {
    throw new Error('Database service is not configured.');
  }
  return supabase;
}

export async function fetchOwnProfile(userId) {
  const client = requireSupabase();
  const { data, error } = await client
    .from('profiles')
    .select('id, full_name, email, phone, role, is_active, created_at, updated_at')
    .eq('id', userId)
    .maybeSingle();

  if (error) {
    throw new Error(mapAuthError(error, 'Failed to load user profile.'));
  }

  return data;
}

export async function fetchOwnBeneficiaryLink(userId) {
  const client = requireSupabase();
  const { data, error } = await client
    .from('beneficiary_accounts')
    .select('id, user_id, beneficiary_id, created_at')
    .eq('user_id', userId)
    .maybeSingle();

  if (error) {
    throw new Error(mapAuthError(error, 'Failed to load beneficiary account linkage.'));
  }

  return data;
}

export async function updateOwnBasicProfile(userId, { fullName, phone }) {
  const client = requireSupabase();
  const { data, error } = await client
    .from('profiles')
    .update({
      full_name: fullName.trim(),
      phone: phone ? phone.trim() : null,
    })
    .eq('id', userId)
    .select('id, full_name, email, phone, role, is_active, created_at, updated_at')
    .single();

  if (error) {
    throw new Error(mapAuthError(error, 'Unable to update profile details.'));
  }

  return data;
}

export async function listAllProfiles() {
  const client = requireSupabase();
  const { data, error } = await client
    .from('profiles')
    .select('id, full_name, email, phone, role, is_active, created_at, updated_at')
    .order('created_at', { ascending: false });

  if (error) {
    throw new Error(mapAuthError(error, 'Unable to load staff and user directory.'));
  }

  return data || [];
}

export async function adminUpdateUserRole(targetUserId, newRole) {
  const client = requireSupabase();
  const { error } = await client.rpc('admin_update_user_role', {
    p_target_user_id: targetUserId,
    p_new_role: newRole,
  });

  if (error) {
    throw new Error(mapAuthError(error, 'Unable to update user role.'));
  }
}

export async function adminToggleUserStatus(targetUserId, isActive) {
  const client = requireSupabase();
  const { error } = await client.rpc('admin_toggle_user_status', {
    p_target_user_id: targetUserId,
    p_is_active: isActive,
  });

  if (error) {
    throw new Error(mapAuthError(error, 'Unable to update user account status.'));
  }
}

export async function listInvitations() {
  const client = requireSupabase();
  const { data, error } = await client
    .from('user_invitations')
    .select('id, email, role, beneficiary_id, invited_by, expires_at, accepted_at, revoked_at, created_at')
    .order('created_at', { ascending: false });

  if (error) {
    throw new Error(mapAuthError(error, 'Unable to load invitations.'));
  }

  return data || [];
}

export async function createInvitation({ email, role, expiresInHours = 72, beneficiaryId = null }) {
  const client = requireSupabase();
  const { data, error } = await client.rpc('create_user_invitation', {
    p_email: email.trim().toLowerCase(),
    p_role: role,
    p_expires_in_hours: expiresInHours,
    p_beneficiary_id: role === 'beneficiary' ? beneficiaryId : null,
  });

  if (error) {
    throw new Error(mapAuthError(error, 'Unable to create invitation.'));
  }

  return data;
}

export async function revokeInvitation(invitationId) {
  const client = requireSupabase();
  const { error } = await client.rpc('revoke_user_invitation', {
    p_invitation_id: invitationId,
  });

  if (error) {
    throw new Error(mapAuthError(error, 'Unable to revoke invitation.'));
  }
}

export async function listAuditLogs(limit = 25) {
  const client = requireSupabase();
  const { data, error } = await client
    .from('audit_logs')
    .select('id, user_id, action, entity_type, entity_id, metadata, created_at')
    .order('created_at', { ascending: false })
    .limit(limit);

  if (error) {
    throw new Error(mapAuthError(error, 'Unable to load audit logs.'));
  }

  return data || [];
}

export async function fetchPlatformSettings() {
  const client = requireSupabase();
  const { data, error } = await client
    .from('platform_settings')
    .select('key, value, updated_at')
    .eq('key', 'registration_config')
    .maybeSingle();

  if (error) {
    throw new Error(mapAuthError(error, 'Unable to load platform settings.'));
  }

  return data?.value || { mode: 'invitation_only', allow_beneficiary_activation: true };
}

export async function updatePlatformRegistrationMode({ mode, allowBeneficiaryActivation }) {
  const client = requireSupabase();
  const { data, error } = await client.rpc('admin_update_registration_mode', {
    p_mode: mode,
    p_allow_beneficiary_activation: allowBeneficiaryActivation,
  });

  if (error) {
    throw new Error(mapAuthError(error, 'Unable to update registration policy.'));
  }

  return data;
}

