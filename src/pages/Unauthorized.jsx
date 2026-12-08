import { Link, useNavigate } from 'react-router-dom';
import { ShieldX, ArrowLeft, LogOut } from 'lucide-react';
import { BrandLogo } from '../components/common/BrandLogo';
import { DecorativeBackdrop } from '../components/common/DecorativeBackdrop';
import { RoleBadge } from '../components/common/StatusBadge';
import { useAuth } from '../hooks/useAuth';
import { getDashboardPathForRole } from '../utils/rolePermissions';

export function UnauthorizedPage() {
  const navigate = useNavigate();
  const { role, profile, logout } = useAuth();
  const homePath = getDashboardPathForRole(role);

  const handleLogout = async () => {
    await logout();
    navigate('/login', { replace: true });
  };

  return (
    <div className="nirmaan-topo-bg relative flex min-h-screen flex-col items-center justify-center overflow-hidden px-4 py-12">
      <DecorativeBackdrop variant="auth" />
      <div className="nirmaan-card nirmaan-animate-enter relative z-10 w-full max-w-md p-8 text-center">
        <div className="mb-6 flex justify-center">
          <BrandLogo />
        </div>

        <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-rose-50 text-rose-600">
          <ShieldX className="h-6 w-6" aria-hidden="true" />
        </div>

        <h1 className="mt-4 text-xl font-semibold text-slate-900">Access Restricted</h1>
        <p className="mt-2 text-sm leading-relaxed text-slate-600">
          Your current role does not have permission to open this dashboard area.
        </p>

        {profile && (
          <div className="mt-5 flex flex-col items-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 p-3.5 text-xs text-slate-600">
            <span className="font-medium text-slate-800">{profile.full_name}</span>
            <RoleBadge role={role} />
          </div>
        )}

        <div className="mt-6 flex flex-col gap-2.5 sm:flex-row">
          {homePath !== '/unauthorized' && (
            <Link
              to={homePath}
              className="nirmaan-btn-primary flex flex-1 items-center justify-center gap-2 px-4 py-2.5 text-sm"
            >
              <ArrowLeft className="h-4 w-4" aria-hidden="true" />
              My Dashboard
            </Link>
          )}
          <button
            type="button"
            onClick={handleLogout}
            className="flex flex-1 items-center justify-center gap-2 rounded-lg border border-slate-300 bg-white px-4 py-2.5 text-sm font-medium text-slate-700 hover:bg-slate-50"
          >
            <LogOut className="h-4 w-4" aria-hidden="true" />
            Sign out
          </button>
        </div>
      </div>
    </div>
  );
}

