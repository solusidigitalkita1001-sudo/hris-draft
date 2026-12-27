/**
 * Nilai pilihan dan pembentuk payload untuk form karyawan.
 *
 * Dipisahkan dari komponennya karena di sinilah dua cacat produksi bersarang,
 * dan keduanya cuma bisa diuji murni:
 *
 * 1. Dropdown mengirim nilainya sendiri (`Male`, `Islam`, `Single`) yang tidak
 *    pernah diterima API (`MALE`, `ISLAM`, `SINGLE`) — sehingga menambah
 *    karyawan lewat UI mustahil, apa pun isiannya.
 * 2. Field opsional yang dibiarkan kosong dikirim sebagai string kosong, lalu
 *    ditolak validasi enum/format. Padahal DTO backend menandai semuanya
 *    `.optional()`: kosong berarti TIDAK DIKIRIM, bukan dikirim kosong.
 */

/** Persis `z.enum([...])` pada employee.dto.ts. */
export const GENDER_OPTIONS = [
  { value: 'MALE', labelKey: 'wf.common.gender.male' },
  { value: 'FEMALE', labelKey: 'wf.common.gender.female' },
] as const;

export const RELIGION_OPTIONS = [
  { value: 'ISLAM', labelKey: 'wf.employees.form.religion.islam' },
  { value: 'KRISTEN_PROTESTAN', labelKey: 'wf.employees.form.religion.christian' },
  { value: 'KRISTEN_KATOLIK', labelKey: 'wf.employees.form.religion.catholic' },
  { value: 'HINDU', labelKey: 'wf.employees.form.religion.hindu' },
  { value: 'BUDDHA', labelKey: 'wf.employees.form.religion.buddha' },
  { value: 'KONGHUCU', labelKey: 'wf.employees.form.religion.konghucu' },
  { value: 'LAINNYA', labelKey: 'wf.employees.form.religion.other' },
] as const;

export const MARITAL_STATUS_OPTIONS = [
  { value: 'SINGLE', labelKey: 'wf.common.marital.single' },
  { value: 'MARRIED', labelKey: 'wf.common.marital.married' },
  { value: 'DIVORCED', labelKey: 'wf.common.marital.divorced' },
  { value: 'WIDOWED', labelKey: 'wf.common.marital.widowed' },
] as const;

export type EmployeeFormState = Record<string, string>;

/**
 * Field yang boleh kosong dan—saat kosong—harus hilang dari payload. Nilai
 * kosongnya bukan "", melainkan ketiadaan: begitulah DTO membacanya.
 */
const OMIT_WHEN_BLANK = [
  'email', 'phone', 'idNumber', 'gender', 'religion', 'maritalStatus', 'address',
  'departmentId', 'positionId', 'branchId', 'bankName', 'bankAccount',
  'bankAccountHolder', 'taxId', 'bpjsKetenagakerjaan', 'bpjsKesehatan',
] as const;

/** Tanggal dikirim sebagai ISO instant; kosong berarti tidak dikirim. */
function isoOrUndefined(value: string | undefined): string | undefined {
  return value ? new Date(value).toISOString() : undefined;
}

export function buildEmployeePayload(
  form: EmployeeFormState,
  options: { companyId: string; isEdit: boolean },
): Record<string, unknown> {
  const payload: Record<string, unknown> = { ...form, companyId: options.companyId };

  for (const field of OMIT_WHEN_BLANK) {
    if (!payload[field] || String(payload[field]).trim() === '') delete payload[field];
  }

  // Nomor karyawan dibuat server saat create; saat edit ia identitas yang ada.
  if (!options.isEdit) delete payload.employeeNumber;
  else if (!payload.employeeNumber) delete payload.employeeNumber;

  payload.joinDate = isoOrUndefined(form.joinDate);
  if (payload.joinDate === undefined) delete payload.joinDate;

  // `null` hanya bermakna saat edit — ia MENGHAPUS jadwal shift yang ada.
  // Saat create tidak ada yang perlu dihapus, jadi cukup tidak dikirim.
  const shiftStart = isoOrUndefined(form.shiftStartDate);
  if (shiftStart !== undefined) payload.shiftStartDate = shiftStart;
  else if (options.isEdit) payload.shiftStartDate = null;
  else delete payload.shiftStartDate;

  if (form.shiftFormulaId) payload.shiftFormulaId = form.shiftFormulaId;
  else if (options.isEdit) payload.shiftFormulaId = null;
  else delete payload.shiftFormulaId;

  return payload;
}
