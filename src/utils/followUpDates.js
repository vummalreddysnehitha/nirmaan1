const OVERDUE_STATUSES = new Set(['scheduled', 'rescheduled', 'missed']);

function pad2(value) {
  return String(value).padStart(2, '0');
}

/**
 * Converts a Supabase timestamptz ISO string (or Date) into the local
 * `YYYY-MM-DDTHH:mm` format required by `<input type="datetime-local">`.
 */
export function toDateTimeLocalValue(timestamptzValue) {
  if (!timestamptzValue) return '';
  const date = timestamptzValue instanceof Date ? timestamptzValue : new Date(timestamptzValue);
  if (Number.isNaN(date.getTime())) return '';

  return [
    `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())}`,
    `${pad2(date.getHours())}:${pad2(date.getMinutes())}`,
  ].join('T');
}

/**
 * Converts a `<input type="datetime-local">` local wall-clock string
 * (`YYYY-MM-DDTHH:mm[:ss]`) or offset/ISO timestamp into a canonical UTC ISO string
 * suitable for Supabase `timestamptz` columns. Returns `null` if invalid.
 */
export function toUtcIsoFromDateTimeLocal(value) {
  if (value === null || value === undefined) return null;
  if (value instanceof Date) {
    return Number.isNaN(value.getTime()) ? null : value.toISOString();
  }

  const trimmed = String(value).trim();
  if (!trimmed) return null;

  const localMatch = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::(\d{2}))?$/.exec(trimmed);
  if (localMatch) {
    const [, yStr, mStr, dStr, hhStr, mmStr, ssStr = '0'] = localMatch;
    const year = Number(yStr);
    const monthIndex = Number(mStr) - 1;
    const day = Number(dStr);
    const hours = Number(hhStr);
    const minutes = Number(mmStr);
    const seconds = Number(ssStr);

    if (hours > 23 || minutes > 59 || seconds > 59) {
      return null;
    }

    const localDate = new Date(year, monthIndex, day, hours, minutes, seconds, 0);
    if (
      Number.isNaN(localDate.getTime()) ||
      localDate.getFullYear() !== year ||
      localDate.getMonth() !== monthIndex ||
      localDate.getDate() !== day
    ) {
      return null;
    }

    return localDate.toISOString();
  }

  const parsed = new Date(trimmed);
  return Number.isNaN(parsed.getTime()) ? null : parsed.toISOString();
}

/**
 * Formats a Supabase `timestamptz` string consistently in the user's local timezone.
 */
export function formatFollowUpDueDate(timestamptzValue) {
  if (!timestamptzValue) return '—';
  const date = new Date(timestamptzValue);
  if (Number.isNaN(date.getTime())) return '—';
  return date.toLocaleString(undefined, {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

/**
 * Determines whether a follow-up is overdue relative to `referenceDate`.
 */
export function isFollowUpOverdue(row, referenceDate = new Date()) {
  if (!row || !OVERDUE_STATUSES.has(row.status) || !row.due_at) {
    return false;
  }
  const dueDate = new Date(row.due_at);
  if (Number.isNaN(dueDate.getTime())) {
    return false;
  }
  return dueDate.getTime() < referenceDate.getTime();
}
