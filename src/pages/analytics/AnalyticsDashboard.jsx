import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  BarChart3,
  ClipboardCheck,
  Download,
  GitMerge,
  Globe2,
  Layers,
  Lock,
  PieChart as PieChartIcon,
  RefreshCw,
} from 'lucide-react';
import { DashboardLayout } from '../../components/layout/DashboardLayout';
import { AlertBanner } from '../../components/common/AlertBanner';
import { DecorativeBackdrop } from '../../components/common/DecorativeBackdrop';
import { EmptyState } from '../../components/common/EmptyState';
import { ProgramCategoryBadge, formatEnumLabel } from '../../components/common/LifecycleBadges';
import { TableSkeleton } from '../../components/common/TableSkeleton';
import { useAuth } from '../../hooks/useAuth';
import { fetchAnalyticsBundle } from '../../services/analyticsService';
import { PERMISSIONS, ROLE_METADATA, ROLES, hasPermission } from '../../utils/rolePermissions';

const RISK_COLORS = ['#0d9488', '#d97706', '#e11d48'];

function downloadAggregatedCsv(filename, rows) {
  if (!rows || rows.length === 0) return;
  const headers = Object.keys(rows[0]);
  const lines = [
    headers.join(','),
    ...rows.map((r) =>
      headers
        .map((h) => {
          const val = r[h] === null || r[h] === undefined ? '' : String(r[h]);
          return `"${val.replace(/"/g, '""')}"`;
        })
        .join(',')
    ),
  ];
  const blob = new Blob([lines.join('\n')], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.click();
  URL.revokeObjectURL(url);
}

export function AnalyticsDashboard() {
  const { profile, role } = useAuth();
  const [activeSection, setActiveSection] = useState('overview');
  const [categoryFilter, setCategoryFilter] = useState('');

  const [bundle, setBundle] = useState({
    beneficiarySummary: null,
    programParticipation: [],
    referralTransitions: [],
    assessmentOutcomes: [],
  });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  const isAnalyst = role === ROLES.DATA_ANALYST;
  const isExecutive = role === ROLES.EXECUTIVE;
  const canExport = hasPermission(role, PERMISSIONS.EXPORT_AGGREGATED_REPORTS);

  const loadAnalytics = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await fetchAnalyticsBundle();
      setBundle(data);
    } catch (err) {
      setError(err.message || 'Unable to load analytics views.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadAnalytics();
  }, [loadAnalytics]);

  const navItems = useMemo(() => {
    const items = [
      {
        id: 'overview',
        label: isExecutive ? 'Organizational Overview' : 'Analytical Overview',
        icon: Globe2,
      },
      { id: 'programs', label: 'Program Participation', icon: BarChart3 },
      { id: 'transitions', label: 'Lifecycle Transitions', icon: Layers },
      { id: 'assessments', label: 'Assessment Outcomes', icon: ClipboardCheck },
    ];
    return items;
  }, [isExecutive]);

  const filteredPrograms = useMemo(() => {
    if (!categoryFilter) return bundle.programParticipation;
    return bundle.programParticipation.filter((p) => p.category === categoryFilter);
  }, [bundle.programParticipation, categoryFilter]);

  const filteredTransitions = useMemo(() => {
    if (!categoryFilter) return bundle.referralTransitions;
    return bundle.referralTransitions.filter(
      (t) => t.target_category === categoryFilter || t.source_category === categoryFilter
    );
  }, [bundle.referralTransitions, categoryFilter]);

  const filteredAssessments = useMemo(() => {
    if (!categoryFilter) return bundle.assessmentOutcomes;
    return bundle.assessmentOutcomes.filter((a) => a.category === categoryFilter);
  }, [bundle.assessmentOutcomes, categoryFilter]);

  const summary = bundle.beneficiarySummary;

  const totalEnrollments = useMemo(
    () => filteredPrograms.reduce((acc, p) => acc + Number(p.total_enrollments || 0), 0),
    [filteredPrograms]
  );

  const avgCompletionRate = useMemo(() => {
    if (filteredPrograms.length === 0) return 0;
    const sum = filteredPrograms.reduce((acc, p) => acc + Number(p.completion_rate_pct || 0), 0);
    return (sum / filteredPrograms.length).toFixed(1);
  }, [filteredPrograms]);

  const riskPieData = useMemo(() => {
    if (!summary) return [];
    return [
      { name: 'Low Risk', value: Number(summary.low_risk_count || 0) },
      { name: 'Medium Risk', value: Number(summary.medium_risk_count || 0) },
      { name: 'High Risk', value: Number(summary.high_risk_count || 0) },
    ].filter((d) => d.value > 0);
  }, [summary]);

  return (
    <DashboardLayout
      dashboardTitle="Impact & Lifecycle Analytics"
      dashboardSubtitle={`${ROLE_METADATA[role]?.label || role} — Privacy-minimized database views`}
      navItems={navItems}
      activeSection={activeSection}
      onSelectSection={setActiveSection}
    >
      {error && (
        <AlertBanner variant="error" title="Analytics Query Error" className="mb-5">
          {error}
        </AlertBanner>
      )}

      {/* Top Controls Bar */}
      <div className="nirmaan-card nirmaan-topo-soft nirmaan-card-accent relative mb-6 overflow-hidden p-4 sm:p-5">
        <div className="nirmaan-gradient-bg absolute inset-x-0 top-0 z-10 h-1" />
        <DecorativeBackdrop variant="banner" />
        <div className="relative z-10 flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
          <div>
            <p className="nirmaan-gradient-text text-xs font-bold uppercase tracking-wider">
              {isExecutive ? 'Executive Strategic Lens' : 'Data Analyst Lens'}
            </p>
            <p className="mt-0.5 text-base font-bold text-slate-900">
              Welcome, {profile?.full_name}
            </p>
          </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <select
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value)}
            aria-label="Filter analytics by program category"
            className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700"
          >
            <option value="">All Program Pillars</option>
            <option value="school_adoption">School Adoption</option>
            <option value="skill_development">Skill Development</option>
            <option value="impact_hiring">Impact Hiring</option>
            <option value="other">Other</option>
          </select>

          <button
            type="button"
            onClick={loadAnalytics}
            disabled={loading}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white/95 px-3 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
            Refresh
          </button>

          {canExport ? (
            <button
              type="button"
              disabled={filteredPrograms.length === 0}
              onClick={() =>
                downloadAggregatedCsv('nirmaan-program-participation.csv', filteredPrograms)
              }
              className="nirmaan-btn-primary inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs disabled:opacity-50"
            >
              <Download className="h-3.5 w-3.5" />
              Export Aggregated CSV
            </button>
          ) : (
            <span className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white/90 px-2.5 py-1.5 text-[11px] font-medium text-slate-600">
              <Lock className="h-3 w-3" />
              Aggregated Read-Only
            </span>
          )}
          </div>
        </div>
      </div>

      {loading ? (
        <TableSkeleton rows={6} cols={4} />
      ) : (
        <div className="nirmaan-fade-in space-y-6">
          {/* KPI Summary Strip */}
          {activeSection === 'overview' && (
            <>
              <div className="nirmaan-stagger grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
                {[
                  {
                    label: 'Total Beneficiaries',
                    value: summary?.total_beneficiaries ?? 0,
                    sub: `${summary?.verified_beneficiaries ?? 0} verified identities`,
                  },
                  {
                    label: 'Active / Graduated',
                    value: `${summary?.active_beneficiaries ?? 0} / ${
                      summary?.graduated_beneficiaries ?? 0
                    }`,
                    sub: `${summary?.high_risk_count ?? 0} flagged high-risk`,
                  },
                  {
                    label: 'Total Enrollments (Filtered)',
                    value: totalEnrollments,
                    sub: `Across ${filteredPrograms.length} program(s)`,
                  },
                  {
                    label: 'Avg Completion Rate',
                    value: `${avgCompletionRate}%`,
                    sub: 'Completed vs exited/dropped outcomes',
                  },
                ].map((kpi) => (
                  <div
                    key={kpi.label}
                    className="nirmaan-card nirmaan-card-interactive p-5"
                  >
                    <p className="text-xs font-medium text-slate-500">{kpi.label}</p>
                    <p className="mt-2 text-2xl font-bold text-slate-900">{kpi.value}</p>
                    <p className="mt-1 text-xs text-slate-500">{kpi.sub}</p>
                  </div>
                ))}
              </div>

              {/* Charts Row */}
              <div className="grid gap-6 lg:grid-cols-3">
                {/* Program Participation Chart */}
                <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs lg:col-span-2">
                  <div className="mb-4 flex items-center gap-2">
                    <BarChart3 className="h-4 w-4 text-indigo-700" />
                    <h3 className="text-sm font-semibold text-slate-900">
                      Program-Wise Enrollment & Outcomes
                    </h3>
                  </div>
                  {filteredPrograms.length === 0 ? (
                    <EmptyState
                      title="No Program Data"
                      description="No enrollments or programs exist yet for this filter."
                    />
                  ) : (
                    <div className="h-72 w-full">
                      <ResponsiveContainer width="100%" height="100%">
                        <BarChart data={filteredPrograms}>
                          <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                          <XAxis dataKey="program_code" tick={{ fontSize: 11 }} />
                          <YAxis allowDecimals={false} tick={{ fontSize: 11 }} />
                          <Tooltip />
                          <Legend wrapperStyle={{ fontSize: '12px' }} />
                          <Bar
                            dataKey="active_enrollments"
                            name="Active"
                            fill="#38bdf8"
                            radius={[4, 4, 0, 0]}
                          />
                          <Bar
                            dataKey="completed_enrollments"
                            name="Completed"
                            fill="#7c3aed"
                            radius={[4, 4, 0, 0]}
                          />
                          <Bar
                            dataKey="dropped_out_enrollments"
                            name="Dropped Out"
                            fill="#f43f5e"
                            radius={[4, 4, 0, 0]}
                          />
                        </BarChart>
                      </ResponsiveContainer>
                    </div>
                  )}
                </div>

                {/* Risk Breakdown Pie */}
                <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs">
                  <div className="mb-4 flex items-center gap-2">
                    <PieChartIcon className="h-4 w-4 text-teal-700" />
                    <h3 className="text-sm font-semibold text-slate-900">
                      Engagement Risk Distribution
                    </h3>
                  </div>
                  {riskPieData.length === 0 ? (
                    <EmptyState
                      title="No Beneficiary Risk Data"
                      description="No beneficiary records available yet."
                    />
                  ) : (
                    <div className="h-72 w-full">
                      <ResponsiveContainer width="100%" height="100%">
                        <PieChart>
                          <Pie
                            data={riskPieData}
                            dataKey="value"
                            nameKey="name"
                            cx="50%"
                            cy="50%"
                            innerRadius={52}
                            outerRadius={82}
                            paddingAngle={3}
                          >
                            {riskPieData.map((entry, idx) => (
                              <Cell key={entry.name} fill={RISK_COLORS[idx % RISK_COLORS.length]} />
                            ))}
                          </Pie>
                          <Tooltip />
                          <Legend wrapperStyle={{ fontSize: '12px' }} />
                        </PieChart>
                      </ResponsiveContainer>
                    </div>
                  )}
                </div>
              </div>
            </>
          )}

          {/* Program Participation Table & Chart */}
          {(activeSection === 'overview' || activeSection === 'programs') && (
            <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xs">
              <div className="flex items-center justify-between border-b border-slate-200 px-6 py-4">
                <h3 className="text-sm font-semibold text-slate-900">
                  Program Participation & Completion Rates
                </h3>
                {isAnalyst && canExport && filteredPrograms.length > 0 && (
                  <button
                    type="button"
                    onClick={() =>
                      downloadAggregatedCsv('nirmaan-program-participation.csv', filteredPrograms)
                    }
                    className="text-xs font-semibold text-indigo-700 hover:text-indigo-800"
                  >
                    Download CSV
                  </button>
                )}
              </div>
              {filteredPrograms.length === 0 ? (
                <div className="p-6">
                  <EmptyState
                    title="No Program Participation Data"
                    description="Create programs and enrollments to populate participation metrics."
                  />
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="min-w-full divide-y divide-slate-200 text-left text-sm">
                    <thead className="bg-slate-50 text-xs font-semibold uppercase text-slate-500">
                      <tr>
                        <th className="px-5 py-3">Program</th>
                        <th className="px-5 py-3">Category</th>
                        <th className="px-5 py-3">Total</th>
                        <th className="px-5 py-3">Active</th>
                        <th className="px-5 py-3">Completed</th>
                        <th className="px-5 py-3">Completion Rate</th>
                        <th className="px-5 py-3">Avg Progress</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {filteredPrograms.map((p) => (
                        <tr key={p.program_id} className="hover:bg-slate-50/70">
                          <td className="px-5 py-3">
                            <p className="font-semibold text-slate-900">{p.program_name}</p>
                            <p className="font-mono text-xs text-slate-500">{p.program_code}</p>
                          </td>
                          <td className="px-5 py-3">
                            <ProgramCategoryBadge category={p.category} />
                          </td>
                          <td className="px-5 py-3 font-semibold text-slate-900">
                            {p.total_enrollments}
                          </td>
                          <td className="px-5 py-3 text-indigo-700">{p.active_enrollments}</td>
                          <td className="px-5 py-3 text-emerald-700">{p.completed_enrollments}</td>
                          <td className="px-5 py-3 font-semibold text-slate-900">
                            {p.completion_rate_pct}%
                          </td>
                          <td className="px-5 py-3 text-slate-600">{p.avg_progress_pct}%</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}

          {/* Lifecycle Transition & Referral Conversion */}
          {(activeSection === 'overview' || activeSection === 'transitions') && (
            <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs">
              <div className="mb-4 flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <GitMerge className="h-4 w-4 text-teal-700" />
                  <h3 className="text-sm font-semibold text-slate-900">
                    Program Transition Patterns & Referral Conversion
                  </h3>
                </div>
                {canExport && filteredTransitions.length > 0 && (
                  <button
                    type="button"
                    onClick={() =>
                      downloadAggregatedCsv('nirmaan-referral-transitions.csv', filteredTransitions)
                    }
                    className="text-xs font-semibold text-indigo-700 hover:text-indigo-800"
                  >
                    Download CSV
                  </button>
                )}
              </div>

              {filteredTransitions.length === 0 ? (
                <EmptyState
                  title="No Referral Transitions Yet"
                  description="Cross-program referral flows and conversion rates will appear here once referrals are created."
                />
              ) : (
                <div className="space-y-6">
                  <div className="h-64 w-full">
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart data={filteredTransitions}>
                        <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                        <XAxis dataKey="target_program_name" tick={{ fontSize: 11 }} />
                        <YAxis allowDecimals={false} tick={{ fontSize: 11 }} />
                        <Tooltip />
                        <Legend wrapperStyle={{ fontSize: '12px' }} />
                        <Bar dataKey="pending_referrals" name="Pending" fill="#f59e0b" />
                        <Bar dataKey="approved_referrals" name="Approved" fill="#38bdf8" />
                        <Bar dataKey="converted_enrollments" name="Enrolled" fill="#7c3aed" />
                        <Bar dataKey="rejected_referrals" name="Rejected" fill="#f43f5e" />
                      </BarChart>
                    </ResponsiveContainer>
                  </div>

                  <div className="overflow-x-auto">
                    <table className="min-w-full divide-y divide-slate-200 text-left text-sm">
                      <thead className="bg-slate-50 text-xs font-semibold uppercase text-slate-500">
                        <tr>
                          <th className="px-4 py-2.5">Source Category</th>
                          <th className="px-4 py-2.5">Target Program</th>
                          <th className="px-4 py-2.5">Total</th>
                          <th className="px-4 py-2.5">Approved</th>
                          <th className="px-4 py-2.5">Enrolled</th>
                          <th className="px-4 py-2.5">Approval Rate</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 text-xs">
                        {filteredTransitions.map((t, idx) => (
                          <tr key={`${t.source_category}-${t.target_program_id}-${idx}`}>
                            <td className="px-4 py-2.5 font-medium text-slate-700">
                              {formatEnumLabel(t.source_category)}
                            </td>
                            <td className="px-4 py-2.5 font-semibold text-slate-900">
                              {t.target_program_name}
                            </td>
                            <td className="px-4 py-2.5">{t.total_referrals}</td>
                            <td className="px-4 py-2.5 text-teal-700">{t.approved_referrals}</td>
                            <td className="px-4 py-2.5 font-semibold text-indigo-700">
                              {t.converted_enrollments}
                            </td>
                            <td className="px-4 py-2.5 font-semibold">{t.approval_rate_pct}%</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Assessment Outcomes */}
          {(activeSection === 'overview' || activeSection === 'assessments') && (
            <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs">
              <div className="mb-4 flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <ClipboardCheck className="h-4 w-4 text-indigo-700" />
                  <h3 className="text-sm font-semibold text-slate-900">
                    Assessment Outcomes by Program & Type
                  </h3>
                </div>
                {canExport && filteredAssessments.length > 0 && (
                  <button
                    type="button"
                    onClick={() =>
                      downloadAggregatedCsv('nirmaan-assessment-outcomes.csv', filteredAssessments)
                    }
                    className="text-xs font-semibold text-indigo-700 hover:text-indigo-800"
                  >
                    Download CSV
                  </button>
                )}
              </div>

              {filteredAssessments.length === 0 ? (
                <EmptyState
                  title="No Assessment Outcomes Yet"
                  description="Aggregated assessment pass rates and average scores will appear here once assessments are recorded."
                />
              ) : (
                <div className="overflow-x-auto">
                  <table className="min-w-full divide-y divide-slate-200 text-left text-sm">
                    <thead className="bg-slate-50 text-xs font-semibold uppercase text-slate-500">
                      <tr>
                        <th className="px-4 py-2.5">Program</th>
                        <th className="px-4 py-2.5">Assessment Type</th>
                        <th className="px-4 py-2.5">Total</th>
                        <th className="px-4 py-2.5">Passed</th>
                        <th className="px-4 py-2.5">Failed</th>
                        <th className="px-4 py-2.5">Ungraded</th>
                        <th className="px-4 py-2.5">Avg Score %</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 text-xs">
                      {filteredAssessments.map((a, idx) => {
                        const total = Number(a.total_assessments || 0);
                        const passed = Number(a.passed_count || 0);
                        const failed = Number(a.failed_count || 0);
                        const ungraded =
                          a.ungraded_count !== undefined && a.ungraded_count !== null
                            ? Number(a.ungraded_count)
                            : Math.max(0, total - passed - failed);
                        const scoredCount =
                          a.scored_count !== undefined && a.scored_count !== null
                            ? Number(a.scored_count)
                            : null;
                        const hasScore =
                          a.avg_score_pct !== null &&
                          a.avg_score_pct !== undefined &&
                          (scoredCount === null || scoredCount > 0);

                        return (
                          <tr key={`${a.program_id || 'general'}-${a.assessment_type}-${idx}`}>
                            <td className="px-4 py-2.5 font-semibold text-slate-900">
                              {a.program_name || 'General / Pre-enrollment'}
                            </td>
                            <td className="px-4 py-2.5">{formatEnumLabel(a.assessment_type)}</td>
                            <td className="px-4 py-2.5">{total}</td>
                            <td className="px-4 py-2.5 text-emerald-700">{passed}</td>
                            <td className="px-4 py-2.5 text-rose-700">{failed}</td>
                            <td className="px-4 py-2.5 text-slate-600">{ungraded}</td>
                            <td className="px-4 py-2.5 font-semibold">
                              {hasScore ? (
                                <span>
                                  {a.avg_score_pct}%
                                  {scoredCount !== null && (
                                    <span className="ml-1 font-normal text-slate-500">
                                      ({scoredCount}/{total} scored)
                                    </span>
                                  )}
                                </span>
                              ) : (
                                '—'
                              )}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </DashboardLayout>
  );
}
