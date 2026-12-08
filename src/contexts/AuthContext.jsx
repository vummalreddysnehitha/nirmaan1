import { createContext, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { isSupabaseConfigured, supabase } from '../lib/supabase';
import {
  logAuthEvent,
  registerWithInvitation,
  sendPasswordResetEmail,
  signInWithPassword,
  signOutUser,
  updateUserPassword,
} from '../services/authService';
import { fetchOwnBeneficiaryLink, fetchOwnProfile } from '../services/profileService';
import { ROLES } from '../utils/rolePermissions';

export const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [profile, setProfile] = useState(null);
  const [beneficiaryLink, setBeneficiaryLink] = useState(null);
  const [loading, setLoading] = useState(true);
  const [authError, setAuthError] = useState(null);

  const mountedRef = useRef(true);
  const activeFetchUserIdRef = useRef(null);

  const clearAuthState = useCallback(() => {
    if (!mountedRef.current) return;
    setUser(null);
    setProfile(null);
    setBeneficiaryLink(null);
  }, []);

  const clearAuthError = useCallback(() => {
    setAuthError(null);
  }, []);

  const loadUserIdentity = useCallback(
    async (sessionUser) => {
      if (!sessionUser) {
        clearAuthState();
        return null;
      }

      // Deduplicate parallel fetches for the same user during rapid auth events
      if (activeFetchUserIdRef.current === sessionUser.id) {
        return null;
      }
      activeFetchUserIdRef.current = sessionUser.id;

      try {
        const fetchedProfile = await fetchOwnProfile(sessionUser.id);

        if (!fetchedProfile) {
          await supabase?.auth.signOut().catch(() => {});
          clearAuthState();
          if (mountedRef.current) {
            setAuthError(
              'Your user profile was not found. Please contact a Nirmaan One administrator.'
            );
          }
          return null;
        }

        if (!fetchedProfile.is_active) {
          await supabase?.auth.signOut().catch(() => {});
          clearAuthState();
          if (mountedRef.current) {
            setAuthError(
              'Your account has been deactivated. Please contact your administrator to restore access.'
            );
          }
          return null;
        }

        let fetchedLink = null;
        if (fetchedProfile.role === ROLES.BENEFICIARY) {
          fetchedLink = await fetchOwnBeneficiaryLink(sessionUser.id).catch(() => null);
        }

        if (mountedRef.current) {
          setUser(sessionUser);
          setProfile(fetchedProfile);
          setBeneficiaryLink(fetchedLink);
          setAuthError(null);
        }

        return fetchedProfile;
      } catch (err) {
        if (mountedRef.current) {
          setAuthError(err.message || 'Unable to verify your account session.');
          clearAuthState();
        }
        return null;
      } finally {
        activeFetchUserIdRef.current = null;
      }
    },
    [clearAuthState]
  );

  useEffect(() => {
    mountedRef.current = true;

    if (!isSupabaseConfigured || !supabase) {
      setAuthError('Supabase configuration is missing. Check .env settings.');
      setLoading(false);
      return () => {
        mountedRef.current = false;
      };
    }

    let initialized = false;

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange(async (event, session) => {
      if (!mountedRef.current) return;

      if (event === 'SIGNED_OUT') {
        clearAuthState();
        setLoading(false);
        return;
      }

      if (event === 'TOKEN_REFRESHED' && !session) {
        clearAuthState();
        setAuthError('Your session has expired. Please sign in again.');
        setLoading(false);
        return;
      }

      if (
        event === 'INITIAL_SESSION' ||
        event === 'SIGNED_IN' ||
        event === 'USER_UPDATED' ||
        event === 'TOKEN_REFRESHED'
      ) {
        if (session?.user) {
          await loadUserIdentity(session.user);
        } else {
          clearAuthState();
        }
        if (mountedRef.current) {
          initialized = true;
          setLoading(false);
        }
      }
    });

    // Fallback session check in case INITIAL_SESSION event is delayed
    supabase.auth
      .getSession()
      .then(async ({ data: { session }, error }) => {
        if (!mountedRef.current || initialized) return;
        if (error) {
          setAuthError('Your session expired. Please sign in again.');
          clearAuthState();
        } else if (session?.user) {
          await loadUserIdentity(session.user);
        } else {
          clearAuthState();
        }
        if (mountedRef.current) {
          setLoading(false);
        }
      })
      .catch(() => {
        if (mountedRef.current) {
          clearAuthState();
          setLoading(false);
        }
      });

    return () => {
      mountedRef.current = false;
      subscription.unsubscribe();
    };
  }, [clearAuthState, loadUserIdentity]);

  const login = useCallback(
    async ({ email, password }) => {
      setAuthError(null);
      const data = await signInWithPassword({ email, password });
      const signedUser = data?.user;
      if (!signedUser) {
        throw new Error('Authentication succeeded without a valid user session.');
      }

      // Directly load and verify profile status before redirecting
      const fetchedProfile = await fetchOwnProfile(signedUser.id);
      if (!fetchedProfile) {
        await supabase.auth.signOut().catch(() => {});
        clearAuthState();
        throw new Error(
          'No profile record exists for this account. Please contact your administrator.'
        );
      }

      if (!fetchedProfile.is_active) {
        await supabase.auth.signOut().catch(() => {});
        clearAuthState();
        throw new Error(
          'Your account has been deactivated. Contact a Super Admin to reactivate access.'
        );
      }

      let fetchedLink = null;
      if (fetchedProfile.role === ROLES.BENEFICIARY) {
        fetchedLink = await fetchOwnBeneficiaryLink(signedUser.id).catch(() => null);
      }

      if (mountedRef.current) {
        setUser(signedUser);
        setProfile(fetchedProfile);
        setBeneficiaryLink(fetchedLink);
      }

      await logAuthEvent('USER_LOGIN', { role: fetchedProfile.role });

      return { user: signedUser, profile: fetchedProfile, role: fetchedProfile.role };
    },
    [clearAuthState]
  );

  const register = useCallback(async (payload) => {
    setAuthError(null);
    return registerWithInvitation(payload);
  }, []);

  const logout = useCallback(
    async (reasonMessage = null) => {
      try {
        if (isSupabaseConfigured && supabase) {
          await signOutUser();
        }
      } finally {
        clearAuthState();
        if (reasonMessage && mountedRef.current) {
          setAuthError(reasonMessage);
        }
      }
    },
    [clearAuthState]
  );

  const resetPassword = useCallback(async (email) => {
    setAuthError(null);
    return sendPasswordResetEmail(email);
  }, []);

  const updatePassword = useCallback(async (newPassword) => {
    setAuthError(null);
    return updateUserPassword(newPassword);
  }, []);

  const refreshProfile = useCallback(async () => {
    if (!user) return null;
    const fetched = await fetchOwnProfile(user.id);
    if (!fetched || !fetched.is_active) {
      await logout('Your session or account status is no longer active.');
      return null;
    }
    if (mountedRef.current) {
      setProfile(fetched);
    }
    return fetched;
  }, [user, logout]);

  const role = profile?.role || null;
  const isAuthenticated = Boolean(user && profile && profile.is_active);

  const value = useMemo(
    () => ({
      user,
      profile,
      role,
      beneficiaryLink,
      loading,
      isAuthenticated,
      authError,
      clearAuthError,
      login,
      register,
      logout,
      resetPassword,
      updatePassword,
      refreshProfile,
    }),
    [
      user,
      profile,
      role,
      beneficiaryLink,
      loading,
      isAuthenticated,
      authError,
      clearAuthError,
      login,
      register,
      logout,
      resetPassword,
      updatePassword,
      refreshProfile,
    ]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

