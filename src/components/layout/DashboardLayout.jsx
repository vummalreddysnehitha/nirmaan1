import { useState, useRef, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import {
  Bell,
  ChevronDown,
  LogOut,
  Menu,
  User,
  X,
  CheckCircle2,
  Loader2,
} from 'lucide-react';
import { BrandLogo } from '../common/BrandLogo';
import { RoleBadge } from '../common/StatusBadge';
import { AlertBanner } from '../common/AlertBanner';
import { useAuth } from '../../hooks/useAuth';
import { updateOwnBasicProfile } from '../../services/profileService';
import { profileUpdateSchema } from '../../utils/validationSchemas';

export function DashboardLayout({
  dashboardTitle,
  dashboardSubtitle,
  navItems,
  activeSection,
  onSelectSection,
  children,
}) {
  const navigate = useNavigate();
  const { user, profile, role, logout, refreshProfile } = useAuth();

  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [profileMenuOpen, setProfileMenuOpen] = useState(false);
  const [notificationsOpen, setNotificationsOpen] = useState(false);
  const [profileModalOpen, setProfileModalOpen] = useState(false);
  const [profileSaveMsg, setProfileSaveMsg] = useState(null);
  const [profileSaveError, setProfileSaveError] = useState(null);

  const profileMenuRef = useRef(null);
  const notifRef = useRef(null);

  const {
    register,
    handleSubmit,
    reset,
    formState: { errors, isSubmitting },
  } = useForm({
    resolver: zodResolver(profileUpdateSchema),
    defaultValues: {
      fullName: profile?.full_name || '',
      phone: profile?.phone || '',
    },
  });

  useEffect(() => {
    if (profile) {
      reset({
        fullName: profile.full_name || '',
        phone: profile.phone || '',
      });
    }
  }, [profile, reset]);

  useEffect(() => {
    function handleOutsideClick(e) {
      if (profileMenuRef.current && !profileMenuRef.current.contains(e.target)) {
        setProfileMenuOpen(false);
      }
      if (notifRef.current && !notifRef.current.contains(e.target)) {
        setNotificationsOpen(false);
      }
    }
    document.addEventListener('mousedown', handleOutsideClick);
    return () => document.removeEventListener('mousedown', handleOutsideClick);
  }, []);

  const handleSignOut = async () => {
    await logout();
    navigate('/login', { replace: true });
  };

  const handleSaveProfile = async (values) => {
    setProfileSaveMsg(null);
    setProfileSaveError(null);
    try {
      await updateOwnBasicProfile(user.id, values);
      await refreshProfile();
      setProfileSaveMsg('Profile details updated.');
    } catch (err) {
      setProfileSaveError(err.message || 'Could not update profile.');
    }
  };

  const initials = (profile?.full_name || 'U')
    .split(' ')
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0].toUpperCase())
    .join('');

  const renderNav = (onAfterClick) => (
    <nav aria-label="Dashboard navigation" className="space-y-1.5 px-3 py-4">
      {navItems.map((item) => {
        const Icon = item.icon;
        const isActive = activeSection === item.id;
        return (
          <button
            key={item.id}
            type="button"
            onClick={() => {
              onSelectSection(item.id);
              onAfterClick?.();
            }}
            className={`flex w-full items-center justify-between rounded-xl px-3.5 py-2.5 text-left text-sm font-medium transition-all ${
              isActive
                ? 'nirmaan-gradient-bg text-white shadow-sm'
                : 'text-slate-600 hover:bg-slate-50 hover:text-slate-900'
            }`}
          >
            <span className="flex min-w-0 items-center gap-3">
              <Icon
                className={`h-4 w-4 shrink-0 ${isActive ? 'text-white' : 'text-slate-400'}`}
                aria-hidden="true"
              />
              <span className="truncate">{item.label}</span>
            </span>
            {item.badge && (
              <span
                className={`ml-2 shrink-0 rounded-md px-1.5 py-0.5 text-[10px] font-medium ${
                  isActive
                    ? 'bg-white/20 text-white'
                    : 'bg-slate-100 text-slate-600'
                }`}
              >
                {item.badge}
              </span>
            )}
          </button>
        );
      })}
    </nav>
  );

  return (
    <div className="flex min-h-screen bg-slate-50/70">
      {/* Desktop Sidebar — Clean Light Nirmaan Identity */}
      <aside className="hidden w-64 shrink-0 flex-col justify-between border-r border-slate-200/80 bg-white text-slate-900 lg:flex">
        <div>
          <div className="nirmaan-gradient-bg h-1 w-full" />
          <div className="border-b border-slate-100 px-5 py-4">
            <BrandLogo showTagline />
          </div>
          {renderNav()}
        </div>

        <div className="border-t border-slate-100 p-4">
          <div className="rounded-xl border border-indigo-100/80 bg-gradient-to-br from-sky-50/70 via-white to-violet-50/70 p-3.5 text-xs text-slate-600">
            <p className="font-semibold text-slate-900">Nirmaan One Portal</p>
            <p className="mt-1 text-[11px] leading-relaxed text-slate-500">
              Role-governed access & PostgreSQL Row Level Security active.
            </p>
          </div>
        </div>
      </aside>

      {/* Mobile Drawer Sidebar */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-40 flex lg:hidden">
          <div
            className="fixed inset-0 bg-slate-900/40 backdrop-blur-xs"
            onClick={() => setMobileMenuOpen(false)}
          />
          <aside className="relative z-50 flex w-72 max-w-[85vw] flex-col justify-between bg-white text-slate-900 shadow-2xl">
            <div>
              <div className="nirmaan-gradient-bg h-1 w-full" />
              <div className="flex items-center justify-between border-b border-slate-100 px-5 py-4">
                <BrandLogo />
                <button
                  type="button"
                  onClick={() => setMobileMenuOpen(false)}
                  aria-label="Close navigation menu"
                  className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
                >
                  <X className="h-5 w-5" />
                </button>
              </div>
              {renderNav(() => setMobileMenuOpen(false))}
            </div>
            <div className="border-t border-slate-100 p-4">
              <button
                type="button"
                onClick={handleSignOut}
                className="flex w-full items-center justify-center gap-2 rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm font-medium text-rose-700 hover:bg-rose-50"
              >
                <LogOut className="h-4 w-4" />
                Sign out
              </button>
            </div>
          </aside>
        </div>
      )}

      {/* Main Content Shell */}
      <div className="flex min-w-0 flex-1 flex-col">
        {/* Top Bar */}
        <header className="sticky top-0 z-30 border-b border-slate-200 bg-white/95 backdrop-blur-xs">
          <div className="flex h-16 items-center justify-between gap-4 px-4 sm:px-6 lg:px-8">
            <div className="flex min-w-0 items-center gap-3">
              <button
                type="button"
                onClick={() => setMobileMenuOpen(true)}
                aria-label="Open navigation menu"
                className="rounded-lg border border-slate-200 p-2 text-slate-600 hover:bg-slate-50 lg:hidden"
              >
                <Menu className="h-5 w-5" />
              </button>
              <div className="min-w-0">
                <div className="flex items-center gap-2.5">
                  <h1 className="truncate text-base font-bold tracking-tight text-slate-900 sm:text-lg">
                    {dashboardTitle}
                  </h1>
                  <span className="hidden sm:inline-flex">
                    <RoleBadge role={role} />
                  </span>
                </div>
                {dashboardSubtitle && (
                  <p className="hidden truncate text-xs text-slate-500 sm:block">
                    {dashboardSubtitle}
                  </p>
                )}
              </div>
            </div>

            <div className="flex items-center gap-2 sm:gap-3">
              {/* Notifications Placeholder */}
              <div className="relative" ref={notifRef}>
                <button
                  type="button"
                  onClick={() => setNotificationsOpen((prev) => !prev)}
                  aria-label="Notifications"
                  className="relative rounded-lg border border-slate-200 bg-white p-2 text-slate-600 transition-colors hover:bg-slate-50"
                >
                  <Bell className="h-4 w-4" />
                  <span className="absolute right-1.5 top-1.5 h-2 w-2 rounded-full bg-indigo-500" />
                </button>

                {notificationsOpen && (
                  <div className="absolute right-0 mt-2 w-72 rounded-xl border border-slate-200 bg-white p-4 shadow-lg">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-semibold text-slate-900">Notifications</span>
                      <span className="rounded bg-amber-50 px-1.5 py-0.5 text-[10px] font-medium text-amber-800">
                        Placeholder
                      </span>
                    </div>
                    <p className="mt-2 text-xs leading-relaxed text-slate-500">
                      Real-time referral, follow-up, and lifecycle milestone alerts will appear here
                      in upcoming modules.
                    </p>
                  </div>
                )}
              </div>

              {/* User Profile Menu */}
              <div className="relative" ref={profileMenuRef}>
                <button
                  type="button"
                  onClick={() => setProfileMenuOpen((prev) => !prev)}
                  className="flex items-center gap-2.5 rounded-xl border border-slate-200 bg-white py-1.5 pl-2 pr-3 text-left transition-colors hover:bg-slate-50"
                >
                  <span className="nirmaan-gradient-bg flex h-7 w-7 items-center justify-center rounded-lg text-xs font-bold text-white shadow-xs">
                    {initials}
                  </span>
                  <div className="hidden min-w-0 md:block">
                    <p className="max-w-[140px] truncate text-xs font-semibold text-slate-900">
                      {profile?.full_name}
                    </p>
                    <p className="max-w-[140px] truncate text-[11px] text-slate-500">
                      {profile?.email}
                    </p>
                  </div>
                  <ChevronDown className="h-4 w-4 text-slate-400" aria-hidden="true" />
                </button>

                {profileMenuOpen && (
                  <div className="absolute right-0 mt-2 w-64 rounded-xl border border-slate-200 bg-white p-2 shadow-lg">
                    <div className="border-b border-slate-100 px-3 py-2.5">
                      <p className="truncate text-sm font-semibold text-slate-900">
                        {profile?.full_name}
                      </p>
                      <p className="truncate text-xs text-slate-500">{profile?.email}</p>
                      <div className="mt-2">
                        <RoleBadge role={role} />
                      </div>
                    </div>

                    <div className="py-1">
                      <button
                        type="button"
                        onClick={() => {
                          setProfileMenuOpen(false);
                          setProfileSaveMsg(null);
                          setProfileSaveError(null);
                          setProfileModalOpen(true);
                        }}
                        className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-sm text-slate-700 hover:bg-slate-50"
                      >
                        <User className="h-4 w-4 text-slate-400" />
                        Profile settings
                      </button>
                      <button
                        type="button"
                        onClick={handleSignOut}
                        className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-sm font-medium text-rose-700 hover:bg-rose-50"
                      >
                        <LogOut className="h-4 w-4" />
                        Sign out
                      </button>
                    </div>
                  </div>
                )}
              </div>
            </div>
          </div>
        </header>

        {/* Main Workspace */}
        <main className="flex-1 px-4 py-6 sm:px-6 lg:px-8">
          <div key={activeSection} className="nirmaan-fade-in mx-auto max-w-7xl">
            {children}
          </div>
        </main>
      </div>

      {/* Self Profile Edit Modal (full_name & phone only; role is immutable) */}
      {profileModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-slate-900/50 p-4">
          <div className="max-h-[90vh] w-full max-w-md overflow-y-auto rounded-2xl border border-slate-200 bg-white p-6 shadow-xl">
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-semibold text-slate-900">My Profile</h2>
              <button
                type="button"
                onClick={() => setProfileModalOpen(false)}
                aria-label="Close modal"
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-600"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <p className="mt-1 text-xs text-slate-500">
              Update your contact details. Account roles and activation status are governed by
              administrators.
            </p>

            {profileSaveMsg && (
              <AlertBanner variant="success" className="mt-4">
                <span className="inline-flex items-center gap-1.5">
                  <CheckCircle2 className="h-4 w-4" />
                  {profileSaveMsg}
                </span>
              </AlertBanner>
            )}

            {profileSaveError && (
              <AlertBanner variant="error" className="mt-4">
                {profileSaveError}
              </AlertBanner>
            )}

            <form onSubmit={handleSubmit(handleSaveProfile)} className="mt-5 space-y-4">
              <div>
                <label className="block text-xs font-medium text-slate-600">Assigned Role</label>
                <div className="mt-1.5 flex items-center justify-between rounded-lg border border-slate-200 bg-slate-50 px-3 py-2">
                  <RoleBadge role={role} />
                  <span className="text-[11px] text-slate-500">Read-only</span>
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-600">Email</label>
                <input
                  type="email"
                  disabled
                  value={profile?.email || ''}
                  className="mt-1.5 block w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-slate-500"
                />
              </div>

              <div>
                <label htmlFor="modalFullName" className="block text-sm font-medium text-slate-700">
                  Full name
                </label>
                <input
                  id="modalFullName"
                  type="text"
                  className="mt-1.5 block w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-indigo-700 focus:outline-none focus:ring-2 focus:ring-indigo-700/20"
                  {...register('fullName')}
                />
                {errors.fullName && (
                  <p className="mt-1 text-xs text-rose-600">{errors.fullName.message}</p>
                )}
              </div>

              <div>
                <label htmlFor="modalPhone" className="block text-sm font-medium text-slate-700">
                  Phone number
                </label>
                <input
                  id="modalPhone"
                  type="tel"
                  className="mt-1.5 block w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-indigo-700 focus:outline-none focus:ring-2 focus:ring-indigo-700/20"
                  {...register('phone')}
                />
                {errors.phone && (
                  <p className="mt-1 text-xs text-rose-600">{errors.phone.message}</p>
                )}
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setProfileModalOpen(false)}
                  className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
                >
                  Close
                </button>
                <button
                  type="submit"
                  disabled={isSubmitting}
                  className="nirmaan-btn-primary inline-flex items-center gap-2 px-4 py-2 text-sm disabled:opacity-60"
                >
                  {isSubmitting && <Loader2 className="h-4 w-4 animate-spin" />}
                  Save changes
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

