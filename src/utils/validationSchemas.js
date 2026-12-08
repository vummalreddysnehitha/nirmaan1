import { z } from 'zod';
import { ALL_ROLES } from './rolePermissions';

const passwordSchema = z
  .string()
  .min(8, 'Password must be at least 8 characters long')
  .max(128, 'Password must be at most 128 characters')
  .regex(/[A-Z]/, 'Password must include at least one uppercase letter')
  .regex(/[a-z]/, 'Password must include at least one lowercase letter')
  .regex(/[0-9]/, 'Password must include at least one number');

const phoneSchema = z
  .string()
  .trim()
  .optional()
  .refine(
    (val) => !val || /^[+]?[0-9\s()-]{7,20}$/.test(val),
    'Enter a valid phone number (7-20 digits)'
  );

export const loginSchema = z.object({
  email: z.string().trim().min(1, 'Email is required').email('Enter a valid email address'),
  password: z.string().min(1, 'Password is required'),
});

export const staffRegisterSchema = z
  .object({
    fullName: z
      .string()
      .trim()
      .min(2, 'Full name must be at least 2 characters')
      .max(120, 'Full name is too long'),
    email: z.string().trim().min(1, 'Email is required').email('Enter a valid email address'),
    phone: phoneSchema,
    invitationCode: z
      .string()
      .trim()
      .min(6, 'A valid staff invitation code is required')
      .max(64, 'Invalid invitation code format'),
    password: passwordSchema,
    confirmPassword: z.string().min(1, 'Please confirm your password'),
  })
  .refine((data) => data.password === data.confirmPassword, {
    message: 'Passwords do not match',
    path: ['confirmPassword'],
  });

export const beneficiaryActivateSchema = z
  .object({
    fullName: z
      .string()
      .trim()
      .min(2, 'Full name must be at least 2 characters')
      .max(120, 'Full name is too long'),
    email: z.string().trim().min(1, 'Email is required').email('Enter a valid email address'),
    phone: phoneSchema,
    activationCode: z
      .string()
      .trim()
      .min(6, 'A valid beneficiary activation code is required')
      .max(64, 'Invalid activation code format'),
    password: passwordSchema,
    confirmPassword: z.string().min(1, 'Please confirm your password'),
  })
  .refine((data) => data.password === data.confirmPassword, {
    message: 'Passwords do not match',
    path: ['confirmPassword'],
  });

export const forgotPasswordSchema = z.object({
  email: z.string().trim().min(1, 'Email is required').email('Enter a valid email address'),
});

export const resetPasswordSchema = z
  .object({
    password: passwordSchema,
    confirmPassword: z.string().min(1, 'Please confirm your new password'),
  })
  .refine((data) => data.password === data.confirmPassword, {
    message: 'Passwords do not match',
    path: ['confirmPassword'],
  });

export const profileUpdateSchema = z.object({
  fullName: z
    .string()
    .trim()
    .min(2, 'Full name must be at least 2 characters')
    .max(120, 'Full name is too long'),
  phone: phoneSchema,
});

export const createInvitationSchema = z
  .object({
    email: z.string().trim().min(1, 'Email is required').email('Enter a valid email address'),
    role: z.enum(ALL_ROLES, { message: 'Select a valid role' }),
    expiresInHours: z.coerce
      .number()
      .int()
      .min(1, 'Minimum 1 hour')
      .max(720, 'Maximum 30 days (720 hours)'),
    beneficiaryId: z.string().trim().optional(),
  })
  .refine(
    (data) => {
      if (data.role === 'beneficiary') {
        return Boolean(
          data.beneficiaryId &&
            /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
              data.beneficiaryId
            )
        );
      }
      return true;
    },
    {
      message: 'A valid Beneficiary UUID is required when creating a beneficiary activation invite',
      path: ['beneficiaryId'],
    }
  );

const optionalEmailSchema = z
  .string()
  .trim()
  .optional()
  .refine((val) => !val || /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(val), 'Enter a valid email address');

const optionalPercentSchema = z.preprocess(
  (v) => (v === '' || v === null || v === undefined ? undefined : Number(v)),
  z
    .number({ message: 'Enter a number between 0 and 100' })
    .min(0, 'Minimum 0')
    .max(100, 'Maximum 100')
    .optional()
);

export const beneficiarySchema = z.object({
  full_name: z
    .string()
    .trim()
    .min(2, 'Full name must be at least 2 characters')
    .max(150, 'Full name is too long'),
  date_of_birth: z.string().trim().optional(),
  gender: z
    .enum(['', 'female', 'male', 'non_binary', 'prefer_not_to_say', 'other'])
    .optional(),
  email: optionalEmailSchema,
  phone: phoneSchema,
  guardian_name: z.string().trim().max(120).optional(),
  guardian_phone: phoneSchema,
  location_state: z.string().trim().max(80).optional(),
  location_district: z.string().trim().max(80).optional(),
  location_city: z.string().trim().max(80).optional(),
  education_level: z.string().trim().max(80).optional(),
  employment_status: z.string().trim().max(60).optional(),
  status: z.enum(['active', 'inactive', 'graduated', 'archived']).default('active'),
  engagement_risk: z.enum(['low', 'medium', 'high']).default('low'),
  verification_status: z
    .enum(['pending_verification', 'verified', 'rejected'])
    .default('pending_verification'),
  assigned_coordinator_id: z.string().trim().optional(),
  attendance_pct: optionalPercentSchema,
  engagement_pct: optionalPercentSchema,
  interests_csv: z.string().trim().max(300).optional(),
  skills_csv: z.string().trim().max(300).optional(),
  support_needs_csv: z.string().trim().max(300).optional(),
});

export const programSchema = z
  .object({
    code: z
      .string()
      .trim()
      .min(2, 'Program code must be at least 2 characters')
      .max(40, 'Program code is too long'),
    name: z
      .string()
      .trim()
      .min(2, 'Program name must be at least 2 characters')
      .max(160, 'Program name is too long'),
    category: z.enum(['school_adoption', 'skill_development', 'impact_hiring', 'other']),
    description: z.string().trim().max(1000).optional(),
    program_manager_id: z.string().trim().optional(),
    status: z.enum(['draft', 'active', 'paused', 'completed', 'archived']).default('active'),
    start_date: z.string().trim().optional(),
    end_date: z.string().trim().optional(),
    capacity: z.preprocess(
      (v) => (v === '' || v === null || v === undefined ? undefined : Number(v)),
      z.number().int().positive('Capacity must be greater than 0').optional()
    ),
    min_age: z.preprocess(
      (v) => (v === '' || v === null || v === undefined ? undefined : Number(v)),
      z.number().int().min(5).max(100).optional()
    ),
    max_age: z.preprocess(
      (v) => (v === '' || v === null || v === undefined ? undefined : Number(v)),
      z.number().int().min(5).max(100).optional()
    ),
    required_skills_csv: z.string().trim().max(300).optional(),
    target_interests_csv: z.string().trim().max(300).optional(),
    support_tags_csv: z.string().trim().max(300).optional(),
    required_categories: z
      .array(z.enum(['school_adoption', 'skill_development', 'impact_hiring', 'other']))
      .optional()
      .default([]),
    min_education_level: z.string().trim().max(60).optional(),
    allowed_education_levels: z.array(z.string()).optional().default([]),
    allowed_states_csv: z.string().trim().max(300).optional(),
    allowed_districts_csv: z.string().trim().max(300).optional(),
    allowed_employment_statuses: z.array(z.string()).optional().default([]),
    require_verified: z.boolean().optional().default(false),
    require_passed_assessment: z.boolean().optional().default(false),
  })
  .refine(
    (d) => !d.start_date || !d.end_date || d.end_date >= d.start_date,
    { message: 'End date must be on or after start date', path: ['end_date'] }
  )
  .refine(
    (d) => d.min_age === undefined || d.max_age === undefined || d.max_age >= d.min_age,
    { message: 'Max age must be >= min age', path: ['max_age'] }
  );

export const enrollmentSchema = z.object({
  beneficiary_id: z.string().uuid('Select a valid beneficiary'),
  program_id: z.string().uuid('Select a valid program'),
  cohort_name: z.string().trim().max(100).optional(),
  status: z
    .enum(['enrolled', 'in_progress', 'completed', 'exited', 'dropped_out', 'deferred'])
    .default('enrolled'),
  expected_completion_date: z.string().trim().optional(),
  completion_percentage: z.coerce.number().min(0).max(100).default(0),
  exit_reason: z.string().trim().max(300).optional(),
  source_referral_id: z.string().trim().optional(),
});

export const referralSchema = z.object({
  beneficiary_id: z.string().uuid('Select a valid beneficiary'),
  source_enrollment_id: z.string().trim().optional(),
  target_program_id: z.string().uuid('Select a valid target program'),
  priority: z.enum(['low', 'normal', 'high', 'urgent']).default('normal'),
  rationale: z.string().trim().min(5, 'Provide a brief rationale for this referral').max(1000),
});

export const assessmentSchema = z
  .object({
    beneficiary_id: z.string().uuid('Select a valid beneficiary'),
    enrollment_id: z.string().trim().optional(),
    program_id: z.string().trim().optional(),
    assessment_type: z.enum([
      'baseline',
      'midpoint',
      'exit',
      'skill_evaluation',
      'placement_readiness',
      'other',
    ]),
    title: z.string().trim().min(2, 'Assessment title is required').max(160),
    score: z.preprocess(
      (v) => (v === '' || v === null || v === undefined ? undefined : Number(v)),
      z.number().min(0, 'Score cannot be negative').optional()
    ),
    max_score: z.preprocess(
      (v) => (v === '' || v === null || v === undefined ? undefined : Number(v)),
      z.number().positive('Max score must be greater than 0').optional()
    ),
    passed: z.enum(['', 'true', 'false']).optional(),
    assessed_at: z
      .string()
      .trim()
      .optional()
      .refine(
        (val) => !val || !Number.isNaN(Date.parse(val)),
        'Enter a valid assessment date'
      ),
    notes: z.string().trim().max(1000).optional(),
  })
  .refine(
    (d) => d.score === undefined || d.max_score === undefined || d.score <= d.max_score,
    { message: 'Score cannot exceed max score', path: ['score'] }
  );

export const followUpSchema = z.object({
  beneficiary_id: z.string().uuid('Select a valid beneficiary'),
  enrollment_id: z.string().trim().optional(),
  referral_id: z.string().trim().optional(),
  follow_up_type: z.enum([
    'onboarding',
    'attendance_check',
    'assessment_review',
    'exit_transition',
    'post_placement',
    'risk_intervention',
    'other',
  ]),
  channel: z
    .enum(['in_person', 'phone', 'video', 'sms_whatsapp', 'email', 'other'])
    .default('in_person'),
  status: z
    .enum(['scheduled', 'completed', 'missed', 'rescheduled', 'cancelled'])
    .default('scheduled'),
  due_at: z.string().min(1, 'Due date & time is required'),
  risk_flag: z.enum(['none', 'watch', 'at_risk', 'critical']).default('none'),
  assigned_to: z.string().trim().optional(),
  notes: z.string().trim().max(1000).optional(),
});

