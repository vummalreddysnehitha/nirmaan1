// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { ROLES } from '../utils/rolePermissions';
import {
  formatFollowUpDueDate,
  isFollowUpOverdue,
  toDateTimeLocalValue,
  toUtcIsoFromDateTimeLocal,
} from '../utils/followUpDates';

const { mockFrom, mockListBeneficiariesBrief, mockListEnrollments } = vi.hoisted(() => ({
  mockFrom: vi.fn(),
  mockListBeneficiariesBrief: vi.fn(),
  mockListEnrollments: vi.fn(),
}));

vi.mock('../lib/supabase', () => ({
  isSupabaseConfigured: true,
  supabase: {
    from: mockFrom,
  },
}));

vi.mock('../services/beneficiariesService', () => ({
  listAllAccessibleBeneficiariesBrief: mockListBeneficiariesBrief,
  listActiveStaffByRole: vi.fn().mockResolvedValue([]),
}));

vi.mock('../services/enrollmentsService', () => ({
  listEnrollments: mockListEnrollments,
}));

import { updateFollowUp } from '../services/followUpsService';
import { FollowUpsSection } from '../pages/admin/FollowUpsSection';

const FU_ID = 'ffffffff-ffff-4fff-8fff-ffffffffffff';
const BEN_ID = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';

describe('followUpDates timezone and overdue helpers', () => {
  it('round-trips Supabase timestamptz through datetime-local and back to exact UTC ISO', () => {
    const sourceIso = '2026-12-08T12:15:00.000Z';
    const localInput = toDateTimeLocalValue(sourceIso);

    const expectedDate = new Date(sourceIso);
    const pad = (n) => String(n).padStart(2, '0');
    const expectedLocal = `${expectedDate.getFullYear()}-${pad(
      expectedDate.getMonth() + 1
    )}-${pad(expectedDate.getDate())}T${pad(expectedDate.getHours())}:${pad(
      expectedDate.getMinutes()
    )}`;

    expect(localInput).toBe(expectedLocal);
    expect(toUtcIsoFromDateTimeLocal(localInput)).toBe(sourceIso);
    expect(formatFollowUpDueDate(sourceIso)).not.toBe('—');
  });

  it('rejects malformed or impossible calendar dates', () => {
    expect(toDateTimeLocalValue('not-a-date')).toBe('');
    expect(toUtcIsoFromDateTimeLocal('')).toBeNull();
    expect(toUtcIsoFromDateTimeLocal('2026-02-31T10:00')).toBeNull();
    expect(toUtcIsoFromDateTimeLocal('2026-12-08T25:00')).toBeNull();
  });

  it('recalculates overdue status accurately across statuses and timestamps', () => {
    const ref = new Date('2026-12-08T12:00:00.000Z');
    expect(
      isFollowUpOverdue({ status: 'scheduled', due_at: '2026-12-07T12:00:00.000Z' }, ref)
    ).toBe(true);
    expect(
      isFollowUpOverdue({ status: 'rescheduled', due_at: '2026-12-09T12:00:00.000Z' }, ref)
    ).toBe(false);
    expect(
      isFollowUpOverdue({ status: 'completed', due_at: '2026-12-07T12:00:00.000Z' }, ref)
    ).toBe(false);
  });
});

describe('followUpsService.updateFollowUp', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('converts local datetime-local input to UTC ISO and saves due_at', async () => {
    const localInput = '2026-12-20T14:45';
    const expectedUtc = toUtcIsoFromDateTimeLocal(localInput);

    const singleMock = vi.fn().mockResolvedValue({
      data: { id: FU_ID, due_at: expectedUtc, status: 'rescheduled', risk_flag: 'watch' },
      error: null,
    });
    const selectMock = vi.fn().mockReturnValue({ single: singleMock });
    const eqMock = vi.fn().mockReturnValue({ select: selectMock });
    const updateMock = vi.fn().mockReturnValue({ eq: eqMock });
    mockFrom.mockReturnValue({ update: updateMock });

    const updated = await updateFollowUp(FU_ID, {
      status: 'rescheduled',
      risk_flag: 'watch',
      due_at: localInput,
      notes: 'Moved to next week',
    });

    expect(mockFrom).toHaveBeenCalledWith('follow_ups');
    expect(updateMock).toHaveBeenCalledWith({
      status: 'rescheduled',
      risk_flag: 'watch',
      due_at: expectedUtc,
      notes: 'Moved to next week',
    });
    expect(eqMock).toHaveBeenCalledWith('id', FU_ID);
    expect(updated.due_at).toBe(expectedUtc);
  });

  it('throws a validation error when updateFollowUp receives an invalid due_at', async () => {
    await expect(
      updateFollowUp(FU_ID, { status: 'scheduled', due_at: '2026-02-30T10:00' })
    ).rejects.toThrow(/valid follow-up due date and time/i);
    expect(mockFrom).not.toHaveBeenCalled();
  });
});

describe('FollowUpsSection due date editing and overdue recalculation', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockListBeneficiariesBrief.mockResolvedValue([
      {
        id: BEN_ID,
        nirmaan_id: 'NIR-2026-000001',
        full_name: 'Asha Devi',
        status: 'active',
        verification_status: 'verified',
      },
    ]);
    mockListEnrollments.mockResolvedValue({ data: [], count: 0 });
  });

  afterEach(() => {
    cleanup();
  });

  it('prepopulates existing due date in local time, saves updated due date, and clears overdue status', async () => {
    const pastIso = '2025-01-10T09:30:00.000Z';
    const futureLocal = '2028-05-15T16:45';
    const futureIso = toUtcIsoFromDateTimeLocal(futureLocal);

    let currentRow = {
      id: FU_ID,
      beneficiary_id: BEN_ID,
      follow_up_type: 'attendance_check',
      channel: 'phone',
      status: 'scheduled',
      due_at: pastIso,
      risk_flag: 'at_risk',
      notes: 'Initial check-in',
      beneficiary: {
        id: BEN_ID,
        nirmaan_id: 'NIR-2026-000001',
        full_name: 'Asha Devi',
        engagement_risk: 'medium',
      },
    };

    const capturedUpdates = [];
    mockFrom.mockImplementation((table) => {
      if (table === 'follow_ups') {
        return {
          select: () => ({
            order: () => ({
              range: async () => ({ data: [currentRow], count: 1, error: null }),
            }),
          }),
          update: (payload) => {
            capturedUpdates.push(payload);
            currentRow = { ...currentRow, ...payload };
            return {
              eq: () => ({
                select: () => ({
                  single: async () => ({ data: currentRow, error: null }),
                }),
              }),
            };
          },
        };
      }
      return {};
    });

    render(<FollowUpsSection role={ROLES.COORDINATOR} />);

    await waitFor(() => {
      expect(screen.getByText('Overdue', { selector: 'span' })).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole('button', { name: 'Update' }));

    const dueInput = screen.getByLabelText(/Due Date & Time \*/i);
    expect(dueInput).toHaveValue(toDateTimeLocalValue(pastIso));

    fireEvent.change(dueInput, { target: { value: futureLocal } });
    fireEvent.change(screen.getByLabelText(/^Status$/i), {
      target: { value: 'rescheduled' },
    });
    fireEvent.change(screen.getByLabelText(/^Notes$/i), {
      target: { value: 'Rescheduled by beneficiary request' },
    });

    fireEvent.click(screen.getByRole('button', { name: /^Save$/i }));

    await waitFor(() => {
      expect(capturedUpdates).toHaveLength(1);
    });

    expect(capturedUpdates[0]).toEqual({
      status: 'rescheduled',
      risk_flag: 'at_risk',
      due_at: futureIso,
      notes: 'Rescheduled by beneficiary request',
    });

    await waitFor(() => {
      expect(screen.getByText('Follow-up updated.')).toBeInTheDocument();
      expect(screen.queryByText('Overdue', { selector: 'span' })).not.toBeInTheDocument();
    });
  });

  it('preserves read-only access for Program Manager without Update controls', async () => {
    const row = {
      id: FU_ID,
      beneficiary_id: BEN_ID,
      follow_up_type: 'attendance_check',
      channel: 'phone',
      status: 'scheduled',
      due_at: '2025-01-10T09:30:00.000Z',
      risk_flag: 'none',
      notes: null,
      beneficiary: {
        id: BEN_ID,
        nirmaan_id: 'NIR-2026-000001',
        full_name: 'Asha Devi',
      },
    };

    mockFrom.mockImplementation((table) => {
      if (table === 'follow_ups') {
        return {
          select: () => ({
            order: () => ({
              range: async () => ({ data: [row], count: 1, error: null }),
            }),
          }),
        };
      }
      return {};
    });

    render(<FollowUpsSection role={ROLES.PROGRAM_MANAGER} />);

    await waitFor(() => {
      expect(screen.getByText('Read-only')).toBeInTheDocument();
    });

    expect(screen.queryByRole('button', { name: 'Update' })).not.toBeInTheDocument();
  });
});
