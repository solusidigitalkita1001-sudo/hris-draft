import { useState, useEffect, useCallback, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import toast from 'react-hot-toast';
import * as Dialog from '@radix-ui/react-dialog';
import { employeeService, type Employee } from '@/services/employee.service';
import { organizationService, type Department } from '@/services/organization.service';
import { useCompanyStore } from '@/stores/company.store';
import { PageHeader } from '@/components/shared/PageHeader';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select2 } from '@/components/ui/select2';
import { Plus, Search, RefreshCw, Users, ChevronLeft, ChevronRight, UserRound, Upload, Download, Loader2, X } from 'lucide-react';
import { formatDate } from '@/utils/format';
import { cn } from '@/utils/cn';
import { apiErrorMessage } from '@/lib/errors';
import { useI18n } from '@/i18n/provider';

import { employeeStatusLabel, employmentTypeLabel } from '@/utils/enum-label';

const STATUS_STYLES: Record<string, string> = {
  ACTIVE: 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-400',
  PROBATION: 'bg-amber-50 text-amber-700 dark:bg-amber-950 dark:text-amber-400',
  RESIGNED: 'bg-red-50 text-red-700 dark:bg-red-950 dark:text-red-400',
  TERMINATED: 'bg-gray-50 text-gray-700 dark:bg-gray-900 dark:text-gray-400',
  CONTRACT_END: 'bg-blue-50 text-blue-700 dark:bg-blue-950 dark:text-blue-400',
};

function StatusBadge({ status, label }: { status: string; label: string }) {
  return (
    <span className={`inline-flex items-center px-2 py-0.5 rounded-full text-xs font-medium ${STATUS_STYLES[status] || ''}`}>
      {label}
    </span>
  );
}

function ImportModal({
  open,
  onOpenChange,
  onSuccess,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onSuccess: () => void;
}) {
  const { t } = useI18n();
  const companyId = useCompanyStore((state) => state.activeCompanyId) ?? '';
  const [file, setFile] = useState<File | null>(null);
  const [importing, setImporting] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const selected = e.target.files?.[0] || null;
    if (selected && !selected.name.endsWith('.csv')) {
      toast.error(t('wf.employees.list.import.selectCsv'));
      setFile(null);
      if (fileInputRef.current) fileInputRef.current.value = '';
      return;
    }
    setFile(selected);
  };

  const handleImport = async () => {
    if (!file) {
      toast.error(t('wf.employees.list.import.selectCsvFirst'));
      return;
    }

    setImporting(true);
    try {
      const formData = new FormData();
      formData.append('file', file);

      const result = await employeeService.importCsv(formData, companyId);

      toast.success(
        t('wf.employees.list.import.complete', { imported: result.imported, skipped: result.skipped })
      );

      if (result.errors?.length > 0) {
        // Show first few errors in a second toast
        const errorSummary = result.errors.slice(0, 3).join('; ');
        toast.error(
          t('wf.employees.list.import.errors', {
            count: result.errors.length,
            summary: `${errorSummary}${result.errors.length > 3 ? '...' : ''}`,
          }),
          { duration: 5000 }
        );
      }

      setFile(null);
      if (fileInputRef.current) fileInputRef.current.value = '';
      onOpenChange(false);
      onSuccess();
    } catch (err) {
      const message = apiErrorMessage(err, t('wf.employees.list.import.failed'));
      toast.error(message);
    } finally {
      setImporting(false);
    }
  };

  const handleCancel = () => {
    if (importing) return;
    setFile(null);
    if (fileInputRef.current) fileInputRef.current.value = '';
    onOpenChange(false);
  };

  return (
    <Dialog.Root open={open} onOpenChange={(open) => !open && handleCancel()}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-[80] bg-black/45 backdrop-blur-sm" />
        <Dialog.Content
          className={cn(
            'fixed left-1/2 top-1/2 z-[81] w-[calc(100%-2rem)] max-w-md -translate-x-1/2 -translate-y-1/2 rounded-2xl border border-border bg-card shadow-2xl',
            'focus:outline-none'
          )}
        >
          <div className="flex items-start justify-between gap-4 border-b border-border px-5 py-4">
            <div>
              <Dialog.Title className="text-base font-semibold">{t('wf.employees.list.import.title')}</Dialog.Title>
              <Dialog.Description className="mt-1 text-sm text-muted-foreground">
                {t('wf.employees.list.import.description')}
              </Dialog.Description>
            </div>
            <button
              type="button"
              disabled={importing}
              className="rounded-md p-2 text-muted-foreground transition-colors hover:bg-muted hover:text-foreground disabled:opacity-40"
              onClick={handleCancel}
            >
              <X size={16} />
            </button>
          </div>

          <div className="space-y-4 px-5 py-4">
            <div className="space-y-2">
              <Label htmlFor="csv-file">{t('wf.employees.list.import.csvFile')}</Label>
              <Input
                ref={fileInputRef}
                id="csv-file"
                type="file"
                accept=".csv"
                onChange={handleFileChange}
                disabled={importing}
                className="file:mr-4 file:py-1 file:px-3 file:rounded-lg file:border-0 file:text-xs file:font-medium file:bg-primary/10 file:text-primary hover:file:bg-primary/20"
              />
            </div>
            {file && (
              <p className="text-xs text-muted-foreground">
                {t('wf.employees.list.import.selected')}: <span className="font-medium text-foreground">{file.name}</span> ({(file.size / 1024).toFixed(1)} KB)
              </p>
            )}
          </div>

          <div className="flex justify-end gap-2 border-t border-border px-5 py-4">
            <Button type="button" variant="outline" onClick={handleCancel} disabled={importing}>
              {t('common.cancel')}
            </Button>
            <Button type="button" onClick={handleImport} disabled={!file || importing}>
              {importing && <Loader2 size={16} className="mr-2 animate-spin" />}
              {importing ? t('wf.employees.list.import.importing') : t('wf.employees.list.import.action')}
            </Button>
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

export function EmployeeListPage() {
  const navigate = useNavigate();
  const { t } = useI18n();
  // Reactive active company: the list must re-fetch when the company is
  // selected/switched (e.g. SUPER_ADMIN picking a tenant), not read a stale
  // localStorage value once on mount.
  const activeCompanyId = useCompanyStore((state) => state.activeCompanyId) ?? '';
  const [employees, setEmployees] = useState<Employee[]>([]);
  const [departments, setDepartments] = useState<Department[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [deptFilter, setDeptFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [showImportModal, setShowImportModal] = useState(false);

  const fetchData = useCallback(async () => {
    if (!activeCompanyId) {
      setEmployees([]);
      setDepartments([]);
      setLoading(false);
      return;
    }
    setLoading(true);
    try {
      const [empResult, deptData] = await Promise.all([
        employeeService.getEmployees({
          companyId: activeCompanyId,
          departmentId: deptFilter || undefined,
          status: statusFilter || undefined,
          search: search || undefined,
          page,
          limit: 20,
        }),
        organizationService.getDepartments(activeCompanyId),
      ]);

      setEmployees(empResult.data);
      setTotalPages(empResult.totalPages);
      setDepartments(deptData);
    } catch (error) {
      console.error('Failed to fetch employees:', error);
    } finally {
      setLoading(false);
    }
  }, [deptFilter, statusFilter, search, page, activeCompanyId]);

  useEffect(() => {
    fetchData();
  }, [fetchData]);

  // Reset page when filters change
  useEffect(() => {
    setPage(1);
  }, [deptFilter, statusFilter]);

  const handleExport = async () => {
    try {
      const blob = await employeeService.exportCsv({
        companyId: activeCompanyId,
        departmentId: deptFilter || undefined,
        status: statusFilter || undefined,
      });

      const url = window.URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `employees-${new Date().toISOString().slice(0, 10)}.csv`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      window.URL.revokeObjectURL(url);

      toast.success(t('wf.employees.list.export.success'));
    } catch (err) {
      const message = apiErrorMessage(err, t('wf.employees.list.export.failed'));
      toast.error(message);
    }
  };

  return (
    <div>
      <PageHeader
        title={t('wf.employees.list.title')}
        description={t('wf.employees.list.description')}
        actions={
          <>
            <Button variant="outline" size="sm" onClick={() => setShowImportModal(true)}>
              <Upload size={16} className="mr-2" />
              {t('wf.employees.list.importCsv')}
            </Button>
            <Button variant="outline" size="sm" onClick={handleExport}>
              <Download size={16} className="mr-2" />
              {t('wf.employees.list.exportCsv')}
            </Button>
            <Button variant="outline" size="sm" onClick={fetchData}>
              <RefreshCw size={16} className="mr-2" />
              {t('common.refresh')}
            </Button>
            <Button size="sm" onClick={() => navigate('/employees/new')}>
              <Plus size={16} className="mr-2" />
              {t('wf.employees.list.add')}
            </Button>
          </>
        }
      />

      {/* Filters */}
      <div className="flex flex-col sm:flex-row gap-3 mb-4">
        <div className="relative w-full sm:w-72 sm:shrink-0">
          <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
          <Input
            placeholder={t('wf.employees.list.searchPlaceholder')}
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="pl-9 h-9"
          />
        </div>

        <Select2
          value={deptFilter}
          onValueChange={setDeptFilter}
          options={[
            { value: '', label: t('wf.employees.list.allDepartments') },
            ...departments.map((d) => ({ value: d.id, label: d.name })),
          ]}
          className="h-9 text-xs sm:max-w-xs"
        />

        <div className="flex flex-wrap gap-1">
          {['', 'ACTIVE', 'PROBATION', 'RESIGNED', 'TERMINATED', 'CONTRACT_END'].map((s) => (
            <button
              key={s}
              onClick={() => setStatusFilter(s)}
              className={`px-2.5 py-1.5 text-xs font-medium rounded-lg border transition-colors ${
                statusFilter === s
                  ? 'bg-primary text-primary-foreground border-primary'
                  : 'bg-background text-muted-foreground border-border hover:border-primary/50'
              }`}
            >
              {s ? employeeStatusLabel(s, t) : t('wf.common.all')}
            </button>
          ))}
        </div>
      </div>

      {/* Table */}
      <div className="table-container">
        <table className="w-full">
          <thead className="table-header">
            <tr>
              <th className="text-left text-xs font-medium text-muted-foreground uppercase tracking-wider px-4 py-3">{t('wf.employees.list.table.employee')}</th>
              <th className="text-left text-xs font-medium text-muted-foreground uppercase tracking-wider px-4 py-3">{t('wf.employees.list.table.number')}</th>
              <th className="text-left text-xs font-medium text-muted-foreground uppercase tracking-wider px-4 py-3">{t('employees.detail.fields.department')}</th>
              <th className="text-left text-xs font-medium text-muted-foreground uppercase tracking-wider px-4 py-3">{t('employees.detail.fields.position')}</th>
              <th className="text-left text-xs font-medium text-muted-foreground uppercase tracking-wider px-4 py-3">{t('wf.common.type')}</th>
              <th className="text-center text-xs font-medium text-muted-foreground uppercase tracking-wider px-4 py-3">{t('wf.common.status')}</th>
              <th className="text-right text-xs font-medium text-muted-foreground uppercase tracking-wider px-4 py-3">{t('employees.detail.fields.joinDate')}</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {loading ? (
              <tr>
                <td colSpan={7} className="text-center py-12 text-sm text-muted-foreground">{t('common.loading')}</td>
              </tr>
            ) : employees.length === 0 ? (
              <tr>
                <td colSpan={7} className="text-center py-12">
                  <div className="flex flex-col items-center gap-2">
                    <Users size={32} className="text-muted-foreground/40" />
                    <p className="text-sm text-muted-foreground">{t('wf.employees.list.empty')}</p>
                  </div>
                </td>
              </tr>
            ) : (
              employees.map((emp) => (
                <tr
                  key={emp.id}
                  className="table-row-hover cursor-pointer"
                  onClick={() => navigate(`/employees/${emp.id}`)}
                >
                  <td className="px-4 py-3">
                    <div className="flex items-center gap-3">
                      <div className="w-8 h-8 rounded-full bg-primary/10 flex items-center justify-center">
                        {emp.avatar ? (
                          <img
                              src={emp.avatar}
                              alt=""
                              width={32}
                              height={32}
                              loading="lazy"
                              decoding="async"
                              className="w-8 h-8 rounded-full object-cover"
                            />
                        ) : (
                          <UserRound size={16} className="text-primary" />
                        )}
                      </div>
                      <div>
                        <p className="text-sm font-medium">{emp.fullName}</p>
                        {emp.email && (
                          <p className="text-xs text-muted-foreground">{emp.email}</p>
                        )}
                      </div>
                    </div>
                  </td>
                  <td className="px-4 py-3">
                    <span className="text-sm font-mono text-muted-foreground">{emp.employeeNumber}</span>
                  </td>
                  <td className="px-4 py-3 text-sm text-muted-foreground">{emp.department?.name || '-'}</td>
                  <td className="px-4 py-3 text-sm text-muted-foreground">{emp.position?.name || '-'}</td>
                  <td className="px-4 py-3 text-sm text-muted-foreground">{employmentTypeLabel(emp.employmentType, t)}</td>
                  <td className="px-4 py-3 text-center">
                    <StatusBadge status={emp.employmentStatus} label={employeeStatusLabel(emp.employmentStatus, t)} />
                  </td>
                  <td className="px-4 py-3 text-right text-xs text-muted-foreground">
                    {emp.joinDate ? formatDate(emp.joinDate) : '-'}
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {/* Pagination */}
      {totalPages > 1 && (
        <div className="flex items-center justify-between pt-4">
          <p className="text-xs text-muted-foreground">{t('wf.employees.list.pagination', { page, totalPages })}</p>
          <div className="flex gap-1">
            <Button
              variant="outline"
              size="sm"
              disabled={page <= 1}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
            >
              <ChevronLeft size={14} />
            </Button>
            <Button
              variant="outline"
              size="sm"
              disabled={page >= totalPages}
              onClick={() => setPage((p) => p + 1)}
            >
              <ChevronRight size={14} />
            </Button>
          </div>
        </div>
      )}

      {/* Import Modal */}
      <ImportModal
        open={showImportModal}
        onOpenChange={setShowImportModal}
        onSuccess={fetchData}
      />
    </div>
  );
}
