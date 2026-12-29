import { describe, expect, it } from 'vitest';
import type { TranslationKey } from '@/i18n/translations';
import {
  calculationMethodLabel,
  companyStatusLabel,
  jobPostingStatusLabel,
  payrollFrequencyLabel,
  payrollPeriodStatusLabel,
  salaryComponentTypeLabel,
} from './enum-label';

/** Penerjemah palsu: mengembalikan kunci, sehingga test memeriksa PEMETAANnya. */
const t = (key: TranslationKey) => key as string;

describe('label enum yang sebelumnya tampil mentah ke pengguna', () => {
  it('memetakan status perusahaan, periode payroll, dan frekuensinya', () => {
    expect(companyStatusLabel('ACTIVE', t)).toBe('wf.enum.companyStatus.active');
    expect(payrollPeriodStatusLabel('DRAFT', t)).toBe('wf.enum.periodStatus.draft');
    expect(payrollFrequencyLabel('MONTHLY', t)).toBe('wf.enum.frequency.monthly');
  });

  it('memetakan jenis komponen gaji dan metode perhitungannya', () => {
    expect(salaryComponentTypeLabel('ALLOWANCE', t)).toBe('wf.enum.componentType.allowance');
    expect(calculationMethodLabel('FIXED', t)).toBe('wf.enum.calcMethod.fixed');
  });

  it('memetakan seluruh status lowongan yang dipakai sebagai filter', () => {
    for (const [code, key] of [
      ['DRAFT', 'wf.enum.posting.draft'],
      ['PUBLISHED', 'wf.enum.posting.published'],
      ['ON_HOLD', 'wf.enum.posting.onHold'],
      ['CLOSED', 'wf.enum.posting.closed'],
      ['FILLED', 'wf.enum.posting.filled'],
    ] as const) {
      expect(jobPostingStatusLabel(code, t)).toBe(key);
    }
  });

  it('mengembalikan kode apa adanya untuk nilai yang belum dikenal — jelek, tapi tidak hilang', () => {
    expect(companyStatusLabel('NILAI_BARU_DARI_SERVER', t)).toBe('NILAI_BARU_DARI_SERVER');
    expect(companyStatusLabel(null, t)).toBe('-');
  });
});
