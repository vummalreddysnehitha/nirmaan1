import { GraduationCap, Briefcase, Wrench, LockKeyhole } from 'lucide-react';
import { BrandLogo } from '../common/BrandLogo';

const PILLARS = [
  {
    icon: GraduationCap,
    title: 'School Adoption',
    desc: 'Foundational academic continuity and early intervention tracking.',
  },
  {
    icon: Wrench,
    title: 'Skill Development',
    desc: 'Vocational readiness, certifications, and competency milestones.',
  },
  {
    icon: Briefcase,
    title: 'Impact Hiring',
    desc: 'Sustainable livelihood placement and post-placement follow-ups.',
  },
];

export function AuthShell({ title, subtitle, children, footer }) {
  return (
    <div className="grid min-h-screen lg:grid-cols-12">
      {/* Left Enterprise Brand Panel */}
      <aside className="hidden flex-col justify-between bg-slate-900 p-10 text-white lg:col-span-5 lg:flex xl:p-14">
        <div>
          <BrandLogo variant="light" showTagline />
          <div className="mt-12 max-w-md">
            <span className="inline-flex items-center gap-1.5 rounded-full border border-teal-400/25 bg-teal-500/10 px-3 py-1 text-xs font-medium text-teal-300">
              <LockKeyhole className="h-3.5 w-3.5" aria-hidden="true" />
              Unified Beneficiary Lifecycle Platform
            </span>
            <h1 className="mt-5 text-3xl font-semibold tracking-tight text-white">
              One Identity. Every Opportunity.
            </h1>
            <p className="mt-3 text-sm leading-relaxed text-slate-300">
              Secure, role-governed access connecting coordinators, program managers, analysts,
              executives, and beneficiaries across every social-impact milestone.
            </p>
          </div>

          <div className="mt-10 space-y-4">
            {PILLARS.map((pillar) => {
              const Icon = pillar.icon;
              return (
                <div
                  key={pillar.title}
                  className="flex items-start gap-3.5 rounded-xl border border-slate-800 bg-slate-800/40 p-4"
                >
                  <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-indigo-600/20 text-teal-300">
                    <Icon className="h-4 w-4" aria-hidden="true" />
                  </div>
                  <div>
                    <h2 className="text-sm font-semibold text-white">{pillar.title}</h2>
                    <p className="mt-0.5 text-xs leading-relaxed text-slate-400">{pillar.desc}</p>
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        <div className="border-t border-slate-800 pt-6 text-xs text-slate-400">
          Protected by Supabase Auth, PostgreSQL Row Level Security, and role-scoped access
          controls.
        </div>
      </aside>

      {/* Right Authentication Form Panel */}
      <main className="flex flex-col justify-center bg-slate-50 px-4 py-10 sm:px-6 lg:col-span-7 lg:px-12">
        <div className="mx-auto w-full max-w-md">
          <div className="mb-8 flex justify-center lg:hidden">
            <BrandLogo showTagline />
          </div>

          <div className="rounded-2xl border border-slate-200/90 bg-white p-7 shadow-sm sm:p-9">
            <div className="mb-6">
              <h2 className="text-xl font-semibold tracking-tight text-slate-900">{title}</h2>
              {subtitle && <p className="mt-1.5 text-sm text-slate-500">{subtitle}</p>}
            </div>

            {children}
          </div>

          {footer && <div className="mt-6 text-center text-sm text-slate-600">{footer}</div>}
        </div>
      </main>
    </div>
  );
}

