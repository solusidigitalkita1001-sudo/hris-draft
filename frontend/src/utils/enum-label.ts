import type { TranslationKey, TranslationParams } from '@/i18n/translations';

type Translate = (key: TranslationKey, params?: TranslationParams) => string;

/**
 * Kode enum dari database tidak layak tampil apa adanya ke pengguna:
 * "CONTRACT_END" dan "FEMALE" adalah bahasa mesin. Peta ini menerjemahkannya,
 * dengan fallback ke kode mentah supaya nilai baru dari server tetap terbaca
 * (jelek, tapi tidak hilang) sampai labelnya ditambahkan.
 */
const EMPLOYEE_STATUS: Record<string, TranslationKey> = {
  ACTIVE: 'wf.enum.employeeStatus.active',
  PROBATION: 'wf.enum.employeeStatus.probation',
  RESIGNED: 'wf.enum.employeeStatus.resigned',
  TERMINATED: 'wf.enum.employeeStatus.terminated',
  CONTRACT_END: 'wf.enum.employeeStatus.contractEnd',
  INACTIVE: 'wf.enum.employeeStatus.inactive',
};

const EMPLOYMENT_TYPE: Record<string, TranslationKey> = {
  PERMANENT: 'ops.profile.employmentType.permanent',
  CONTRACT: 'ops.profile.employmentType.contract',
  PROBATION: 'ops.profile.employmentType.probation',
  INTERNSHIP: 'ops.profile.employmentType.internship',
  INTERN: 'ops.profile.employmentType.internship',
  FREELANCE: 'ops.profile.employmentType.freelance',
  PART_TIME: 'ops.profile.employmentType.partTime',
};

const EMPLOYEE_CATEGORY: Record<string, TranslationKey> = {
  OFFICE: 'ops.profile.category.office',
  FACTORY: 'ops.profile.category.factory',
  FIELD: 'ops.profile.category.field',
  REMOTE: 'ops.profile.category.remote',
};

const GENDER: Record<string, TranslationKey> = {
  MALE: 'wf.common.gender.male',
  FEMALE: 'wf.common.gender.female',
};

const MARITAL_STATUS: Record<string, TranslationKey> = {
  SINGLE: 'wf.common.marital.single',
  MARRIED: 'wf.common.marital.married',
  DIVORCED: 'wf.common.marital.divorced',
  WIDOWED: 'wf.common.marital.widowed',
};

const ATTENDANCE_METHOD: Record<string, TranslationKey> = {
  MANUAL: 'wf.enum.attendanceMethod.manual',
  WEB: 'wf.enum.attendanceMethod.web',
  MOBILE: 'wf.enum.attendanceMethod.mobile',
  FACE: 'wf.enum.attendanceMethod.face',
  FACE_RECOGNITION: 'wf.enum.attendanceMethod.face',
  FINGERPRINT: 'wf.enum.attendanceMethod.fingerprint',
  GPS: 'wf.enum.attendanceMethod.gps',
  QR: 'wf.enum.attendanceMethod.qr',
  QR_CODE: 'wf.enum.attendanceMethod.qr',
};


/** Status perusahaan — tampil di daftar Perusahaan. */
const COMPANY_STATUS: Record<string, TranslationKey> = {
  ACTIVE: 'wf.enum.companyStatus.active',
  INACTIVE: 'wf.enum.companyStatus.inactive',
  SUSPENDED: 'wf.enum.companyStatus.suspended',
};

/** Status dan frekuensi periode payroll. */
const PAYROLL_PERIOD_STATUS: Record<string, TranslationKey> = {
  DRAFT: 'wf.enum.periodStatus.draft',
  ACTIVE: 'wf.enum.periodStatus.active',
  PROCESSING: 'wf.enum.periodStatus.processing',
  CLOSED: 'wf.enum.periodStatus.closed',
};

const PAYROLL_FREQUENCY: Record<string, TranslationKey> = {
  MONTHLY: 'wf.enum.frequency.monthly',
  SEMI_MONTHLY: 'wf.enum.frequency.semiMonthly',
  BIWEEKLY: 'wf.enum.frequency.biweekly',
  WEEKLY: 'wf.enum.frequency.weekly',
};

/** Komponen gaji: jenis dan metode perhitungan. */
const SALARY_COMPONENT_TYPE: Record<string, TranslationKey> = {
  ALLOWANCE: 'wf.enum.componentType.allowance',
  DEDUCTION: 'wf.enum.componentType.deduction',
  BENEFIT: 'wf.enum.componentType.benefit',
};

const CALCULATION_METHOD: Record<string, TranslationKey> = {
  FIXED: 'wf.enum.calcMethod.fixed',
  PERCENTAGE: 'wf.enum.calcMethod.percentage',
  FORMULA: 'wf.enum.calcMethod.formula',
};

/** Status lowongan di modul rekrutmen. */
const JOB_POSTING_STATUS: Record<string, TranslationKey> = {
  DRAFT: 'wf.enum.posting.draft',
  PUBLISHED: 'wf.enum.posting.published',
  ON_HOLD: 'wf.enum.posting.onHold',
  CLOSED: 'wf.enum.posting.closed',
  FILLED: 'wf.enum.posting.filled',
};

function label(map: Record<string, TranslationKey>, code: string | null | undefined, t: Translate): string {
  if (!code) return '-';
  const key = map[code.toUpperCase()];
  return key ? t(key) : code;
}

export const employeeStatusLabel = (code: string | null | undefined, t: Translate) => label(EMPLOYEE_STATUS, code, t);
export const employmentTypeLabel = (code: string | null | undefined, t: Translate) => label(EMPLOYMENT_TYPE, code, t);
export const employeeCategoryLabel = (code: string | null | undefined, t: Translate) => label(EMPLOYEE_CATEGORY, code, t);
export const genderLabel = (code: string | null | undefined, t: Translate) => label(GENDER, code, t);
export const maritalStatusLabel = (code: string | null | undefined, t: Translate) => label(MARITAL_STATUS, code, t);
export const attendanceMethodLabel = (code: string | null | undefined, t: Translate) => label(ATTENDANCE_METHOD, code, t);
export const companyStatusLabel = (code: string | null | undefined, t: Translate) => label(COMPANY_STATUS, code, t);
export const payrollPeriodStatusLabel = (code: string | null | undefined, t: Translate) => label(PAYROLL_PERIOD_STATUS, code, t);
export const payrollFrequencyLabel = (code: string | null | undefined, t: Translate) => label(PAYROLL_FREQUENCY, code, t);
export const salaryComponentTypeLabel = (code: string | null | undefined, t: Translate) => label(SALARY_COMPONENT_TYPE, code, t);
export const calculationMethodLabel = (code: string | null | undefined, t: Translate) => label(CALCULATION_METHOD, code, t);
export const jobPostingStatusLabel = (code: string | null | undefined, t: Translate) => label(JOB_POSTING_STATUS, code, t);
