import { describe, expect, it } from 'vitest';
import {
  GENDER_OPTIONS,
  MARITAL_STATUS_OPTIONS,
  RELIGION_OPTIONS,
  buildEmployeePayload,
} from './employee-payload';

/**
 * Enum yang benar-benar diterima `createEmployeeSchema` di
 * backend/src/modules/employee/employee.dto.ts. Ditulis ulang di sini dengan
 * sengaja: test ini menjaga kontrak antar-sisi, jadi nilainya harus dieja
 * eksplisit, bukan diimpor dari salah satu sisi.
 */
const API_GENDER = ['MALE', 'FEMALE'];
const API_RELIGION = ['ISLAM', 'KRISTEN_PROTESTAN', 'KRISTEN_KATOLIK', 'HINDU', 'BUDDHA', 'KONGHUCU', 'LAINNYA'];
const API_MARITAL = ['SINGLE', 'MARRIED', 'DIVORCED', 'WIDOWED'];

const emptyForm = {
  employeeNumber: '', firstName: '', lastName: '', email: '', phone: '', idNumber: '',
  gender: '', religion: '', maritalStatus: '', address: '', departmentId: '', positionId: '',
  branchId: '', employmentType: 'PERMANENT', employeeCategory: 'OFFICE', shiftFormulaId: '',
  shiftStartDate: '', joinDate: '', bankName: '', bankAccount: '', bankAccountHolder: '',
  taxId: '', bpjsKetenagakerjaan: '', bpjsKesehatan: '',
};

describe('pilihan form karyawan memakai enum yang diterima API', () => {
  it('gender, agama, dan status pernikahan tidak mengirim nilai asing', () => {
    expect(GENDER_OPTIONS.map(o => o.value)).toEqual(API_GENDER);
    expect(RELIGION_OPTIONS.map(o => o.value)).toEqual(API_RELIGION);
    expect(MARITAL_STATUS_OPTIONS.map(o => o.value)).toEqual(API_MARITAL);
  });

  it('menawarkan Konghucu — agama resmi yang sempat hilang dari daftar', () => {
    expect(RELIGION_OPTIONS.map(o => o.value)).toContain('KONGHUCU');
  });
});

describe('payload karyawan', () => {
  it('menghapus field opsional yang kosong alih-alih mengirim string kosong', () => {
    const payload = buildEmployeePayload(
      { ...emptyForm, firstName: 'Audit', lastName: 'Satu' },
      { companyId: 'c1', isEdit: false },
    );

    for (const field of ['gender', 'religion', 'maritalStatus', 'positionId', 'departmentId',
      'branchId', 'email', 'phone', 'idNumber', 'taxId', 'bpjsKetenagakerjaan', 'bpjsKesehatan']) {
      expect(payload).not.toHaveProperty(field);
    }
    expect(payload).toMatchObject({ firstName: 'Audit', lastName: 'Satu', companyId: 'c1' });
  });

  it('tidak mengarang nomor karyawan saat create — server yang membuatnya', () => {
    const payload = buildEmployeePayload({ ...emptyForm, firstName: 'A', lastName: 'B' }, { companyId: 'c1', isEdit: false });
    expect(payload).not.toHaveProperty('employeeNumber');
  });

  it('meneruskan nilai yang diisi apa adanya', () => {
    const payload = buildEmployeePayload(
      { ...emptyForm, firstName: 'A', lastName: 'B', gender: 'MALE', religion: 'KONGHUCU', maritalStatus: 'MARRIED', email: 'a@b.test' },
      { companyId: 'c1', isEdit: false },
    );
    expect(payload).toMatchObject({ gender: 'MALE', religion: 'KONGHUCU', maritalStatus: 'MARRIED', email: 'a@b.test' });
  });

  it('mengubah tanggal menjadi ISO instant, dan menghilangkannya saat kosong', () => {
    const filled = buildEmployeePayload({ ...emptyForm, joinDate: '2026-12-01' }, { companyId: 'c1', isEdit: false });
    expect(filled.joinDate).toBe(new Date('2026-12-01').toISOString());
    const blank = buildEmployeePayload(emptyForm, { companyId: 'c1', isEdit: false });
    expect(blank).not.toHaveProperty('joinDate');
  });

  it('mengirim null untuk jadwal shift hanya saat edit — di sana null berarti MENGHAPUS', () => {
    const onCreate = buildEmployeePayload(emptyForm, { companyId: 'c1', isEdit: false });
    expect(onCreate).not.toHaveProperty('shiftFormulaId');
    expect(onCreate).not.toHaveProperty('shiftStartDate');

    const onEdit = buildEmployeePayload(emptyForm, { companyId: 'c1', isEdit: true });
    expect(onEdit.shiftFormulaId).toBeNull();
    expect(onEdit.shiftStartDate).toBeNull();
  });
});
