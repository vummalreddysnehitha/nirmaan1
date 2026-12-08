import { describe, expect, it } from 'vitest';
import {
  beneficiaryActivateSchema,
  createInvitationSchema,
  loginSchema,
  staffRegisterSchema,
} from '../utils/validationSchemas';

describe('Validation Schemas', () => {
  it('validates login credentials', () => {
    expect(
      loginSchema.safeParse({ email: 'admin@nirmaan.org', password: 'secret' }).success
    ).toBe(true);
    expect(loginSchema.safeParse({ email: 'not-an-email', password: '' }).success).toBe(false);
  });

  it('enforces strong password and matching confirmation on staff registration', () => {
    const valid = staffRegisterSchema.safeParse({
      fullName: 'Aarav Sharma',
      email: 'aarav@nirmaan.org',
      phone: '+91 98765 43210',
      invitationCode: 'NRM-12AB-34CD-56EF',
      password: 'StrongPass1',
      confirmPassword: 'StrongPass1',
    });
    expect(valid.success).toBe(true);

    const mismatch = staffRegisterSchema.safeParse({
      fullName: 'Aarav Sharma',
      email: 'aarav@nirmaan.org',
      invitationCode: 'NRM-12AB-34CD-56EF',
      password: 'StrongPass1',
      confirmPassword: 'DifferentPass1',
    });
    expect(mismatch.success).toBe(false);

    const weak = staffRegisterSchema.safeParse({
      fullName: 'Aarav Sharma',
      email: 'aarav@nirmaan.org',
      invitationCode: 'NRM-12AB-34CD-56EF',
      password: 'weak',
      confirmPassword: 'weak',
    });
    expect(weak.success).toBe(false);
  });

  it('requires beneficiaryId UUID when inviting a beneficiary', () => {
    const missingUuid = createInvitationSchema.safeParse({
      email: 'student@example.com',
      role: 'beneficiary',
      expiresInHours: 72,
      beneficiaryId: '',
    });
    expect(missingUuid.success).toBe(false);

    const validUuid = createInvitationSchema.safeParse({
      email: 'student@example.com',
      role: 'beneficiary',
      expiresInHours: 72,
      beneficiaryId: '550e8400-e29b-41d4-a716-446655440000',
    });
    expect(validUuid.success).toBe(true);
  });

  it('validates beneficiary account activation payload', () => {
    const valid = beneficiaryActivateSchema.safeParse({
      fullName: 'Priya Nair',
      email: 'priya@example.com',
      activationCode: 'NRM-ABCD-EF12-3456',
      password: 'Password123',
      confirmPassword: 'Password123',
    });
    expect(valid.success).toBe(true);
  });
});

