import { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  BookOpen,
  CalendarClock,
  CheckCircle2,
  GitPullRequest,
  RefreshCw,
  UserCheck,
  Users,
} from 'lucide-react';
import { AlertBanner } from '../../components/common/AlertBanner';
import { RoleBadge } from '../../components/common/StatusBadge';
import { fetchAdminOverviewMetrics } from '../../services/analyticsService';
import { ROLE_METADATA } from '../../utils/rolePermissions';

export function OverviewSection({ profile, role, onNavigateSection }) {
  const [metrics, setMetrics] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  const loadMetrics = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await fetchAdminOverviewMetrics();
      setMetrics(data);
    } catch (err) {
      setError(err.message || 'Unable to load overview statistics.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadMetrics();
  }, [loadMetrics]);

  const cards = [
    {
      label: 'Total Beneficiaries',
      value: metrics?.totalBeneficiaries ?? 0,
      icon: Users,
      tone: 'bg-slate-100 text-slate-800',
      section: 'beneficiaries',
    },
    {
      label: 'Active Beneficiaries',
      value: metrics?.activeBeneficiaries ?? 0,
      icon: UserCheck,
      tone: 'bg-emerald-50 text-emerald-700',
      section: 'beneficiaries',
    },
    {
      label: 'Total Programs',
      value: metrics?.totalPrograms ?? 0,
      icon: BookOpen,
      tone: 'bg-indigo-50 text-indigo-700',
      section: 'programs',
    },
    {
      label: 'Active Enrollments',
      value: metrics?.activeEnrollments ?? 0,
      icon: CheckCircle2,
      tone: 'bg-sky-50 text-sky-700',
      section: 'enrollments',
    },
    {
      label: 'Pending Referrals',
      value: metrics?.pendingReferrals ?? 0,
      icon: GitPullRequest,
      tone: 'bg-amber-50 text-amber-700',
      section: 'referrals',
    },
    {
      label: 'Approved Referrals',
      value: metrics?.approvedReferrals ?? 0,
      icon: CheckCircle2,
      tone: 'bg-teal-50 text-teal-700',
      section: 'referrals',
    },
    {
      label: 'Follow-ups Due / Overdue',
      value: metrics?.followUpsDue ?? 0,
      icon: CalendarClock,
      tone: 'bg-indigo-50 text-indigo-700',
      section: 'followups',
    },
    {
      label: 'High-Risk Beneficiaries',
      value: metrics?.highRiskBeneficiaries ?? 0,
      icon: AlertTriangle,
      tone: 'bg-rose-50 text-rose-700',
      section: 'beneficiaries',
    },
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-4 rounded-2xl border border-slate-200 bg-white p-6 shadow-xs sm:flex-row sm:items-center">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wider text-indigo-700">
            Live Operational Overview
          </p>
          <h2 className="mt-1 text-xl font-semibold text-slate-900">
            Welcome, {profile?.full_name}
          </h2>
          <p className="mt-1 text-sm text-slate-600">{ROLE_METADATA[role]?.description}</p>
        </div>
        <div className="flex items-center gap-3">
          <RoleBadge role={role} />
          <button
            type="button"
            onClick={loadMetrics}
            disabled={loading}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
            Refresh
          </button>
        </div>
      </div>

      {error && (
        <AlertBanner variant="error" title="Overview Query Error">
          {error}
        </AlertBanner>
      )}

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {cards.map((card) => {
          const Icon = card.icon;
          return (
            <button
              key={card.label}
              type="button"
              onClick={() => onNavigateSection(card.section)}
              className="rounded-2xl border border-slate-200 bg-white p-5 text-left shadow-xs transition-colors hover:border-indigo-200 hover:bg-slate-50/40"
            >
              <div className="flex items-center justify-between">
                <span className={`flex h-9 w-9 items-center justify-center rounded-xl ${card.tone}`}>
                  <Icon className="h-4 w-4" aria-hidden="true" />
                </span>
                <span className="text-[11px] font-medium text-slate-400">Open →</span>
              </div>
              <p className="mt-4 text-xs font-medium text-slate-500">{card.label}</p>
              {loading ? (
                <div className="mt-2 h-7 w-16 animate-pulse rounded bg-slate-100" />
              ) : (
                <p className="mt-1 text-2xl font-bold text-slate-900">{card.value}</p>
              )}
            </button>
          );
        })}
      </div>
    </div>
  );
}
