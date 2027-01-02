import { useState, useEffect, useCallback, type ReactNode } from 'react';
import toast from 'react-hot-toast';
import dayjs from 'dayjs';
import { permissionRequestService, type PermissionRequest, type PermissionType } from '@/services/permission-request.service';
import { useI18n } from '@/i18n/provider';
import type { TranslationKey, TranslationParams } from '@/i18n/translations';
import { leaveService } from '@/services/leave.service';
import { LeaveRequestForm } from '@/modules/leave/components/LeaveRequestForm';
import { attendanceService } from '@/services/attendance.service';
import { workCalendarService, type MyWorkCalendarDay, type MyWorkCalendarMonth, type ShiftSwapCandidateResponse, type ShiftSwapRequest, type ShiftSwapSchedulePreview } from '@/services/work-calendar.service';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Select2 } from '@/components/ui/select2';
import { AppModal } from '@/components/shared/AppModal';
import { StatTile } from '@/components/shared/StatTile';
import { StatusChip, FilterChip, statusTone } from '@/components/shared/StatusChip';
import { TableShell, useTableControls } from '@/components/shared/TableShell';
import { popup } from '@/stores/popup.store';
import { useAuthStore } from '@/stores/auth.store';
import { useCompanyStore } from '@/stores/company.store';
import {
  Plus, RefreshCw, FileText, CalendarDays, Clock,
  CheckCircle, XCircle, AlertCircle, Ban,
  Send, Repeat, Users, Table2, List,
} from 'lucide-react';
import { formatDate } from '@/utils/format';
import { apiErrorMessage } from '@/lib/errors';
import { appConfig } from '@/config/app';

type Translate = (key: TranslationKey, params?: TranslationParams) => string;

const DAY_TYPE_LABEL_KEYS: Record<string, TranslationKey> = {
  WD: 'ess.selfService.calendar.dayType.wd',
  WS: 'ess.selfService.calendar.dayType.ws',
  WE: 'ess.selfService.calendar.dayType.we',
  NH: 'ess.selfService.calendar.dayType.nh',
  JL: 'ess.selfService.calendar.dayType.jl',
  CH: 'ess.selfService.calendar.dayType.ch',
  RH: 'ess.selfService.calendar.dayType.rh',
  OT: 'ess.selfService.calendar.dayType.ot',
};

const WEEKDAY_LABEL_KEYS: TranslationKey[] = [
  'ess.selfService.calendar.weekday.sun',
  'ess.selfService.calendar.weekday.mon',
  'ess.selfService.calendar.weekday.tue',
  'ess.selfService.calendar.weekday.wed',
  'ess.selfService.calendar.weekday.thu',
  'ess.selfService.calendar.weekday.fri',
  'ess.selfService.calendar.weekday.sat',
];

const PERMISSION_TYPE_LABEL_KEYS: Record<PermissionType, TranslationKey> = {
  SICK: 'ess.selfService.permissionType.sick',
  PERSONAL: 'ess.selfService.permissionType.personal',
  LATE: 'ess.selfService.permissionType.late',
  EARLY_LEAVE: 'ess.selfService.permissionType.earlyLeave',
  LEAVE_OFFICE: 'ess.selfService.permissionType.leaveOffice',
  BUSINESS_TRIP: 'ess.selfService.permissionType.businessTrip',
  WORK_FROM_HOME: 'ess.selfService.permissionType.workFromHome',
  OTHER: 'ess.selfService.permissionType.other',
};

const REQUEST_STATUS_LABEL_KEYS: Record<string, TranslationKey> = {
  PENDING: 'ess.status.pending',
  APPROVED: 'ess.status.approved',
  REJECTED: 'ess.status.rejected',
  CANCELLED: 'ess.status.cancelled',
};

function getCalendarCellTone(day: MyWorkCalendarDay) {
  if (day.overrideSource === 'SHIFT_SWAP') {
    return 'border-violet-200 bg-violet-50 text-violet-900 dark:border-violet-900/40 dark:bg-violet-950/30 dark:text-violet-100';
  }

  if (day.absence?.category === 'SAKIT') {
    return 'border-red-200 bg-red-50 text-red-900 dark:border-red-900/40 dark:bg-red-950/30 dark:text-red-100';
  }

  if (day.absence?.category === 'CUTI') {
    return 'border-fuchsia-200 bg-fuchsia-50 text-fuchsia-900 dark:border-fuchsia-900/40 dark:bg-fuchsia-950/30 dark:text-fuchsia-100';
  }

  if (day.absence?.category === 'IZIN') {
    return 'border-orange-200 bg-orange-50 text-orange-900 dark:border-orange-900/40 dark:bg-orange-950/30 dark:text-orange-100';
  }

  if (day.scheduleSource === 'SHIFT_FORMULA') {
    return day.isWorkingDay
      ? 'border-blue-200 bg-blue-50 text-blue-900 dark:border-blue-900/40 dark:bg-blue-950/30 dark:text-blue-100'
      : 'border-slate-200 bg-slate-50 text-slate-700 dark:border-slate-800 dark:bg-slate-900/40 dark:text-slate-200';
  }

  if (day.dayType === 'NH' || day.dayType === 'JL') {
    return 'border-amber-200 bg-amber-50 text-amber-900 dark:border-amber-900/40 dark:bg-amber-950/30 dark:text-amber-100';
  }

  return day.isWorkingDay
    ? 'border-emerald-200 bg-emerald-50 text-emerald-900 dark:border-emerald-900/40 dark:bg-emerald-950/30 dark:text-emerald-100'
    : 'border-slate-200 bg-slate-50 text-slate-700 dark:border-slate-800 dark:bg-slate-900/40 dark:text-slate-200';
}

function getAbsenceBadgeTone(category: NonNullable<MyWorkCalendarDay['absence']>['category']) {
  if (category === 'SAKIT') return 'border-red-200 bg-red-100 text-red-700 dark:border-red-900/40 dark:bg-red-950/40 dark:text-red-300';
  if (category === 'CUTI') return 'border-fuchsia-200 bg-fuchsia-100 text-fuchsia-700 dark:border-fuchsia-900/40 dark:bg-fuchsia-950/40 dark:text-fuchsia-300';
  return 'border-orange-200 bg-orange-100 text-orange-700 dark:border-orange-900/40 dark:bg-orange-950/40 dark:text-orange-300';
}

function formatShiftSchedule(t: Translate, schedule?: ShiftSwapSchedulePreview | null) {
  if (!schedule) return t('ess.selfService.shiftSwap.scheduleUnavailable');

  const timeText = schedule.workStart && schedule.workEnd
    ? `${schedule.workStart} - ${schedule.workEnd}`
    : t('ess.selfService.calendar.noWorkHours');

  return schedule.label ? `${schedule.label} • ${timeText}` : timeText;
}

// ─── Segmented control (pill) ala handoff ───────────────
function Segmented<T extends string>({
  options,
  value,
  onChange,
  ariaLabel,
}: {
  options: { key: T; label: string; icon?: ReactNode }[];
  value: T;
  onChange: (key: T) => void;
  ariaLabel: string;
}) {
  return (
    <div
      role="tablist"
      aria-label={ariaLabel}
      className="flex max-w-full gap-0.5 overflow-x-auto rounded-[14px] bg-secondary p-[3px]"
    >
      {options.map((option) => (
        <button
          key={option.key}
          type="button"
          role="tab"
          aria-selected={value === option.key}
          onClick={() => onChange(option.key)}
          className={`flex items-center gap-1.5 whitespace-nowrap rounded-[11px] px-3.5 py-2 text-[11.5px] font-medium transition-colors ${
            value === option.key
              ? 'bg-card text-foreground shadow-card'
              : 'text-muted-foreground hover:text-foreground'
          }`}
        >
          {option.icon}
          {option.label}
        </button>
      ))}
    </div>
  );
}

// ─── Tombol batalkan (danger, token semantik) ───────────
function CancelButton({ onClick, children }: { onClick: () => void; children?: ReactNode }) {
  const { t } = useI18n();
  return (
    <button
      type="button"
      onClick={onClick}
      className="shrink-0 rounded-[12px] border border-danger/25 px-3 py-1.5 text-[11px] font-medium text-danger transition-colors hover:bg-danger-bg"
    >
      {children ?? t('ess.actions.cancel')}
    </button>
  );
}

// ─── Permission Request Form ────────────────────────────
function PermissionForm({ onClose }: { onClose: () => void }) {
  const { t } = useI18n();
  const [type, setType] = useState<PermissionType>('PERSONAL');
  const [startDate, setStartDate] = useState(dayjs().format('YYYY-MM-DD'));
  const [endDate, setEndDate] = useState(dayjs().format('YYYY-MM-DD'));
  const [duration, setDuration] = useState(1);
  const [reason, setReason] = useState('');
  const [attachmentFile, setAttachmentFile] = useState<File | null>(null);
  const [saving, setSaving] = useState(false);
  const employeeId = localStorage.getItem('employeeId') || '';

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!employeeId) return toast.error(t('ess.selfService.permission.toast.noEmployeeId'));
    if (dayjs(endDate).isBefore(dayjs(startDate), 'day')) return toast.error(t('ess.selfService.permission.toast.endBeforeStart'));
    if (!Number.isFinite(duration) || duration <= 0) return toast.error(t('ess.selfService.permission.toast.durationPositive'));

    const maxDuration = dayjs(endDate).startOf('day').diff(dayjs(startDate).startOf('day'), 'day') + 1;
    if (duration > maxDuration) return toast.error(t('ess.selfService.permission.toast.durationExceeds', { max: maxDuration }));
    if (!reason.trim()) return toast.error(t('ess.common.reasonRequired'));
    if (!attachmentFile) return toast.error(t('ess.selfService.permission.toast.attachmentRequired'));
    setSaving(true);
    try {
      const uploaded = await permissionRequestService.uploadAttachment(attachmentFile);
      await permissionRequestService.create({
        type,
        // Tanggal kalender dikirim apa adanya; mengubahnya jadi instant UTC
        // memundurkan harinya di zona timur (WIB 00:00 = 17:00Z hari sebelumnya).
        startDate,
        endDate,
        duration,
        reason: reason.trim(),
        attachment: uploaded.url,
        employeeId,
      } as Partial<PermissionRequest>);
      toast.success(t('ess.selfService.permission.toast.submitSuccess'));
      onClose();
    } catch (err) {
      toast.error(apiErrorMessage(err, t('ess.selfService.permission.toast.submitFailed')));
    } finally {
      setSaving(false);
    }
  };

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      <div>
        <label className="mb-2 block text-[10.5px] font-semibold uppercase tracking-[1px] text-muted-foreground">{t('ess.selfService.permission.typeLabel')} *</label>
        <Select2
          value={type}
          onValueChange={(value) => setType(value as PermissionType)}
          options={(Object.keys(PERMISSION_TYPE_LABEL_KEYS) as PermissionType[]).map((key) => ({
            value: key,
            label: t(PERMISSION_TYPE_LABEL_KEYS[key]),
          }))}
          placeholder={t('ess.selfService.permission.selectType')}
          className="h-9"
        />
      </div>

      <div className="grid grid-cols-2 gap-3">
        <div>
          <label className="mb-2 block text-[10.5px] font-semibold uppercase tracking-[1px] text-muted-foreground">{t('ess.leave.detail.startDate')} *</label>
          <Input type="date" value={startDate} onChange={(e) => setStartDate(e.target.value)} required />
        </div>
        <div>
          <label className="mb-2 block text-[10.5px] font-semibold uppercase tracking-[1px] text-muted-foreground">{t('ess.leave.detail.endDate')} *</label>
          <Input type="date" value={endDate} onChange={(e) => setEndDate(e.target.value)} required />
        </div>
      </div>

      <div>
        <label className="mb-2 block text-[10.5px] font-semibold uppercase tracking-[1px] text-muted-foreground">{t('ess.selfService.permission.durationDays')} *</label>
        <Input type="number" value={duration} onChange={(e) => setDuration(Number(e.target.value))} min={0.5} step={0.5} required />
      </div>

      <div>
        <label className="mb-2 block text-[10.5px] font-semibold uppercase tracking-[1px] text-muted-foreground">{t('ess.common.reason')} *</label>
        <textarea
          value={reason}
          onChange={(e) => setReason(e.target.value)}
          placeholder={t('ess.selfService.permission.reasonPlaceholder')}
          rows={3}
          className="w-full resize-none rounded-field border border-border bg-background px-3.5 py-2.5 text-sm text-foreground"
          required
        />
      </div>

      <div>
        <label className="mb-2 block text-[10.5px] font-semibold uppercase tracking-[1px] text-muted-foreground">
          {t('ess.common.attachment')} <span className="text-danger">*</span>
        </label>
        <Input
          type="file"
          accept=".jpg,.jpeg,.png,.gif,.pdf"
          onChange={(e) => {
            const file = e.target.files?.[0] || null;
            if (file && file.size > 5 * 1024 * 1024) {
              toast.error(t('ess.common.attachmentTooLarge'));
              e.target.value = '';
              setAttachmentFile(null);
              return;
            }
            setAttachmentFile(file);
          }}
        />
        <p className="mt-1.5 text-[11px] text-muted-foreground">
          {t('ess.selfService.permission.attachmentHint')}
        </p>
        {attachmentFile && (
          <p className="mt-1 text-[11px] text-muted-foreground">{t('ess.common.attachmentSelected', { name: attachmentFile.name })}</p>
        )}
      </div>

      <div className="flex justify-end gap-2 pt-2">
        <Button type="button" variant="outline" size="sm" onClick={onClose}>{t('common.cancel')}</Button>
        <Button type="submit" size="sm" disabled={saving}>
          <Send size={14} className="mr-1.5" /> {saving ? t('ess.common.sending') : t('ess.selfService.permission.submit')}
        </Button>
      </div>
    </form>
  );
}

function ShiftSwapRequestForm({ onClose }: { onClose: () => void }) {
  const { t } = useI18n();
  const [shiftDate, setShiftDate] = useState(dayjs().format('YYYY-MM-DD'));
  const [targetEmployeeId, setTargetEmployeeId] = useState('');
  const [reason, setReason] = useState('');
  const [saving, setSaving] = useState(false);
  const [loadingCandidates, setLoadingCandidates] = useState(true);
  const [candidateData, setCandidateData] = useState<ShiftSwapCandidateResponse | null>(null);

  const fetchCandidates = useCallback(async (date: string) => {
    setLoadingCandidates(true);
    try {
      const data = await workCalendarService.getMyShiftSwapCandidates(date);
      setCandidateData(data);
      setTargetEmployeeId((current) => data.candidates.some((candidate) => candidate.id === current) ? current : '');
    } catch (err) {
      toast.error(apiErrorMessage(err, t('ess.selfService.shiftSwap.toast.loadCandidatesFailed')));
      setCandidateData(null);
    } finally {
      setLoadingCandidates(false);
    }
  }, [t]);

  useEffect(() => {
    void fetchCandidates(shiftDate);
  }, [fetchCandidates, shiftDate]);

  const selectedCandidate = candidateData?.candidates.find((candidate) => candidate.id === targetEmployeeId) ?? null;
  const isFactoryRequester = candidateData?.requester.employeeCategory === 'FACTORY';

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();

    if (!targetEmployeeId) {
      toast.error(t('ess.selfService.shiftSwap.toast.selectPartnerFirst'));
      return;
    }

    if (!reason.trim()) {
      toast.error(t('ess.selfService.shiftSwap.toast.reasonRequired'));
      return;
    }

    setSaving(true);
    try {
      await workCalendarService.createShiftSwapRequest({
        targetEmployeeId,
        shiftDate,
        reason: reason.trim(),
      });
      toast.success(t('ess.selfService.shiftSwap.toast.submitSuccess'));
      onClose();
    } catch (err) {
      toast.error(apiErrorMessage(err, t('ess.selfService.shiftSwap.toast.submitFailed')));
    } finally {
      setSaving(false);
    }
  };

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      <div>
        <label className="mb-2 block text-[10.5px] font-semibold uppercase tracking-[1px] text-muted-foreground">{t('ess.selfService.shiftSwap.shiftDate')} *</label>
        <Input type="date" value={shiftDate} onChange={(e) => setShiftDate(e.target.value)} required />
      </div>

      <div className="rounded-field border border-border bg-accent/60 p-4">
        <p className="mb-1 text-[10.5px] font-semibold uppercase tracking-[1px] text-muted-foreground">{t('ess.selfService.shiftSwap.approvedBy')}</p>
        <p className="text-sm font-semibold">{candidateData?.approver.fullName || '-'}</p>
        <p className="text-xs text-muted-foreground">
          {candidateData?.approver.employeeNumber || '-'}
          {candidateData?.approver.position?.name ? ` • ${candidateData.approver.position.name}` : ''}
        </p>
      </div>

      {loadingCandidates ? (
        <div className="rounded-field border border-border bg-muted/20 p-4 text-sm text-muted-foreground">
          {t('ess.selfService.shiftSwap.loadingCandidates')}
        </div>
      ) : !candidateData ? (
        <div className="rounded-field border border-border bg-muted/20 p-4 text-sm text-muted-foreground">
          {t('ess.selfService.shiftSwap.noCandidateData')}
        </div>
      ) : !isFactoryRequester ? (
        <div className="rounded-field border border-warning/30 bg-warning-bg p-4 text-sm text-warning">
          {t('ess.selfService.shiftSwap.factoryOnly')}
        </div>
      ) : (
        <>
          <div>
            <label className="mb-2 block text-[10.5px] font-semibold uppercase tracking-[1px] text-muted-foreground">{t('ess.selfService.shiftSwap.partnerLabel')} *</label>
            <Select2
              value={targetEmployeeId}
              onValueChange={setTargetEmployeeId}
              options={[
                { value: '', label: candidateData.candidates.length > 0 ? t('ess.selfService.shiftSwap.selectPartner') : t('ess.selfService.shiftSwap.noCandidates') },
                ...candidateData.candidates.map((candidate) => ({
                  value: candidate.id,
                  label: `${candidate.fullName} • ${candidate.employeeNumber}`,
                })),
              ]}
              placeholder={t('ess.selfService.shiftSwap.selectPartner')}
              className="h-9"
            />
          </div>

          <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
            <div className="rounded-field border border-border bg-background p-4">
              <p className="mb-1 text-[10.5px] font-semibold uppercase tracking-[1px] text-muted-foreground">{t('ess.selfService.shiftSwap.myShift')}</p>
              <p className="text-sm font-semibold">{candidateData.requester.fullName}</p>
              <p className="text-xs text-muted-foreground">{formatShiftSchedule(t, candidateData.requester.schedule)}</p>
            </div>
            <div className="rounded-field border border-border bg-background p-4">
              <p className="mb-1 text-[10.5px] font-semibold uppercase tracking-[1px] text-muted-foreground">{t('ess.selfService.shiftSwap.partnerShift')}</p>
              {selectedCandidate ? (
                <>
                  <p className="text-sm font-semibold">{selectedCandidate.fullName}</p>
                  <p className="text-xs text-muted-foreground">{formatShiftSchedule(t, selectedCandidate.schedule)}</p>
                </>
              ) : (
                <p className="text-sm text-muted-foreground">{t('ess.selfService.shiftSwap.selectPartnerFirst')}</p>
              )}
            </div>
          </div>

          <div>
            <label className="mb-2 block text-[10.5px] font-semibold uppercase tracking-[1px] text-muted-foreground">{t('ess.selfService.shiftSwap.reasonLabel')} *</label>
            <textarea
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder={t('ess.selfService.shiftSwap.reasonPlaceholder')}
              rows={3}
              className="w-full resize-none rounded-field border border-border bg-background px-3.5 py-2.5 text-sm text-foreground"
              required
            />
          </div>
        </>
      )}

      <div className="flex justify-end gap-2 pt-2">
        <Button type="button" variant="outline" size="sm" onClick={onClose}>{t('common.cancel')}</Button>
        <Button type="submit" size="sm" disabled={saving || loadingCandidates || !candidateData || !isFactoryRequester}>
          <Send size={14} className="mr-1.5" /> {saving ? t('ess.common.sending') : t('ess.selfService.shiftSwap.submit')}
        </Button>
      </div>
    </form>
  );
}

// ─── Status icon per chip ───────────────────────────────
const STATUS_ICONS: Record<string, React.ReactNode> = {
  PENDING: <AlertCircle size={12} />,
  APPROVED: <CheckCircle size={12} />,
  REJECTED: <XCircle size={12} />,
  CANCELLED: <Ban size={12} />,
};

function RequestStatusChip({ status }: { status: string }) {
  const { t } = useI18n();
  return (
    <StatusChip tone={statusTone(status)}>
      {STATUS_ICONS[status]} {REQUEST_STATUS_LABEL_KEYS[status] ? t(REQUEST_STATUS_LABEL_KEYS[status]) : status}
    </StatusChip>
  );
}

// ─── Main Component ─────────────────────────────────────
export function SelfServicePage() {
  const { t } = useI18n();
  const { user } = useAuthStore();
  const companyId = useCompanyStore((state) => state.activeCompanyId) ?? '';
  const [permissions, setPermissions] = useState<PermissionRequest[]>([]);
  const [loading, setLoading] = useState(true);
  const [activeTab, setActiveTab] = useState<'permissions' | 'leave' | 'overtime' | 'calendar' | 'shift-swap'>('permissions');
  const [statusFilter, setStatusFilter] = useState('');
  const [viewMode, setViewMode] = useState<'table' | 'list'>('table');
  const [activeModal, setActiveModal] = useState<'permission' | 'shift-swap' | null>(null);
  const [shiftCalendarMeta, setShiftCalendarMeta] = useState<MyWorkCalendarMonth | null>(null);
  const [loadingShiftEligibility, setLoadingShiftEligibility] = useState(true);
  const employeeId = user?.employeeId || localStorage.getItem('employeeId') || '';

  const fetchPermissions = useCallback(async () => {
    // Akun tanpa karyawan tertaut (mis. super admin) tidak punya pengajuan.
    // Tanpa ini loading tidak pernah selesai dan halaman menggantung selamanya.
    if (!employeeId) {
      setLoading(false);
      return;
    }
    setLoading(true);
    try {
      const data = await permissionRequestService.findMyRequests(employeeId, statusFilter || undefined);
      setPermissions(data);
    } catch (err) {
      toast.error(apiErrorMessage(err, t('ess.common.loadFailed')));
    } finally {
      setLoading(false);
    }
  }, [employeeId, statusFilter, t]);

  useEffect(() => { if (activeTab === 'permissions') fetchPermissions(); }, [fetchPermissions, activeTab]);

  const fetchShiftEligibility = useCallback(async () => {
    if (!employeeId) {
      setShiftCalendarMeta(null);
      setLoadingShiftEligibility(false);
      return;
    }

    setLoadingShiftEligibility(true);
    try {
      const now = dayjs();
      const data = await workCalendarService.getMyResolvedCalendar(now.year(), now.month() + 1);
      setShiftCalendarMeta(data);
    } catch {
      setShiftCalendarMeta(null);
    } finally {
      setLoadingShiftEligibility(false);
    }
  }, [employeeId]);

  useEffect(() => {
    void fetchShiftEligibility();
  }, [fetchShiftEligibility]);

  const hasShiftCalendar = Boolean(shiftCalendarMeta?.shiftFormula);

  useEffect(() => {
    if (!loadingShiftEligibility && !hasShiftCalendar && activeTab === 'shift-swap') {
      setActiveTab('calendar');
    }
  }, [activeTab, hasShiftCalendar, loadingShiftEligibility]);

  useEffect(() => {
    if (!loadingShiftEligibility && !hasShiftCalendar && activeModal === 'shift-swap') {
      setActiveModal(null);
    }
  }, [activeModal, hasShiftCalendar, loadingShiftEligibility]);

  const handleCancel = async (id: string) => {
    const confirmed = await popup.confirm({
      title: t('ess.selfService.confirmCancel.title'),
      description: t('ess.selfService.confirmCancel.description'),
      confirmText: t('ess.common.confirmYesCancel'),
      cancelText: t('ess.common.back'),
      intent: 'destructive',
    });
    if (!confirmed) return;
    try {
      await permissionRequestService.cancel(id, employeeId);
      toast.success(t('ess.selfService.toast.cancelSuccess'));
      fetchPermissions();
    } catch (err) {
      toast.error(apiErrorMessage(err, t('ess.selfService.toast.cancelFailed')));
    }
  };

  const pendingCount = permissions.filter((p) => p.status === 'PENDING').length;
  const approvedCount = permissions.filter((p) => p.status === 'APPROVED').length;
  const rejectedCount = permissions.filter((p) => p.status === 'REJECTED').length;

  const table = useTableControls(permissions, (p, q) =>
    [t(PERMISSION_TYPE_LABEL_KEYS[p.type]), p.reason, REQUEST_STATUS_LABEL_KEYS[p.status] ? t(REQUEST_STATUS_LABEL_KEYS[p.status]) : p.status]
      .join(' ')
      .toLowerCase()
      .includes(q));

  const tabs = [
    { key: 'permissions' as const, label: t('ess.selfService.tab.permissions'), icon: <FileText size={14} /> },
    { key: 'leave' as const, label: t('ess.selfService.tab.leave'), icon: <CalendarDays size={14} /> },
    { key: 'overtime' as const, label: t('ess.selfService.tab.overtime'), icon: <Clock size={14} /> },
    { key: 'shift-swap' as const, label: t('ess.selfService.tab.shiftSwap'), icon: <Repeat size={14} /> },
    { key: 'calendar' as const, label: t('ess.selfService.tab.calendar'), icon: <CalendarDays size={14} /> },
  ].filter((tab) => hasShiftCalendar || tab.key !== 'shift-swap');

  return (
    <div>
      {/* Header halaman ala handoff */}
      <div className="flex flex-wrap items-start justify-between gap-5">
        <div>
          <h1 className="text-xl font-semibold tracking-[-0.9px] text-foreground">{t('ess.selfService.title')}</h1>
          <p className="mt-1.5 text-[12.5px] text-muted-foreground">
            {t('ess.selfService.subtitle')}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          {activeTab === 'permissions' && (
            <Segmented
              ariaLabel={t('ess.selfService.viewMode')}
              value={viewMode}
              onChange={setViewMode}
              options={[
                { key: 'table' as const, label: t('ess.selfService.view.table'), icon: <Table2 size={13} /> },
                { key: 'list' as const, label: t('ess.selfService.view.list'), icon: <List size={13} /> },
              ]}
            />
          )}
          <Button variant="outline" size="sm" onClick={fetchPermissions}>
            <RefreshCw size={15} className="mr-2" /> {t('common.refresh')}
          </Button>
          {activeTab === 'permissions' && (
            <Button size="sm" className="rounded-[14px]" onClick={() => setActiveModal('permission')}>
              <Plus size={15} className="mr-2" /> {t('ess.selfService.action.requestPermission')}
            </Button>
          )}
          {activeTab === 'shift-swap' && hasShiftCalendar && (
            <Button size="sm" className="rounded-[14px]" onClick={() => setActiveModal('shift-swap')}>
              <Plus size={15} className="mr-2" /> {t('ess.selfService.action.requestShiftSwap')}
            </Button>
          )}
        </div>
      </div>

      {/* Tab utama */}
      <div className="mt-5">
        <Segmented
          ariaLabel={t('ess.selfService.tabsAria')}
          value={activeTab}
          onChange={setActiveTab}
          options={tabs}
        />
      </div>

      {/* Strip stat kecil (radius 20) */}
      {activeTab === 'permissions' && (
        <div className="mt-5 grid grid-cols-[repeat(auto-fit,minmax(min(100%,160px),1fr))] gap-3.5">
          <StatTile label={t('ess.selfService.stats.total')} value={permissions.length} />
          <StatTile label={t('ess.status.pending')} value={pendingCount} valueClassName="text-warning" />
          <StatTile label={t('ess.status.approved')} value={approvedCount} valueClassName="text-success" />
          <StatTile label={t('ess.status.rejected')} value={rejectedCount} valueClassName="text-danger" />
        </div>
      )}

      {/* Chip filter status */}
      {activeTab === 'permissions' && (
        <div className="mt-3.5 flex flex-wrap gap-2">
          {['', 'PENDING', 'APPROVED', 'REJECTED', 'CANCELLED'].map((s) => (
            <FilterChip key={s} active={statusFilter === s} onClick={() => setStatusFilter(s)}>
              {s ? (REQUEST_STATUS_LABEL_KEYS[s] ? t(REQUEST_STATUS_LABEL_KEYS[s]) : s) : t('ess.common.all')}
            </FilterChip>
          ))}
        </div>
      )}

      {/* Loading */}
      {loading && (
        <div className="flex items-center justify-center py-20">
          <div className="text-sm text-muted-foreground">{t('ess.common.loadingData')}</div>
        </div>
      )}

      {!loading && !employeeId && (
        <div className="mt-3.5 rounded-card border border-border bg-card px-6 py-16 text-center">
          <p className="text-sm font-medium text-foreground">
            {t('ess.selfService.permission.toast.noEmployeeId')}
          </p>
        </div>
      )}

      {/* ─── PERMISSIONS TAB ──────────────────────────── */}
      {!loading && employeeId && activeTab === 'permissions' && (
        <div className="mt-3.5">
          {permissions.length === 0 ? (
            <div className="flex flex-col items-center gap-3.5 rounded-card border border-border bg-card px-6 py-16">
              <div className="flex h-14 w-14 items-center justify-center rounded-[22px] bg-accent">
                <FileText size={24} className="text-primary" />
              </div>
              <p className="text-sm font-medium text-foreground">
                {statusFilter ? t('ess.selfService.empty.filtered') : t('ess.selfService.empty.permissions')}
              </p>
              <p className="max-w-[340px] text-center text-[11.5px] leading-relaxed text-muted-foreground">
                {t('ess.selfService.empty.permissionsHint')}
              </p>
              {!statusFilter && (
                <Button size="sm" className="rounded-[14px]" onClick={() => setActiveModal('permission')}>
                  <Plus size={15} className="mr-2" /> {t('ess.selfService.action.requestPermission')}
                </Button>
              )}
            </div>
          ) : viewMode === 'table' ? (
            <TableShell
              search={table.search}
              setSearch={table.setSearch}
              pageSize={table.pageSize}
              setPageSize={table.setPageSize}
              page={table.page}
              setPage={table.setPage}
              totalPages={table.totalPages}
              totalItems={table.filtered.length}
              searchPlaceholder={t('ess.selfService.searchPlaceholder')}
            >
              <table className="w-full min-w-[760px] text-left">
                <thead>
                  <tr className="bg-secondary/70">
                    {[t('ess.common.type'), t('ess.common.period'), t('ess.common.duration'), t('ess.selfService.table.submitted'), t('ess.common.reason'), t('ess.common.attachment'), t('ess.common.status'), ''].map((h, i) => (
                      <th key={i} className="px-5 py-3.5 text-[10.5px] font-semibold uppercase tracking-[0.6px] text-muted-foreground">
                        {h}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {table.paged.map((p) => (
                    <tr key={p.id} className="border-t border-border transition-colors hover:bg-muted/30">
                      <td className="px-5 py-3.5 text-xs font-medium text-foreground">{t(PERMISSION_TYPE_LABEL_KEYS[p.type])}</td>
                      <td className="px-5 py-3.5 text-xs text-foreground">{formatDate(p.startDate)} — {formatDate(p.endDate)}</td>
                      <td className="px-5 py-3.5 text-xs text-muted-foreground">{t('ess.common.daysCount', { count: p.duration })}</td>
                      <td className="px-5 py-3.5 text-xs text-muted-foreground">{formatDate(p.createdAt)}</td>
                      <td className="max-w-[220px] truncate px-5 py-3.5 text-xs text-muted-foreground" title={p.reason}>{p.reason}</td>
                      <td className="px-5 py-3.5 text-xs">
                        {p.attachment ? (
                          <a
                            href={`${appConfig.apiUrl}/private-files/permission-attachments/${p.id}`}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="text-primary hover:underline"
                          >
                            {t('ess.common.view')}
                          </a>
                        ) : (
                          <span className="text-muted-foreground">—</span>
                        )}
                      </td>
                      <td className="px-5 py-3.5"><RequestStatusChip status={p.status} /></td>
                      <td className="px-5 py-3.5 text-right">
                        {p.status === 'PENDING' && <CancelButton onClick={() => handleCancel(p.id)} />}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </TableShell>
          ) : (
            <div className="flex flex-col gap-2.5">
              {permissions.map((p) => (
                <div key={p.id} className="flex flex-wrap items-center gap-3.5 rounded-card-sm border border-border bg-card px-[18px] py-4 shadow-card">
                  <span className="flex h-[42px] w-[42px] flex-none items-center justify-center rounded-full bg-accent text-primary">
                    <FileText size={16} />
                  </span>
                  <div className="min-w-0 flex-[1_1_200px]">
                    <p className="text-[12.5px] font-medium text-foreground">
                      {t(PERMISSION_TYPE_LABEL_KEYS[p.type])} · {t('ess.common.daysCount', { count: p.duration })}
                    </p>
                    <p className="mt-0.5 text-[11.5px] text-muted-foreground">
                      {formatDate(p.startDate)} — {formatDate(p.endDate)} · {t('ess.selfService.list.submittedAt', { date: formatDate(p.createdAt) })}
                    </p>
                    <p className="mt-1 truncate text-[11.5px] text-muted-foreground" title={p.reason}>{p.reason}</p>
                    {p.attachment && (
                      <a
                        href={`${appConfig.apiUrl}/private-files/permission-attachments/${p.id}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="mt-1 inline-flex items-center gap-1 text-[11.5px] text-primary hover:underline"
                      >
                        <FileText size={12} /> {t('ess.selfService.viewAttachment')}
                      </a>
                    )}
                  </div>
                  <RequestStatusChip status={p.status} />
                  {p.status === 'PENDING' && <CancelButton onClick={() => handleCancel(p.id)} />}
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* ─── LEAVE TAB ────────────────────────────────── */}
      {!loading && activeTab === 'leave' && (
        <div className="mt-5">
          <LeaveTabView companyId={companyId} employeeId={employeeId} />
        </div>
      )}

      {/* ─── OVERTIME TAB ─────────────────────────────── */}
      {!loading && activeTab === 'overtime' && (
        <div className="mt-5">
          <OvertimeTabView companyId={companyId} />
        </div>
      )}

      {!loading && activeTab === 'shift-swap' && (
        <div className="mt-5">
          <ShiftSwapTabView
            canApprove={Boolean(user?.employeeId)}
            onCreateRequest={() => setActiveModal('shift-swap')}
          />
        </div>
      )}

      {!loading && activeTab === 'calendar' && (
        <div className="mt-5">
          <MyWorkCalendarTabView />
        </div>
      )}

      {/* Modal */}
      <AppModal
        open={activeModal !== null}
        onClose={() => setActiveModal(null)}
        title={activeModal === 'shift-swap' ? t('ess.selfService.action.requestShiftSwap') : t('ess.selfService.action.requestPermission')}
        description={activeModal === 'shift-swap'
          ? t('ess.selfService.shiftSwapModal.description')
          : t('ess.selfService.permissionModal.description')}
      >
        {activeModal === 'shift-swap' ? (
          <ShiftSwapRequestForm onClose={() => setActiveModal(null)} />
        ) : (
          <PermissionForm onClose={() => { setActiveModal(null); fetchPermissions(); }} />
        )}
      </AppModal>
    </div>
  );
}

function MyWorkCalendarTabView() {
  const { t } = useI18n();
  const [cursor, setCursor] = useState(dayjs().startOf('month'));
  const [loading, setLoading] = useState(true);
  const [calendar, setCalendar] = useState<MyWorkCalendarMonth | null>(null);

  const fetchCalendar = useCallback(async (target: dayjs.Dayjs) => {
    setLoading(true);
    try {
      const data = await workCalendarService.getMyResolvedCalendar(target.year(), target.month() + 1);
      setCalendar(data);
    } catch (error) {
      toast.error(apiErrorMessage(error, t('ess.selfService.calendar.toast.loadFailed')));
      setCalendar(null);
    } finally {
      setLoading(false);
    }
  }, [t]);

  useEffect(() => {
    void fetchCalendar(cursor);
  }, [cursor, fetchCalendar]);

  const days = calendar?.days ?? [];
  const firstWeekday = cursor.date(1).day();
  const leadingSlots = Array.from({ length: firstWeekday }, () => null as MyWorkCalendarDay | null);
  const gridDays = [...leadingSlots, ...days];

  return (
    <div className="space-y-5">
      <div className="grid grid-cols-1 gap-5 xl:grid-cols-[minmax(0,1fr)_320px]">
        <div className="rounded-card border border-border bg-card p-4 shadow-card md:p-5">
          <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h3 className="text-lg font-semibold tracking-tight">{cursor.format('MMMM YYYY')}</h3>
                <StatusChip tone="neutral">
                  {calendar?.employee.employeeCategory === 'FACTORY'
                    ? t('ess.selfService.calendar.chip.factory')
                    : t('ess.selfService.calendar.chip.active')}
                </StatusChip>
                {calendar?.shiftFormula && (
                  <StatusChip tone="accent">
                    {t('ess.selfService.calendar.chip.shiftFormula', { code: calendar.shiftFormula.code })}
                  </StatusChip>
                )}
              </div>
              <p className="mt-1 text-sm text-muted-foreground">
                {t('ess.selfService.calendar.subtitle')}
              </p>
            </div>
            <div className="flex items-center gap-2">
              <Button variant="outline" size="sm" onClick={() => setCursor((prev) => prev.subtract(1, 'month'))}>
                {t('ess.selfService.calendar.prevMonth')}
              </Button>
              <Button variant="outline" size="sm" onClick={() => setCursor(dayjs().startOf('month'))}>
                {t('ess.selfService.calendar.thisMonth')}
              </Button>
              <Button variant="outline" size="sm" onClick={() => setCursor((prev) => prev.add(1, 'month'))}>
                {t('ess.selfService.calendar.nextMonth')}
              </Button>
            </div>
          </div>

          <div className="mt-5 grid grid-cols-7 gap-2">
            {WEEKDAY_LABEL_KEYS.map((labelKey: TranslationKey) => (
              <div key={labelKey} className="px-2 py-2 text-[10.5px] font-semibold uppercase tracking-[0.8px] text-muted-foreground">
                {t(labelKey)}
              </div>
            ))}

            {loading && Array.from({ length: 35 }).map((_, index) => (
              <div key={index} className="min-h-[124px] animate-pulse rounded-2xl border border-border bg-muted/30" />
            ))}

            {!loading && gridDays.map((day, index) => (
              <div
                key={day ? day.date : `empty-${index}`}
                className={day
                  ? `min-h-[124px] rounded-2xl border p-3 transition-colors ${getCalendarCellTone(day)}`
                  : 'min-h-[124px] rounded-2xl border border-dashed border-border/60 bg-transparent'}
              >
                {day && (
                  <>
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <div className="text-base font-semibold">{dayjs(day.date).date()}</div>
                        <div className="text-[11px] opacity-70">
                          {day.absence?.category
                            ? t('ess.selfService.calendar.approvedAbsence', { category: day.absence.category })
                            : (DAY_TYPE_LABEL_KEYS[day.dayType] ? t(DAY_TYPE_LABEL_KEYS[day.dayType]) : day.dayType)}
                        </div>
                      </div>
                      <div className="flex flex-col items-end gap-1">
                        <span className="inline-flex items-center rounded-full border border-current/15 px-2 py-0.5 text-[10px] font-semibold">
                          {day.overrideSource === 'SHIFT_SWAP'
                            ? 'SWAP'
                            : day.scheduleSource === 'SHIFT_FORMULA'
                              ? 'SHIFT'
                              : 'CALENDAR'}
                        </span>
                        {day.absence && (
                          <span className={`inline-flex items-center rounded-full border px-2 py-0.5 text-[10px] font-semibold ${getAbsenceBadgeTone(day.absence.category)}`}>
                            {day.absence.category}
                          </span>
                        )}
                      </div>
                    </div>

                    <div className="mt-3 space-y-1.5 text-xs">
                      <div className="font-medium">
                        {day.workStart && day.workEnd ? `${day.workStart} - ${day.workEnd}` : t('ess.selfService.calendar.noWorkHours')}
                      </div>
                      {day.absence && (
                        <>
                          <div className="font-semibold">{day.absence.label}</div>
                          <div className="line-clamp-2 opacity-80">{day.absence.reason}</div>
                          {day.absence.partialDay && <div className="opacity-80">{t('ess.selfService.calendar.partialDay')}</div>}
                        </>
                      )}
                      {day.label && <div className="opacity-80">{day.label}</div>}
                      {day.swappedWithEmployee && (
                        <div className="opacity-80">
                          {t('ess.selfService.shiftSwap.swapWith', { name: day.swappedWithEmployee.fullName })}
                        </div>
                      )}
                      {day.crossesMidnight && <div className="opacity-80">{t('ess.selfService.calendar.crossesMidnight')}</div>}
                      {day.notes && <div className="line-clamp-2 opacity-70">{day.notes}</div>}
                    </div>
                  </>
                )}
              </div>
            ))}
          </div>
        </div>

        <div className="space-y-4">
          <div className="rounded-card border border-border bg-card p-4 shadow-card">
            <h3 className="mb-4 text-[15px] font-semibold tracking-[-0.3px]">{t('ess.selfService.calendar.profile.title')}</h3>
            {!calendar ? (
              <p className="text-sm text-muted-foreground">{t('ess.selfService.calendar.profile.empty')}</p>
            ) : (
              <div className="space-y-3 text-sm">
                <div>
                  <p className="mb-1 text-[10.5px] font-semibold uppercase tracking-[1px] text-muted-foreground">{t('ess.selfService.calendar.profile.employee')}</p>
                  <p className="font-medium">{calendar.employee.fullName}</p>
                  <p className="text-muted-foreground">{calendar.employee.employeeNumber}</p>
                </div>
                <div>
                  <p className="mb-1 text-[10.5px] font-semibold uppercase tracking-[1px] text-muted-foreground">{t('ess.selfService.calendar.profile.position')}</p>
                  <p>{calendar.employee.position?.name || '-'}</p>
                  <p className="text-muted-foreground">
                    {[calendar.employee.department?.name, calendar.employee.branch?.name].filter(Boolean).join(' • ') || '-'}
                  </p>
                </div>
                <div>
                  <p className="mb-1 text-[10.5px] font-semibold uppercase tracking-[1px] text-muted-foreground">{t('ess.selfService.calendar.profile.linkedCalendar')}</p>
                  <p>{calendar.linkedCalendar?.name || '-'}</p>
                  <p className="text-muted-foreground">
                    {calendar.linkedCalendar
                      ? `${calendar.linkedCalendar.scope} • ${calendar.linkedCalendar.year}`
                      : t('ess.selfService.calendar.profile.noActiveCalendar')}
                  </p>
                </div>
                <div>
                  <p className="mb-1 text-[10.5px] font-semibold uppercase tracking-[1px] text-muted-foreground">{t('ess.selfService.calendar.profile.shiftFormula')}</p>
                  <p>{calendar.shiftFormula
                    ? `${calendar.shiftFormula.code} - ${calendar.shiftFormula.name}`
                    : t('ess.selfService.calendar.profile.noShiftFormula')}</p>
                  <p className="text-muted-foreground">
                    {calendar.shiftFormula?.startDate
                      ? t('ess.selfService.calendar.profile.startsAt', { date: formatDate(calendar.shiftFormula.startDate) })
                      : t('ess.selfService.calendar.profile.followsCalendar')}
                  </p>
                </div>
              </div>
            )}
          </div>

          <div className="grid grid-cols-2 gap-3.5">
            <StatTile label={t('ess.selfService.calendar.stats.workingDays')} value={calendar?.summary.workingDays || 0} valueClassName="text-success" />
            <StatTile label={t('ess.selfService.calendar.stats.offDays')} value={calendar?.summary.offDays || 0} valueClassName="text-muted-foreground" />
            <StatTile label={t('ess.selfService.calendar.stats.calendarDays')} value={calendar?.summary.calendarDays || 0} valueClassName="text-warning" />
            <StatTile label={t('ess.selfService.calendar.stats.shiftDays')} value={calendar?.summary.shiftDays || 0} valueClassName="text-primary" />
            <StatTile label={t('ess.selfService.calendar.stats.swapDays')} value={calendar?.summary.shiftSwapDays || 0} valueClassName="text-violet-500 dark:text-violet-400" />
            <StatTile label={t('ess.selfService.calendar.stats.approvedLeave')} value={calendar?.summary.approvedLeaveDays || 0} valueClassName="text-fuchsia-500 dark:text-fuchsia-400" />
            <StatTile label={t('ess.selfService.calendar.stats.approvedPermission')} value={calendar?.summary.approvedPermissionDays || 0} valueClassName="text-orange-500 dark:text-orange-400" />
            <StatTile label={t('ess.selfService.calendar.stats.approvedSick')} value={calendar?.summary.approvedSickDays || 0} valueClassName="text-danger" />
          </div>

          <div className="rounded-card border border-border bg-card p-4 shadow-card">
            <h3 className="mb-3 text-[15px] font-semibold tracking-[-0.3px]">{t('ess.selfService.calendar.legend.title')}</h3>
            <div className="space-y-2 text-xs text-muted-foreground">
              <div className="flex items-center gap-2">
                <span className="h-3 w-3 rounded-full bg-emerald-400" />
                <span>{t('ess.selfService.calendar.legend.workCalendar')}</span>
              </div>
              <div className="flex items-center gap-2">
                <span className="h-3 w-3 rounded-full bg-blue-400" />
                <span>{t('ess.selfService.calendar.legend.shiftFormula')}</span>
              </div>
              <div className="flex items-center gap-2">
                <span className="h-3 w-3 rounded-full bg-violet-400" />
                <span>{t('ess.selfService.calendar.legend.swap')}</span>
              </div>
              <div className="flex items-center gap-2">
                <span className="h-3 w-3 rounded-full bg-amber-400" />
                <span>{t('ess.selfService.calendar.legend.special')}</span>
              </div>
              <div className="flex items-center gap-2">
                <span className="h-3 w-3 rounded-full bg-fuchsia-400" />
                <span>{t('ess.selfService.calendar.legend.leave')}</span>
              </div>
              <div className="flex items-center gap-2">
                <span className="h-3 w-3 rounded-full bg-orange-400" />
                <span>{t('ess.selfService.calendar.legend.permission')}</span>
              </div>
              <div className="flex items-center gap-2">
                <span className="h-3 w-3 rounded-full bg-red-400" />
                <span>{t('ess.selfService.calendar.legend.sick')}</span>
              </div>
              <div className="flex items-center gap-2">
                <span className="h-3 w-3 rounded-full bg-slate-400" />
                <span>{t('ess.selfService.calendar.legend.off')}</span>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

function ShiftSwapTabView({
  canApprove,
  onCreateRequest,
}: {
  canApprove: boolean;
  onCreateRequest: () => void;
}) {
  const { t } = useI18n();
  const [loading, setLoading] = useState(true);
  const [requests, setRequests] = useState<ShiftSwapRequest[]>([]);
  const [approvals, setApprovals] = useState<ShiftSwapRequest[]>([]);

  const fetchData = useCallback(async () => {
    setLoading(true);
    try {
      const [myRequests, myApprovals] = await Promise.all([
        workCalendarService.getMyShiftSwapRequests(),
        canApprove ? workCalendarService.getMyShiftSwapApprovals('PENDING') : Promise.resolve([]),
      ]);
      setRequests(myRequests);
      setApprovals(myApprovals);
    } catch (err) {
      toast.error(apiErrorMessage(err, t('ess.selfService.shiftSwap.toast.loadFailed')));
    } finally {
      setLoading(false);
    }
  }, [canApprove, t]);

  useEffect(() => {
    void fetchData();
  }, [fetchData]);

  const handleCancel = async (id: string) => {
    const confirmed = await popup.confirm({
      title: t('ess.selfService.shiftSwap.confirmCancel.title'),
      description: t('ess.selfService.shiftSwap.confirmCancel.description'),
      confirmText: t('ess.common.confirmYesCancel'),
      cancelText: t('ess.common.back'),
      intent: 'destructive',
    });

    if (!confirmed) return;

    try {
      await workCalendarService.cancelShiftSwapRequest(id);
      toast.success(t('ess.selfService.shiftSwap.toast.cancelSuccess'));
      fetchData();
    } catch (err) {
      toast.error(apiErrorMessage(err, t('ess.selfService.shiftSwap.toast.cancelFailed')));
    }
  };

  const handleReview = async (id: string, action: 'approve' | 'reject') => {
    const approvalNotes = window.prompt(
      action === 'approve'
        ? t('ess.selfService.shiftSwap.prompt.approveNotes')
        : t('ess.selfService.shiftSwap.prompt.rejectNotes'),
      '',
    ) || undefined;

    try {
      if (action === 'approve') {
        await workCalendarService.approveShiftSwapRequest(id, approvalNotes);
        toast.success(t('ess.selfService.shiftSwap.toast.approved'));
      } else {
        await workCalendarService.rejectShiftSwapRequest(id, approvalNotes);
        toast.success(t('ess.selfService.shiftSwap.toast.rejected'));
      }
      fetchData();
    } catch (err) {
      toast.error(apiErrorMessage(err, t('ess.selfService.shiftSwap.toast.processFailed')));
    }
  };

  return (
    <div className="space-y-5">
      <div className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,160px),1fr))] gap-3.5">
        <StatTile label={t('ess.selfService.shiftSwap.stats.total')} value={requests.length} />
        <StatTile label={t('ess.selfService.shiftSwap.stats.myPending')} value={requests.filter((item) => item.status === 'PENDING').length} valueClassName="text-warning" />
        <StatTile label={t('ess.status.approved')} value={requests.filter((item) => item.status === 'APPROVED').length} valueClassName="text-success" />
        <StatTile label={t('ess.selfService.shiftSwap.stats.awaitingApproval')} value={approvals.length} valueClassName="text-primary" />
      </div>

      {loading ? (
        <div className="flex items-center justify-center py-20">
          <div className="text-sm text-muted-foreground">{t('ess.selfService.shiftSwap.loading')}</div>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-5 xl:grid-cols-[minmax(0,1.1fr)_420px]">
          <div className="rounded-card border border-border bg-card p-5 shadow-card">
            <div className="mb-4 flex items-center justify-between gap-3">
              <div>
                <h3 className="text-[15px] font-semibold tracking-[-0.3px]">{t('ess.selfService.shiftSwap.myRequests.title')}</h3>
                <p className="text-xs text-muted-foreground">{t('ess.selfService.shiftSwap.myRequests.subtitle')}</p>
              </div>
              <Button size="sm" className="rounded-[14px]" onClick={onCreateRequest}>
                <Plus size={15} className="mr-2" /> {t('ess.selfService.shiftSwap.newRequest')}
              </Button>
            </div>

            {requests.length === 0 ? (
              <div className="flex flex-col items-center gap-3 py-16">
                <div className="flex h-14 w-14 items-center justify-center rounded-[22px] bg-accent">
                  <Repeat size={24} className="text-primary" />
                </div>
                <p className="text-sm text-muted-foreground">{t('ess.selfService.shiftSwap.empty')}</p>
              </div>
            ) : (
              <div className="space-y-3">
                {requests.map((request) => (
                  <div key={request.id} className="rounded-card-sm border border-border bg-background p-4">
                    <div className="flex items-start justify-between gap-4">
                      <div className="min-w-0 flex-1">
                        <div className="mb-1 flex flex-wrap items-center gap-2">
                          <RequestStatusChip status={request.status} />
                          <span className="text-xs font-medium text-muted-foreground">
                            {formatDate(request.shiftDate)}
                          </span>
                        </div>
                        <p className="text-sm font-semibold">
                          {t('ess.selfService.shiftSwap.swapWith', { name: request.targetEmployee?.fullName || '-' })}
                        </p>
                        <p className="mt-1 text-xs text-muted-foreground">
                          {request.targetEmployee?.employeeNumber || '-'} • {t('ess.selfService.shiftSwap.approverLabel')}: {request.approverEmployee?.fullName || '-'}
                        </p>
                        <p className="mt-3 text-sm">{request.reason}</p>
                        {request.approvalNotes && (
                          <div className="mt-3 rounded-field border border-border bg-muted/20 px-3 py-2 text-xs text-muted-foreground">
                            {t('ess.selfService.shiftSwap.leaderNotes', { notes: request.approvalNotes })}
                          </div>
                        )}
                      </div>
                      {request.status === 'PENDING' && (
                        <CancelButton onClick={() => handleCancel(request.id)} />
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="space-y-4">
            <div className="rounded-card border border-border bg-card p-5 shadow-card">
              <div className="mb-3 flex items-center gap-2">
                <Users size={16} className="text-muted-foreground" />
                <h3 className="text-[15px] font-semibold tracking-[-0.3px]">{t('ess.selfService.shiftSwap.approvalPanel.title')}</h3>
              </div>
              <p className="mb-4 text-xs text-muted-foreground">
                {t('ess.selfService.shiftSwap.approvalPanel.subtitle')}
              </p>

              {approvals.length === 0 ? (
                <p className="text-sm text-muted-foreground">
                  {t('ess.selfService.shiftSwap.approvalPanel.empty')}
                </p>
              ) : (
                <div className="space-y-3">
                  {approvals.map((request) => (
                    <div key={request.id} className="rounded-card-sm border border-border bg-background p-4">
                      <div className="mb-2 flex items-center gap-2">
                        <RequestStatusChip status={request.status} />
                        <span className="text-xs text-muted-foreground">{formatDate(request.shiftDate)}</span>
                      </div>
                      <p className="text-sm font-semibold">
                        {request.requesterEmployee?.fullName || '-'} ↔ {request.targetEmployee?.fullName || '-'}
                      </p>
                      <p className="mt-1 text-xs text-muted-foreground">
                        {request.requesterEmployee?.employeeNumber || '-'} • {request.targetEmployee?.employeeNumber || '-'}
                      </p>
                      <p className="mt-3 text-sm">{request.reason}</p>
                      <div className="mt-4 flex gap-2">
                        <Button size="sm" onClick={() => handleReview(request.id, 'approve')}>
                          {t('ess.actions.approve')}
                        </Button>
                        <Button size="sm" variant="outline" onClick={() => handleReview(request.id, 'reject')}>
                          {t('ess.actions.reject')}
                        </Button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

// ─── Leave Tab ──────────────────────────────────────────
function LeaveTabView({ companyId, employeeId }: { companyId: string; employeeId: string }) {
  const { t } = useI18n();
  const [leaves, setLeaves] = useState<Awaited<ReturnType<typeof leaveService.getRequests>>>([]);
  const [loading, setLoading] = useState(true);
  const [showForm, setShowForm] = useState(false);

  const fetchLeaves = useCallback(async () => {
    if (!companyId) {
      setLeaves([]);
      setLoading(false);
      return;
    }
    setLoading(true);
    try {
      // Tab self-service hanya menampilkan pengajuan milik sendiri.
      const data = await leaveService.getRequests(companyId, employeeId ? { employeeId } : undefined);
      setLeaves(data);
    } catch { /* ignore */ }
    finally { setLoading(false); }
  }, [companyId, employeeId]);

  useEffect(() => { void fetchLeaves(); }, [fetchLeaves]);

  const handleCancelLeave = async (id: string) => {
    const confirmed = await popup.confirm({
      title: t('ess.leave.confirmCancel.title'),
      description: t('ess.leave.confirmCancel.description'),
      confirmText: t('ess.common.confirmYesCancel'),
      cancelText: t('ess.common.back'),
      intent: 'destructive',
    });
    if (!confirmed) return;
    try {
      await leaveService.cancelRequest(id);
      toast.success(t('ess.leave.toast.cancelSuccess'));
      fetchLeaves();
    } catch (err) {
      toast.error(apiErrorMessage(err, t('ess.leave.toast.cancelFailed')));
    }
  };

  const openForm = () => {
    if (!employeeId) {
      toast.error(t('ess.leave.toast.notLinked'));
      return;
    }
    setShowForm(true);
  };

  if (loading) return <div className="flex items-center justify-center py-20"><div className="text-sm text-muted-foreground">{t('ess.selfService.leaveTab.loading')}</div></div>;

  return (
    <div>
      <div className="mb-4 flex justify-end">
        <Button size="sm" className="rounded-[14px]" onClick={openForm}>
          <Plus size={15} className="mr-2" /> {t('ess.leave.form.title')}
        </Button>
      </div>

      {leaves.length === 0 ? (
        <div className="flex flex-col items-center gap-3.5 rounded-card border border-border bg-card px-6 py-16">
          <div className="flex h-14 w-14 items-center justify-center rounded-[22px] bg-accent">
            <CalendarDays size={24} className="text-primary" />
          </div>
          <p className="text-sm font-medium text-foreground">{t('ess.leave.empty')}</p>
          <p className="max-w-[340px] text-center text-[11.5px] leading-relaxed text-muted-foreground">
            {t('ess.selfService.leaveTab.emptyHint')}
          </p>
          <Button size="sm" className="rounded-[14px]" onClick={openForm}>
            <Plus size={15} className="mr-2" /> {t('ess.leave.form.title')}
          </Button>
        </div>
      ) : (
        <div className="space-y-2.5">
          {leaves.map((l) => (
            <div key={l.id} className="flex flex-wrap items-center gap-3.5 rounded-card-sm border border-border bg-card px-[18px] py-4 shadow-card">
              <span className="flex h-[42px] w-[42px] flex-none items-center justify-center rounded-full bg-accent text-primary">
                <CalendarDays size={16} />
              </span>
              <div className="min-w-0 flex-[1_1_200px]">
                <p className="text-[12.5px] font-medium text-foreground">
                  {l.leaveType?.name || t('ess.selfService.leaveTab.typeFallback')} · {t('ess.common.daysCount', { count: l.totalDays })}
                </p>
                <p className="mt-0.5 text-[11.5px] text-muted-foreground">
                  {formatDate(l.startDate)} — {formatDate(l.endDate)}
                </p>
                <p className="mt-1 truncate text-[11.5px] text-muted-foreground" title={l.reason}>{l.reason}</p>
              </div>
              <RequestStatusChip status={l.status} />
              {l.status === 'PENDING' && l.employeeId === employeeId && (
                <CancelButton onClick={() => handleCancelLeave(l.id)} />
              )}
            </div>
          ))}
        </div>
      )}

      <AppModal
        open={showForm}
        onClose={() => setShowForm(false)}
        title={t('ess.leave.form.title')}
        description={t('ess.selfService.leaveTab.modalDescription')}
      >
        <LeaveRequestForm
          companyId={companyId}
          selfEmployeeId={employeeId}
          onSuccess={fetchLeaves}
          onClose={() => setShowForm(false)}
        />
      </AppModal>
    </div>
  );
}

// ─── Overtime Tab ───────────────────────────────────────
function OvertimeTabView({ companyId }: { companyId: string }) {
  const { t } = useI18n();
  const [overtimes, setOvertimes] = useState<Awaited<ReturnType<typeof attendanceService.getOvertime>>>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    (async () => {
      try {
        const data = await attendanceService.getOvertime(companyId);
        setOvertimes(data);
      } catch { /* ignore */ }
      finally { setLoading(false); }
  })(); }, []); // eslint-disable-line react-hooks/exhaustive-deps -- intentional deps (mount-only load / stable helper / avoids setState loop)

  if (loading) return <div className="flex items-center justify-center py-20"><div className="text-sm text-muted-foreground">{t('ess.selfService.overtimeTab.loading')}</div></div>;

  if (overtimes.length === 0) return (
    <div className="flex flex-col items-center gap-3.5 rounded-card border border-border bg-card px-6 py-16">
      <div className="flex h-14 w-14 items-center justify-center rounded-[22px] bg-accent">
        <Clock size={24} className="text-primary" />
      </div>
      <p className="text-sm font-medium text-foreground">{t('ess.selfService.overtimeTab.empty')}</p>
      <p className="max-w-[340px] text-center text-[11.5px] leading-relaxed text-muted-foreground">
        {t('ess.selfService.overtimeTab.emptyHint')}
      </p>
    </div>
  );

  return (
    <div className="space-y-2.5">
      {overtimes.map((o) => (
        <div key={o.id} className="flex flex-wrap items-center gap-3.5 rounded-card-sm border border-border bg-card px-[18px] py-4 shadow-card">
          <span className="flex h-[42px] w-[42px] flex-none items-center justify-center rounded-full bg-accent text-primary">
            <Clock size={16} />
          </span>
          <div className="min-w-0 flex-[1_1_200px]">
            <p className="text-[12.5px] font-medium text-foreground">
              {t('ess.selfService.overtimeTab.hours', { hours: o.durationHours || 0 })}
            </p>
            <p className="mt-0.5 text-[11.5px] text-muted-foreground">{o.date ? formatDate(o.date) : '-'}</p>
            <p className="mt-1 truncate text-[11.5px] text-muted-foreground" title={o.reason}>{o.reason}</p>
          </div>
          <RequestStatusChip status={o.status} />
        </div>
      ))}
    </div>
  );
}
