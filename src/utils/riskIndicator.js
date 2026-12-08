/**
 * NIRMAAN ONE — Transparent At-Risk Beneficiary Indicator
 *
 * Formula:
 *   Risk Score =
 *     (0.40 * (100 - Attendance))
 *   + (0.30 * (100 - Engagement))
 *   + (0.30 * (100 - Progress))
 *
 * Classification:
 *   70–100: High
 *   40–69:  Medium
 *   0–39:   Low
 *
 * Never invents missing values. Displays "Insufficient data" when required inputs
 * are absent. Clearly labeled as an engagement-risk indicator, not a validated
 * dropout prediction.
 */

function toBoundedPct(val) {
  if (val === null || val === undefined || val === '') return null;
  const num = Number(val);
  if (Number.isNaN(num)) return null;
  return Math.max(0, Math.min(100, num));
}

export function calculateEngagementRiskIndicator({ beneficiary, enrollments = [] }) {
  const meta = beneficiary?.metadata || {};
  const attendance = toBoundedPct(meta.attendance_pct);
  const engagement = toBoundedPct(meta.engagement_pct);

  // Use average completion_percentage across active enrollments, or latest enrollment if none active
  const activeEnrollments = enrollments.filter((e) =>
    ['enrolled', 'in_progress'].includes(e.status)
  );
  const sourceEnrollments = activeEnrollments.length > 0 ? activeEnrollments : enrollments;

  let progress = null;
  if (sourceEnrollments.length > 0) {
    const valid = sourceEnrollments
      .map((e) => toBoundedPct(e.completion_percentage))
      .filter((v) => v !== null);
    if (valid.length > 0) {
      progress = Math.round(valid.reduce((a, b) => a + b, 0) / valid.length);
    }
  }

  const missingInputs = [];
  if (attendance === null) missingInputs.push('Attendance %');
  if (engagement === null) missingInputs.push('Engagement %');
  if (progress === null) missingInputs.push('Enrollment Progress %');

  if (missingInputs.length > 0) {
    return {
      insufficientData: true,
      missingInputs,
      score: null,
      classification: null,
      inputs: { attendance, engagement, progress },
    };
  }

  const score = Number(
    (0.4 * (100 - attendance) + 0.3 * (100 - engagement) + 0.3 * (100 - progress)).toFixed(1)
  );

  let classification = 'low';
  if (score >= 70) classification = 'high';
  else if (score >= 40) classification = 'medium';

  return {
    insufficientData: false,
    missingInputs: [],
    score,
    classification,
    inputs: { attendance, engagement, progress },
  };
}
