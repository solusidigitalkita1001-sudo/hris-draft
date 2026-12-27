import { useState, useEffect } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { employeeService } from '@/services/employee.service';
import { organizationService, type Department, type Position, type Branch } from '@/services/organization.service';
import { workCalendarService, type ShiftFormula } from '@/services/work-calendar.service';
import { PageHeader } from '@/components/shared/PageHeader';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Select2 } from '@/components/ui/select2';
import { ArrowLeft, Save, Loader2 } from 'lucide-react';
import { useCompanyStore } from '@/stores/company.store';
import { useI18n } from '@/i18n/provider';
import toast from 'react-hot-toast';
import { GENDER_OPTIONS, MARITAL_STATUS_OPTIONS, RELIGION_OPTIONS, buildEmployeePayload } from '../employee-payload';

const EMPLOYMENT_TYPES = ['PERMANENT', 'CONTRACT', 'INTERN', 'PROBATION', 'FREELANCE', 'OUTSOURCING'] as const;
const EMPLOYEE_CATEGORIES = ['OFFICE', 'FACTORY', 'FIELD', 'REMOTE'] as const;
type EmployeeCategory = typeof EMPLOYEE_CATEGORIES[number];

/**
 * Mengubah error axios menjadi satu kalimat yang menyebut sebabnya. Validasi
 * backend mengirim `errors: [{ field, message }]`; tanpa ini pengguna hanya
 * melihat "gagal" tanpa tahu field mana yang ditolak.
 */
function describeSaveError(error: unknown, fallback: string): string {
  const response = (error as { response?: { data?: { message?: string; errors?: { field?: string; message?: string }[] } } }).response;
  const data = response?.data;
  if (data?.errors?.length) {
    const details = data.errors
      .map((item) => [item.field, item.message].filter(Boolean).join(': '))
      .filter(Boolean)
      .join('; ');
    if (details) return `${data.message ?? fallback} — ${details}`;
  }
  return data?.message ?? fallback;
}

export function EmployeeFormPage() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const { t } = useI18n();
  const isEdit = !!id;
  const [saving, setSaving] = useState(false);
  const [departments, setDepartments] = useState<Department[]>([]);
  const [positions, setPositions] = useState<Position[]>([]);
  const [branches, setBranches] = useState<Branch[]>([]);
  const [shiftFormulas, setShiftFormulas] = useState<ShiftFormula[]>([]);

  const [form, setForm] = useState({
    employeeNumber: '',
    firstName: '',
    lastName: '',
    email: '',
    phone: '',
    idNumber: '',
    gender: '',
    religion: '',
    maritalStatus: '',
    address: '',
    departmentId: '',
    positionId: '',
    branchId: '',
    employmentType: 'PERMANENT' as string,
    employeeCategory: 'OFFICE' as EmployeeCategory,
    shiftFormulaId: '',
    shiftStartDate: '',
    joinDate: '',
    bankName: '',
    bankAccount: '',
    bankAccountHolder: '',
    taxId: '',
    bpjsKetenagakerjaan: '',
    bpjsKesehatan: '',
  });

  const companyId = useCompanyStore((state) => state.activeCompanyId) ?? '';

  useEffect(() => {
    const fetchRefs = async () => {
      try {
        const [deptData, posData, branchData, shiftFormulaData] = await Promise.all([
          organizationService.getDepartments(companyId),
          organizationService.getPositions(companyId),
          organizationService.getBranches(companyId),
          workCalendarService.findAllShiftFormulas(companyId),
        ]);
        setDepartments(deptData);
        setPositions(posData);
        setBranches(branchData);
        setShiftFormulas(shiftFormulaData);
      } catch (error) {
        console.error('Failed to fetch reference data:', error);
      }
    };
    fetchRefs();
  }, [companyId]);

  useEffect(() => {
    if (id) {
      const fetchEmployee = async () => {
        try {
          const emp = await employeeService.getEmployee(id);
          setForm({
            employeeNumber: emp.employeeNumber,
            firstName: emp.firstName,
            lastName: emp.lastName,
            email: emp.email || '',
            phone: emp.phone || '',
            idNumber: emp.idNumber || '',
            gender: emp.gender || '',
            religion: emp.religion || '',
            maritalStatus: emp.maritalStatus || '',
            address: emp.address || '',
            departmentId: emp.departmentId || '',
            positionId: emp.positionId || '',
            branchId: emp.branchId || '',
            employmentType: emp.employmentType,
            employeeCategory: emp.employeeCategory || 'OFFICE',
            shiftFormulaId: emp.shiftFormulaId || '',
            shiftStartDate: emp.shiftStartDate ? emp.shiftStartDate.split('T')[0] : '',
            joinDate: emp.joinDate ? emp.joinDate.split('T')[0] : '',
            bankName: emp.bankName || '',
            bankAccount: emp.bankAccount || '',
            bankAccountHolder: emp.bankAccountHolder || '',
            taxId: emp.taxId || '',
            bpjsKetenagakerjaan: emp.bpjsKetenagakerjaan || '',
            bpjsKesehatan: emp.bpjsKesehatan || '',
          });
        } catch (error) {
          console.error('Failed to fetch employee:', error);
        }
      };
      fetchEmployee();
    }
  }, [id]);

  const handleChange = (field: string, value: string) => {
    setForm((prev) => {
      if (field === 'employeeCategory' && value !== 'FACTORY') {
        return { ...prev, employeeCategory: value as EmployeeCategory, shiftFormulaId: '', shiftStartDate: '' };
      }

      if (field === 'employeeCategory') {
        return { ...prev, employeeCategory: value as EmployeeCategory };
      }

      return { ...prev, [field]: value } as typeof prev;
    });
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const payload = buildEmployeePayload(form, { companyId, isEdit });

      if (isEdit) {
        await employeeService.updateEmployee(id!, payload);
      } else {
        await employeeService.createEmployee(payload);
      }
      toast.success(isEdit ? t('wf.employees.form.updated') : t('wf.employees.form.created'));
      navigate('/employees');
    } catch (error) {
      // Dulu kegagalan hanya masuk console: layar diam, dan pengguna
      // menyimpulkan tombolnya rusak. Pesan server disebutkan apa adanya,
      // termasuk daftar field yang ditolak validasi.
      console.error('Failed to save employee:', error);
      toast.error(describeSaveError(error, t('wf.employees.form.saveFailed')));
    } finally {
      setSaving(false);
    }
  };

  return (
    <div>
      <PageHeader
        title={isEdit ? t('wf.employees.form.editTitle') : t('wf.employees.list.add')}
        description={isEdit ? t('wf.employees.form.editingDescription', { name: `${form.firstName} ${form.lastName}` }) : t('wf.employees.form.createDescription')}
        actions={
          <Button variant="outline" size="sm" onClick={() => navigate('/employees')}>
            <ArrowLeft size={16} className="mr-2" /> {t('employees.detail.actions.back')}
          </Button>
        }
      />

      <form onSubmit={handleSubmit}>
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          {/* Personal Info */}
          <div className="space-y-4">
            <div className="bg-white dark:bg-gray-800 rounded-xl border border-border p-4">
              <h3 className="text-sm font-medium mb-4">{t('wf.employees.form.sections.personal')}</h3>
              <div className="grid grid-cols-2 gap-4">
                <div className="col-span-2 sm:col-span-1">
                  <label className="text-xs font-medium text-muted-foreground mb-1 block">{t('wf.employees.form.fields.employeeNumber')}</label>
                  <Input value={isEdit ? form.employeeNumber : ''} disabled className="h-9" placeholder={t('wf.common.autoGenerated')} />
                </div>
                <div className="col-span-2 sm:col-span-1">
                  <label className="text-xs font-medium text-muted-foreground mb-1 block">{t('wf.employees.form.fields.idNumberKtp')}</label>
                  <Input value={form.idNumber} onChange={(e) => handleChange('idNumber', e.target.value)} className="h-9" />
                </div>
                <div className="col-span-2 sm:col-span-1">
                  <label className="text-xs font-medium text-muted-foreground mb-1 block">{t('wf.employees.form.fields.firstName')} *</label>
                  <Input value={form.firstName} onChange={(e) => handleChange('firstName', e.target.value)} required className="h-9" />
                </div>
                <div className="col-span-2 sm:col-span-1">
                  <label className="text-xs font-medium text-muted-foreground mb-1 block">{t('wf.employees.form.fields.lastName')} *</label>
                  <Input value={form.lastName} onChange={(e) => handleChange('lastName', e.target.value)} required className="h-9" />
                </div>
                <div className="col-span-2 sm:col-span-1">
                  <label className="text-xs font-medium text-muted-foreground mb-1 block">{t('wf.common.email')}</label>
                  <Input type="email" value={form.email} onChange={(e) => handleChange('email', e.target.value)} className="h-9" />
                </div>
                <div className="col-span-2 sm:col-span-1">
                  <label className="text-xs font-medium text-muted-foreground mb-1 block">{t('wf.common.phone')}</label>
                  <Input value={form.phone} onChange={(e) => handleChange('phone', e.target.value)} className="h-9" />
                </div>
                <div className="col-span-2 sm:col-span-1">
                  <label className="text-xs font-medium text-muted-foreground mb-1 block">{t('employees.detail.fields.gender')}</label>
                  <Select2
                    value={form.gender}
                    onValueChange={(value) => handleChange('gender', value)}
                    options={[
                      { value: '', label: t('wf.common.selectPlaceholder') },
                      ...GENDER_OPTIONS.map((option) => ({ value: option.value, label: t(option.labelKey) })),
                    ]}
                    placeholder={t('wf.common.selectPlaceholder')}
                    className="h-9"
                  />
                </div>
                <div className="col-span-2 sm:col-span-1">
                  <label className="text-xs font-medium text-muted-foreground mb-1 block">{t('employees.detail.fields.religion')}</label>
                  <Select2
                    value={form.religion}
                    onValueChange={(value) => handleChange('religion', value)}
                    options={[
                      { value: '', label: t('wf.common.selectPlaceholder') },
                      ...RELIGION_OPTIONS.map((option) => ({ value: option.value, label: t(option.labelKey) })),
                    ]}
                    placeholder={t('wf.common.selectPlaceholder')}
                    className="h-9"
                  />
                </div>
                <div className="col-span-2 sm:col-span-1">
                  <label className="text-xs font-medium text-muted-foreground mb-1 block">{t('employees.detail.fields.maritalStatus')}</label>
                  <Select2
                    value={form.maritalStatus}
                    onValueChange={(value) => handleChange('maritalStatus', value)}
                    options={[
                      { value: '', label: t('wf.common.selectPlaceholder') },
                      ...MARITAL_STATUS_OPTIONS.map((option) => ({ value: option.value, label: t(option.labelKey) })),
                    ]}
                    placeholder={t('wf.common.selectPlaceholder')}
                    className="h-9"
                  />
                </div>
                <div className="col-span-2">
                  <label className="text-xs font-medium text-muted-foreground mb-1 block">{t('employees.detail.cards.address.title')}</label>
                  <textarea value={form.address} onChange={(e) => handleChange('address', e.target.value)}
                    className="w-full h-20 px-3 py-2 text-sm rounded-lg border border-border bg-background resize-none" />
                </div>
              </div>
            </div>
          </div>

          {/* Organization & Employment */}
          <div className="space-y-4">
            <div className="bg-white dark:bg-gray-800 rounded-xl border border-border p-4">
              <h3 className="text-sm font-medium mb-4">{t('wf.employees.form.sections.employment')}</h3>
              <div className="grid grid-cols-2 gap-4">
                <div className="col-span-2 sm:col-span-1">
                  <label className="text-xs font-medium text-muted-foreground mb-1 block">{t('employees.detail.fields.department')}</label>
                  <Select2
                    value={form.departmentId}
                    onValueChange={(value) => handleChange('departmentId', value)}
                    options={[
                      { value: '', label: t('wf.common.selectPlaceholder') },
                      ...departments.map((d) => ({ value: d.id, label: d.name })),
                    ]}
                    placeholder={t('wf.common.selectPlaceholder')}
                    className="h-9"
                  />
                </div>
                <div className="col-span-2 sm:col-span-1">
                  <label className="text-xs font-medium text-muted-foreground mb-1 block">{t('employees.detail.fields.position')}</label>
                  <Select2
                    value={form.positionId}
                    onValueChange={(value) => handleChange('positionId', value)}
                    options={[
                      { value: '', label: t('wf.common.selectPlaceholder') },
                      ...positions.map((p) => ({ value: p.id, label: p.name })),
                    ]}
                    placeholder={t('wf.common.selectPlaceholder')}
                    className="h-9"
                  />
                </div>
                <div className="col-span-2 sm:col-span-1">
                  <label className="text-xs font-medium text-muted-foreground mb-1 block">{t('employees.detail.fields.branch')}</label>
                  <Select2
                    value={form.branchId}
                    onValueChange={(value) => handleChange('branchId', value)}
                    options={[
                      { value: '', label: t('wf.common.selectPlaceholder') },
                      ...branches.map((b) => ({ value: b.id, label: b.name })),
                    ]}
                    placeholder={t('wf.common.selectPlaceholder')}
                    className="h-9"
                  />
                </div>
                <div className="col-span-2 sm:col-span-1">
                  <label className="text-xs font-medium text-muted-foreground mb-1 block">{t('employees.detail.fields.employmentType')}</label>
                  <Select2
                    value={form.employmentType}
                    onValueChange={(value) => handleChange('employmentType', value)}
                    options={EMPLOYMENT_TYPES.map((type) => ({ value: type, label: type }))}
                    placeholder={t('wf.common.selectPlaceholder')}
                    className="h-9"
                  />
                </div>
                <div className="col-span-2 sm:col-span-1">
                  <label className="text-xs font-medium text-muted-foreground mb-1 block">{t('wf.employees.form.fields.employeeCategory')}</label>
                  <Select2
                    value={form.employeeCategory}
                    onValueChange={(value) => handleChange('employeeCategory', value)}
                    options={EMPLOYEE_CATEGORIES.map((category) => ({ value: category, label: category }))}
                    placeholder={t('wf.common.selectPlaceholder')}
                    className="h-9"
                  />
                </div>
                <div className="col-span-2 sm:col-span-1">
                  <label className="text-xs font-medium text-muted-foreground mb-1 block">{t('employees.detail.fields.joinDate')}</label>
                  <Input type="date" value={form.joinDate} onChange={(e) => handleChange('joinDate', e.target.value)} className="h-9" />
                </div>
                {form.employeeCategory === 'FACTORY' && (
                  <>
                    <div className="col-span-2 sm:col-span-1">
                      <label className="text-xs font-medium text-muted-foreground mb-1 block">{t('wf.employees.form.fields.shiftFormula')}</label>
                      <Select2
                        value={form.shiftFormulaId}
                        onValueChange={(value) => handleChange('shiftFormulaId', value)}
                        options={[
                          { value: '', label: t('wf.common.selectPlaceholder') },
                          ...shiftFormulas.map((formula) => ({ value: formula.id, label: `${formula.code} - ${formula.name}` })),
                        ]}
                        placeholder={t('wf.common.selectPlaceholder')}
                        className="h-9"
                      />
                    </div>
                    <div className="col-span-2 sm:col-span-1">
                      <label className="text-xs font-medium text-muted-foreground mb-1 block">{t('wf.employees.form.fields.shiftStartDate')}</label>
                      <Input type="date" value={form.shiftStartDate} onChange={(e) => handleChange('shiftStartDate', e.target.value)} className="h-9" />
                    </div>
                  </>
                )}
              </div>
            </div>

            {/* Bank & Tax */}
            <div className="bg-white dark:bg-gray-800 rounded-xl border border-border p-4">
              <h3 className="text-sm font-medium mb-4">{t('employees.detail.cards.bankTax.title')}</h3>
              <div className="grid grid-cols-2 gap-4">
                <div className="col-span-2 sm:col-span-1">
                  <label className="text-xs font-medium text-muted-foreground mb-1 block">{t('employees.detail.fields.bankName')}</label>
                  <Select2
                    value={form.bankName}
                    onValueChange={(value) => handleChange('bankName', value)}
                    options={[
                      { value: '', label: t('wf.common.selectPlaceholder') },
                      { value: 'BCA', label: 'BCA' },
                      { value: 'Mandiri', label: 'Mandiri' },
                      { value: 'BNI', label: 'BNI' },
                      { value: 'BRI', label: 'BRI' },
                      { value: 'BSI', label: 'BSI' },
                    ]}
                    placeholder={t('wf.common.selectPlaceholder')}
                    className="h-9"
                  />
                </div>
                <div className="col-span-2 sm:col-span-1">
                  <label className="text-xs font-medium text-muted-foreground mb-1 block">{t('employees.detail.fields.bankAccount')}</label>
                  <Input value={form.bankAccount} onChange={(e) => handleChange('bankAccount', e.target.value)} className="h-9" />
                </div>
                <div className="col-span-2">
                  <label className="text-xs font-medium text-muted-foreground mb-1 block">{t('employees.detail.fields.accountHolder')}</label>
                  <Input value={form.bankAccountHolder} onChange={(e) => handleChange('bankAccountHolder', e.target.value)} className="h-9" />
                </div>
                <div className="col-span-2 sm:col-span-1">
                  <label className="text-xs font-medium text-muted-foreground mb-1 block">{t('employees.detail.fields.taxId')}</label>
                  <Input value={form.taxId} onChange={(e) => handleChange('taxId', e.target.value)} className="h-9" placeholder="XX.XXX.XXX.X-XXX.XXX" />
                </div>
                <div className="col-span-2 sm:col-span-1">
                  <label className="text-xs font-medium text-muted-foreground mb-1 block">{t('employees.detail.fields.bpjsEmployment')}</label>
                  <Input value={form.bpjsKetenagakerjaan} onChange={(e) => handleChange('bpjsKetenagakerjaan', e.target.value)} className="h-9" />
                </div>
                <div className="col-span-2 sm:col-span-1">
                  <label className="text-xs font-medium text-muted-foreground mb-1 block">{t('employees.detail.fields.bpjsHealth')}</label>
                  <Input value={form.bpjsKesehatan} onChange={(e) => handleChange('bpjsKesehatan', e.target.value)} className="h-9" />
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Submit */}
        <div className="flex items-center justify-end gap-3 mt-6 pt-6 border-t border-border">
          <Button type="button" variant="outline" onClick={() => navigate('/employees')}>{t('common.cancel')}</Button>
          <Button type="submit" disabled={saving}>
            {saving ? <Loader2 size={16} className="mr-2 animate-spin" /> : <Save size={16} className="mr-2" />}
            {saving ? t('wf.common.saving') : isEdit ? t('wf.employees.form.update') : t('wf.employees.form.create')}
          </Button>
        </div>
      </form>
    </div>
  );
}
