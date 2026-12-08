import { AlertCircle, ArrowRight, CheckCircle2, Compass, Info, ShieldAlert } from 'lucide-react';
import { ProgramCategoryBadge } from '../common/LifecycleBadges';
import { evaluateProgramRecommendations } from '../../utils/recommendationEngine';

function EligibilityBadge({ eligibilityStatus }) {
  if (eligibilityStatus === 'eligible') {
    return (
      <span className="inline-flex items-center rounded-full border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-[11px] font-medium text-emerald-800">
        Eligible
      </span>
    );
  }
  if (eligibilityStatus === 'conditionally_eligible') {
    return (
      <span className="inline-flex items-center rounded-full border border-amber-200 bg-amber-50 px-2 py-0.5 text-[11px] font-medium text-amber-800">
        Conditionally Eligible
      </span>
    );
  }
  if (eligibilityStatus === 'ineligible') {
    return (
      <span className="inline-flex items-center rounded-full border border-rose-200 bg-rose-50 px-2 py-0.5 text-[11px] font-medium text-rose-800">
        Ineligible
      </span>
    );
  }
  return (
    <span className="inline-flex items-center rounded-full border border-slate-200 bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-700">
      Awaiting configuration
    </span>
  );
}

export function RecommendationPanel({
  beneficiary,
  programs = [],
  enrollments = [],
  assessments = [],
  canCreateReferral = false,
  onStartReferral,
}) {
  const { status, recommendations } = evaluateProgramRecommendations({
    beneficiary,
    programs,
    enrollments,
    assessments,
  });

  return (
    <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs">
      <div className="flex flex-col justify-between gap-2 sm:flex-row sm:items-start">
        <div className="flex items-center gap-2.5">
          <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-indigo-50 text-indigo-700">
            <Compass className="h-4 w-4" aria-hidden="true" />
          </div>
          <div>
            <h3 className="text-sm font-semibold text-slate-900">
              Next Best Intervention Engine
            </h3>
            <p className="text-xs text-slate-500">
              Weighted priority: 35% Eligibility + 25% Skill + 20% Interest + 20% Support Need
            </p>
          </div>
        </div>
        <span className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-slate-50 px-2.5 py-1 text-[11px] font-medium text-slate-600">
          <Info className="h-3 w-3" aria-hidden="true" />
          Staff review required
        </span>
      </div>

      <p className="mt-3 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-[11px] text-slate-600">
        Recommendation score indicates intervention priority based on configured program rules—not
        a probability of success. No automatic enrollment or rejection is performed.
      </p>

      {status === 'no_candidates' ? (
        <p className="mt-4 text-xs text-slate-500">
          No active candidate programs outside current active enrollments.
        </p>
      ) : (
        <div className="mt-4 space-y-3">
          {recommendations.map((rec) => {
            const isIneligible = rec.eligibilityStatus === 'ineligible';
            const isConditional = rec.eligibilityStatus === 'conditionally_eligible';
            const failedChecks = rec.failedMandatoryCriteria || [];
            const missingInfo = rec.missingInformationCriteria || [];
            const nonFailedMissing = (rec.missingCriteria || []).filter(
              (item) => !failedChecks.includes(item) && !missingInfo.includes(item)
            );

            return (
              <div
                key={rec.program.id}
                className={`rounded-xl border p-4 ${
                  isIneligible
                    ? 'border-rose-200/80 bg-rose-50/30'
                    : isConditional
                    ? 'border-amber-200/80 bg-amber-50/30'
                    : 'border-slate-200 bg-slate-50/50'
                }`}
              >
                <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-sm font-semibold text-slate-900">
                        {rec.program.name}
                      </span>
                      <ProgramCategoryBadge category={rec.program.category} />
                      <EligibilityBadge eligibilityStatus={rec.eligibilityStatus} />
                    </div>
                    <p className="mt-0.5 text-xs text-slate-500">Code: {rec.program.code}</p>
                  </div>

                  <div className="flex items-center gap-3">
                    {!rec.awaitingConfiguration && (
                      <div className="text-right">
                        <span
                          className={`text-lg font-bold ${
                            isIneligible ? 'text-slate-400' : 'text-indigo-700'
                          }`}
                        >
                          {rec.score}
                        </span>
                        <span className="text-xs text-slate-500"> / 100</span>
                      </div>
                    )}

                    {canCreateReferral && onStartReferral && rec.actionable && (
                      <button
                        type="button"
                        onClick={() => onStartReferral(rec)}
                        className="inline-flex items-center gap-1 rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white hover:bg-slate-800"
                      >
                        {isConditional ? 'Review & Refer' : 'Refer'}
                        <ArrowRight className="h-3.5 w-3.5" />
                      </button>
                    )}

                    {isIneligible && (
                      <span className="text-[11px] font-medium text-rose-700">
                        Not eligible for referral
                      </span>
                    )}
                  </div>
                </div>

                {!rec.awaitingConfiguration && rec.components && (
                  <div className="mt-3 grid grid-cols-2 gap-2 text-[11px] sm:grid-cols-4">
                    <div className="rounded-lg bg-white px-2.5 py-1.5 ring-1 ring-slate-200">
                      <span className="text-slate-500">Eligibility (35%):</span>{' '}
                      <strong className="text-slate-900">{rec.components.eligibilityMatch}%</strong>
                    </div>
                    <div className="rounded-lg bg-white px-2.5 py-1.5 ring-1 ring-slate-200">
                      <span className="text-slate-500">Skill (25%):</span>{' '}
                      <strong className="text-slate-900">{rec.components.skillMatch}%</strong>
                    </div>
                    <div className="rounded-lg bg-white px-2.5 py-1.5 ring-1 ring-slate-200">
                      <span className="text-slate-500">Interest (20%):</span>{' '}
                      <strong className="text-slate-900">{rec.components.interestMatch}%</strong>
                    </div>
                    <div className="rounded-lg bg-white px-2.5 py-1.5 ring-1 ring-slate-200">
                      <span className="text-slate-500">Support (20%):</span>{' '}
                      <strong className="text-slate-900">{rec.components.supportMatch}%</strong>
                    </div>
                  </div>
                )}

                {failedChecks.length > 0 && (
                  <div className="mt-3 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-800">
                    <p className="font-semibold">Mandatory criteria not met</p>
                    <ul className="mt-1 space-y-0.5">
                      {failedChecks.map((c) => (
                        <li key={c} className="flex items-start gap-1.5">
                          <ShieldAlert className="mt-0.5 h-3.5 w-3.5 shrink-0 text-rose-600" />
                          <span>{c}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}

                {missingInfo.length > 0 && !rec.awaitingConfiguration && (
                  <div className="mt-3 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900">
                    <p className="font-semibold">Missing beneficiary information (staff verification needed)</p>
                    <ul className="mt-1 space-y-0.5">
                      {missingInfo.map((c) => (
                        <li key={c} className="flex items-start gap-1.5">
                          <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-600" />
                          <span>{c}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}

                <div className="mt-3 grid gap-2 text-xs sm:grid-cols-2">
                  <div>
                    <p className="font-semibold text-emerald-800">Matching criteria</p>
                    {rec.matchingCriteria.length === 0 ? (
                      <p className="mt-0.5 text-slate-500">None matched yet</p>
                    ) : (
                      <ul className="mt-1 space-y-0.5 text-slate-600">
                        {rec.matchingCriteria.map((c) => (
                          <li key={c} className="flex items-start gap-1.5">
                            <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-600" />
                            <span>{c}</span>
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>

                  <div>
                    <p className="font-semibold text-slate-700">Preference & configuration notes</p>
                    {nonFailedMissing.length === 0 ? (
                      <p className="mt-0.5 text-slate-500">All preference criteria satisfied</p>
                    ) : (
                      <ul className="mt-1 space-y-0.5 text-slate-600">
                        {nonFailedMissing.map((c) => (
                          <li key={c} className="flex items-start gap-1.5">
                            <Info className="mt-0.5 h-3.5 w-3.5 shrink-0 text-slate-400" />
                            <span>{c}</span>
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
