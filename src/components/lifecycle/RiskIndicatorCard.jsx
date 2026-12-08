import { Activity, AlertTriangle } from 'lucide-react';
import { LifecycleStatusBadge } from '../common/LifecycleBadges';
import { calculateEngagementRiskIndicator } from '../../utils/riskIndicator';

/**
 * Staff-only engagement risk indicator card. Never render on Student Dashboard.
 */
export function RiskIndicatorCard({ beneficiary, enrollments = [] }) {
  const indicator = calculateEngagementRiskIndicator({ beneficiary, enrollments });

  return (
    <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs">
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-amber-50 text-amber-700">
            <Activity className="h-4 w-4" aria-hidden="true" />
          </div>
          <div>
            <h3 className="text-sm font-semibold text-slate-900">Engagement-Risk Indicator</h3>
            <p className="text-xs text-slate-500">
              40% (100 - Attendance) + 30% (100 - Engagement) + 30% (100 - Progress)
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <span className="text-[11px] text-slate-500">Stored Risk:</span>
          <LifecycleStatusBadge status={beneficiary?.engagement_risk || 'low'} />
        </div>
      </div>

      {indicator.insufficientData ? (
        <div className="mt-4 rounded-xl border border-dashed border-amber-300 bg-amber-50/70 p-4 text-xs text-amber-900">
          <div className="flex items-center gap-2 font-semibold">
            <AlertTriangle className="h-4 w-4 text-amber-700" aria-hidden="true" />
            Insufficient Data for Computed Risk Score
          </div>
          <p className="mt-1 text-amber-800">
            Missing required inputs: <strong>{indicator.missingInputs.join(', ')}</strong>. Record
            these values on the beneficiary profile and enrollments rather than assuming defaults.
          </p>
        </div>
      ) : (
        <div className="mt-4 space-y-3">
          <div className="flex items-center justify-between rounded-xl border border-slate-200 bg-slate-50 p-4">
            <div>
              <p className="text-xs font-medium text-slate-500">Computed Risk Score</p>
              <p className="mt-0.5 text-2xl font-bold text-slate-900">
                {indicator.score} <span className="text-xs font-normal text-slate-500">/ 100</span>
              </p>
            </div>
            <div className="text-right">
              <p className="mb-1 text-[11px] text-slate-500">Indicator Band</p>
              <LifecycleStatusBadge status={indicator.classification} />
            </div>
          </div>

          <div className="grid grid-cols-3 gap-2 text-xs">
            <div className="rounded-lg border border-slate-200 px-3 py-2">
              <span className="text-slate-500">Attendance</span>
              <p className="font-semibold text-slate-900">{indicator.inputs.attendance}%</p>
            </div>
            <div className="rounded-lg border border-slate-200 px-3 py-2">
              <span className="text-slate-500">Engagement</span>
              <p className="font-semibold text-slate-900">{indicator.inputs.engagement}%</p>
            </div>
            <div className="rounded-lg border border-slate-200 px-3 py-2">
              <span className="text-slate-500">Progress</span>
              <p className="font-semibold text-slate-900">{indicator.inputs.progress}%</p>
            </div>
          </div>
        </div>
      )}

      <p className="mt-3 text-[11px] text-slate-500">
        Disclaimer: This is an engagement-risk indicator (Low 0–39, Medium 40–69, High 70–100) for
        staff support planning—not a validated dropout prediction.
      </p>
    </div>
  );
}
