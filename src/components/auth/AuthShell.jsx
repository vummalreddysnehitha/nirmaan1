import { Link, useLocation } from 'react-router-dom';
import { BrandLogo } from '../common/BrandLogo';
import { DecorativeBackdrop } from '../common/DecorativeBackdrop';

export function AuthShell({ title, subtitle, children, footer }) {
  const { pathname } = useLocation();
  const isLogin = pathname === '/login';
  const isRegister = pathname === '/register';
  const isActivate = pathname === '/activate';

  return (
    <div className="flex min-h-screen flex-col bg-white text-slate-900">
      {/* Top Nirmaan Reference Navigation Bar */}
      <header className="sticky top-0 z-30 border-b border-slate-100 bg-white/95 backdrop-blur-xs">
        <div className="mx-auto flex h-16 max-w-7xl items-center justify-between gap-4 px-4 sm:px-6 lg:px-8">
          <Link to="/login" className="shrink-0">
            <BrandLogo />
          </Link>

          <nav aria-label="Primary portal navigation" className="flex items-center gap-3 sm:gap-6">
            <Link
              to="/login"
              className={`hidden text-sm font-medium transition-colors sm:inline-block ${
                isLogin ? 'font-semibold text-violet-700' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Sign In
            </Link>
            <Link
              to="/register"
              className={`hidden text-sm font-medium transition-colors sm:inline-block ${
                isRegister
                  ? 'font-semibold text-violet-700'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Register
            </Link>
            <Link
              to="/activate"
              className={`hidden text-sm font-medium transition-colors md:inline-block ${
                isActivate
                  ? 'font-semibold text-violet-700'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Activate
            </Link>

            <Link
              to={isLogin ? '/register' : '/login'}
              className="nirmaan-btn-primary inline-flex items-center px-4 py-2 text-xs sm:text-sm"
            >
              {isLogin ? 'Sign Up' : 'Sign In'}
            </Link>
          </nav>
        </div>
      </header>

      {/* Main Centered Topographic Canvas with Reference Floating Circles */}
      <main className="nirmaan-topo-bg relative flex flex-1 flex-col justify-center overflow-hidden px-4 py-10 sm:px-6 lg:py-14">
        <DecorativeBackdrop variant="auth" />

        <div className="nirmaan-animate-enter relative z-10 mx-auto w-full max-w-md">
          <div className="mb-5 flex justify-center">
            <span className="inline-flex items-center gap-2 rounded-full border border-slate-200/90 bg-white/95 px-3.5 py-1 text-xs font-medium text-slate-600 shadow-xs backdrop-blur-[2px]">
              <span className="h-2 w-2 rounded-full bg-emerald-400" aria-hidden="true" />
              Unified Beneficiary Lifecycle Platform
            </span>
          </div>

          <div className="mb-6 text-center">
            <h1 className="text-2xl font-extrabold tracking-tight text-slate-900 sm:text-3xl">
              {title}
            </h1>
            {subtitle && (
              <p className="mt-2 text-sm leading-relaxed text-slate-500">{subtitle}</p>
            )}
          </div>

          <div className="nirmaan-card nirmaan-card-accent p-6 sm:p-8">{children}</div>

          {footer && <div className="mt-6 text-center text-sm text-slate-600">{footer}</div>}
        </div>
      </main>

      {/* Full-Width Nirmaan Cyan-to-Violet Gradient Footer */}
      <footer className="nirmaan-gradient-bg text-white">
        <div className="mx-auto grid max-w-7xl gap-6 px-4 py-8 text-xs sm:grid-cols-2 sm:px-6 lg:px-8">
          <div>
            <p className="text-sm font-bold">Quick Links</p>
            <div className="mt-2.5 flex flex-wrap gap-x-5 gap-y-1.5 text-white/90">
              <Link to="/login" className="hover:text-white hover:underline">
                Sign In
              </Link>
              <Link to="/register" className="hover:text-white hover:underline">
                Staff Registration
              </Link>
              <Link to="/activate" className="hover:text-white hover:underline">
                Beneficiary Activation
              </Link>
              <Link to="/forgot-password" className="hover:text-white hover:underline">
                Password Recovery
              </Link>
            </div>
            <p className="mt-4 text-[11px] text-white/80">
              Nirmaan One Lifecycle Platform — One Identity. Every Opportunity.
            </p>
          </div>

          <div className="sm:text-right">
            <p className="text-sm font-bold">Security & Access Governance</p>
            <p className="mt-2 text-white/90">
              Protected by Supabase Auth, PostgreSQL Row Level Security, and role-governed RBAC.
            </p>
            <p className="mt-1 text-white/80">
              Official Social-Impact Lifecycle Portal • Nirmaan Organization
            </p>
          </div>
        </div>
      </footer>
    </div>
  );
}
